// Specialization Phase 4: company registers, vendor verification, the company
// profile and the Executive Command Center. Proof before status, owners only
// for ownership and legal details, and numbers only from real records.

import { beforeEach, describe, expect, it } from "vitest";

import { executiveView } from "~/lib/admin/executive.server";
import { createUser } from "~/lib/admin/people.server";
import { addDays, attachFile, todayInCompanyZone } from "~/lib/admin/records.server";
import {
  getCompanyProfile,
  getRegisterRow,
  getVendorVerification,
  listRegister,
  recheckRegisterEvidence,
  registerDeadlines,
  saveCompanyProfile,
  saveRegisterRow,
  saveVendorVerification,
} from "~/lib/admin/registers.server";
import { percentLabel } from "~/lib/admin/registers";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

let db: TestD1;
let owner: AdminUser;
let admin: AdminUser;
let editor: AdminUser;
const req = () => siteRequest("/admin", { method: "POST" });
const pdf = () => new File([new TextEncoder().encode("%PDF-1.4\n% signed\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], "signed.pdf", { type: "application/pdf" });
const today = () => todayInCompanyZone();

const contract = (over: Record<string, string> = {}) => ({
  title: "Co-packing agreement",
  kind: "manufacturing",
  counterparty: "Acme Co-Packers",
  vendor_id: "",
  status: "draft",
  signed_on: "",
  starts_on: "",
  ends_on: "",
  auto_renews: "",
  notice_days: "30",
  value_cents: "1200.50",
  responsible_id: "",
  notes: "",
  ...over,
});

beforeEach(async () => {
  db = await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
  for (const [role, email] of [["admin", "admin@example.com"], ["editor", "editor@example.com"]] as const) {
    const made = await createUser(req(), owner, { name: role, email, role, password: "another-long-passphrase-77" });
    if (!made.ok) throw new Error("user");
    const u = { id: made.id, email, name: role, role, disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: true } as AdminUser;
    if (role === "admin") admin = u;
    else editor = u;
  }
});

describe("registers", () => {
  it("a signed contract needs the signed copy and date; money is stored exactly", async () => {
    const made = await saveRegisterRow(req(), owner, "contracts", null, contract());
    if (!made.ok) throw new Error(JSON.stringify(made.errors));
    expect((await getRegisterRow(owner, "contracts", made.id))?.value_cents).toBe(120050);
    const noProof = await saveRegisterRow(req(), owner, "contracts", made.id, contract({ status: "signed" }));
    expect(noProof.ok).toBe(false);
    if (!noProof.ok) {
      expect(noProof.errors.status).toMatch(/signed copy/);
      expect(noProof.errors.signed_on).toBeTruthy();
    }
    await attachFile(req(), owner, "contract", made.id, pdf());
    expect((await saveRegisterRow(req(), owner, "contracts", made.id, contract({ status: "signed", signed_on: today() }))).ok).toBe(true);
    // Removing the signed copy takes it back to negotiating.
    db.db.prepare("DELETE FROM attachments WHERE entity_type = 'contract'").run();
    await recheckRegisterEvidence(req(), owner, "contracts", made.id);
    expect((await getRegisterRow(owner, "contracts", made.id))?.status).toBe("negotiating");
  });

  it("deadlines: contract end and notice date, tax due, reach the calendar list", async () => {
    const made = await saveRegisterRow(req(), owner, "contracts", null, contract());
    if (!made.ok) throw new Error("save");
    await attachFile(req(), owner, "contract", made.id, pdf());
    await saveRegisterRow(req(), owner, "contracts", made.id, contract({ status: "active", signed_on: today(), ends_on: addDays(today(), 60), notice_days: "45" }));
    await saveRegisterRow(req(), owner, "tax", null, { name: "Texas franchise tax report", kind: "texas_franchise", period: "2026", due_on: addDays(today(), 20), status: "upcoming", filed_on: "", amount_cents: "", notes: "" });
    const d = await registerDeadlines(owner, today(), addDays(today(), 90));
    expect(d.map((x) => x.kind)).toEqual(["Contract notice deadline", "Tax filing due", "Contract ends"]);
    expect(d[0].date).toBe(addDays(today(), 15));
  });

  it("a filed tax return needs the confirmation attached; 'not required' needs the reason", async () => {
    const made = await saveRegisterRow(req(), owner, "tax", null, { name: "Sales tax Q4", kind: "sales_tax", period: "Q4 2026", due_on: today(), status: "upcoming", filed_on: "", amount_cents: "", notes: "" });
    if (!made.ok) throw new Error("save");
    expect((await saveRegisterRow(req(), owner, "tax", made.id, { name: "Sales tax Q4", kind: "sales_tax", period: "Q4 2026", due_on: today(), status: "filed", filed_on: today(), amount_cents: "", notes: "" })).ok).toBe(false);
    expect((await saveRegisterRow(req(), owner, "tax", made.id, { name: "Sales tax Q4", kind: "sales_tax", period: "Q4 2026", due_on: today(), status: "not_required", filed_on: "", amount_cents: "", notes: "" })).ok).toBe(false);
    expect((await saveRegisterRow(req(), owner, "tax", made.id, { name: "Sales tax Q4", kind: "sales_tax", period: "Q4 2026", due_on: today(), status: "not_required", filed_on: "", amount_cents: "", notes: "No taxable sales yet; confirmed with the CPA." })).ok).toBe(true);
  });

  it("ownership: owners only, and never more than 100%", async () => {
    const own = (name: string, pct: string) => ({ name, kind: "individual", title: "", percent_bp: pct, units: "", since: "", notes: "" });
    await expect(saveRegisterRow(req(), admin, "ownership", null, own("A", "60"))).rejects.toBeTruthy();
    expect((await saveRegisterRow(req(), owner, "ownership", null, own("Founder", "60"))).ok).toBe(true);
    const over = await saveRegisterRow(req(), owner, "ownership", null, own("Partner", "45"));
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.errors.percent_bp).toMatch(/105%/);
    expect((await saveRegisterRow(req(), owner, "ownership", null, own("Partner", "40"))).ok).toBe(true);
    expect(percentLabel(10000)).toBe("100%");
    expect(percentLabel(1250)).toBe("12.5%");
    expect(percentLabel(3333)).toBe("33.33%");
  });

  it("people records are private to owners and admins", async () => {
    await expect(listRegister(editor, "people")).rejects.toBeTruthy();
    const r = await saveRegisterRow(req(), admin, "people", null, { name: "Sam Example", kind: "contractor", title: "Designer", status: "active", email: "", start_on: "", end_on: "", agreement_signed: "on", notes: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.start_on).toBeTruthy();
  });
});

describe("vendor verification", () => {
  it("Verified needs a date, what was checked, and proof attached", async () => {
    const vendorId = Number(db.db.prepare("INSERT INTO vendors (name, created_at, updated_at) VALUES ('Hemp Supplier LLC', '2026-12-01', '2026-12-01')").run().lastInsertRowid);
    const input = { verificationStatus: "verified", licenseType: "DSHS consumable hemp license", licenseNumber: "123", checkedOn: today(), coaOnFile: "on", verificationNotes: "Checked license on the DSHS search page." };
    const noFile = await saveVendorVerification(req(), owner, vendorId, input);
    expect(noFile.ok).toBe(false);
    await attachFile(req(), owner, "vendor", vendorId, pdf());
    expect((await saveVendorVerification(req(), owner, vendorId, input)).ok).toBe(true);
    const v = await getVendorVerification(owner, vendorId);
    expect(v.status).toBe("verified");
    expect(v.checkedByName).toBe("Founder");
    expect(v.coaOnFile).toBe(true);
  });
});

describe("company profile", () => {
  it("owners only; 'formed' needs the legal facts", async () => {
    const base = { legalName: "", entityType: "", stateOfFormation: "", formationDate: "", formationStatus: "planning", registeredAgent: "", principalAddress: "", fiscalYearEnd: "", notes: "" };
    expect((await saveCompanyProfile(req(), admin, base)).ok).toBe(false);
    expect((await saveCompanyProfile(req(), owner, { ...base, formationStatus: "formed" })).ok).toBe(false);
    expect((await saveCompanyProfile(req(), owner, { ...base, formationStatus: "formed", legalName: "Example Holdings LLC", entityType: "LLC", stateOfFormation: "Texas", formationDate: "2026-01-15" })).ok).toBe(true);
    expect((await getCompanyProfile(owner)).legalName).toBe("Example Holdings LLC");
  });
});

describe("Executive Command Center", () => {
  it("shows cash flow from the real records, and hides what a role may not see", async () => {
    const month = today().slice(0, 7);
    db.db.prepare("INSERT INTO contributions (contrib_date, contributor, amount_cents, classification, created_at, updated_at) VALUES (?, 'Founder', 500000, 'capital_contribution', ?, ?)").run(`${month}-01`, today(), today());
    db.db
      .prepare("INSERT INTO expenses (txn_date, description, category, amount_cents, payment_method, status, created_at, updated_at) VALUES (?, 'Lab test', 'testing', 12500, 'card', 'paid', ?, ?)")
      .run(`${month}-02`, today(), today());
    const x = await executiveView(owner);
    expect(x.cash?.contributedCents).toBe(500000);
    expect(x.cash?.paidCents).toBe(12500);
    expect(x.cash?.positionCents).toBe(487500);
    expect(x.cash?.months.at(-1)).toMatchObject({ month, inCents: 500000, outCents: 12500, runningCents: 487500 });
    const e = await executiveView(editor);
    expect(e.cash).toBeNull();
    expect(e.compliance).toBeNull();
    expect(e.company.ownershipBp).toBeNull();
  });
});
