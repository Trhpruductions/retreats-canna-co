// Operations: the asset register (with maintenance history and warranty
// reminders), the compliance & business-readiness tracker, and the private
// risk and incident register. Owners and admins ("operations.read/write").
//
// Compliance rule (from the owner's directive): an item is never "Verified"
// or "Complete" without documented evidence: an attached document, a named
// verification source, the date it was verified, and whether it rests on
// personal research or professional verification (shown differently).

import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import type { FormErrors } from "~/lib/admin/forms";
import { money, parseMoney } from "~/lib/admin/finance";
import { csvCell } from "~/lib/admin/finance.server";
import {
  ASSET_CATEGORIES,
  ASSET_CATEGORY_LABELS,
  ASSET_CONDITIONS,
  ASSET_CONDITION_LABELS,
  ASSET_STATUSES,
  ASSET_STATUS_LABELS,
  assetCode,
  COMPLIANCE_CATEGORIES,
  COMPLIANCE_CATEGORY_LABELS,
  COMPLIANCE_STATUSES,
  COMPLIANCE_STATUS_LABELS,
  EVIDENCE_TYPE_LABELS,
  EVIDENCE_TYPES,
  INCIDENT_STATUSES,
  INCIDENT_STATUS_LABELS,
  incidentCode,
  LIKELIHOODS,
  LIKELIHOOD_LABELS,
  RISK_CATEGORIES,
  RISK_CATEGORY_LABELS,
  RISK_STATUSES,
  RISK_STATUS_LABELS,
  riskCode,
  riskScore,
  SEVERITIES,
  SEVERITY_LABELS,
  type AssetCategory,
  type AssetCondition,
  type AssetStatus,
  type ComplianceCategory,
  type ComplianceStatus,
  type EvidenceType,
  type IncidentStatus,
  type Likelihood,
  type RiskCategory,
  type RiskStatus,
  type Severity,
} from "~/lib/admin/operations";
import { addDays, deleteAttachmentsOf, likePattern, PAGE_SIZE, pagesFor, parseDate, todayInCompanyZone } from "~/lib/admin/records.server";

const oneOf = <T extends string>(list: readonly T[], value: string): T | null => ((list as readonly string[]).includes(value) ? (value as T) : null);
const text = (value: string, max: number, field: string, errors: FormErrors, label = "This") => {
  const v = value.trim();
  if (v.length > max) errors[field] = `${label} can be up to ${max.toLocaleString()} characters.`;
  return v.slice(0, max);
};

async function userOrNull(value: string, field: string, errors: FormErrors): Promise<number | null> {
  if (!/^\d+$/.test(value)) return null;
  if (await first("SELECT id FROM users WHERE id = ? AND disabled = 0", Number(value))) return Number(value);
  errors[field] = "Choose someone from the list.";
  return null;
}

const csv = (rows: unknown[][]) => `﻿${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;

// ═════════════════════════════════════════════════════════════════════════════
// Assets
// ═════════════════════════════════════════════════════════════════════════════

export type Asset = {
  id: number;
  code: string;
  name: string;
  category: AssetCategory;
  status: AssetStatus;
  purchaseDate: string | null;
  vendorId: number | null;
  vendorLabel: string;
  costCents: number | null;
  expenseId: number | null;
  expenseLabel: string | null;
  warrantyUntil: string | null;
  warrantyEndingSoon: boolean;
  warrantyExpired: boolean;
  serial: string;
  location: string;
  condition: AssetCondition;
  assignedTo: number | null;
  assignedName: string | null;
  notes: string;
  nextMaintenance: string | null;
  files: number;
  updatedAt: string;
};

type AssetRow = {
  id: number;
  name: string;
  category: AssetCategory;
  status: AssetStatus;
  purchase_date: string | null;
  vendor_id: number | null;
  vendor_name: string;
  vendor_label: string | null;
  cost_cents: number | null;
  expense_id: number | null;
  expense_label: string | null;
  warranty_until: string | null;
  serial: string;
  location: string;
  condition: AssetCondition;
  assigned_to: number | null;
  assigned_name: string | null;
  notes: string;
  next_maintenance: string | null;
  files: number;
  updated_at: string;
};

const ASSET_SELECT = `SELECT a.*, v.name AS vendor_label, e.description AS expense_label, u.name AS assigned_name,
  (SELECT MIN(m.next_due) FROM asset_maintenance m WHERE m.asset_id = a.id AND m.next_due IS NOT NULL
     AND m.id = (SELECT m2.id FROM asset_maintenance m2 WHERE m2.asset_id = a.id ORDER BY m2.done_on DESC, m2.id DESC LIMIT 1)) AS next_maintenance,
  (SELECT COUNT(*) FROM attachments f WHERE f.entity_type = 'asset' AND f.entity_id = a.id) AS files
  FROM assets a LEFT JOIN vendors v ON v.id = a.vendor_id LEFT JOIN expenses e ON e.id = a.expense_id LEFT JOIN users u ON u.id = a.assigned_to`;

const toAsset = (r: AssetRow, today: string): Asset => ({
  id: r.id,
  code: assetCode(r.id),
  name: r.name,
  category: r.category,
  status: r.status,
  purchaseDate: r.purchase_date,
  vendorId: r.vendor_id,
  vendorLabel: r.vendor_label ?? r.vendor_name,
  costCents: r.cost_cents,
  expenseId: r.expense_id,
  expenseLabel: r.expense_label,
  warrantyUntil: r.warranty_until,
  warrantyEndingSoon: Boolean(r.warranty_until && r.warranty_until >= today && r.warranty_until <= addDays(today, 60)),
  warrantyExpired: Boolean(r.warranty_until && r.warranty_until < today),
  serial: r.serial,
  location: r.location,
  condition: r.condition,
  assignedTo: r.assigned_to,
  assignedName: r.assigned_name,
  notes: r.notes,
  nextMaintenance: r.next_maintenance,
  files: r.files,
  updatedAt: r.updated_at,
});

export type AssetFilter = { q: string; category: string; status: string; attention: string; page: number };

export async function listAssets(actor: AdminUser, filter: AssetFilter): Promise<{ assets: Asset[]; total: number; pages: number; valueCents: number }> {
  assertCan(actor, "operations.read");
  const today = todayInCompanyZone();
  const where: string[] = [];
  const args: unknown[] = [];
  if (oneOf(ASSET_CATEGORIES, filter.category)) {
    where.push("a.category = ?");
    args.push(filter.category);
  }
  if (oneOf(ASSET_STATUSES, filter.status)) {
    where.push("a.status = ?");
    args.push(filter.status);
  } else where.push("a.status != 'disposed'");
  if (filter.attention === "warranty") {
    where.push("a.warranty_until IS NOT NULL AND a.warranty_until <= ?");
    args.push(addDays(today, 60));
  }
  if (filter.attention === "maintenance") {
    where.push("EXISTS (SELECT 1 FROM asset_maintenance m WHERE m.asset_id = a.id AND m.next_due IS NOT NULL AND m.next_due <= ?)");
    args.push(addDays(today, 14));
  }
  if (filter.q) {
    where.push("(a.name LIKE ? ESCAPE '\\' OR a.serial LIKE ? ESCAPE '\\' OR a.location LIKE ? ESCAPE '\\' OR a.notes LIKE ? ESCAPE '\\')");
    const p = likePattern(filter.q);
    args.push(p, p, p, p);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const totals = await first<{ n: number; v: number | null }>(`SELECT COUNT(*) n, SUM(a.cost_cents) v FROM assets a ${w}`, ...args);
  const rows = await all<AssetRow>(`${ASSET_SELECT} ${w} ORDER BY a.name COLLATE NOCASE LIMIT ? OFFSET ?`, ...args, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE);
  return { assets: rows.map((r) => toAsset(r, today)), total: totals?.n ?? 0, pages: pagesFor(totals?.n ?? 0), valueCents: totals?.v ?? 0 };
}

export async function getAsset(actor: AdminUser, id: number): Promise<Asset | null> {
  assertCan(actor, "operations.read");
  const row = await first<AssetRow>(`${ASSET_SELECT} WHERE a.id = ?`, id);
  return row ? toAsset(row, todayInCompanyZone()) : null;
}

export type AssetInput = {
  name: string;
  category: string;
  status: string;
  purchaseDate: string;
  vendorId: string;
  vendorName: string;
  cost: string;
  expenseId: string;
  warrantyUntil: string;
  serial: string;
  location: string;
  condition: string;
  assignedTo: string;
  notes: string;
};

export async function saveAsset(request: Request, actor: AdminUser, id: number | null, input: AssetInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const name = input.name.trim();
  if (name.length < 2 || name.length > 160) errors.name = "Name the asset (up to 160 characters).";
  const category = oneOf(ASSET_CATEGORIES, input.category);
  if (!category) errors.category = "Choose a category.";
  const status = oneOf(ASSET_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const condition = oneOf(ASSET_CONDITIONS, input.condition);
  if (!condition) errors.condition = "Choose a condition.";
  const purchaseDate = parseDate(input.purchaseDate);
  if (purchaseDate === undefined) errors.purchaseDate = "Use a real date.";
  const warrantyUntil = parseDate(input.warrantyUntil);
  if (warrantyUntil === undefined) errors.warrantyUntil = "Use a real date.";
  const cost = input.cost.trim() === "" ? null : parseMoney(input.cost);
  if (input.cost.trim() !== "" && cost === null) errors.cost = "Enter the cost, like 499.00 (or leave it blank).";
  let vendorId: number | null = null;
  if (/^\d+$/.test(input.vendorId)) {
    if (await first("SELECT id FROM vendors WHERE id = ?", Number(input.vendorId))) vendorId = Number(input.vendorId);
    else errors.vendorId = "Choose a vendor from the list.";
  }
  let expenseId: number | null = null;
  if (/^\d+$/.test(input.expenseId)) {
    if (await first("SELECT id FROM expenses WHERE id = ?", Number(input.expenseId))) expenseId = Number(input.expenseId);
    else errors.expenseId = "Choose an expense from the list.";
  }
  const assignedTo = await userOrNull(input.assignedTo, "assignedTo", errors);
  const vendorName = text(input.vendorName, 160, "vendorName", errors);
  const serial = text(input.serial, 120, "serial", errors);
  const location = text(input.location, 160, "location", errors);
  const notes = text(input.notes, 8000, "notes", errors, "Notes");
  if (Object.keys(errors).length || !category || !status || !condition) return { ok: false, errors };
  const now = nowIso();
  const values = [name, category, status, purchaseDate ?? null, vendorId, vendorName, cost, expenseId, warrantyUntil ?? null, serial, location, condition, assignedTo, notes];
  if (id === null) {
    const made = await run(
      `INSERT INTO assets (name, category, status, purchase_date, vendor_id, vendor_name, cost_cents, expense_id, warranty_until, serial, location, condition, assigned_to, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "asset", String(made.id), `Added the asset ${assetCode(made.id)} ${name} (${ASSET_STATUS_LABELS[status]}).`);
    return { ok: true, id: made.id };
  }
  const before = await getAsset(actor, id);
  if (!before) return { ok: false, errors: { form: "This asset no longer exists." } };
  await run(
    `UPDATE assets SET name = ?, category = ?, status = ?, purchase_date = ?, vendor_id = ?, vendor_name = ?, cost_cents = ?, expense_id = ?, warranty_until = ?, serial = ?, location = ?, condition = ?, assigned_to = ?, notes = ?, updated_at = ? WHERE id = ?`,
    ...values,
    now,
    id,
  );
  const changes: string[] = [];
  if (before.status !== status) changes.push(`status ${ASSET_STATUS_LABELS[before.status]} → ${ASSET_STATUS_LABELS[status]}`);
  if (before.condition !== condition) changes.push(`condition ${ASSET_CONDITION_LABELS[before.condition]} → ${ASSET_CONDITION_LABELS[condition]}`);
  if (before.location !== location) changes.push(`moved to ${location || "no location"}`);
  if (before.assignedTo !== assignedTo) changes.push("reassigned");
  await recordActivity(request, actor, "updated", "asset", String(id), `Updated the asset ${assetCode(id)} ${name}${changes.length ? ` (${changes.join(", ")})` : ""}.`);
  return { ok: true, id };
}

export async function deleteAsset(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const a = await getAsset(actor, id);
  if (!a) return false;
  await deleteAttachmentsOf("asset", id);
  await run("DELETE FROM assets WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "asset", String(id), `Deleted the asset ${a.code} ${a.name}.`);
  return true;
}

export type Maintenance = { id: number; doneOn: string; description: string; costCents: number | null; nextDue: string | null; userName: string };

export async function listMaintenance(actor: AdminUser, assetId: number): Promise<Maintenance[]> {
  assertCan(actor, "operations.read");
  const rows = await all<{ id: number; done_on: string; description: string; cost_cents: number | null; next_due: string | null; user_name: string }>(
    "SELECT id, done_on, description, cost_cents, next_due, user_name FROM asset_maintenance WHERE asset_id = ? ORDER BY done_on DESC, id DESC",
    assetId,
  );
  return rows.map((r) => ({ id: r.id, doneOn: r.done_on, description: r.description, costCents: r.cost_cents, nextDue: r.next_due, userName: r.user_name }));
}

export async function addMaintenance(
  request: Request,
  actor: AdminUser,
  assetId: number,
  input: { doneOn: string; description: string; cost: string; nextDue: string },
): Promise<{ ok: true } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "operations.write");
  const asset = await getAsset(actor, assetId);
  if (!asset) return { ok: false, errors: { form: "This asset no longer exists." } };
  const errors: FormErrors = {};
  const doneOn = parseDate(input.doneOn);
  if (!doneOn) errors.doneOn = "Enter the date the work was done.";
  const description = input.description.trim();
  if (description.length < 2 || description.length > 1000) errors.maintDescription = "Describe the maintenance (up to 1,000 characters).";
  const cost = input.cost.trim() === "" ? null : parseMoney(input.cost);
  if (input.cost.trim() !== "" && cost === null) errors.maintCost = "Enter the cost, like 45.00 (or leave it blank).";
  const nextDue = parseDate(input.nextDue);
  if (nextDue === undefined) errors.nextDue = "Use a real date.";
  if (Object.keys(errors).length || !doneOn) return { ok: false, errors };
  await run(
    "INSERT INTO asset_maintenance (asset_id, done_on, description, cost_cents, next_due, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    assetId,
    doneOn,
    description,
    cost,
    nextDue ?? null,
    actor.name,
    nowIso(),
  );
  await recordActivity(request, actor, "maintenance", "asset", String(assetId), `Logged maintenance on ${asset.code} ${asset.name}: ${description.slice(0, 120)}${cost ? ` (${money(cost)})` : ""}.`);
  return { ok: true };
}

export async function teamChoices(): Promise<{ id: number; label: string }[]> {
  return all<{ id: number; label: string }>("SELECT id, name AS label FROM users WHERE disabled = 0 ORDER BY name COLLATE NOCASE");
}

export async function expenseChoices(): Promise<{ id: number; label: string }[]> {
  const rows = await all<{ id: number; description: string; amount_cents: number; txn_date: string }>(
    "SELECT id, description, amount_cents, txn_date FROM expenses WHERE status != 'void' ORDER BY txn_date DESC LIMIT 300",
  );
  return rows.map((r) => ({ id: r.id, label: `${r.txn_date} · ${r.description} (${money(r.amount_cents)})` }));
}

// ═════════════════════════════════════════════════════════════════════════════
// Compliance & readiness
// ═════════════════════════════════════════════════════════════════════════════

export type ComplianceItem = {
  id: number;
  requirement: string;
  category: ComplianceCategory;
  responsibleId: number | null;
  responsibleName: string | null;
  status: ComplianceStatus;
  deadline: string | null;
  reviewDate: string | null;
  evidenceType: EvidenceType;
  verificationSource: string;
  reviewer: string;
  lastVerified: string | null;
  notes: string;
  evidenceFiles: number;
  overdue: boolean;
  reviewDue: boolean;
  updatedAt: string;
};

type ComplianceRow = {
  id: number;
  requirement: string;
  category: ComplianceCategory;
  responsible_id: number | null;
  responsible_name: string | null;
  status: ComplianceStatus;
  deadline: string | null;
  review_date: string | null;
  evidence_type: EvidenceType;
  verification_source: string;
  reviewer: string;
  last_verified: string | null;
  notes: string;
  evidence_files: number;
  updated_at: string;
};

const COMPLIANCE_SELECT = `SELECT c.*, u.name AS responsible_name,
  (SELECT COUNT(*) FROM attachments f WHERE f.entity_type = 'compliance' AND f.entity_id = c.id) AS evidence_files
  FROM compliance_items c LEFT JOIN users u ON u.id = c.responsible_id`;

const DONE: readonly ComplianceStatus[] = ["verified", "complete", "not_applicable"];

const toCompliance = (r: ComplianceRow, today: string): ComplianceItem => ({
  id: r.id,
  requirement: r.requirement,
  category: r.category,
  responsibleId: r.responsible_id,
  responsibleName: r.responsible_name,
  status: r.status,
  deadline: r.deadline,
  reviewDate: r.review_date,
  evidenceType: r.evidence_type,
  verificationSource: r.verification_source,
  reviewer: r.reviewer,
  lastVerified: r.last_verified,
  notes: r.notes,
  evidenceFiles: r.evidence_files,
  overdue: Boolean(r.deadline && r.deadline < today && !DONE.includes(r.status)),
  reviewDue: Boolean(r.review_date && r.review_date <= today),
  updatedAt: r.updated_at,
});

export type ComplianceFilter = { q: string; category: string; status: string; attention: string; page: number };

export async function listCompliance(
  actor: AdminUser,
  filter: ComplianceFilter,
): Promise<{ items: ComplianceItem[]; total: number; pages: number; byStatus: Record<ComplianceStatus, number> }> {
  assertCan(actor, "operations.read");
  const today = todayInCompanyZone();
  const where: string[] = [];
  const args: unknown[] = [];
  if (oneOf(COMPLIANCE_CATEGORIES, filter.category)) {
    where.push("c.category = ?");
    args.push(filter.category);
  }
  if (oneOf(COMPLIANCE_STATUSES, filter.status)) {
    where.push("c.status = ?");
    args.push(filter.status);
  }
  if (filter.attention === "overdue") {
    where.push("c.deadline IS NOT NULL AND c.deadline < ? AND c.status NOT IN ('verified','complete','not_applicable')");
    args.push(today);
  }
  if (filter.attention === "review") {
    where.push("c.review_date IS NOT NULL AND c.review_date <= ?");
    args.push(today);
  }
  if (filter.q) {
    where.push("(c.requirement LIKE ? ESCAPE '\\' OR c.notes LIKE ? ESCAPE '\\' OR c.verification_source LIKE ? ESCAPE '\\')");
    const p = likePattern(filter.q);
    args.push(p, p, p);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (await first<{ n: number }>(`SELECT COUNT(*) n FROM compliance_items c ${w}`, ...args))?.n ?? 0;
  const rows = await all<ComplianceRow>(
    `${COMPLIANCE_SELECT} ${w} ORDER BY CASE WHEN c.status IN ('verified','complete','not_applicable') THEN 1 ELSE 0 END, COALESCE(c.deadline, '9999') , c.requirement COLLATE NOCASE LIMIT ? OFFSET ?`,
    ...args,
    PAGE_SIZE,
    (filter.page - 1) * PAGE_SIZE,
  );
  const counts = await all<{ status: ComplianceStatus; n: number }>("SELECT status, COUNT(*) n FROM compliance_items GROUP BY status");
  const byStatus = Object.fromEntries(COMPLIANCE_STATUSES.map((s) => [s, 0])) as Record<ComplianceStatus, number>;
  for (const c of counts) byStatus[c.status] = c.n;
  return { items: rows.map((r) => toCompliance(r, today)), total, pages: pagesFor(total), byStatus };
}

export async function getCompliance(actor: AdminUser, id: number): Promise<ComplianceItem | null> {
  assertCan(actor, "operations.read");
  const row = await first<ComplianceRow>(`${COMPLIANCE_SELECT} WHERE c.id = ?`, id);
  return row ? toCompliance(row, todayInCompanyZone()) : null;
}

export type ComplianceInput = {
  requirement: string;
  category: string;
  responsibleId: string;
  status: string;
  deadline: string;
  reviewDate: string;
  evidenceType: string;
  verificationSource: string;
  reviewer: string;
  lastVerified: string;
  notes: string;
};

/** Why an item may not be marked verified/complete yet, or null if it may. */
export function evidenceProblem(input: { status: ComplianceStatus; evidenceType: EvidenceType; verificationSource: string; lastVerified: string | null; evidenceFiles: number }): string | null {
  if (input.status !== "verified" && input.status !== "complete") return null;
  const missing: string[] = [];
  if (input.evidenceFiles < 1) missing.push("attach the supporting document");
  if (input.evidenceType === "none") missing.push("say whether it rests on personal research or professional verification");
  if (!input.verificationSource.trim()) missing.push("name the verification source");
  if (!input.lastVerified) missing.push("enter the date it was verified");
  return missing.length ? `To mark this ${COMPLIANCE_STATUS_LABELS[input.status].toLowerCase()}, first ${missing.join(", ")}.` : null;
}

export async function saveCompliance(request: Request, actor: AdminUser, id: number | null, input: ComplianceInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const requirement = input.requirement.trim();
  if (requirement.length < 3 || requirement.length > 300) errors.requirement = "Describe the requirement (up to 300 characters).";
  const category = oneOf(COMPLIANCE_CATEGORIES, input.category);
  if (!category) errors.category = "Choose a category.";
  const status = oneOf(COMPLIANCE_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const evidenceType = oneOf(EVIDENCE_TYPES, input.evidenceType);
  if (!evidenceType) errors.evidenceType = "Choose what the evidence is.";
  const deadline = parseDate(input.deadline);
  if (deadline === undefined) errors.deadline = "Use a real date.";
  const reviewDate = parseDate(input.reviewDate);
  if (reviewDate === undefined) errors.reviewDate = "Use a real date.";
  const lastVerified = parseDate(input.lastVerified);
  if (lastVerified === undefined) errors.lastVerified = "Use a real date.";
  if (lastVerified && lastVerified > todayInCompanyZone()) errors.lastVerified = "The verification date cannot be in the future.";
  const responsibleId = await userOrNull(input.responsibleId, "responsibleId", errors);
  const verificationSource = text(input.verificationSource, 500, "verificationSource", errors);
  const reviewer = text(input.reviewer, 160, "reviewer", errors);
  const notes = text(input.notes, 8000, "notes", errors, "Notes");
  if (status && evidenceType) {
    // A new item has no attachments yet, so it can never start out verified.
    const files = id === null ? 0 : ((await first<{ n: number }>("SELECT COUNT(*) n FROM attachments WHERE entity_type = 'compliance' AND entity_id = ?", id))?.n ?? 0);
    const problem = evidenceProblem({ status, evidenceType, verificationSource, lastVerified: lastVerified ?? null, evidenceFiles: files });
    if (problem) errors.status = problem;
  }
  if (Object.keys(errors).length || !category || !status || !evidenceType) return { ok: false, errors };
  const now = nowIso();
  const values = [requirement, category, responsibleId, status, deadline ?? null, reviewDate ?? null, evidenceType, verificationSource, reviewer, lastVerified ?? null, notes];
  if (id === null) {
    const made = await run(
      `INSERT INTO compliance_items (requirement, category, responsible_id, status, deadline, review_date, evidence_type, verification_source, reviewer, last_verified, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "compliance", String(made.id), `Added the compliance item "${requirement}" (${COMPLIANCE_STATUS_LABELS[status]}).`);
    return { ok: true, id: made.id };
  }
  const before = await getCompliance(actor, id);
  if (!before) return { ok: false, errors: { form: "This item no longer exists." } };
  await run(
    `UPDATE compliance_items SET requirement = ?, category = ?, responsible_id = ?, status = ?, deadline = ?, review_date = ?, evidence_type = ?, verification_source = ?, reviewer = ?, last_verified = ?, notes = ?, updated_at = ? WHERE id = ?`,
    ...values,
    now,
    id,
  );
  const changed = before.status !== status ? ` (${COMPLIANCE_STATUS_LABELS[before.status]} → ${COMPLIANCE_STATUS_LABELS[status]}${status === "verified" || status === "complete" ? `, evidence: ${EVIDENCE_TYPE_LABELS[evidenceType]}` : ""})` : "";
  await recordActivity(request, actor, "updated", "compliance", String(id), `Updated the compliance item "${requirement}"${changed}.`);
  return { ok: true, id };
}

/**
 * If the evidence that backed a "verified" item is removed, the item goes back
 * to "Awaiting documentation" so it never claims evidence it no longer has.
 */
export async function recheckComplianceEvidence(request: Request, actor: AdminUser, id: number): Promise<void> {
  const item = await getCompliance(actor, id);
  if (!item) return;
  const problem = evidenceProblem({ ...item, lastVerified: item.lastVerified });
  if (problem && (item.status === "verified" || item.status === "complete")) {
    await run("UPDATE compliance_items SET status = 'awaiting_docs', updated_at = ? WHERE id = ?", nowIso(), id);
    await recordActivity(request, actor, "updated", "compliance", String(id), `"${item.requirement}" went back to Awaiting documentation: its evidence was removed.`);
  }
}

export async function deleteCompliance(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const c = await getCompliance(actor, id);
  if (!c) return false;
  await deleteAttachmentsOf("compliance", id);
  await run("DELETE FROM compliance_items WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "compliance", String(id), `Deleted the compliance item "${c.requirement}".`);
  return true;
}

// ═════════════════════════════════════════════════════════════════════════════
// Risks
// ═════════════════════════════════════════════════════════════════════════════

export type Risk = {
  id: number;
  code: string;
  title: string;
  category: RiskCategory;
  description: string;
  severity: Severity;
  likelihood: Likelihood;
  score: number;
  status: RiskStatus;
  mitigation: string;
  ownerId: number | null;
  ownerName: string | null;
  identifiedOn: string;
  reviewDate: string | null;
  reviewDue: boolean;
  notes: string;
  incidents: number;
  files: number;
  updatedAt: string;
};

type RiskRow = {
  id: number;
  title: string;
  category: RiskCategory;
  description: string;
  severity: Severity;
  likelihood: Likelihood;
  status: RiskStatus;
  mitigation: string;
  owner_id: number | null;
  owner_name: string | null;
  identified_on: string;
  review_date: string | null;
  notes: string;
  incidents: number;
  files: number;
  updated_at: string;
};

const RISK_SELECT = `SELECT r.*, u.name AS owner_name,
  (SELECT COUNT(*) FROM incidents i WHERE i.risk_id = r.id) AS incidents,
  (SELECT COUNT(*) FROM attachments f WHERE f.entity_type = 'risk' AND f.entity_id = r.id) AS files
  FROM risks r LEFT JOIN users u ON u.id = r.owner_id`;

const toRisk = (r: RiskRow, today: string): Risk => ({
  id: r.id,
  code: riskCode(r.id),
  title: r.title,
  category: r.category,
  description: r.description,
  severity: r.severity,
  likelihood: r.likelihood,
  score: riskScore(r.severity, r.likelihood),
  status: r.status,
  mitigation: r.mitigation,
  ownerId: r.owner_id,
  ownerName: r.owner_name,
  identifiedOn: r.identified_on,
  reviewDate: r.review_date,
  reviewDue: Boolean(r.review_date && r.review_date <= today && r.status !== "closed"),
  notes: r.notes,
  incidents: r.incidents,
  files: r.files,
  updatedAt: r.updated_at,
});

export async function listRisks(actor: AdminUser, filter: { q: string; category: string; status: string }): Promise<Risk[]> {
  assertCan(actor, "operations.read");
  const today = todayInCompanyZone();
  const where: string[] = [];
  const args: unknown[] = [];
  if (oneOf(RISK_CATEGORIES, filter.category)) {
    where.push("r.category = ?");
    args.push(filter.category);
  }
  if (oneOf(RISK_STATUSES, filter.status)) {
    where.push("r.status = ?");
    args.push(filter.status);
  } else where.push("r.status != 'closed'");
  if (filter.q) {
    where.push("(r.title LIKE ? ESCAPE '\\' OR r.description LIKE ? ESCAPE '\\' OR r.mitigation LIKE ? ESCAPE '\\')");
    const p = likePattern(filter.q);
    args.push(p, p, p);
  }
  const rows = await all<RiskRow>(`${RISK_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} LIMIT 500`, ...args);
  return rows.map((r) => toRisk(r, today)).sort((a, b) => b.score - a.score || a.id - b.id);
}

export async function getRisk(actor: AdminUser, id: number): Promise<Risk | null> {
  assertCan(actor, "operations.read");
  const row = await first<RiskRow>(`${RISK_SELECT} WHERE r.id = ?`, id);
  return row ? toRisk(row, todayInCompanyZone()) : null;
}

export type RiskInput = { title: string; category: string; description: string; severity: string; likelihood: string; status: string; mitigation: string; ownerId: string; identifiedOn: string; reviewDate: string; notes: string };

export async function saveRisk(request: Request, actor: AdminUser, id: number | null, input: RiskInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const title = input.title.trim();
  if (title.length < 3 || title.length > 200) errors.title = "Give the risk a short title (up to 200 characters).";
  const category = oneOf(RISK_CATEGORIES, input.category);
  if (!category) errors.category = "Choose a category.";
  const severity = oneOf(SEVERITIES, input.severity);
  if (!severity) errors.severity = "Choose a severity.";
  const likelihood = oneOf(LIKELIHOODS, input.likelihood);
  if (!likelihood) errors.likelihood = "Choose a likelihood.";
  const status = oneOf(RISK_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const identifiedOn = parseDate(input.identifiedOn);
  if (!identifiedOn) errors.identifiedOn = "Enter the date it was identified.";
  const reviewDate = parseDate(input.reviewDate);
  if (reviewDate === undefined) errors.reviewDate = "Use a real date.";
  const ownerId = await userOrNull(input.ownerId, "ownerId", errors);
  const description = text(input.description, 8000, "description", errors, "The description");
  const mitigation = text(input.mitigation, 8000, "mitigation", errors, "Mitigation");
  const notes = text(input.notes, 8000, "notes", errors, "Notes");
  if (Object.keys(errors).length || !category || !severity || !likelihood || !status || !identifiedOn) return { ok: false, errors };
  const now = nowIso();
  const values = [title, category, description, severity, likelihood, status, mitigation, ownerId, identifiedOn, reviewDate ?? null, notes];
  if (id === null) {
    const made = await run(
      `INSERT INTO risks (title, category, description, severity, likelihood, status, mitigation, owner_id, identified_on, review_date, notes, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "risk", String(made.id), `Added risk ${riskCode(made.id)} "${title}" (${SEVERITY_LABELS[severity]}, ${LIKELIHOOD_LABELS[likelihood]}).`);
    return { ok: true, id: made.id };
  }
  const before = await getRisk(actor, id);
  if (!before) return { ok: false, errors: { form: "This risk no longer exists." } };
  await run(
    `UPDATE risks SET title = ?, category = ?, description = ?, severity = ?, likelihood = ?, status = ?, mitigation = ?, owner_id = ?, identified_on = ?, review_date = ?, notes = ?, updated_at = ? WHERE id = ?`,
    ...values,
    now,
    id,
  );
  const changes: string[] = [];
  if (before.status !== status) changes.push(`${RISK_STATUS_LABELS[before.status]} → ${RISK_STATUS_LABELS[status]}`);
  if (before.severity !== severity || before.likelihood !== likelihood) changes.push(`now ${SEVERITY_LABELS[severity]} / ${LIKELIHOOD_LABELS[likelihood]}`);
  await recordActivity(request, actor, "updated", "risk", String(id), `Updated risk ${riskCode(id)} "${title}"${changes.length ? ` (${changes.join(", ")})` : ""}.`);
  return { ok: true, id };
}

export async function deleteRisk(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const r = await getRisk(actor, id);
  if (!r) return false;
  await deleteAttachmentsOf("risk", id);
  await run("DELETE FROM risks WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "risk", String(id), `Deleted risk ${r.code} "${r.title}". Linked incidents were kept.`);
  return true;
}

export async function riskChoices(): Promise<{ id: number; label: string }[]> {
  const rows = await all<{ id: number; title: string }>("SELECT id, title FROM risks ORDER BY id");
  return rows.map((r) => ({ id: r.id, label: `${riskCode(r.id)} ${r.title}` }));
}

// ═════════════════════════════════════════════════════════════════════════════
// Incidents
// ═════════════════════════════════════════════════════════════════════════════

export type Incident = {
  id: number;
  code: string;
  occurredOn: string;
  title: string;
  severity: Severity;
  description: string;
  impact: string;
  immediateResponse: string;
  correctiveActions: string;
  followUp: string;
  followUpDate: string | null;
  followUpDue: boolean;
  status: IncidentStatus;
  riskId: number | null;
  riskLabel: string | null;
  files: number;
  updatedAt: string;
};

type IncidentRow = {
  id: number;
  occurred_on: string;
  title: string;
  severity: Severity;
  description: string;
  impact: string;
  immediate_response: string;
  corrective_actions: string;
  follow_up: string;
  follow_up_date: string | null;
  status: IncidentStatus;
  risk_id: number | null;
  risk_title: string | null;
  files: number;
  updated_at: string;
};

const INCIDENT_SELECT = `SELECT i.*, r.title AS risk_title,
  (SELECT COUNT(*) FROM attachments f WHERE f.entity_type = 'incident' AND f.entity_id = i.id) AS files
  FROM incidents i LEFT JOIN risks r ON r.id = i.risk_id`;

const toIncident = (r: IncidentRow, today: string): Incident => ({
  id: r.id,
  code: incidentCode(r.id),
  occurredOn: r.occurred_on,
  title: r.title,
  severity: r.severity,
  description: r.description,
  impact: r.impact,
  immediateResponse: r.immediate_response,
  correctiveActions: r.corrective_actions,
  followUp: r.follow_up,
  followUpDate: r.follow_up_date,
  followUpDue: Boolean(r.follow_up_date && r.follow_up_date <= today && (r.status === "open" || r.status === "investigating")),
  status: r.status,
  riskId: r.risk_id,
  riskLabel: r.risk_id ? `${riskCode(r.risk_id)} ${r.risk_title ?? ""}` : null,
  files: r.files,
  updatedAt: r.updated_at,
});

export async function listIncidents(actor: AdminUser, filter: { status: string }): Promise<Incident[]> {
  assertCan(actor, "operations.read");
  const today = todayInCompanyZone();
  const status = oneOf(INCIDENT_STATUSES, filter.status);
  const rows = await all<IncidentRow>(`${INCIDENT_SELECT} ${status ? "WHERE i.status = ?" : ""} ORDER BY i.occurred_on DESC, i.id DESC LIMIT 500`, ...(status ? [status] : []));
  return rows.map((r) => toIncident(r, today));
}

export async function getIncident(actor: AdminUser, id: number): Promise<Incident | null> {
  assertCan(actor, "operations.read");
  const row = await first<IncidentRow>(`${INCIDENT_SELECT} WHERE i.id = ?`, id);
  return row ? toIncident(row, todayInCompanyZone()) : null;
}

export type IncidentInput = {
  occurredOn: string;
  title: string;
  severity: string;
  description: string;
  impact: string;
  immediateResponse: string;
  correctiveActions: string;
  followUp: string;
  followUpDate: string;
  status: string;
  riskId: string;
};

export async function saveIncident(request: Request, actor: AdminUser, id: number | null, input: IncidentInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const occurredOn = parseDate(input.occurredOn);
  if (!occurredOn) errors.occurredOn = "Enter the date it happened.";
  const title = input.title.trim();
  if (title.length < 3 || title.length > 200) errors.title = "Give the incident a short title (up to 200 characters).";
  const severity = oneOf(SEVERITIES, input.severity);
  if (!severity) errors.severity = "Choose a severity.";
  const status = oneOf(INCIDENT_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const followUpDate = parseDate(input.followUpDate);
  if (followUpDate === undefined) errors.followUpDate = "Use a real date.";
  let riskId: number | null = null;
  if (/^\d+$/.test(input.riskId)) {
    if (await first("SELECT id FROM risks WHERE id = ?", Number(input.riskId))) riskId = Number(input.riskId);
    else errors.riskId = "Choose a risk from the list.";
  }
  const description = text(input.description, 8000, "description", errors, "The description");
  if (description.length < 3) errors.description = "Describe what happened.";
  const impact = text(input.impact, 8000, "impact", errors, "Impact");
  const immediateResponse = text(input.immediateResponse, 8000, "immediateResponse", errors, "The response");
  const correctiveActions = text(input.correctiveActions, 8000, "correctiveActions", errors, "Corrective actions");
  const followUp = text(input.followUp, 8000, "followUp", errors, "Follow-up");
  if ((status === "resolved" || status === "closed") && !correctiveActions) errors.correctiveActions = "Record the corrective actions before resolving or closing the incident.";
  if (Object.keys(errors).length || !occurredOn || !severity || !status) return { ok: false, errors };
  const now = nowIso();
  const values = [occurredOn, title, severity, description, impact, immediateResponse, correctiveActions, followUp, followUpDate ?? null, status, riskId];
  if (id === null) {
    const made = await run(
      `INSERT INTO incidents (occurred_on, title, severity, description, impact, immediate_response, corrective_actions, follow_up, follow_up_date, status, risk_id, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "incident", String(made.id), `Recorded incident ${incidentCode(made.id)} "${title}" (${SEVERITY_LABELS[severity]}).`);
    return { ok: true, id: made.id };
  }
  const before = await getIncident(actor, id);
  if (!before) return { ok: false, errors: { form: "This incident no longer exists." } };
  await run(
    `UPDATE incidents SET occurred_on = ?, title = ?, severity = ?, description = ?, impact = ?, immediate_response = ?, corrective_actions = ?, follow_up = ?, follow_up_date = ?, status = ?, risk_id = ?, updated_at = ? WHERE id = ?`,
    ...values,
    now,
    id,
  );
  await recordActivity(
    request,
    actor,
    "updated",
    "incident",
    String(id),
    `Updated incident ${incidentCode(id)} "${title}"${before.status !== status ? ` (${INCIDENT_STATUS_LABELS[before.status]} → ${INCIDENT_STATUS_LABELS[status]})` : ""}.`,
  );
  return { ok: true, id };
}

export async function deleteIncident(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const i = await getIncident(actor, id);
  if (!i) return false;
  await deleteAttachmentsOf("incident", id);
  await run("DELETE FROM incidents WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "incident", String(id), `Deleted incident ${i.code} "${i.title}".`);
  return true;
}

// ═════════════════════════════════════════════════════════════════════════════
// Summary and exports
// ═════════════════════════════════════════════════════════════════════════════

export type OperationsSummary = {
  assets: number;
  warrantiesEnding: number;
  maintenanceDue: number;
  compliance: { total: number; done: number; overdue: number; reviewDue: number; awaitingProfessional: number };
  risks: { open: number; high: number; reviewDue: number };
  incidents: { open: number };
};

export async function operationsSummary(actor: AdminUser): Promise<OperationsSummary | null> {
  if (!can(actor, "operations.read")) return null;
  const today = todayInCompanyZone();
  const q = async (sql: string, ...args: unknown[]) => (await first<{ n: number }>(sql, ...args))?.n ?? 0;
  return {
    assets: await q("SELECT COUNT(*) n FROM assets WHERE status NOT IN ('retired','disposed')"),
    warrantiesEnding: await q("SELECT COUNT(*) n FROM assets WHERE warranty_until IS NOT NULL AND warranty_until BETWEEN ? AND ? AND status NOT IN ('retired','disposed')", today, addDays(today, 60)),
    maintenanceDue: await q(
      "SELECT COUNT(*) n FROM assets a WHERE status NOT IN ('retired','disposed') AND EXISTS (SELECT 1 FROM asset_maintenance m WHERE m.asset_id = a.id AND m.next_due IS NOT NULL AND m.next_due <= ?)",
      addDays(today, 14),
    ),
    compliance: {
      total: await q("SELECT COUNT(*) n FROM compliance_items"),
      done: await q("SELECT COUNT(*) n FROM compliance_items WHERE status IN ('verified','complete','not_applicable')"),
      overdue: await q("SELECT COUNT(*) n FROM compliance_items WHERE deadline < ? AND status NOT IN ('verified','complete','not_applicable')", today),
      reviewDue: await q("SELECT COUNT(*) n FROM compliance_items WHERE review_date IS NOT NULL AND review_date <= ?", today),
      awaitingProfessional: await q("SELECT COUNT(*) n FROM compliance_items WHERE status = 'awaiting_review'"),
    },
    risks: {
      open: await q("SELECT COUNT(*) n FROM risks WHERE status NOT IN ('closed')"),
      high: await q("SELECT COUNT(*) n FROM risks WHERE status IN ('open','monitoring') AND severity IN ('high','critical')"),
      reviewDue: await q("SELECT COUNT(*) n FROM risks WHERE review_date IS NOT NULL AND review_date <= ? AND status != 'closed'", today),
    },
    incidents: { open: await q("SELECT COUNT(*) n FROM incidents WHERE status IN ('open','investigating')") },
  };
}

export async function exportOperationsCsv(request: Request, actor: AdminUser, kind: "assets" | "compliance" | "risks" | "incidents"): Promise<string> {
  assertCan(actor, "operations.read");
  await recordActivity(request, actor, "exported", "operations", null, `Downloaded the ${kind} CSV.`);
  const today = todayInCompanyZone();
  if (kind === "assets") {
    const rows = (await all<AssetRow>(`${ASSET_SELECT} ORDER BY a.id`)).map((r) => toAsset(r, today));
    return csv([
      ["Asset ID", "Name", "Category", "Status", "Purchase date", "Vendor", "Cost (USD)", "Warranty until", "Serial", "Location", "Condition", "Assigned to", "Next maintenance", "Files", "Notes"],
      ...rows.map((a) => [
        a.code,
        a.name,
        ASSET_CATEGORY_LABELS[a.category],
        ASSET_STATUS_LABELS[a.status],
        a.purchaseDate ?? "",
        a.vendorLabel,
        a.costCents == null ? "" : (a.costCents / 100).toFixed(2),
        a.warrantyUntil ?? "",
        a.serial,
        a.location,
        ASSET_CONDITION_LABELS[a.condition],
        a.assignedName ?? "",
        a.nextMaintenance ?? "",
        a.files,
        a.notes,
      ]),
    ]);
  }
  if (kind === "compliance") {
    const rows = (await all<ComplianceRow>(`${COMPLIANCE_SELECT} ORDER BY c.id`)).map((r) => toCompliance(r, today));
    return csv([
      ["Requirement", "Category", "Status", "Evidence", "Verification source", "Reviewer", "Last verified", "Responsible", "Deadline", "Review date", "Evidence files", "Notes"],
      ...rows.map((c) => [
        c.requirement,
        COMPLIANCE_CATEGORY_LABELS[c.category],
        COMPLIANCE_STATUS_LABELS[c.status],
        EVIDENCE_TYPE_LABELS[c.evidenceType],
        c.verificationSource,
        c.reviewer,
        c.lastVerified ?? "",
        c.responsibleName ?? "",
        c.deadline ?? "",
        c.reviewDate ?? "",
        c.evidenceFiles,
        c.notes,
      ]),
    ]);
  }
  if (kind === "risks") {
    const rows = (await all<RiskRow>(`${RISK_SELECT} ORDER BY r.id`)).map((r) => toRisk(r, today));
    return csv([
      ["Risk ID", "Title", "Category", "Severity", "Likelihood", "Score (1-20)", "Status", "Owner", "Identified", "Review date", "Mitigation", "Description", "Incidents"],
      ...rows.map((r) => [r.code, r.title, RISK_CATEGORY_LABELS[r.category], SEVERITY_LABELS[r.severity], LIKELIHOOD_LABELS[r.likelihood], r.score, RISK_STATUS_LABELS[r.status], r.ownerName ?? "", r.identifiedOn, r.reviewDate ?? "", r.mitigation, r.description, r.incidents]),
    ]);
  }
  const rows = (await all<IncidentRow>(`${INCIDENT_SELECT} ORDER BY i.id`)).map((r) => toIncident(r, today));
  return csv([
    ["Incident ID", "Date", "Title", "Severity", "Status", "Description", "Impact", "Immediate response", "Corrective actions", "Follow-up", "Follow-up date", "Related risk", "Files"],
    ...rows.map((i) => [i.code, i.occurredOn, i.title, SEVERITY_LABELS[i.severity], INCIDENT_STATUS_LABELS[i.status], i.description, i.impact, i.immediateResponse, i.correctiveActions, i.followUp, i.followUpDate ?? "", i.riskLabel ?? "", i.files]),
  ]);
}
