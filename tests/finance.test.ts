// Phase 4 finance: expenses, the startup budget (with the owner's two figures
// as unverified estimates), contributions, reports, permissions and CSV safety.

import { beforeEach, describe, expect, it } from "vitest";

import { csvCell, budgetSummary, deleteExpense, exportCsv, financeReport, financeSummary, listContributions, listExpenses, saveBudgetItem, saveContribution, saveExpense } from "~/lib/admin/finance.server";
import { money, parseMoney } from "~/lib/admin/finance";
import { createUser } from "~/lib/admin/people.server";
import { attachFile, todayInCompanyZone } from "~/lib/admin/records.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

let db: TestD1;
let owner: AdminUser;
let editor: AdminUser;
const req = () => siteRequest("/admin", { method: "POST" });
const pdf = () => new File([new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], "receipt.pdf", { type: "application/pdf" });

const expense = (overrides: Partial<Parameters<typeof saveExpense>[3]> = {}) => ({
  date: todayInCompanyZone(),
  description: "Grow tent",
  category: "equipment",
  vendorId: "",
  vendorName: "Garden Supply Co",
  amount: "1,250.50",
  paymentMethod: "card",
  reference: "ORD-1",
  status: "paid",
  reimbursable: false,
  reimbursedOn: "",
  taxNotes: "",
  asset: "",
  notes: "",
  budgetItemId: "",
  ...overrides,
});

beforeEach(async () => {
  db = await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
  const made = await createUser(req(), owner, { name: "Ed", email: "editor@example.com", role: "editor", password: "another-long-passphrase-77" });
  if (!made.ok) throw new Error("user");
  editor = { id: made.id, email: "editor@example.com", name: "Ed", role: "editor", disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: false } as AdminUser;
});

describe("money", () => {
  it("parses and formats exactly, in cents", () => {
    expect(parseMoney("$2,973.67")).toBe(297367);
    expect(parseMoney("7607.39")).toBe(760739);
    expect(parseMoney("12.5")).toBe(1250);
    expect(parseMoney("12")).toBe(1200);
    expect(parseMoney("-5")).toBeNull();
    expect(parseMoney("1.234")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
    expect(money(1058106)).toBe("$10,581.06");
  });
});

describe("startup budget", () => {
  it("holds the owner's two figures as unverified estimates that add up to $10,581.06", async () => {
    const b = await budgetSummary(owner);
    expect(b.items.map((i) => i.name).sort()).toEqual(["Cultivator kit and six-tent figure", "Four priced supplier items"]);
    expect(b.plannedCents).toBe(1058106);
    expect(b.unverifiedCents).toBe(1058106);
    expect(b.byStage.estimated).toBe(1058106);
    expect(b.actualCents).toBe(0);
    expect(b.items.every((i) => !i.verified && i.stage === "estimated")).toBe(true);
  });

  it("measures actual spending against a line; void and refunded do not count", async () => {
    const b = await budgetSummary(owner);
    const line = b.items.find((i) => i.plannedCents === 760739)!;
    await saveExpense(req(), owner, null, expense({ amount: "5000", budgetItemId: String(line.id) }));
    await saveExpense(req(), owner, null, expense({ amount: "1000", budgetItemId: String(line.id), status: "pending" }));
    await saveExpense(req(), owner, null, expense({ amount: "999", budgetItemId: String(line.id), status: "void" }));
    const after = (await budgetSummary(owner)).items.find((i) => i.id === line.id)!;
    expect(after.actualCents).toBe(600000);
    expect(after.paidCents).toBe(500000);
    expect(after.remainingCents).toBe(760739 - 600000);
    expect(after.varianceCents).toBe(600000 - 760739);
  });

  it("cancelled lines are listed but not counted", async () => {
    await saveBudgetItem(req(), owner, null, { name: "Old idea", category: "other", vendorId: "", vendorName: "", planned: "100", stage: "cancelled", priority: "low", verified: false, source: "", notes: "" });
    expect((await budgetSummary(owner)).plannedCents).toBe(1058106);
  });
});

describe("expenses", () => {
  it("records, totals and flags missing receipts", async () => {
    const made = await saveExpense(req(), owner, null, expense());
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    let list = await listExpenses(owner, { q: "", category: "", status: "", from: "", to: "", receipt: "missing", reimbursable: "", vendor: "", page: 1 });
    expect(list.total).toBe(1);
    expect(list.sumCents).toBe(125050);
    await attachFile(req(), owner, "expense", made.id, pdf());
    list = await listExpenses(owner, { q: "", category: "", status: "", from: "", to: "", receipt: "missing", reimbursable: "", vendor: "", page: 1 });
    expect(list.total).toBe(0);
    expect((await financeSummary(owner))!.missingReceipts).toBe(0);
  });

  it("rejects bad input", async () => {
    const r = await saveExpense(req(), owner, null, expense({ amount: "free", date: "2026-02-30", description: "" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["amount", "date", "description"]);
  });

  it("tracks money owed back for personally paid expenses", async () => {
    await saveExpense(req(), owner, null, expense({ reimbursable: true, amount: "40" }));
    const r = await financeReport(owner, "");
    expect(r.reimbursableOpenCents).toBe(4000);
  });

  it("reports by month, category and vendor", async () => {
    await saveExpense(req(), owner, null, expense({ amount: "100", category: "legal", vendorName: "Law Firm" }));
    await saveExpense(req(), owner, null, expense({ amount: "50", category: "legal", vendorName: "Law Firm" }));
    const r = await financeReport(owner, todayInCompanyZone().slice(0, 4));
    expect(r.months).toHaveLength(12);
    expect(r.months.reduce((a, m) => a + m.cents, 0)).toBe(15000);
    expect(r.byCategory[0]).toMatchObject({ category: "legal", cents: 15000, count: 2 });
    expect(r.byVendor[0]).toMatchObject({ vendor: "Law Firm", cents: 15000 });
  });

  it("are deleted with their receipts", async () => {
    const made = await saveExpense(req(), owner, null, expense());
    if (!made.ok) return;
    await attachFile(req(), owner, "expense", made.id, pdf());
    expect(await deleteExpense(req(), owner, made.id)).toBe(true);
    expect((db.db.prepare("SELECT COUNT(*) n FROM attachments").get() as { n: number }).n).toBe(0);
  });
});

describe("contributions", () => {
  it("are never classified automatically and default to needing review", async () => {
    await saveContribution(req(), owner, null, { date: "2026-11-01", contributor: "Founder", amount: "2,000", classification: "unclassified", description: "", needsReview: true, notes: "" });
    await saveContribution(req(), owner, null, { date: "2026-11-02", contributor: "Founder", amount: "500", classification: "capital_contribution", description: "", needsReview: false, notes: "" });
    const c = await listContributions(owner, { q: "", classification: "", review: "", page: 1 });
    expect(c.totalCents).toBe(250000);
    expect(c.byClass.unclassified).toBe(200000);
    expect(c.byClass.capital_contribution).toBe(50000);
    expect(c.reviewCount).toBe(1);
    // Only money the owner classified as capital counts as "capital contributed".
    expect((await financeSummary(owner))!.contributedCents).toBe(50000);
  });
});

describe("permissions", () => {
  it("keeps finance private to owners and admins", async () => {
    expect(await financeSummary(editor)).toBeNull();
    await expect(budgetSummary(editor)).rejects.toBeTruthy();
    await expect(saveExpense(req(), editor, null, expense())).rejects.toBeTruthy();
  });
});

describe("CSV", () => {
  it("cannot smuggle spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(\"http://evil\")")).toBe("\"'=HYPERLINK(\"\"http://evil\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe("\"a,b\"");
  });

  it("exports the budget with its totals", async () => {
    const text = await exportCsv(req(), owner, "budget");
    expect(text).toContain("Four priced supplier items");
    expect(text).toContain("2973.67");
    expect(text).toContain("Total planned (excluding cancelled),,,10581.06");
  });
});
