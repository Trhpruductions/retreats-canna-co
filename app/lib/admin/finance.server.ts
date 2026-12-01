// Company finance: expenses, the startup budget, capital contributions,
// reports and CSV exports. Private ("finance.read" / "finance.write": owners
// and admins). Every total is calculated from the records; nothing is
// estimated, projected or filled in by the site. Owner-supplied figures that
// are not yet backed by receipts stay "Estimated (not verified)".

import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import type { FormErrors } from "~/lib/admin/forms";
import {
  BUDGET_CATEGORIES,
  BUDGET_CATEGORY_LABELS,
  BUDGET_STAGES,
  BUDGET_STAGE_LABELS,
  CONTRIBUTION_CLASSES,
  CONTRIBUTION_CLASS_LABELS,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_STATUSES,
  EXPENSE_STATUS_LABELS,
  money,
  parseMoney,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PRIORITIES,
  type BudgetCategory,
  type BudgetStage,
  type ContributionClass,
  type ExpenseCategory,
  type ExpenseStatus,
  type PaymentMethod,
  type Priority,
} from "~/lib/admin/finance";
import { deleteAttachmentsOf, likePattern, PAGE_SIZE, pagesFor, parseDate } from "~/lib/admin/records.server";

const oneOf = <T extends string>(list: readonly T[], value: string): T | null => ((list as readonly string[]).includes(value) ? (value as T) : null);
/** Spending that counts: not voided or refunded. */
const COUNTS = "e.status IN ('paid','pending')";

async function vendorFrom(input: { vendorId: string; vendorName: string }, errors: FormErrors): Promise<{ vendorId: number | null; vendorName: string }> {
  let vendorId: number | null = null;
  if (input.vendorId && /^\d+$/.test(input.vendorId)) {
    if (await first("SELECT id FROM vendors WHERE id = ?", Number(input.vendorId))) vendorId = Number(input.vendorId);
    else errors.vendorId = "Choose a vendor from the list.";
  }
  const vendorName = input.vendorName.trim().slice(0, 160);
  return { vendorId, vendorName };
}

// ── Expenses ─────────────────────────────────────────────────────────────────

export type Expense = {
  id: number;
  date: string;
  description: string;
  category: ExpenseCategory;
  vendorId: number | null;
  vendorLabel: string;
  amountCents: number;
  paymentMethod: PaymentMethod;
  reference: string;
  status: ExpenseStatus;
  reimbursable: boolean;
  reimbursedOn: string | null;
  taxNotes: string;
  asset: string;
  notes: string;
  budgetItemId: number | null;
  budgetItemName: string | null;
  receipts: number;
  updatedAt: string;
};

type ExpenseRow = {
  id: number;
  txn_date: string;
  description: string;
  category: ExpenseCategory;
  vendor_id: number | null;
  vendor_name: string;
  vendor_label: string | null;
  amount_cents: number;
  payment_method: PaymentMethod;
  reference: string;
  status: ExpenseStatus;
  reimbursable: number;
  reimbursed_on: string | null;
  tax_notes: string;
  asset: string;
  notes: string;
  budget_item_id: number | null;
  budget_item_name: string | null;
  receipts: number;
  updated_at: string;
};

const EXPENSE_SELECT = `SELECT e.*, v.name AS vendor_label, b.name AS budget_item_name,
  (SELECT COUNT(*) FROM attachments a WHERE a.entity_type = 'expense' AND a.entity_id = e.id) AS receipts
  FROM expenses e LEFT JOIN vendors v ON v.id = e.vendor_id LEFT JOIN budget_items b ON b.id = e.budget_item_id`;

const toExpense = (r: ExpenseRow): Expense => ({
  id: r.id,
  date: r.txn_date,
  description: r.description,
  category: r.category,
  vendorId: r.vendor_id,
  vendorLabel: r.vendor_label ?? r.vendor_name,
  amountCents: r.amount_cents,
  paymentMethod: r.payment_method,
  reference: r.reference,
  status: r.status,
  reimbursable: r.reimbursable === 1,
  reimbursedOn: r.reimbursed_on,
  taxNotes: r.tax_notes,
  asset: r.asset,
  notes: r.notes,
  budgetItemId: r.budget_item_id,
  budgetItemName: r.budget_item_name,
  receipts: r.receipts,
  updatedAt: r.updated_at,
});

export type ExpenseFilter = { q: string; category: string; status: string; from: string; to: string; receipt: string; reimbursable: string; vendor: string; page: number };

function expenseWhere(filter: Omit<ExpenseFilter, "page">): { sql: string; args: unknown[] } {
  const where: string[] = [];
  const args: unknown[] = [];
  if (oneOf(EXPENSE_CATEGORIES, filter.category)) {
    where.push("e.category = ?");
    args.push(filter.category);
  }
  if (oneOf(EXPENSE_STATUSES, filter.status)) {
    where.push("e.status = ?");
    args.push(filter.status);
  }
  const from = parseDate(filter.from);
  const to = parseDate(filter.to);
  if (from) {
    where.push("e.txn_date >= ?");
    args.push(from);
  }
  if (to) {
    where.push("e.txn_date <= ?");
    args.push(to);
  }
  if (filter.receipt === "missing") where.push(`${COUNTS} AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.entity_type = 'expense' AND a.entity_id = e.id)`);
  if (filter.reimbursable === "open") where.push("e.reimbursable = 1 AND e.reimbursed_on IS NULL AND e.status != 'void'");
  if (/^\d+$/.test(filter.vendor)) {
    where.push("e.vendor_id = ?");
    args.push(Number(filter.vendor));
  }
  if (filter.q) {
    where.push("(e.description LIKE ? ESCAPE '\\' OR e.vendor_name LIKE ? ESCAPE '\\' OR e.reference LIKE ? ESCAPE '\\' OR e.notes LIKE ? ESCAPE '\\' OR v.name LIKE ? ESCAPE '\\')");
    const p = likePattern(filter.q);
    args.push(p, p, p, p, p);
  }
  return { sql: where.length ? `WHERE ${where.join(" AND ")}` : "", args };
}

export async function listExpenses(actor: AdminUser, filter: ExpenseFilter): Promise<{ expenses: Expense[]; total: number; pages: number; sumCents: number }> {
  assertCan(actor, "finance.read");
  const w = expenseWhere(filter);
  const totals = await first<{ n: number; sum: number | null }>(
    `SELECT COUNT(*) n, SUM(CASE WHEN ${COUNTS} THEN e.amount_cents ELSE 0 END) sum FROM expenses e LEFT JOIN vendors v ON v.id = e.vendor_id ${w.sql}`,
    ...w.args,
  );
  const rows = await all<ExpenseRow>(`${EXPENSE_SELECT} ${w.sql} ORDER BY e.txn_date DESC, e.id DESC LIMIT ? OFFSET ?`, ...w.args, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE);
  return { expenses: rows.map(toExpense), total: totals?.n ?? 0, pages: pagesFor(totals?.n ?? 0), sumCents: totals?.sum ?? 0 };
}

export async function getExpense(actor: AdminUser, id: number): Promise<Expense | null> {
  assertCan(actor, "finance.read");
  const row = await first<ExpenseRow>(`${EXPENSE_SELECT} WHERE e.id = ?`, id);
  return row ? toExpense(row) : null;
}

export type ExpenseInput = {
  date: string;
  description: string;
  category: string;
  vendorId: string;
  vendorName: string;
  amount: string;
  paymentMethod: string;
  reference: string;
  status: string;
  reimbursable: boolean;
  reimbursedOn: string;
  taxNotes: string;
  asset: string;
  notes: string;
  budgetItemId: string;
};

export async function saveExpense(request: Request, actor: AdminUser, id: number | null, input: ExpenseInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "finance.write");
  const errors: FormErrors = {};
  const date = parseDate(input.date);
  if (!date) errors.date = "Enter the date of the transaction.";
  const description = input.description.trim();
  if (description.length < 2 || description.length > 300) errors.description = "Describe what was bought (up to 300 characters).";
  const category = oneOf(EXPENSE_CATEGORIES, input.category);
  if (!category) errors.category = "Choose a category.";
  const amount = parseMoney(input.amount);
  if (!amount || amount <= 0) errors.amount = "Enter the amount, like 149.99.";
  const method = oneOf(PAYMENT_METHODS, input.paymentMethod);
  if (!method) errors.paymentMethod = "Choose how it was paid.";
  const status = oneOf(EXPENSE_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const { vendorId, vendorName } = await vendorFrom(input, errors);
  const reimbursedOn = parseDate(input.reimbursedOn);
  if (reimbursedOn === undefined) errors.reimbursedOn = "Use a real date.";
  let budgetItemId: number | null = null;
  if (/^\d+$/.test(input.budgetItemId)) {
    if (await first("SELECT id FROM budget_items WHERE id = ?", Number(input.budgetItemId))) budgetItemId = Number(input.budgetItemId);
    else errors.budgetItemId = "Choose a budget line from the list.";
  }
  const reference = input.reference.trim().slice(0, 120);
  const taxNotes = input.taxNotes.trim().slice(0, 2000);
  const asset = input.asset.trim().slice(0, 200);
  const notes = input.notes.trim();
  if (notes.length > 8000) errors.notes = "Notes can be up to 8,000 characters.";
  if (Object.keys(errors).length || !date || !category || !amount || !method || !status) return { ok: false, errors };
  const now = nowIso();
  const values = [date, description, category, vendorId, vendorName, amount, method, reference, status, input.reimbursable ? 1 : 0, input.reimbursable ? reimbursedOn ?? null : null, taxNotes, asset, notes, budgetItemId];
  if (id === null) {
    const created = await run(
      `INSERT INTO expenses (txn_date, description, category, vendor_id, vendor_name, amount_cents, payment_method, reference, status, reimbursable, reimbursed_on, tax_notes, asset, notes, budget_item_id, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "expense", String(created.id), `Recorded an expense: ${description}, ${money(amount)} (${EXPENSE_STATUS_LABELS[status]}).`);
    return { ok: true, id: created.id };
  }
  const before = await getExpense(actor, id);
  if (!before) return { ok: false, errors: { form: "This expense no longer exists." } };
  await run(
    `UPDATE expenses SET txn_date = ?, description = ?, category = ?, vendor_id = ?, vendor_name = ?, amount_cents = ?, payment_method = ?, reference = ?, status = ?,
       reimbursable = ?, reimbursed_on = ?, tax_notes = ?, asset = ?, notes = ?, budget_item_id = ?, updated_at = ? WHERE id = ?`,
    ...values,
    now,
    id,
  );
  const changes: string[] = [];
  if (before.amountCents !== amount) changes.push(`amount ${money(before.amountCents)} → ${money(amount)}`);
  if (before.status !== status) changes.push(`status ${EXPENSE_STATUS_LABELS[before.status]} → ${EXPENSE_STATUS_LABELS[status]}`);
  await recordActivity(request, actor, "updated", "expense", String(id), `Updated the expense "${description}"${changes.length ? ` (${changes.join(", ")})` : ""}.`);
  return { ok: true, id };
}

export async function deleteExpense(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "finance.write");
  const e = await getExpense(actor, id);
  if (!e) return false;
  await deleteAttachmentsOf("expense", id);
  await run("DELETE FROM expenses WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "expense", String(id), `Deleted the expense "${e.description}" (${money(e.amountCents)}).`);
  return true;
}

/** A vendor's purchase history (for the vendor page). */
export async function expensesForVendor(actor: AdminUser, vendorId: number): Promise<{ expenses: Expense[]; sumCents: number } | null> {
  if (!can(actor, "finance.read")) return null;
  const rows = await all<ExpenseRow>(`${EXPENSE_SELECT} WHERE e.vendor_id = ? ORDER BY e.txn_date DESC LIMIT 50`, vendorId);
  const sum = await first<{ s: number | null }>(`SELECT SUM(amount_cents) s FROM expenses e WHERE e.vendor_id = ? AND ${COUNTS}`, vendorId);
  return { expenses: rows.map(toExpense), sumCents: sum?.s ?? 0 };
}

export async function vendorChoices(): Promise<{ id: number; label: string }[]> {
  return all<{ id: number; label: string }>("SELECT id, name AS label FROM vendors WHERE status != 'archived' ORDER BY name COLLATE NOCASE LIMIT 500");
}

// ── Startup budget ───────────────────────────────────────────────────────────

export type BudgetItem = {
  id: number;
  name: string;
  category: BudgetCategory;
  vendorId: number | null;
  vendorLabel: string;
  plannedCents: number;
  stage: BudgetStage;
  priority: Priority;
  verified: boolean;
  source: string;
  notes: string;
  /** Recorded spending against this line (paid + pending). */
  actualCents: number;
  paidCents: number;
  /** planned − actual (negative = over budget). */
  remainingCents: number;
  /** actual − planned (positive = over). */
  varianceCents: number;
  expenseCount: number;
  documents: number;
  updatedAt: string;
};

type BudgetRow = {
  id: number;
  name: string;
  category: BudgetCategory;
  vendor_id: number | null;
  vendor_name: string;
  vendor_label: string | null;
  planned_cents: number;
  stage: BudgetStage;
  priority: Priority;
  verified: number;
  source: string;
  notes: string;
  actual: number | null;
  paid: number | null;
  expense_count: number;
  documents: number;
  updated_at: string;
};

const BUDGET_SELECT = `SELECT b.*, v.name AS vendor_label,
  (SELECT SUM(e.amount_cents) FROM expenses e WHERE e.budget_item_id = b.id AND ${COUNTS}) AS actual,
  (SELECT SUM(e.amount_cents) FROM expenses e WHERE e.budget_item_id = b.id AND e.status = 'paid') AS paid,
  (SELECT COUNT(*) FROM expenses e WHERE e.budget_item_id = b.id AND ${COUNTS}) AS expense_count,
  (SELECT COUNT(*) FROM attachments a WHERE a.entity_type = 'budget_item' AND a.entity_id = b.id) AS documents
  FROM budget_items b LEFT JOIN vendors v ON v.id = b.vendor_id`;

const toBudget = (r: BudgetRow): BudgetItem => {
  const actual = r.actual ?? 0;
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    vendorId: r.vendor_id,
    vendorLabel: r.vendor_label ?? r.vendor_name,
    plannedCents: r.planned_cents,
    stage: r.stage,
    priority: r.priority,
    verified: r.verified === 1,
    source: r.source,
    notes: r.notes,
    actualCents: actual,
    paidCents: r.paid ?? 0,
    remainingCents: r.planned_cents - actual,
    varianceCents: actual - r.planned_cents,
    expenseCount: r.expense_count,
    documents: r.documents,
    updatedAt: r.updated_at,
  };
};

export type BudgetSummary = {
  items: BudgetItem[];
  plannedCents: number;
  byStage: Record<BudgetStage, number>;
  unverifiedCents: number;
  actualCents: number;
  paidCents: number;
  outstandingCents: number;
  remainingCents: number;
};

/** The whole budget with its totals. Cancelled lines are listed but not counted. */
export async function budgetSummary(actor: AdminUser): Promise<BudgetSummary> {
  assertCan(actor, "finance.read");
  const rows = await all<BudgetRow>(`${BUDGET_SELECT} ORDER BY CASE b.stage WHEN 'cancelled' THEN 1 ELSE 0 END, b.category, b.name COLLATE NOCASE`);
  const items = rows.map(toBudget);
  const live = items.filter((i) => i.stage !== "cancelled");
  const byStage = Object.fromEntries(BUDGET_STAGES.map((s) => [s, 0])) as Record<BudgetStage, number>;
  for (const i of items) byStage[i.stage] += i.plannedCents;
  const sum = (f: (i: BudgetItem) => number) => live.reduce((a, i) => a + f(i), 0);
  const planned = sum((i) => i.plannedCents);
  const actual = sum((i) => i.actualCents);
  const paid = sum((i) => i.paidCents);
  return {
    items,
    plannedCents: planned,
    byStage,
    unverifiedCents: sum((i) => (i.verified ? 0 : i.plannedCents)),
    actualCents: actual,
    paidCents: paid,
    // Owed: recorded but unpaid expenses, plus the not-yet-recorded part of approved or bought lines.
    outstandingCents: sum((i) => i.actualCents - i.paidCents + (["approved", "purchased"].includes(i.stage) ? Math.max(0, i.plannedCents - i.actualCents) : 0)),
    remainingCents: planned - actual,
  };
}

export async function getBudgetItem(actor: AdminUser, id: number): Promise<BudgetItem | null> {
  assertCan(actor, "finance.read");
  const row = await first<BudgetRow>(`${BUDGET_SELECT} WHERE b.id = ?`, id);
  return row ? toBudget(row) : null;
}

export async function budgetChoices(): Promise<{ id: number; label: string }[]> {
  const rows = await all<{ id: number; name: string; planned_cents: number }>("SELECT id, name, planned_cents FROM budget_items WHERE stage != 'cancelled' ORDER BY name COLLATE NOCASE");
  return rows.map((r) => ({ id: r.id, label: `${r.name} (${money(r.planned_cents)})` }));
}

export async function expensesForBudgetItem(actor: AdminUser, id: number): Promise<Expense[]> {
  assertCan(actor, "finance.read");
  return (await all<ExpenseRow>(`${EXPENSE_SELECT} WHERE e.budget_item_id = ? ORDER BY e.txn_date DESC`, id)).map(toExpense);
}

export type BudgetInput = { name: string; category: string; vendorId: string; vendorName: string; planned: string; stage: string; priority: string; verified: boolean; source: string; notes: string };

export async function saveBudgetItem(request: Request, actor: AdminUser, id: number | null, input: BudgetInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "finance.write");
  const errors: FormErrors = {};
  const name = input.name.trim();
  if (name.length < 2 || name.length > 200) errors.name = "Name the budget line (up to 200 characters).";
  const category = oneOf(BUDGET_CATEGORIES, input.category);
  if (!category) errors.category = "Choose a category.";
  const planned = input.planned.trim() === "" ? 0 : parseMoney(input.planned);
  if (planned === null) errors.planned = "Enter the planned amount, like 2973.67 (or leave it blank).";
  const stage = oneOf(BUDGET_STAGES, input.stage);
  if (!stage) errors.stage = "Choose how firm this cost is.";
  const priority = oneOf(PRIORITIES, input.priority);
  if (!priority) errors.priority = "Choose a priority.";
  const { vendorId, vendorName } = await vendorFrom(input, errors);
  const source = input.source.trim().slice(0, 500);
  const notes = input.notes.trim();
  if (notes.length > 8000) errors.notes = "Notes can be up to 8,000 characters.";
  if (Object.keys(errors).length || !category || planned === null || !stage || !priority) return { ok: false, errors };
  const now = nowIso();
  const values = [name, category, vendorId, vendorName, planned, stage, priority, input.verified ? 1 : 0, source, notes];
  if (id === null) {
    const created = await run(
      `INSERT INTO budget_items (name, category, vendor_id, vendor_name, planned_cents, stage, priority, verified, source, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "budget_item", String(created.id), `Added the budget line "${name}", ${money(planned)} (${BUDGET_STAGE_LABELS[stage]}).`);
    return { ok: true, id: created.id };
  }
  const before = await getBudgetItem(actor, id);
  if (!before) return { ok: false, errors: { form: "This budget line no longer exists." } };
  await run(
    `UPDATE budget_items SET name = ?, category = ?, vendor_id = ?, vendor_name = ?, planned_cents = ?, stage = ?, priority = ?, verified = ?, source = ?, notes = ?, updated_at = ? WHERE id = ?`,
    ...values,
    now,
    id,
  );
  const changes: string[] = [];
  if (before.plannedCents !== planned) changes.push(`planned ${money(before.plannedCents)} → ${money(planned)}`);
  if (before.stage !== stage) changes.push(`${BUDGET_STAGE_LABELS[before.stage]} → ${BUDGET_STAGE_LABELS[stage]}`);
  if (before.verified !== input.verified) changes.push(input.verified ? "marked verified" : "marked NOT verified");
  await recordActivity(request, actor, "updated", "budget_item", String(id), `Updated the budget line "${name}"${changes.length ? ` (${changes.join(", ")})` : ""}.`);
  return { ok: true, id };
}

export async function deleteBudgetItem(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "finance.write");
  const b = await getBudgetItem(actor, id);
  if (!b) return false;
  await deleteAttachmentsOf("budget_item", id);
  await run("DELETE FROM budget_items WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "budget_item", String(id), `Deleted the budget line "${b.name}" (${money(b.plannedCents)}). Linked expenses were kept.`);
  return true;
}

// ── Capital contributions ────────────────────────────────────────────────────

export type Contribution = {
  id: number;
  date: string;
  contributor: string;
  amountCents: number;
  classification: ContributionClass;
  description: string;
  needsReview: boolean;
  notes: string;
  documents: number;
  updatedAt: string;
};

type ContributionRow = {
  id: number;
  contrib_date: string;
  contributor: string;
  amount_cents: number;
  classification: ContributionClass;
  description: string;
  needs_review: number;
  notes: string;
  documents: number;
  updated_at: string;
};

const CONTRIBUTION_SELECT = `SELECT c.*, (SELECT COUNT(*) FROM attachments a WHERE a.entity_type = 'contribution' AND a.entity_id = c.id) AS documents FROM contributions c`;
const toContribution = (r: ContributionRow): Contribution => ({
  id: r.id,
  date: r.contrib_date,
  contributor: r.contributor,
  amountCents: r.amount_cents,
  classification: r.classification,
  description: r.description,
  needsReview: r.needs_review === 1,
  notes: r.notes,
  documents: r.documents,
  updatedAt: r.updated_at,
});

export type ContributionFilter = { q: string; classification: string; review: string; page: number };

export async function listContributions(
  actor: AdminUser,
  filter: ContributionFilter,
): Promise<{ contributions: Contribution[]; total: number; pages: number; byClass: Record<ContributionClass, number>; totalCents: number; reviewCount: number }> {
  assertCan(actor, "finance.read");
  const where: string[] = [];
  const args: unknown[] = [];
  if (oneOf(CONTRIBUTION_CLASSES, filter.classification)) {
    where.push("c.classification = ?");
    args.push(filter.classification);
  }
  if (filter.review === "yes") where.push("c.needs_review = 1");
  if (filter.q) {
    where.push("(c.contributor LIKE ? ESCAPE '\\' OR c.description LIKE ? ESCAPE '\\' OR c.notes LIKE ? ESCAPE '\\')");
    const p = likePattern(filter.q);
    args.push(p, p, p);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (await first<{ n: number }>(`SELECT COUNT(*) n FROM contributions c ${w}`, ...args))?.n ?? 0;
  const rows = await all<ContributionRow>(`${CONTRIBUTION_SELECT} ${w} ORDER BY c.contrib_date DESC, c.id DESC LIMIT ? OFFSET ?`, ...args, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE);
  const classes = await all<{ classification: ContributionClass; s: number }>("SELECT classification, SUM(amount_cents) s FROM contributions GROUP BY classification");
  const byClass = Object.fromEntries(CONTRIBUTION_CLASSES.map((c) => [c, 0])) as Record<ContributionClass, number>;
  for (const c of classes) byClass[c.classification] = c.s;
  const review = await first<{ n: number }>("SELECT COUNT(*) n FROM contributions WHERE needs_review = 1");
  return { contributions: rows.map(toContribution), total, pages: pagesFor(total), byClass, totalCents: Object.values(byClass).reduce((a, b) => a + b, 0), reviewCount: review?.n ?? 0 };
}

export async function getContribution(actor: AdminUser, id: number): Promise<Contribution | null> {
  assertCan(actor, "finance.read");
  const row = await first<ContributionRow>(`${CONTRIBUTION_SELECT} WHERE c.id = ?`, id);
  return row ? toContribution(row) : null;
}

export type ContributionInput = { date: string; contributor: string; amount: string; classification: string; description: string; needsReview: boolean; notes: string };

export async function saveContribution(request: Request, actor: AdminUser, id: number | null, input: ContributionInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "finance.write");
  const errors: FormErrors = {};
  const date = parseDate(input.date);
  if (!date) errors.date = "Enter the date the money was put in.";
  const contributor = input.contributor.trim();
  if (contributor.length < 2 || contributor.length > 120) errors.contributor = "Who contributed it (up to 120 characters).";
  const amount = parseMoney(input.amount);
  if (!amount || amount <= 0) errors.amount = "Enter the amount, like 500.00.";
  const classification = oneOf(CONTRIBUTION_CLASSES, input.classification);
  if (!classification) errors.classification = "Choose a classification, or 'Not classified yet'.";
  const description = input.description.trim().slice(0, 500);
  const notes = input.notes.trim();
  if (notes.length > 8000) errors.notes = "Notes can be up to 8,000 characters.";
  if (Object.keys(errors).length || !date || !amount || !classification) return { ok: false, errors };
  const now = nowIso();
  const values = [date, contributor, amount, classification, description, input.needsReview ? 1 : 0, notes];
  if (id === null) {
    const created = await run(
      `INSERT INTO contributions (contrib_date, contributor, amount_cents, classification, description, needs_review, notes, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "contribution", String(created.id), `Recorded ${money(amount)} from ${contributor} (${CONTRIBUTION_CLASS_LABELS[classification]}).`);
    return { ok: true, id: created.id };
  }
  const before = await getContribution(actor, id);
  if (!before) return { ok: false, errors: { form: "This record no longer exists." } };
  await run(
    `UPDATE contributions SET contrib_date = ?, contributor = ?, amount_cents = ?, classification = ?, description = ?, needs_review = ?, notes = ?, updated_at = ? WHERE id = ?`,
    ...values,
    now,
    id,
  );
  const changes: string[] = [];
  if (before.amountCents !== amount) changes.push(`amount ${money(before.amountCents)} → ${money(amount)}`);
  if (before.classification !== classification) changes.push(`${CONTRIBUTION_CLASS_LABELS[before.classification]} → ${CONTRIBUTION_CLASS_LABELS[classification]}`);
  await recordActivity(request, actor, "updated", "contribution", String(id), `Updated the contribution from ${contributor}${changes.length ? ` (${changes.join(", ")})` : ""}.`);
  return { ok: true, id };
}

export async function deleteContribution(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "finance.write");
  const c = await getContribution(actor, id);
  if (!c) return false;
  await deleteAttachmentsOf("contribution", id);
  await run("DELETE FROM contributions WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "contribution", String(id), `Deleted the ${money(c.amountCents)} record from ${c.contributor}.`);
  return true;
}

// ── Reports ──────────────────────────────────────────────────────────────────

export type FinanceReport = {
  years: string[];
  year: string;
  months: { month: string; cents: number; count: number }[];
  yearTotals: { year: string; cents: number; count: number }[];
  byCategory: { category: ExpenseCategory; label: string; cents: number; count: number }[];
  byVendor: { vendor: string; cents: number; count: number }[];
  spentAllTimeCents: number;
  pendingCents: number;
  missingReceipts: number;
  reimbursableOpenCents: number;
  reimbursableOpenCount: number;
  budget: BudgetSummary;
  contributions: { totalCents: number; byClass: { classification: ContributionClass; label: string; cents: number }[]; reviewCount: number };
};

export async function financeReport(actor: AdminUser, yearInput: string): Promise<FinanceReport> {
  assertCan(actor, "finance.read");
  const yearsRows = await all<{ y: string }>("SELECT DISTINCT substr(txn_date, 1, 4) y FROM expenses ORDER BY y DESC");
  const thisYear = new Date().getFullYear().toString();
  const years = yearsRows.map((r) => r.y);
  if (!years.includes(thisYear)) years.unshift(thisYear);
  const year = /^\d{4}$/.test(yearInput) ? yearInput : thisYear;
  const monthRows = await all<{ m: string; cents: number; n: number }>(
    `SELECT substr(txn_date, 1, 7) m, SUM(amount_cents) cents, COUNT(*) n FROM expenses e WHERE ${COUNTS} AND substr(txn_date, 1, 4) = ? GROUP BY m`,
    year,
  );
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, "0")}`;
    const r = monthRows.find((x) => x.m === m);
    return { month: m, cents: r?.cents ?? 0, count: r?.n ?? 0 };
  });
  const yearTotals = (await all<{ y: string; cents: number; n: number }>(`SELECT substr(txn_date, 1, 4) y, SUM(amount_cents) cents, COUNT(*) n FROM expenses e WHERE ${COUNTS} GROUP BY y ORDER BY y DESC`)).map((r) => ({
    year: r.y,
    cents: r.cents,
    count: r.n,
  }));
  const byCategory = (await all<{ category: ExpenseCategory; cents: number; n: number }>(`SELECT category, SUM(amount_cents) cents, COUNT(*) n FROM expenses e WHERE ${COUNTS} GROUP BY category ORDER BY cents DESC`)).map(
    (r) => ({ category: r.category, label: EXPENSE_CATEGORY_LABELS[r.category] ?? r.category, cents: r.cents, count: r.n }),
  );
  const byVendor = (
    await all<{ vendor: string; cents: number; n: number }>(
      `SELECT COALESCE(v.name, NULLIF(e.vendor_name, ''), 'No vendor recorded') vendor, SUM(e.amount_cents) cents, COUNT(*) n
       FROM expenses e LEFT JOIN vendors v ON v.id = e.vendor_id WHERE ${COUNTS} GROUP BY vendor ORDER BY cents DESC LIMIT 25`,
    )
  ).map((r) => ({ vendor: r.vendor, cents: r.cents, count: r.n }));
  const totals = await first<{ spent: number | null; pending: number | null }>(
    "SELECT SUM(CASE WHEN status = 'paid' THEN amount_cents ELSE 0 END) spent, SUM(CASE WHEN status = 'pending' THEN amount_cents ELSE 0 END) pending FROM expenses",
  );
  const missing = await first<{ n: number }>(`SELECT COUNT(*) n FROM expenses e WHERE ${COUNTS} AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.entity_type = 'expense' AND a.entity_id = e.id)`);
  const reimb = await first<{ n: number; s: number | null }>("SELECT COUNT(*) n, SUM(amount_cents) s FROM expenses WHERE reimbursable = 1 AND reimbursed_on IS NULL AND status != 'void'");
  const budget = await budgetSummary(actor);
  const c = await listContributions(actor, { q: "", classification: "", review: "", page: 1 });
  return {
    years,
    year,
    months,
    yearTotals,
    byCategory,
    byVendor,
    spentAllTimeCents: totals?.spent ?? 0,
    pendingCents: totals?.pending ?? 0,
    missingReceipts: missing?.n ?? 0,
    reimbursableOpenCents: reimb?.s ?? 0,
    reimbursableOpenCount: reimb?.n ?? 0,
    budget,
    contributions: {
      totalCents: c.totalCents,
      byClass: CONTRIBUTION_CLASSES.map((k) => ({ classification: k, label: CONTRIBUTION_CLASS_LABELS[k], cents: c.byClass[k] })).filter((x) => x.cents > 0),
      reviewCount: c.reviewCount,
    },
  };
}

/** For the dashboard: real totals only. Null when the person cannot see finance. */
export async function financeSummary(actor: AdminUser): Promise<{ spentCents: number; pendingCents: number; contributedCents: number; plannedCents: number; unverifiedCents: number; actualCents: number; missingReceipts: number } | null> {
  if (!can(actor, "finance.read")) return null;
  const t = await first<{ spent: number | null; pending: number | null }>(
    "SELECT SUM(CASE WHEN status = 'paid' THEN amount_cents ELSE 0 END) spent, SUM(CASE WHEN status = 'pending' THEN amount_cents ELSE 0 END) pending FROM expenses",
  );
  const contributed = await first<{ s: number | null }>("SELECT SUM(amount_cents) s FROM contributions WHERE classification = 'capital_contribution'");
  const missing = await first<{ n: number }>(`SELECT COUNT(*) n FROM expenses e WHERE ${COUNTS} AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.entity_type = 'expense' AND a.entity_id = e.id)`);
  const b = await budgetSummary(actor);
  return {
    spentCents: t?.spent ?? 0,
    pendingCents: t?.pending ?? 0,
    contributedCents: contributed?.s ?? 0,
    plannedCents: b.plannedCents,
    unverifiedCents: b.unverifiedCents,
    actualCents: b.actualCents,
    missingReceipts: missing?.n ?? 0,
  };
}

// ── CSV exports ──────────────────────────────────────────────────────────────

/** One CSV cell. Cells that a spreadsheet would run as a formula are prefixed so they stay text. */
export function csvCell(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const csv = (rows: unknown[][]) => `${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
const dollars = (cents: number) => (cents / 100).toFixed(2);

export async function exportCsv(request: Request, actor: AdminUser, kind: "expenses" | "budget" | "contributions"): Promise<string> {
  assertCan(actor, "finance.read");
  await recordActivity(request, actor, "exported", "finance", null, `Downloaded the ${kind} CSV.`);
  if (kind === "expenses") {
    const rows = (await all<ExpenseRow>(`${EXPENSE_SELECT} ORDER BY e.txn_date, e.id`)).map(toExpense);
    return csv([
      ["Date", "Description", "Category", "Vendor", "Amount (USD)", "Payment method", "Reference", "Status", "Reimbursable", "Reimbursed on", "Budget line", "Asset", "Receipts attached", "Tax notes", "Notes"],
      ...rows.map((e) => [
        e.date,
        e.description,
        EXPENSE_CATEGORY_LABELS[e.category],
        e.vendorLabel,
        dollars(e.amountCents),
        PAYMENT_METHOD_LABELS[e.paymentMethod],
        e.reference,
        EXPENSE_STATUS_LABELS[e.status],
        e.reimbursable ? "Yes" : "No",
        e.reimbursedOn ?? "",
        e.budgetItemName ?? "",
        e.asset,
        e.receipts,
        e.taxNotes,
        e.notes,
      ]),
    ]);
  }
  if (kind === "budget") {
    const b = await budgetSummary(actor);
    return csv([
      ["Budget line", "Category", "Vendor", "Planned (USD)", "Stage", "Verified", "Priority", "Recorded actual (USD)", "Paid (USD)", "Remaining (USD)", "Variance (USD)", "Source", "Notes"],
      ...b.items.map((i) => [
        i.name,
        BUDGET_CATEGORY_LABELS[i.category],
        i.vendorLabel,
        dollars(i.plannedCents),
        BUDGET_STAGE_LABELS[i.stage],
        i.verified ? "Yes" : "No",
        i.priority,
        dollars(i.actualCents),
        dollars(i.paidCents),
        dollars(i.remainingCents),
        dollars(i.varianceCents),
        i.source,
        i.notes,
      ]),
      [],
      ["Total planned (excluding cancelled)", "", "", dollars(b.plannedCents)],
      ["Not yet verified", "", "", dollars(b.unverifiedCents)],
      ["Recorded actual", "", "", dollars(b.actualCents)],
      ["Paid", "", "", dollars(b.paidCents)],
    ]);
  }
  const rows = (await all<ContributionRow>(`${CONTRIBUTION_SELECT} ORDER BY c.contrib_date, c.id`)).map(toContribution);
  return csv([
    ["Date", "Contributor", "Amount (USD)", "Classification", "Needs accountant review", "Description", "Documents attached", "Notes"],
    ...rows.map((c) => [c.date, c.contributor, dollars(c.amountCents), CONTRIBUTION_CLASS_LABELS[c.classification], c.needsReview ? "Yes" : "No", c.description, c.documents, c.notes]),
  ]);
}
