// Phase 7: backups are proven by restoring them, not just by exporting.

import { beforeEach, describe, expect, it } from "vitest";

import {
  backupBytes,
  createBackup,
  exportModule,
  getBackup,
  importBackupFile,
  listBackups,
  restoreBackup,
  verifyBytes,
  verifyStoredBackup,
} from "~/lib/admin/backup.server";
import { saveExpense } from "~/lib/admin/finance.server";
import { createUser } from "~/lib/admin/people.server";
import { saveNewsPost } from "~/lib/admin/publishing.server";
import { attachFile, readPrivateFileFor, todayInCompanyZone } from "~/lib/admin/records.server";
import { saveTask } from "~/lib/admin/tasks.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

let db: TestD1;
let owner: AdminUser;
let admin: AdminUser;
let ownerCookie: string;
const req = () => siteRequest("/admin", { method: "POST" });
const count = (t: string) => (db.db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n;
const pdf = (text = "receipt") => new File([new TextEncoder().encode(`%PDF-1.4\n% ${text}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF`)], "receipt.pdf", { type: "application/pdf" });

async function seed() {
  await saveNewsPost(req(), owner, null, { title: "Original article", slug: "", category: "business", excerpt: "Where things stand.", body: "A real article body that is long enough to publish.", coverMediaId: null, coverAlt: "", status: "published", publishedAt: "" });
  await saveTask(req(), owner, null, { title: "Original task", description: "", status: "not_started", priority: "normal", category: "formation", dueDate: "", assigneeId: "" });
  const e = await saveExpense(req(), owner, null, {
    date: todayInCompanyZone(), description: "Original expense", category: "supplies", vendorId: "", vendorName: "Shop", amount: "10.00", paymentMethod: "card",
    reference: "", status: "paid", reimbursable: false, reimbursedOn: "", taxNotes: "", asset: "", notes: "", budgetItemId: "",
  });
  if (!e.ok) throw new Error("expense");
  await attachFile(req(), owner, "expense", e.id, pdf("original receipt"));
  return e.id;
}

beforeEach(async () => {
  db = await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  ownerCookie = setup.cookie.split(";")[0];
  owner = (await getUser(siteRequest("/admin", { cookie: ownerCookie })))!;
  const made = await createUser(req(), owner, { name: "Ada Admin", email: "admin@example.com", role: "admin", password: "another-long-passphrase-77" });
  if (!made.ok) throw new Error("user");
  admin = { id: made.id, email: "admin@example.com", name: "Ada Admin", role: "admin", disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: false } as AdminUser;
});

describe("creating and verifying", () => {
  it("stores a compressed, fingerprinted backup that verifies", async () => {
    await seed();
    const b = await createBackup(owner, "manual", { label: "Test" });
    expect(b.counts.news_posts).toBe(count("news_posts"));
    expect(b.counts.expenses).toBe(1);
    expect(b.counts.media_chunks).toBeUndefined();
    expect(b.contentSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(b.compressedBytes).toBeLessThan(b.sizeBytes);
    const v = await verifyStoredBackup(req(), owner, b.id);
    expect(v.ok).toBe(true);
    expect((await getBackup(b.id))?.verifyOk).toBe(true);
  });

  it("never includes sessions, codes or the audit log", async () => {
    await seed();
    const b = await createBackup(owner, "manual");
    const v = await verifyBytes((await backupBytes(b.id))!);
    if (!v.ok) throw new Error("verify");
    expect(Object.keys(v.doc.tables)).not.toContain("sessions");
    expect(Object.keys(v.doc.tables)).not.toContain("activity_log");
    expect(Object.keys(v.doc.tables)).not.toContain("login_challenges");
  });

  it("detects a tampered or damaged backup", async () => {
    await seed();
    const b = await createBackup(owner, "manual");
    const bytes = (await backupBytes(b.id))!;
    // Change one record inside the file, re-compress, and check it again.
    const json = await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    const tampered = json.replace("Original expense", "Changed expense");
    const gz = new Uint8Array(await new Response(new Blob([tampered]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    const v = await verifyBytes(gz);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.problems.join(" ")).toMatch(/fingerprint/);
    // Truncated file.
    expect((await verifyBytes(bytes.subarray(0, 40))).ok).toBe(false);
    // Uploading the tampered file is refused.
    expect((await importBackupFile(req(), owner, gz, "bad.json.gz")).ok).toBe(false);
  });
});

describe("restoring", () => {
  it("brings back deleted and changed records, with a checkpoint first, and keeps the audit log", async () => {
    const expenseId = await seed();
    const backup = await createBackup(owner, "manual", { includeFiles: true });
    const newsBefore = count("news_posts");
    const auditBefore = count("activity_log");

    // Damage: delete, change and add records.
    db.db.prepare("DELETE FROM news_posts").run();
    db.db.prepare("UPDATE tasks SET title = 'Wrong title'").run();
    await saveTask(req(), owner, null, { title: "Added after the backup", description: "", status: "not_started", priority: "normal", category: "formation", dueDate: "", assigneeId: "" });
    db.db.prepare("DELETE FROM private_file_chunks").run();

    const r = await restoreBackup(req(), owner, backup.id);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    expect(count("news_posts")).toBe(newsBefore);
    expect((db.db.prepare("SELECT COUNT(*) n FROM news_posts WHERE title = ?").get("Original article") as { n: number }).n).toBe(1);
    expect((db.db.prepare("SELECT title FROM tasks").all() as { title: string }[]).map((t) => t.title)).toEqual(["Original task"]);
    // The receipt file's bytes came back too (complete backup).
    const [attachment] = db.db.prepare("SELECT file_id FROM attachments WHERE entity_type = 'expense' AND entity_id = ?").all(expenseId) as { file_id: number }[];
    const file = await readPrivateFileFor(owner, attachment.file_id);
    expect(file).not.toBeNull();

    // A recovery checkpoint of the damaged state exists, and it can be restored too.
    const checkpoint = await getBackup(r.checkpointId);
    expect(checkpoint?.kind).toBe("checkpoint");
    expect(checkpoint?.counts.news_posts).toBe(0);

    // The audit log was not rewritten: it only grew.
    expect(count("activity_log")).toBeGreaterThan(auditBefore);
    expect((db.db.prepare("SELECT summary FROM activity_log ORDER BY id DESC LIMIT 1").get() as { summary: string }).summary).toMatch(/restored backup/);
    // Everyone is signed out.
    expect(count("sessions")).toBe(0);
    expect(await getUser(siteRequest("/admin", { cookie: ownerCookie }))).toBeNull();
  });

  it("undoing a restore with its checkpoint returns to the state before", async () => {
    await seed();
    const backup = await createBackup(owner, "manual");
    await saveTask(req(), owner, null, { title: "Made after the backup", description: "", status: "not_started", priority: "normal", category: "formation", dueDate: "", assigneeId: "" });
    const r = await restoreBackup(req(), owner, backup.id);
    if (!r.ok) throw new Error(r.error);
    expect(count("tasks")).toBe(1);
    const undo = await restoreBackup(req(), owner, r.checkpointId);
    expect(undo.ok).toBe(true);
    expect(count("tasks")).toBe(2);
  });

  it("is for owners only", async () => {
    const backup = await createBackup(owner, "manual");
    const r = await restoreBackup(req(), admin, backup.id);
    expect(r.ok).toBe(false);
  });

  it("refuses a damaged stored backup and changes nothing", async () => {
    await seed();
    const backup = await createBackup(owner, "manual");
    db.db.prepare("UPDATE backup_chunks SET data = ? WHERE backup_id = ?").run(new Uint8Array([1, 2, 3]), backup.id);
    db.db.prepare("DELETE FROM news_posts").run();
    const r = await restoreBackup(req(), owner, backup.id);
    expect(r.ok).toBe(false);
    expect(count("news_posts")).toBe(0);
    expect((await listBackups(owner)).filter((b) => b.kind === "checkpoint")).toHaveLength(0);
  });

  it("an uploaded (downloaded earlier) backup file can be restored", async () => {
    await seed();
    const b = await createBackup(owner, "manual");
    const newsBefore = count("news_posts");
    const file = (await backupBytes(b.id))!;
    db.db.prepare("DELETE FROM news_posts").run();
    const imported = await importBackupFile(req(), owner, file, "retreats-backup.json.gz");
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect((await restoreBackup(req(), owner, imported.id)).ok).toBe(true);
    expect(count("news_posts")).toBe(newsBefore);
  });
});

describe("module exports", () => {
  it("never include passwords or two-step secrets", async () => {
    const json = await exportModule(req(), owner, "people");
    expect(json).not.toBeNull();
    expect(json).not.toContain("password_hash");
    expect(json).not.toContain("pbkdf2");
    expect(json).toContain("founder@example.com");
  });
});
