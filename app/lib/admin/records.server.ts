// Building blocks shared by the company-management modules (tasks, journal,
// documents, contacts, vendors, inquiries):
//
//   • private files: stored in the database in chunks, like website media,
//     but NEVER public. They are served only by /admin/files/<id>, and only
//     to someone allowed to see the record the file belongs to.
//   • attachments: files hung on any record.
//   • notes: dated notes on any record, kept as a history (never overwritten).
//   • dates: "today" in the company's time zone, and date validation.

import { assertCan, can, recordActivity, type AdminUser, type Capability } from "~/lib/auth.server";
import { all, database, first, nowIso, run } from "~/lib/db.server";
import { isPdf, sniffImage } from "~/lib/admin/media.server";
import { sha256Hex } from "~/lib/security.server";

// ── Records and who may touch them ───────────────────────────────────────────

export const ENTITY_TYPES = ["task", "journal", "document", "contact", "vendor", "inquiry", "expense", "budget_item", "contribution", "asset", "compliance", "risk", "incident", "event", "product", "license", "inspection", "corrective_action", "alert", "authority", "research", "contract", "insurance", "ip", "person", "facility", "production", "tax", "ownership"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

const ACCESS: Record<EntityType, { read: Capability; write: Capability; table: string; label: string }> = {
  task: { read: "tasks.read", write: "tasks.write", table: "tasks", label: "task" },
  journal: { read: "journal.read", write: "journal.write", table: "journal_entries", label: "journal entry" },
  document: { read: "documents.read", write: "documents.write", table: "documents", label: "document" },
  contact: { read: "contacts.read", write: "contacts.write", table: "contacts", label: "contact" },
  vendor: { read: "contacts.read", write: "contacts.write", table: "vendors", label: "vendor" },
  inquiry: { read: "inquiries.read", write: "inquiries.write", table: "inquiries", label: "inquiry" },
  expense: { read: "finance.read", write: "finance.write", table: "expenses", label: "expense" },
  budget_item: { read: "finance.read", write: "finance.write", table: "budget_items", label: "budget line" },
  contribution: { read: "finance.read", write: "finance.write", table: "contributions", label: "contribution" },
  asset: { read: "operations.read", write: "operations.write", table: "assets", label: "asset" },
  compliance: { read: "operations.read", write: "operations.write", table: "compliance_items", label: "compliance item" },
  risk: { read: "operations.read", write: "operations.write", table: "risks", label: "risk" },
  incident: { read: "operations.read", write: "operations.write", table: "incidents", label: "incident" },
  event: { read: "tasks.read", write: "tasks.write", table: "calendar_events", label: "calendar event" },
  // Files in a product's compliance file (label artwork, certificates of analysis).
  product: { read: "content.read", write: "content.write", table: "products", label: "product" },
  license: { read: "operations.read", write: "operations.write", table: "licenses", label: "license" },
  inspection: { read: "operations.read", write: "operations.write", table: "inspections", label: "inspection" },
  corrective_action: { read: "operations.read", write: "operations.write", table: "corrective_actions", label: "corrective action" },
  alert: { read: "operations.read", write: "operations.write", table: "regulatory_alerts", label: "regulatory alert" },
  authority: { read: "operations.read", write: "operations.write", table: "legal_authorities", label: "legal authority" },
  research: { read: "operations.read", write: "operations.write", table: "research_questions", label: "research question" },
  contract: { read: "documents.read", write: "documents.write", table: "contracts", label: "contract" },
  insurance: { read: "documents.read", write: "documents.write", table: "insurance_policies", label: "insurance policy" },
  ip: { read: "documents.read", write: "documents.write", table: "ip_assets", label: "intellectual property" },
  person: { read: "users.manage", write: "users.manage", table: "people_records", label: "person" },
  facility: { read: "operations.read", write: "operations.write", table: "facilities", label: "facility" },
  production: { read: "operations.read", write: "operations.write", table: "production_plans", label: "production plan" },
  tax: { read: "finance.read", write: "finance.write", table: "tax_filings", label: "tax filing" },
  ownership: { read: "finance.read", write: "compliance.manage", table: "ownership", label: "owner" },
};

export const isEntityType = (value: unknown): value is EntityType => (ENTITY_TYPES as readonly unknown[]).includes(value);
export const entityAccess = (type: EntityType) => ACCESS[type];

/**
 * Whether this person may see this particular record. Beyond the role, two
 * records are tighter: journal entries marked "owners only" and documents
 * marked restricted need "documents.restricted".
 */
export async function canSeeRecord(actor: AdminUser, type: EntityType, id: number): Promise<boolean> {
  if (!can(actor, ACCESS[type].read)) return false;
  if (type === "journal") {
    const row = await first<{ visibility: string }>("SELECT visibility FROM journal_entries WHERE id = ?", id);
    return Boolean(row) && (row!.visibility === "team" || can(actor, "documents.restricted"));
  }
  if (type === "document") {
    const row = await first<{ restricted: number }>("SELECT restricted FROM documents WHERE id = ?", id);
    return Boolean(row) && (row!.restricted === 0 || can(actor, "documents.restricted"));
  }
  return Boolean(await first(`SELECT id FROM ${ACCESS[type].table} WHERE id = ?`, id));
}

async function assertCanSee(actor: AdminUser, type: EntityType, id: number): Promise<void> {
  if (!(await canSeeRecord(actor, type, id))) throw new Response("Not found", { status: 404 });
}

// ── Dates ────────────────────────────────────────────────────────────────────

/** The company works in Texas, so "today" and "overdue" follow Central time. */
export const COMPANY_TIME_ZONE = "America/Chicago";

export function todayInCompanyZone(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: COMPANY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** A YYYY-MM-DD date that really exists, or null for blank. Returns undefined when invalid. */
export function parseDate(value: string): string | null | undefined {
  const v = value.trim();
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? undefined : v;
}

export { formatDay } from "~/lib/admin/company";

// ── Pagination ───────────────────────────────────────────────────────────────

export const PAGE_SIZE = 25;
export const pageOf = (value: string | null) => Math.max(1, Math.min(10_000, Number(value) || 1));
export const pagesFor = (total: number) => Math.max(1, Math.ceil(total / PAGE_SIZE));

/** A LIKE pattern for a search box, with the wildcards in the input escaped. */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// ── Private files ────────────────────────────────────────────────────────────

export const MAX_PRIVATE_FILE_BYTES = 10 * 1024 * 1024;
const CHUNK_BYTES = 1024 * 1024;

export type PrivateFile = { id: number; filename: string; contentType: string; size: number; createdAt: string };

function safeName(name: string, extension: string): string {
  const base = name
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .toLowerCase();
  return `${base || "file"}.${extension}`;
}

/**
 * Stores an uploaded PDF or image privately. The type is decided from the
 * file's own bytes, never its name, so a renamed program cannot slip in.
 */
export async function storePrivateFile(actor: AdminUser, file: unknown): Promise<{ ok: true; file: PrivateFile } | { ok: false; error: string }> {
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file to upload." };
  if (file.size > MAX_PRIVATE_FILE_BYTES) return { ok: false, error: `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 10 MB.` };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = isPdf(bytes);
  const image = pdf ? null : sniffImage(bytes);
  if (!pdf && !image) return { ok: false, error: "Only PDF files and PNG, JPEG, WebP, GIF or AVIF images can be uploaded." };
  const contentType = pdf ? "application/pdf" : image!.contentType;
  const extension = pdf ? "pdf" : image!.extension;

  const db = await database();
  const filename = safeName(file.name, extension);
  const inserted = await db
    .prepare("INSERT INTO private_files (filename, content_type, size, sha256, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(filename, contentType, bytes.length, await sha256Hex(bytes), actor.id, nowIso())
    .run();
  const id = Number(inserted.meta.last_row_id);
  try {
    for (let seq = 0, offset = 0; offset < bytes.length; seq += 1, offset += CHUNK_BYTES) {
      await db.prepare("INSERT INTO private_file_chunks (file_id, seq, data) VALUES (?, ?, ?)").bind(id, seq, bytes.slice(offset, offset + CHUNK_BYTES)).run();
    }
  } catch (error) {
    await db.prepare("DELETE FROM private_files WHERE id = ?").bind(id).run();
    console.error("private file could not be stored", error);
    return { ok: false, error: "The file could not be stored. Please try again." };
  }
  return { ok: true, file: { id, filename, contentType, size: bytes.length, createdAt: nowIso() } };
}

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) return Uint8Array.from(value as number[]);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return new Uint8Array();
}

/**
 * A private file for download, only if this person may see a record it
 * belongs to (a document, or an attachment on a task, entry, contact…).
 * A file that belongs to nothing is shown to no one.
 */
export async function readPrivateFileFor(
  actor: AdminUser,
  id: number,
): Promise<{ filename: string; contentType: string; bytes: Uint8Array } | null> {
  const owners = await all<{ entity_type: string; entity_id: number }>(
    `SELECT 'document' AS entity_type, id AS entity_id FROM documents WHERE file_id = ?
     UNION ALL SELECT entity_type, entity_id FROM attachments WHERE file_id = ?`,
    id,
    id,
  );
  let allowed = false;
  for (const o of owners) {
    if (isEntityType(o.entity_type) && (await canSeeRecord(actor, o.entity_type, o.entity_id))) {
      allowed = true;
      break;
    }
  }
  if (!allowed) return null;
  const row = await first<{ filename: string; content_type: string; size: number }>("SELECT filename, content_type, size FROM private_files WHERE id = ?", id);
  if (!row) return null;
  const chunks = await all<{ data: unknown }>("SELECT data FROM private_file_chunks WHERE file_id = ? ORDER BY seq", id);
  const bytes = new Uint8Array(row.size);
  let offset = 0;
  for (const chunk of chunks) {
    const piece = toBytes(chunk.data);
    if (offset + piece.length > bytes.length) return null;
    bytes.set(piece, offset);
    offset += piece.length;
  }
  return offset === row.size ? { filename: row.filename, contentType: row.content_type, bytes } : null;
}

// ── Attachments ──────────────────────────────────────────────────────────────

export type Attachment = PrivateFile & { attachmentId: number };

export async function listAttachments(actor: AdminUser, type: EntityType, id: number): Promise<Attachment[]> {
  await assertCanSee(actor, type, id);
  const rows = await all<{ attachment_id: number; id: number; filename: string; content_type: string; size: number; created_at: string }>(
    `SELECT a.id AS attachment_id, f.id, f.filename, f.content_type, f.size, a.created_at
     FROM attachments a JOIN private_files f ON f.id = a.file_id
     WHERE a.entity_type = ? AND a.entity_id = ? ORDER BY a.created_at`,
    type,
    id,
  );
  return rows.map((r) => ({ attachmentId: r.attachment_id, id: r.id, filename: r.filename, contentType: r.content_type, size: r.size, createdAt: r.created_at }));
}

export async function attachFile(request: Request, actor: AdminUser, type: EntityType, id: number, file: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  assertCan(actor, ACCESS[type].write);
  await assertCanSee(actor, type, id);
  const stored = await storePrivateFile(actor, file);
  if (!stored.ok) return stored;
  await run("INSERT INTO attachments (entity_type, entity_id, file_id, created_by, created_at) VALUES (?, ?, ?, ?, ?)", type, id, stored.file.id, actor.id, nowIso());
  await recordActivity(request, actor, "attached", type, String(id), `Attached “${stored.file.filename}” to a ${ACCESS[type].label}.`);
  return { ok: true };
}

export async function removeAttachment(request: Request, actor: AdminUser, type: EntityType, id: number, attachmentId: number): Promise<boolean> {
  assertCan(actor, ACCESS[type].write);
  await assertCanSee(actor, type, id);
  const row = await first<{ file_id: number; filename: string }>(
    "SELECT a.file_id, f.filename FROM attachments a JOIN private_files f ON f.id = a.file_id WHERE a.id = ? AND a.entity_type = ? AND a.entity_id = ?",
    attachmentId,
    type,
    id,
  );
  if (!row) return false;
  await run("DELETE FROM attachments WHERE id = ?", attachmentId);
  // Remove the file itself once nothing refers to it any more.
  const stillUsed = await first("SELECT 1 FROM attachments WHERE file_id = ? UNION ALL SELECT 1 FROM documents WHERE file_id = ?", row.file_id, row.file_id);
  if (!stillUsed) await run("DELETE FROM private_files WHERE id = ?", row.file_id);
  await recordActivity(request, actor, "removed attachment", type, String(id), `Removed “${row.filename}” from a ${ACCESS[type].label}.`);
  return true;
}

/** Deletes every attachment of a record (when the record itself is deleted). */
export async function deleteAttachmentsOf(type: EntityType, id: number): Promise<void> {
  const files = await all<{ file_id: number }>("SELECT file_id FROM attachments WHERE entity_type = ? AND entity_id = ?", type, id);
  await run("DELETE FROM attachments WHERE entity_type = ? AND entity_id = ?", type, id);
  await run("DELETE FROM record_notes WHERE entity_type = ? AND entity_id = ?", type, id);
  for (const f of files) {
    const stillUsed = await first("SELECT 1 FROM attachments WHERE file_id = ? UNION ALL SELECT 1 FROM documents WHERE file_id = ?", f.file_id, f.file_id);
    if (!stillUsed) await run("DELETE FROM private_files WHERE id = ?", f.file_id);
  }
}

// ── Notes (history) ──────────────────────────────────────────────────────────

export type Note = { id: number; body: string; userName: string; createdAt: string };

export async function listNotes(actor: AdminUser, type: EntityType, id: number): Promise<Note[]> {
  await assertCanSee(actor, type, id);
  const rows = await all<{ id: number; body: string; user_name: string; created_at: string }>(
    "SELECT id, body, user_name, created_at FROM record_notes WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC, id DESC",
    type,
    id,
  );
  return rows.map((r) => ({ id: r.id, body: r.body, userName: r.user_name, createdAt: r.created_at }));
}

export async function addNote(request: Request, actor: AdminUser, type: EntityType, id: number, bodyInput: string): Promise<{ ok: true } | { ok: false; error: string }> {
  assertCan(actor, ACCESS[type].write);
  await assertCanSee(actor, type, id);
  const body = bodyInput.trim();
  if (!body) return { ok: false, error: "Write a note first." };
  if (body.length > 4000) return { ok: false, error: "Notes can be up to 4,000 characters." };
  await run("INSERT INTO record_notes (entity_type, entity_id, body, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?)", type, id, body, actor.id, actor.name, nowIso());
  await recordActivity(request, actor, "noted", type, String(id), `Added a note to a ${ACCESS[type].label}.`);
  return { ok: true };
}

// ── The people who can be given work ─────────────────────────────────────────

export async function activeTeam(): Promise<{ id: number; name: string }[]> {
  return all<{ id: number; name: string }>("SELECT id, name FROM users WHERE disabled = 0 ORDER BY name");
}
