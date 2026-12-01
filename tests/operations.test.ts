// Phase 5 operations: assets, the compliance evidence rule, calendar
// (recurrence and per-person visibility), risks and incidents.

import { beforeEach, describe, expect, it } from "vitest";

import { calendarItems, occurrences, saveEvent, upcomingReminders } from "~/lib/admin/calendar.server";
import { createUser } from "~/lib/admin/people.server";
import {
  addMaintenance,
  evidenceProblem,
  getCompliance,
  listAssets,
  listRisks,
  operationsSummary,
  recheckComplianceEvidence,
  saveAsset,
  saveCompliance,
  saveIncident,
  saveRisk,
} from "~/lib/admin/operations.server";
import { addDays, attachFile, listAttachments, removeAttachment, todayInCompanyZone } from "~/lib/admin/records.server";
import { saveTask } from "~/lib/admin/tasks.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import { freshDatabase, siteRequest } from "./setup-db";

let owner: AdminUser;
let editor: AdminUser;
const req = () => siteRequest("/admin", { method: "POST" });
const today = () => todayInCompanyZone();
const pdf = () => new File([new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], "letter.pdf", { type: "application/pdf" });

const compliance = (o: Partial<Parameters<typeof saveCompliance>[3]> = {}) => ({
  requirement: "Confirm Texas hemp licensing requirements",
  category: "licensing",
  responsibleId: "",
  status: "research",
  deadline: "",
  reviewDate: "",
  evidenceType: "none",
  verificationSource: "",
  reviewer: "",
  lastVerified: "",
  notes: "",
  ...o,
});

beforeEach(async () => {
  await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
  const made = await createUser(req(), owner, { name: "Ed", email: "editor@example.com", role: "editor", password: "another-long-passphrase-77" });
  if (!made.ok) throw new Error("user");
  editor = { id: made.id, email: "editor@example.com", name: "Ed", role: "editor", disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: false } as AdminUser;
});

describe("compliance evidence rule", () => {
  it("never lets an item start out verified", async () => {
    const r = await saveCompliance(req(), owner, null, compliance({ status: "verified", evidenceType: "professional", verificationSource: "Attorney letter", lastVerified: today() }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.status).toMatch(/attach the supporting document/);
  });

  it("needs a document, a source, a date and the kind of evidence", async () => {
    const made = await saveCompliance(req(), owner, null, compliance());
    if (!made.ok) throw new Error("save");
    await attachFile(req(), owner, "compliance", made.id, pdf());
    const noSource = await saveCompliance(req(), owner, made.id, compliance({ status: "verified", evidenceType: "personal_research", lastVerified: today() }));
    expect(noSource.ok).toBe(false);
    const ok = await saveCompliance(req(), owner, made.id, compliance({ status: "verified", evidenceType: "personal_research", verificationSource: "Texas DSHS website", lastVerified: today() }));
    expect(ok.ok).toBe(true);
    const item = await getCompliance(owner, made.id);
    expect(item?.evidenceType).toBe("personal_research");
  });

  it("goes back to awaiting documentation if its evidence is removed", async () => {
    const made = await saveCompliance(req(), owner, null, compliance());
    if (!made.ok) throw new Error("save");
    await attachFile(req(), owner, "compliance", made.id, pdf());
    await saveCompliance(req(), owner, made.id, compliance({ status: "complete", evidenceType: "professional", verificationSource: "CPA", lastVerified: today() }));
    const [file] = await listAttachments(owner, "compliance", made.id);
    await removeAttachment(req(), owner, "compliance", made.id, file.id);
    await recheckComplianceEvidence(req(), owner, made.id);
    expect((await getCompliance(owner, made.id))?.status).toBe("awaiting_docs");
  });

  it("refuses a verification date in the future, and leaves unfinished items alone", async () => {
    const r = await saveCompliance(req(), owner, null, compliance({ lastVerified: addDays(today(), 5) }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.lastVerified).toMatch(/future/);
    expect(evidenceProblem({ status: "in_progress", evidenceType: "none", verificationSource: "", lastVerified: null, evidenceFiles: 0 })).toBeNull();
  });
});

describe("assets", () => {
  it("track warranties and the next maintenance from the latest log entry", async () => {
    const made = await saveAsset(req(), owner, null, {
      name: "4x4 grow tent",
      category: "cultivation",
      status: "active",
      purchaseDate: today(),
      vendorId: "",
      vendorName: "Garden Supply",
      cost: "249.99",
      expenseId: "",
      warrantyUntil: addDays(today(), 30),
      serial: "SN-1",
      location: "Unit A",
      condition: "new",
      assignedTo: String(owner.id),
      notes: "",
    });
    if (!made.ok) throw new Error(JSON.stringify(made.errors));
    await addMaintenance(req(), owner, made.id, { doneOn: today(), description: "Checked seams", cost: "", nextDue: addDays(today(), 7) });
    const list = await listAssets(owner, { q: "", category: "", status: "", attention: "maintenance", page: 1 });
    expect(list.assets).toHaveLength(1);
    expect(list.assets[0].code).toBe("A-0001");
    expect(list.assets[0].warrantyEndingSoon).toBe(true);
    expect(list.valueCents).toBe(24999);
    const s = await operationsSummary(owner);
    expect(s?.warrantiesEnding).toBe(1);
    expect(s?.maintenanceDue).toBe(1);
  });
});

describe("risks and incidents", () => {
  it("sort the register by severity × likelihood", async () => {
    const base = { category: "regulatory", description: "", status: "open", mitigation: "", ownerId: "", identifiedOn: today(), reviewDate: "", notes: "" };
    await saveRisk(req(), owner, null, { ...base, title: "Minor", severity: "low", likelihood: "rare" });
    await saveRisk(req(), owner, null, { ...base, title: "Major", severity: "critical", likelihood: "likely" });
    const risks = await listRisks(owner, { q: "", category: "", status: "" });
    expect(risks.map((r) => r.title)).toEqual(["Major", "Minor"]);
    expect(risks[0].score).toBe(16);
    expect(risks[0].code).toBe("R-002");
  });

  it("an incident cannot be closed without corrective actions", async () => {
    const base = { occurredOn: today(), title: "Supplier sent the wrong item", severity: "low", description: "Wrong tent size delivered", impact: "", immediateResponse: "", followUp: "", followUpDate: "", riskId: "" };
    const r = await saveIncident(req(), owner, null, { ...base, correctiveActions: "", status: "closed" });
    expect(r.ok).toBe(false);
    const ok = await saveIncident(req(), owner, null, { ...base, correctiveActions: "Check order confirmations", status: "closed" });
    expect(ok.ok).toBe(true);
  });

  it("are private to owners and admins", async () => {
    expect(await operationsSummary(editor)).toBeNull();
    await expect(listRisks(editor, { q: "", category: "", status: "" })).rejects.toBeTruthy();
  });
});

describe("calendar", () => {
  it("repeats weekly, monthly (end of month safe) and yearly", () => {
    expect(occurrences({ date: "2026-01-31", recurrence: "monthly", repeatUntil: null }, "2026-01-01", "2026-04-30")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(occurrences({ date: "2026-12-01", recurrence: "weekly", repeatUntil: "2026-12-15" }, "2026-12-01", "2026-12-31")).toEqual(["2026-12-01", "2026-12-08", "2026-12-15"]);
    expect(occurrences({ date: "2024-02-29", recurrence: "yearly", repeatUntil: null }, "2025-01-01", "2026-12-31")).toEqual(["2025-02-28", "2026-02-28"]);
    expect(occurrences({ date: "2026-06-01", recurrence: "none", repeatUntil: null }, "2026-07-01", "2026-07-31")).toEqual([]);
  });

  it("shows each person only the modules they may see", async () => {
    const t = today();
    await saveEvent(req(), owner, null, { title: "Insurance renewal", category: "insurance_renewal", date: t, time: "", endDate: "", recurrence: "yearly", repeatUntil: "", location: "", notes: "" });
    await saveTask(req(), owner, null, { title: "File paperwork", description: "", status: "not_started", priority: "normal", category: "formation", dueDate: t, assigneeId: "" });
    await saveCompliance(req(), owner, null, compliance({ deadline: t }));
    const forOwner = await calendarItems(owner, t, t);
    expect(forOwner.map((i) => i.source).sort()).toEqual(["compliance", "event", "task"]);
    const forEditor = await calendarItems(editor, t, t);
    expect(forEditor.map((i) => i.source).sort()).toEqual(["event", "task"]);
  });

  it("lists overdue items as reminders", async () => {
    await saveTask(req(), owner, null, { title: "Late thing", description: "", status: "not_started", priority: "normal", category: "formation", dueDate: addDays(today(), -3), assigneeId: "" });
    const r = await upcomingReminders(owner);
    expect(r?.overdue.map((i) => i.title)).toContain("Late thing");
  });

  it("rejects bad times and end-before-start", async () => {
    const r = await saveEvent(req(), owner, null, { title: "Meeting", category: "meeting", date: "2026-12-10", time: "25:00", endDate: "2026-12-01", recurrence: "none", repeatUntil: "", location: "", notes: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["endDate", "time"]);
  });
});
