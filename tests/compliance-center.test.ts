// Specialization Phase 2: the Compliance Command Center. Nothing is "active",
// "completed", "verified" or "closed" without its evidence.

import { beforeEach, describe, expect, it } from "vitest";

import { calendarItems } from "~/lib/admin/calendar.server";
import {
  commandCenter,
  complianceDeadlines,
  getCorrectiveAction,
  getLicense,
  listCorrectiveActions,
  recheckActionEvidence,
  recheckLicenseEvidence,
  saveAlert,
  saveCorrectiveAction,
  saveInspection,
  saveLicense,
  type ActionInput,
  type LicenseInput,
} from "~/lib/admin/compliance-center.server";
import { createUser } from "~/lib/admin/people.server";
import { addDays, attachFile, todayInCompanyZone } from "~/lib/admin/records.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

let db: TestD1;
let owner: AdminUser;
let editor: AdminUser;
const req = () => siteRequest("/admin", { method: "POST" });
const pdf = () => new File([new TextEncoder().encode("%PDF-1.4\n% evidence\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], "evidence.pdf", { type: "application/pdf" });
const today = () => todayInCompanyZone();

const license = (over: Partial<LicenseInput> = {}): LicenseInput => ({
  name: "Retail hemp registration",
  kind: "retail_registration",
  jurisdiction: "texas",
  agency: "State agency",
  licenseNumber: "",
  holder: "",
  status: "planned",
  appliedOn: "",
  issuedOn: "",
  expiresOn: "",
  renewalLeadDays: "60",
  responsibleId: "",
  scope: "",
  sourceUrl: "https://example.gov/rule",
  notes: "",
  productIds: [],
  ...over,
});

const capa = (over: Partial<ActionInput> = {}): ActionInput => ({
  title: "Fix label warning size",
  sourceType: "other",
  sourceId: "",
  description: "Warning text too small.",
  rootCause: "",
  actionPlan: "",
  ownerId: "",
  dueOn: "",
  status: "open",
  completedOn: "",
  verificationNotes: "",
  ...over,
});

beforeEach(async () => {
  db = await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
  const made = await createUser(req(), owner, { name: "Eddie Editor", email: "editor@example.com", role: "editor", password: "another-long-passphrase-77" });
  if (!made.ok) throw new Error("user");
  editor = { id: made.id, email: "editor@example.com", name: "Eddie Editor", role: "editor", disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: true } as AdminUser;
});

describe("licenses and permits", () => {
  it("is Active only with number, issue date and the document attached", async () => {
    const draft = await saveLicense(req(), owner, null, license());
    if (!draft.ok) throw new Error(JSON.stringify(draft.errors));
    const noDoc = await saveLicense(req(), owner, draft.id, license({ status: "active", licenseNumber: "TX-123", issuedOn: "2026-11-01" }));
    expect(noDoc.ok).toBe(false);
    if (!noDoc.ok) expect(noDoc.errors.status).toMatch(/Attach the license document/);
    const noNumber = await saveLicense(req(), owner, draft.id, license({ status: "active" }));
    expect(noNumber.ok).toBe(false);
    if (!noNumber.ok) expect(noNumber.errors.licenseNumber).toBeTruthy();
    await attachFile(req(), owner, "license", draft.id, pdf());
    expect((await saveLicense(req(), owner, draft.id, license({ status: "active", licenseNumber: "TX-123", issuedOn: "2026-11-01" }))).ok).toBe(true);
    // Removing the document takes it back to Submitted.
    db.db.prepare("DELETE FROM attachments WHERE entity_type = 'license'").run();
    await recheckLicenseEvidence(req(), owner, draft.id);
    expect((await getLicense(owner, draft.id))?.status).toBe("submitted");
  });

  it("'Not required' needs the reason written down", async () => {
    const r = await saveLicense(req(), owner, null, license({ status: "not_required" }));
    expect(r.ok).toBe(false);
    expect((await saveLicense(req(), owner, null, license({ status: "not_required", notes: "Rule applies only to retailers; source linked." }))).ok).toBe(true);
  });

  it("shows expired past its date, and renewal due within the lead time", async () => {
    const made = await saveLicense(req(), owner, null, license());
    if (!made.ok) throw new Error("save");
    await attachFile(req(), owner, "license", made.id, pdf());
    await saveLicense(req(), owner, made.id, license({ status: "active", licenseNumber: "A1", issuedOn: "2025-01-01", expiresOn: addDays(today(), 30) }));
    const l = (await getLicense(owner, made.id))!;
    expect(l.renewalDue).toBe(true);
    expect(l.effectiveStatus).toBe("active");
    db.db.prepare("UPDATE licenses SET expires_on = ? WHERE id = ?").run(addDays(today(), -1), made.id);
    expect((await getLicense(owner, made.id))!.effectiveStatus).toBe("expired");
  });

  it("is private to owners and admins", async () => {
    await expect(saveLicense(req(), editor, null, license())).rejects.toBeTruthy();
    await expect(commandCenter(editor)).rejects.toBeTruthy();
  });
});

describe("inspections and corrective actions", () => {
  it("findings must be written, and open one corrective action automatically", async () => {
    const noFindings = await saveInspection(req(), owner, null, { licenseId: "", agency: "County health", kind: "routine", scheduledOn: "", completedOn: today(), inspector: "", result: "failed", findings: "", notes: "" });
    expect(noFindings.ok).toBe(false);
    const r = await saveInspection(req(), owner, null, { licenseId: "", agency: "County health", kind: "routine", scheduledOn: "", completedOn: today(), inspector: "", result: "failed", findings: "Storage temperature log missing.", notes: "" });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    // Saving again does not open a second one.
    await saveInspection(req(), owner, r.id, { licenseId: "", agency: "County health", kind: "routine", scheduledOn: "", completedOn: today(), inspector: "", result: "failed", findings: "Storage temperature log missing.", notes: "x" });
    const actions = await listCorrectiveActions(owner);
    expect(actions).toHaveLength(1);
    expect(actions[0].sourceType).toBe("inspection");
    expect(actions[0].sourceId).toBe(r.id);
    expect(actions[0].dueOn).toBe(addDays(today(), 30));
  });

  it("Completed needs the action and date; Verified needs completed first, notes and evidence", async () => {
    const made = await saveCorrectiveAction(req(), owner, null, capa());
    if (!made.ok) throw new Error("save");
    expect((await saveCorrectiveAction(req(), owner, made.id, capa({ status: "completed" }))).ok).toBe(false);
    const jump = await saveCorrectiveAction(req(), owner, made.id, capa({ status: "verified", actionPlan: "Reprinted labels", completedOn: today(), verificationNotes: "Checked 10 labels" }));
    expect(jump.ok).toBe(false);
    expect((await saveCorrectiveAction(req(), owner, made.id, capa({ status: "completed", actionPlan: "Reprinted labels", completedOn: today() }))).ok).toBe(true);
    const noEvidence = await saveCorrectiveAction(req(), owner, made.id, capa({ status: "verified", actionPlan: "Reprinted labels", completedOn: today(), verificationNotes: "Checked 10 labels" }));
    expect(noEvidence.ok).toBe(false);
    await attachFile(req(), owner, "corrective_action", made.id, pdf());
    expect((await saveCorrectiveAction(req(), owner, made.id, capa({ status: "verified", actionPlan: "Reprinted labels", completedOn: today(), verificationNotes: "Checked 10 labels" }))).ok).toBe(true);
    const verified = (await getCorrectiveAction(owner, made.id))!;
    expect(verified.verifiedByName).toBe("Founder");
    expect(verified.verifiedOn).toBe(today());
    db.db.prepare("DELETE FROM attachments WHERE entity_type = 'corrective_action'").run();
    await recheckActionEvidence(req(), owner, made.id);
    expect((await getCorrectiveAction(owner, made.id))?.status).toBe("completed");
  });
});

describe("regulatory alerts", () => {
  it("needs an official source, and an impact assessment before closing", async () => {
    const noSource = await saveAlert(req(), owner, null, { title: "New labeling rule", jurisdiction: "texas", sourceUrl: "", publishedOn: "", effectiveOn: "", summary: "", impactAssessment: "", status: "new", productIds: [] });
    expect(noSource.ok).toBe(false);
    const product = Number(db.db.prepare("SELECT id FROM products ORDER BY id LIMIT 1").get()?.id ?? 0);
    const r = await saveAlert(req(), owner, null, { title: "New labeling rule", jurisdiction: "texas", sourceUrl: "https://example.gov/register/123", publishedOn: "", effectiveOn: addDays(today(), 20), summary: "", impactAssessment: "", status: "new", productIds: product ? [product, product, 999999] : [] });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect((await saveAlert(req(), owner, r.id, { title: "New labeling rule", jurisdiction: "texas", sourceUrl: "https://example.gov/register/123", publishedOn: "", effectiveOn: "", summary: "", impactAssessment: "", status: "no_impact", productIds: [] })).ok).toBe(false);
    const c = await commandCenter(owner);
    expect(c.counts.alertsOpen).toBe(1);
    if (product) expect(c.products.find((p) => p.id === product)?.alerts).toBe(1);
  });
});

describe("deadlines", () => {
  it("licenses, inspections, corrective actions and rule dates reach the Command Center and the calendar", async () => {
    const made = await saveLicense(req(), owner, null, license());
    if (!made.ok) throw new Error("save");
    await attachFile(req(), owner, "license", made.id, pdf());
    await saveLicense(req(), owner, made.id, license({ status: "active", licenseNumber: "A1", issuedOn: "2025-01-01", expiresOn: addDays(today(), 80), renewalLeadDays: "60" }));
    await saveInspection(req(), owner, null, { licenseId: String(made.id), agency: "City", kind: "routine", scheduledOn: addDays(today(), 10), completedOn: "", inspector: "", result: "scheduled", findings: "", notes: "" });
    await saveCorrectiveAction(req(), owner, null, capa({ dueOn: addDays(today(), -2) }));
    const deadlines = await complianceDeadlines(owner, today(), addDays(today(), 90));
    const kinds = deadlines.map((d) => d.kind);
    expect(kinds).toContain("License expires");
    expect(kinds).toContain("Start license renewal");
    expect(kinds).toContain("Inspection");
    const c = await commandCenter(owner);
    expect(c.counts.actionsOverdue).toBe(1);
    expect(c.deadlines.some((d) => d.overdue && d.kind === "Corrective action due")).toBe(true);
    const cal = await calendarItems(owner, today(), addDays(today(), 90));
    expect(cal.filter((i) => i.source === "regulatory").length).toBeGreaterThanOrEqual(3);
  });
});
