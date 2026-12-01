// Company management (Phase 3): tasks, journal, documents, contacts, vendors,
// the inquiry workflow, private files and the dashboard summaries, run against
// the real migrated database.

import { beforeEach, describe, expect, it } from "vitest";

import { contactFromInquiry, directorySummary, saveContact, saveVendor, listContacts } from "~/lib/admin/directory.server";
import { getDocument, listDocuments, saveDocument, documentSummary } from "~/lib/admin/documents.server";
import { deleteInquiry, getInquiry, markInquiryUnread, updateInquiry } from "~/lib/admin/inbox.server";
import { getJournalEntry, listJournal, saveJournalEntry } from "~/lib/admin/journal.server";
import { addDays, attachFile, listAttachments, readPrivateFileFor, todayInCompanyZone, addNote, listNotes } from "~/lib/admin/records.server";
import { deleteTask, getTask, listTasks, saveTask, setTaskStatus, taskHistory, taskSummary } from "~/lib/admin/tasks.server";
import { createUser } from "~/lib/admin/people.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

let db: TestD1;
let owner: AdminUser;
let admin: AdminUser;
let editor: AdminUser;
let relations: AdminUser;
let viewer: AdminUser;
const req = () => siteRequest("/admin", { method: "POST" });
const today = () => todayInCompanyZone();

const pdf = (name = "contract.pdf") => new File([new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], name, { type: "application/pdf" });
const fakePdf = () => new File([new TextEncoder().encode("MZ this is really a program")], "invoice.pdf", { type: "application/pdf" });

async function person(role: string, email: string): Promise<AdminUser> {
  const made = await createUser(req(), owner, { name: `${role} person`, email, role, password: "another-long-passphrase-77" });
  if (!made.ok) throw new Error(JSON.stringify(made.errors));
  return { id: made.id, email, name: `${role} person`, role, disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: false } as AdminUser;
}

const task = (overrides: Partial<Parameters<typeof saveTask>[3]> = {}) => ({
  title: "File the LLC paperwork",
  description: "",
  status: "not_started",
  priority: "normal",
  category: "formation",
  dueDate: "",
  assigneeId: "",
  ...overrides,
});

beforeEach(async () => {
  db = await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
  admin = await person("admin", "admin@example.com");
  editor = await person("editor", "editor@example.com");
  relations = await person("relations", "relations@example.com");
  viewer = await person("viewer", "viewer@example.com");
});

describe("database", () => {
  it("applies migration 7 and the new inquiry statuses", () => {
    const ids = (db.db.prepare("SELECT id FROM schema_migrations ORDER BY id").all() as { id: number }[]).map((r) => r.id);
    expect(ids).toContain(7);
    const insert = (status: string) =>
      db.db.prepare("INSERT INTO inquiries (kind, name, email, details, status, created_at, updated_at) VALUES ('general','A','a@example.com','{}',?,'x','x')").run(status);
    expect(() => insert("awaiting_response")).not.toThrow();
    expect(() => insert("read")).toThrow();
  });
});

describe("tasks", () => {
  it("creates, validates, and records history", async () => {
    expect((await saveTask(req(), owner, null, task({ title: "x" }))).ok).toBe(false);
    expect((await saveTask(req(), owner, null, task({ dueDate: "2026-02-30" }))).ok).toBe(false);
    const made = await saveTask(req(), owner, null, task({ priority: "high" }));
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    await setTaskStatus(req(), owner, made.id, "in_progress");
    await setTaskStatus(req(), owner, made.id, "completed");
    const t = await getTask(owner, made.id);
    expect(t?.status).toBe("completed");
    expect(t?.completedAt).not.toBeNull();
    const history = await taskHistory(owner, made.id);
    expect(history.map((h) => h.summary).join(" | ")).toMatch(/Created.*\|.*In progress.*Completed|Completed.*\|.*In progress.*\|.*Created/);
  });

  it("knows what is overdue, and the dashboard counts it", async () => {
    await saveTask(req(), owner, null, task({ title: "Late thing", dueDate: addDays(today(), -2) }));
    await saveTask(req(), owner, null, task({ title: "Soon thing", dueDate: addDays(today(), 3) }));
    await saveTask(req(), owner, null, task({ title: "Done late", dueDate: addDays(today(), -5), status: "completed" }));
    await saveTask(req(), owner, null, task({ title: "Pick an accountant", category: "decision" }));
    const overdue = await listTasks(owner, { q: "", status: "open", priority: "", category: "", assignee: "", due: "overdue", sort: "due", page: 1 });
    expect(overdue.tasks.map((t) => t.title)).toEqual(["Late thing"]);
    const summary = await taskSummary(owner);
    expect(summary).toMatchObject({ open: 3, overdue: 1, dueThisWeek: 1, decisions: 1 });
  });

  it("filters by assignee and search", async () => {
    await saveTask(req(), owner, null, task({ title: "Mine", assigneeId: String(owner.id) }));
    await saveTask(req(), owner, null, task({ title: "Theirs", assigneeId: String(editor.id) }));
    const mine = await listTasks(owner, { q: "", status: "open", priority: "", category: "", assignee: "me", due: "", sort: "due", page: 1 });
    expect(mine.tasks.map((t) => t.title)).toEqual(["Mine"]);
    const search = await listTasks(owner, { q: "thei", status: "all", priority: "", category: "", assignee: "", due: "", sort: "due", page: 1 });
    expect(search.total).toBe(1);
  });

  it("lets viewers read but not change, and relations work on tasks", async () => {
    const made = await saveTask(req(), owner, null, task());
    if (!made.ok) throw new Error("save");
    expect(await getTask(viewer, made.id)).not.toBeNull();
    await expect(saveTask(req(), viewer, null, task())).rejects.toMatchObject({ status: 403 });
    expect((await saveTask(req(), relations, null, task({ title: "Call the supplier back" }))).ok).toBe(true);
  });

  it("deleting a task removes its notes and files", async () => {
    const made = await saveTask(req(), owner, null, task());
    if (!made.ok) throw new Error("save");
    await addNote(req(), owner, "task", made.id, "Called the state office.");
    await attachFile(req(), owner, "task", made.id, pdf());
    expect(await deleteTask(req(), owner, made.id)).toBe(true);
    expect((db.db.prepare("SELECT COUNT(*) n FROM attachments").get() as { n: number }).n).toBe(0);
    expect((db.db.prepare("SELECT COUNT(*) n FROM private_files").get() as { n: number }).n).toBe(0);
    expect((db.db.prepare("SELECT COUNT(*) n FROM record_notes").get() as { n: number }).n).toBe(0);
  });
});

describe("journal", () => {
  it("keeps owners-only entries from everyone else", async () => {
    const secret = await saveJournalEntry(req(), owner, null, { entryDate: today(), title: "Funding talk", category: "decision", body: "", tags: "money, Private!", visibility: "owners" });
    const open = await saveJournalEntry(req(), owner, null, { entryDate: today(), title: "Website launched", category: "website", body: "", tags: "", visibility: "team" });
    if (!secret.ok || !open.ok) throw new Error("save");
    expect(await getJournalEntry(admin, secret.id)).toBeNull();
    expect((await listJournal(editor, { q: "", category: "", year: "", tag: "", archived: false, page: 1 })).entries.map((e) => e.title)).toEqual(["Website launched"]);
    expect((await getJournalEntry(owner, secret.id))?.tags).toEqual(["money", "private"]);
    // An admin cannot write an owners-only entry: it is saved for the team.
    const byAdmin = await saveJournalEntry(req(), admin, null, { entryDate: today(), title: "Admin note", category: "other", body: "", tags: "", visibility: "owners" });
    if (!byAdmin.ok) throw new Error("save");
    expect((await getJournalEntry(owner, byAdmin.id))?.visibility).toBe("team");
  });
});

describe("documents and private files", () => {
  const doc = (overrides: Partial<Parameters<typeof saveDocument>[3]> = {}) => ({
    title: "Operating agreement",
    description: "",
    category: "formation",
    status: "current",
    version: "1.0",
    reviewDate: "",
    expiryDate: "",
    restricted: false,
    file: pdf(),
    ...overrides,
  });

  it("only accepts real PDFs and images, judged by their contents", async () => {
    expect((await saveDocument(req(), owner, null, doc({ file: fakePdf() }))).ok).toBe(false);
    expect((await saveDocument(req(), owner, null, doc({ file: null }))).ok).toBe(false);
    expect((await saveDocument(req(), owner, null, doc())).ok).toBe(true);
  });

  it("keeps restricted documents and their files from everyone but owners", async () => {
    const made = await saveDocument(req(), owner, null, doc({ title: "Bank statement", restricted: true }));
    if (!made.ok) throw new Error("save");
    const d = await getDocument(owner, made.id);
    expect(await getDocument(admin, made.id)).toBeNull();
    expect((await listDocuments(admin, { q: "", category: "", status: "", attention: "", page: 1 })).total).toBe(0);
    expect(await readPrivateFileFor(owner, d!.file!.id)).not.toBeNull();
    expect(await readPrivateFileFor(admin, d!.file!.id)).toBeNull();
    // An admin editing it cannot lift the restriction.
    expect(await readPrivateFileFor(editor, d!.file!.id)).toBeNull();
  });

  it("keeps the previous file when one is replaced", async () => {
    const made = await saveDocument(req(), owner, null, doc());
    if (!made.ok) throw new Error("save");
    const first = (await getDocument(owner, made.id))!.file!.id;
    await saveDocument(req(), owner, made.id, doc({ version: "2.0", file: pdf("contract-v2.pdf") }));
    const after = await getDocument(owner, made.id);
    expect(after!.file!.id).not.toBe(first);
    expect((await listAttachments(owner, "document", made.id)).map((a) => a.id)).toContain(first);
  });

  it("does not let editors or viewers see documents at all", async () => {
    await expect(listDocuments(editor, { q: "", category: "", status: "", attention: "", page: 1 })).rejects.toMatchObject({ status: 403 });
    await expect(listDocuments(viewer, { q: "", category: "", status: "", attention: "", page: 1 })).rejects.toMatchObject({ status: 403 });
  });

  it("flags documents for review and expiry on the dashboard", async () => {
    await saveDocument(req(), owner, null, doc({ title: "Insurance", expiryDate: addDays(today(), 20) }));
    await saveDocument(req(), owner, null, doc({ title: "Lease", reviewDate: addDays(today(), -1) }));
    const summary = await documentSummary(owner);
    expect(summary).toMatchObject({ total: 2, reviewDue: 1, expiringSoon: 1, expired: 0 });
  });
});

describe("contacts and vendors", () => {
  const contact = (overrides: Partial<Parameters<typeof saveContact>[3]> = {}) => ({
    name: "Dana Attorney",
    organization: "Law Office",
    kind: "person",
    contactType: "attorney",
    email: "dana@law.example",
    phone: "(512) 555-0100",
    website: "law.example",
    address: "",
    relationship: "active",
    followUpDate: "",
    notes: "",
    ...overrides,
  });

  it("validates and saves, and keeps them from roles without access", async () => {
    expect((await saveContact(req(), owner, null, contact({ email: "not-an-email" }))).ok).toBe(false);
    const made = await saveContact(req(), relations, null, contact());
    expect(made.ok).toBe(true);
    await expect(listContacts(editor, { q: "", type: "", relationship: "", followUp: "", page: 1 })).rejects.toMatchObject({ status: 403 });
  });

  it("turns an inquiry into a contact once", async () => {
    db.db.prepare("INSERT INTO inquiries (kind, name, email, company, details, status, created_at, updated_at) VALUES ('supplier','Sam','sam@supply.example','Grow Supply','{}','new','x','x')").run();
    const first = await contactFromInquiry(req(), owner, 1);
    const second = await contactFromInquiry(req(), owner, 1);
    expect(first).not.toBeNull();
    expect(second).toBe(first);
  });

  it("counts follow-ups due for the dashboard", async () => {
    await saveContact(req(), owner, null, contact({ followUpDate: addDays(today(), 2) }));
    await saveVendor(req(), owner, null, { name: "LED Co", category: "lighting", status: "contacted", contactName: "", email: "", phone: "", website: "", notes: "", followUpDate: addDays(today(), 1), contactId: "" });
    const summary = await directorySummary(owner);
    expect(summary?.followUpsDue).toHaveLength(2);
  });
});

describe("inquiry workflow", () => {
  it("assigns, marks unread, keeps note history, and deletes cleanly", async () => {
    db.db.prepare("INSERT INTO inquiries (kind, name, email, details, status, created_at, updated_at) VALUES ('general','Lee','lee@example.com','{}','new','x','x')").run();
    expect((await updateInquiry(req(), owner, 1, { status: "contact_required", notes: "", assignedTo: String(relations.id) })).ok).toBe(true);
    expect((await getInquiry(owner, 1))?.assigneeName).toBe("relations person");
    await markInquiryUnread(req(), owner, 1);
    expect((await getInquiry(owner, 1))?.status).toBe("new");
    await addNote(req(), relations, "inquiry", 1, "Left a voicemail.");
    await addNote(req(), relations, "inquiry", 1, "They called back.");
    expect((await listNotes(owner, "inquiry", 1)).map((n) => n.body)).toEqual(["They called back.", "Left a voicemail."]);
    const t = await saveTask(req(), owner, null, task({ title: "Reply to Lee", relatedType: "inquiry", relatedId: "1" }));
    if (!t.ok) throw new Error("task");
    expect(await deleteInquiry(req(), owner, 1)).toBe(true);
    expect((await getTask(owner, t.id))?.relatedId).toBeNull();
    expect((db.db.prepare("SELECT COUNT(*) n FROM record_notes").get() as { n: number }).n).toBe(0);
  });
});
