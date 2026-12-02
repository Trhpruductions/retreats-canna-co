// Backups and recovery.
//
// A backup is a JSON document of the company's records (and, for a complete
// backup, the uploaded files), gzip-compressed and stored in the database in
// chunks, with two fingerprints: SHA-256 of the records themselves, and of the
// compressed file. Verify recomputes both. Backups are listed in a history,
// can be downloaded (password required) and restored.
//
// Restore (owners only, password + typed confirmation):
//   1. the backup is verified first; a damaged or newer-format backup is refused;
//   2. a recovery checkpoint of the current state is saved automatically;
//   3. every backed-up table is brought to the backup's state in ONE database
//      transaction (all or nothing): rows not in the backup are removed, rows
//      in it are written in place (updated, not deleted and re-inserted, so
//      audit-log attribution is kept);
//   4. everyone is signed out (passwords may have changed), and it is logged.
//
// Never restored, never overwritten: the audit log (append-only), sign-in
// sessions and one-time codes, and the monitoring logs. A data-only backup
// leaves the stored file contents as they are.

import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, database, first, migrationStatus, nowIso, run } from "~/lib/db.server";
import { buildInfo } from "~/lib/health.server";
import { sha256Hex } from "~/lib/security.server";

export const BACKUP_FORMAT = "retreats-canna-co-backup";
const FORMAT_VERSION = 1;
const CHUNK = 900 * 1024;

/** Company records, in parent → child order. */
const DATA_TABLES = [
  "users",
  "settings",
  "categories",
  "media",
  "products",
  "news_posts",
  "announcements",
  "faqs",
  "content_overrides",
  "content_drafts",
  "content_revisions",
  "seo_overrides",
  "inquiries",
  "launch_signups",
  "members",
  "member_saved_products",
  "contacts",
  "vendors",
  "private_files",
  "attachments",
  "record_notes",
  "tasks",
  "task_events",
  "journal_entries",
  "documents",
  "budget_items",
  "expenses",
  "contributions",
  "assets",
  "asset_maintenance",
  "compliance_items",
  "calendar_events",
  "risks",
  "incidents",
  "product_compliance",
  "product_ingredients",
  "product_tests",
  "product_reviews",
  "licenses",
  "license_products",
  "inspections",
  "corrective_actions",
  "regulatory_alerts",
  "alert_products",
  "legal_authorities",
  "authority_products",
  "research_questions",
  "research_question_authorities",
  "company_profile",
  "ownership",
  "contracts",
  "insurance_policies",
  "ip_assets",
  "people_records",
  "facilities",
  "production_plans",
  "tax_filings",
  "vendor_verifications",
  "ai_conversations",
] as const;
/** The bytes of uploaded files: included only in a complete backup. */
const FILE_TABLES = ["media_chunks", "private_file_chunks"] as const;

export const NOT_RESTORED = ["activity_log (audit log, append-only)", "sign-in sessions and codes", "error, email and sign-in monitoring"];

type TablePayload = { columns: string[]; rows: unknown[][] };
export type BackupDocument = {
  format: typeof BACKUP_FORMAT;
  version: number;
  createdAt: string;
  kind: string;
  includesFiles: boolean;
  schemaVersion: number;
  build: { commit: string; builtAt: string };
  counts: Record<string, number>;
  contentSha256: string;
  tables: Record<string, TablePayload>;
};

export type BackupSummary = {
  id: number;
  createdAt: string;
  kind: "manual" | "automatic" | "checkpoint" | "uploaded";
  label: string;
  includesFiles: boolean;
  sizeBytes: number;
  compressedBytes: number;
  contentSha256: string;
  fileSha256: string;
  counts: Record<string, number>;
  schemaVersion: number;
  userName: string;
  verifiedAt: string | null;
  verifyOk: boolean | null;
};

// ── Encoding ─────────────────────────────────────────────────────────────────

const toB64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function encodeValue(v: unknown): unknown {
  if (v instanceof ArrayBuffer) return { $b64: toB64(new Uint8Array(v)) };
  if (ArrayBuffer.isView(v)) return { $b64: toB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (Array.isArray(v)) return { $b64: toB64(Uint8Array.from(v as number[])) }; // D1 returns BLOBs as number arrays
  return v;
}
function decodeValue(v: unknown): unknown {
  if (v && typeof v === "object" && "$b64" in (v as Record<string, unknown>)) return fromB64(String((v as { $b64: string }).$b64));
  return v;
}

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

const contentHash = (tables: Record<string, TablePayload>) => sha256Hex(JSON.stringify(tables));

async function existingTables(): Promise<Set<string>> {
  const rows = await all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'");
  return new Set(rows.map((r) => r.name));
}

// ── Create ───────────────────────────────────────────────────────────────────

async function snapshot(includeFiles: boolean): Promise<{ tables: Record<string, TablePayload>; counts: Record<string, number> }> {
  const present = await existingTables();
  const tables: Record<string, TablePayload> = {};
  const counts: Record<string, number> = {};
  for (const name of [...DATA_TABLES, ...(includeFiles ? FILE_TABLES : [])]) {
    if (!present.has(name)) continue;
    const columns = (await all<{ name: string }>(`SELECT name FROM pragma_table_info('${name}') ORDER BY cid`)).map((c) => c.name);
    const rows = await all<Record<string, unknown>>(`SELECT * FROM ${name}`);
    tables[name] = { columns, rows: rows.map((r) => columns.map((c) => encodeValue(r[c]))) };
    counts[name] = rows.length;
  }
  return { tables, counts };
}

export type BackupKind = BackupSummary["kind"];

/** Makes and stores a backup. `actor` null = the automatic daily backup. */
export async function createBackup(actor: AdminUser | null, kind: BackupKind, options: { includeFiles?: boolean; label?: string } = {}): Promise<BackupSummary> {
  if (actor) assertCan(actor, "export");
  const includeFiles = Boolean(options.includeFiles);
  const { tables, counts } = await snapshot(includeFiles);
  const schemaVersion = Math.max(0, ...(await migrationStatus()).applied);
  const doc: BackupDocument = {
    format: BACKUP_FORMAT,
    version: FORMAT_VERSION,
    createdAt: nowIso(),
    kind,
    includesFiles: includeFiles,
    schemaVersion,
    build: { commit: buildInfo().commit, builtAt: buildInfo().builtAt },
    counts,
    contentSha256: await contentHash(tables),
    tables,
  };
  return storeDocument(actor, kind, doc, options.label ?? "");
}

async function storeDocument(actor: AdminUser | null, kind: BackupKind, doc: BackupDocument, label: string): Promise<BackupSummary> {
  const json = JSON.stringify(doc);
  const gz = await gzip(json);
  const fileSha = await sha256Hex(gz);
  const made = await run(
    `INSERT INTO backups (created_at, kind, label, includes_files, size_bytes, compressed_bytes, content_sha256, file_sha256, row_counts, schema_version, created_by, user_name, verified_at, verify_ok)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    nowIso(),
    kind,
    label.slice(0, 200),
    doc.includesFiles ? 1 : 0,
    new TextEncoder().encode(json).length,
    gz.length,
    doc.contentSha256,
    fileSha,
    JSON.stringify(doc.counts),
    doc.schemaVersion,
    actor?.id ?? null,
    actor?.name ?? (kind === "automatic" ? "Automatic daily backup" : ""),
    nowIso(),
  );
  for (let seq = 0, off = 0; off < gz.length; seq++, off += CHUNK) {
    await run("INSERT INTO backup_chunks (backup_id, seq, data) VALUES (?, ?, ?)", made.id, seq, gz.subarray(off, off + CHUNK));
  }
  await prune();
  return (await getBackup(made.id))!;
}

/** Keeps storage bounded: the last 7 automatic backups and the last 5 checkpoints. Manual and uploaded ones stay until deleted. */
async function prune(): Promise<void> {
  for (const [kind, keep] of [["automatic", 7], ["checkpoint", 5]] as const) {
    await run(`DELETE FROM backups WHERE kind = ? AND id NOT IN (SELECT id FROM backups WHERE kind = ? ORDER BY id DESC LIMIT ${keep})`, kind, kind);
  }
}

// ── Read ─────────────────────────────────────────────────────────────────────

type BackupRow = {
  id: number;
  created_at: string;
  kind: BackupKind;
  label: string;
  includes_files: number;
  size_bytes: number;
  compressed_bytes: number;
  content_sha256: string;
  file_sha256: string;
  row_counts: string;
  schema_version: number;
  user_name: string;
  verified_at: string | null;
  verify_ok: number | null;
};

const toSummary = (r: BackupRow): BackupSummary => ({
  id: r.id,
  createdAt: r.created_at,
  kind: r.kind,
  label: r.label,
  includesFiles: r.includes_files === 1,
  sizeBytes: r.size_bytes,
  compressedBytes: r.compressed_bytes,
  contentSha256: r.content_sha256,
  fileSha256: r.file_sha256,
  counts: JSON.parse(r.row_counts || "{}") as Record<string, number>,
  schemaVersion: r.schema_version,
  userName: r.user_name,
  verifiedAt: r.verified_at,
  verifyOk: r.verify_ok === null ? null : r.verify_ok === 1,
});

export async function listBackups(actor: AdminUser): Promise<BackupSummary[]> {
  assertCan(actor, "export");
  return (await all<BackupRow>("SELECT * FROM backups ORDER BY id DESC LIMIT 100")).map(toSummary);
}

export async function getBackup(id: number): Promise<BackupSummary | null> {
  const row = await first<BackupRow>("SELECT * FROM backups WHERE id = ?", id);
  return row ? toSummary(row) : null;
}

/** The stored compressed file, reassembled. */
export async function backupBytes(id: number): Promise<Uint8Array | null> {
  const rows = await all<{ data: unknown }>("SELECT data FROM backup_chunks WHERE backup_id = ? ORDER BY seq", id);
  if (!rows.length) return null;
  const parts = rows.map((r) => {
    const v = r.data;
    return v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : Uint8Array.from(v as number[]);
  });
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

// ── Verify ───────────────────────────────────────────────────────────────────

export type VerifyResult = { ok: true; doc: BackupDocument; details: string[] } | { ok: false; problems: string[] };

/** Checks a backup file end to end: decompresses, parses, and recomputes the fingerprints and counts. */
export async function verifyBytes(gz: Uint8Array, expectedFileSha?: string): Promise<VerifyResult> {
  const problems: string[] = [];
  const details: string[] = [];
  const fileSha = await sha256Hex(gz);
  if (expectedFileSha && fileSha !== expectedFileSha) problems.push("The stored file's fingerprint does not match: the file has changed or is damaged.");
  let doc: BackupDocument;
  try {
    doc = JSON.parse(await gunzip(gz)) as BackupDocument;
  } catch {
    return { ok: false, problems: [...problems, "The file could not be opened as a backup (not gzip JSON, or damaged)."] };
  }
  if (doc.format !== BACKUP_FORMAT) return { ok: false, problems: [...problems, "This is not a Retreats Canna Co. backup file."] };
  if (doc.version > FORMAT_VERSION) problems.push(`The backup was made by a newer version of the site (format ${doc.version}).`);
  const current = Math.max(0, ...(await migrationStatus()).expected);
  if (doc.schemaVersion > current) problems.push(`The backup has database version ${doc.schemaVersion}, newer than this site's ${current}. Deploy the newer site first.`);
  if ((await contentHash(doc.tables ?? {})) !== doc.contentSha256) problems.push("The records do not match the backup's fingerprint: the contents have been changed or damaged.");
  for (const [name, t] of Object.entries(doc.tables ?? {})) {
    if (t.rows.length !== doc.counts?.[name]) problems.push(`Table ${name}: ${t.rows.length} rows, but the backup says ${doc.counts?.[name]}.`);
    if (t.rows.some((r) => r.length !== t.columns.length)) problems.push(`Table ${name}: a row has the wrong number of values.`);
  }
  if (problems.length) return { ok: false, problems };
  details.push(`File fingerprint (SHA-256): ${fileSha}`);
  details.push(`Records fingerprint (SHA-256): ${doc.contentSha256}`);
  details.push(`${Object.keys(doc.tables).length} tables, ${Object.values(doc.counts).reduce((a, b) => a + b, 0)} rows${doc.includesFiles ? ", including uploaded files" : ""}`);
  return { ok: true, doc, details };
}

export async function verifyStoredBackup(request: Request, actor: AdminUser, id: number): Promise<VerifyResult> {
  assertCan(actor, "export");
  const b = await getBackup(id);
  const bytes = b ? await backupBytes(id) : null;
  if (!b || !bytes) return { ok: false, problems: ["That backup no longer exists."] };
  const result = await verifyBytes(bytes, b.fileSha256);
  if (result.ok && result.doc.contentSha256 !== b.contentSha256) {
    const r: VerifyResult = { ok: false, problems: ["The records fingerprint does not match the history entry."] };
    await run("UPDATE backups SET verified_at = ?, verify_ok = 0 WHERE id = ?", nowIso(), id);
    return r;
  }
  await run("UPDATE backups SET verified_at = ?, verify_ok = ? WHERE id = ?", nowIso(), result.ok ? 1 : 0, id);
  await recordActivity(request, actor, "verified", "backup", String(id), `Verified backup #${id}: ${result.ok ? "intact" : "FAILED"}.`);
  return result;
}

/** Stores an uploaded backup file in the history (after checking it), so it can be restored. */
export async function importBackupFile(request: Request, actor: AdminUser, gz: Uint8Array, filename: string): Promise<{ ok: true; id: number } | { ok: false; problems: string[] }> {
  assertCan(actor, "export");
  const result = await verifyBytes(gz);
  if (!result.ok) return result;
  const saved = await storeDocument(actor, "uploaded", result.doc, `Uploaded: ${filename.slice(0, 120)}`);
  await recordActivity(request, actor, "uploaded", "backup", String(saved.id), `Uploaded the backup file ${filename.slice(0, 120)} (verified).`);
  return { ok: true, id: saved.id };
}

export async function deleteBackup(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "export");
  const b = await getBackup(id);
  if (!b) return false;
  await run("DELETE FROM backups WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "backup", String(id), `Deleted backup #${id} (${b.kind}, ${b.createdAt}).`);
  return true;
}

// ── Restore ──────────────────────────────────────────────────────────────────

export type RestoreResult = { ok: true; checkpointId: number; tables: number; rows: number } | { ok: false; error: string };

export async function restoreBackup(request: Request, actor: AdminUser, id: number): Promise<RestoreResult> {
  assertCan(actor, "export");
  if (actor.role !== "owner") return { ok: false, error: "Only an owner can restore a backup." };
  const b = await getBackup(id);
  const bytes = b ? await backupBytes(id) : null;
  if (!b || !bytes) return { ok: false, error: "That backup no longer exists." };
  const verified = await verifyBytes(bytes, b.fileSha256);
  if (!verified.ok) return { ok: false, error: `The backup failed its integrity check, so nothing was changed: ${verified.problems.join(" ")}` };
  const doc = verified.doc;

  // Recovery checkpoint of the current state (with files when the backup has them).
  const checkpoint = await createBackup(actor, "checkpoint", { includeFiles: doc.includesFiles, label: `Before restoring backup #${id}` });

  const db = await database();
  const present = await existingTables();
  const statements: D1PreparedStatement[] = [db.prepare("PRAGMA defer_foreign_keys = ON")];
  const tableNames = [...DATA_TABLES, ...(doc.includesFiles ? FILE_TABLES : [])].filter((t) => present.has(t));
  let rowsWritten = 0;

  // 1. Remove rows that are not in the backup (children first, so nothing cascades unexpectedly).
  for (const name of [...tableNames].reverse()) {
    const info = await all<{ name: string; pk: number }>(`SELECT name, pk FROM pragma_table_info('${name}') ORDER BY pk`);
    const pk = info.filter((c) => c.pk > 0).map((c) => c.name);
    const t = doc.tables[name] ?? { columns: info.map((c) => c.name), rows: [] };
    if (!pk.length) continue;
    const idx = pk.map((k) => t.columns.indexOf(k));
    const keys = idx.some((i) => i < 0) ? [] : t.rows.map((r) => idx.map((i) => String(r[i])).join("\u001f"));
    const keyExpr = pk.map((k) => `CAST(${k} AS TEXT)`).join(" || char(31) || ");
    statements.push(db.prepare(`DELETE FROM ${name} WHERE (${keyExpr}) NOT IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(keys)));
  }

  // 2. Write the backup's rows in place (parents first).
  for (const name of tableNames) {
    const t = doc.tables[name];
    if (!t || !t.rows.length) continue;
    const info = await all<{ name: string; pk: number }>(`SELECT name, pk FROM pragma_table_info('${name}') ORDER BY cid`);
    const live = new Set(info.map((c) => c.name));
    const unknown = t.columns.filter((c) => !live.has(c));
    if (unknown.length) return { ok: false, error: `The backup's ${name} table has columns this site does not know (${unknown.join(", ")}). Nothing was changed.` };
    const pk = info.filter((c) => c.pk > 0).map((c) => c.name);
    const cols = t.columns;
    const update = cols.filter((c) => !pk.includes(c));
    const conflict = pk.length ? ` ON CONFLICT(${pk.join(", ")}) DO ${update.length ? `UPDATE SET ${update.map((c) => `${c} = excluded.${c}`).join(", ")}` : "NOTHING"}` : "";
    const hasBlob = t.rows.some((r) => r.some((v) => v && typeof v === "object" && "$b64" in (v as object)));
    if (hasBlob) {
      // Files: one statement per chunk (binary values cannot travel inside JSON).
      for (const r of t.rows) {
        statements.push(db.prepare(`INSERT INTO ${name} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})${conflict}`).bind(...r.map(decodeValue)));
      }
    } else {
      // Records: many rows per statement, passed as JSON (one bound value).
      const select = cols.map((_, i) => `json_extract(value, '$[${i}]')`).join(", ");
      let batch: unknown[][] = [];
      let size = 0;
      const flush = () => {
        if (!batch.length) return;
        statements.push(db.prepare(`INSERT INTO ${name} (${cols.join(", ")}) SELECT ${select} FROM json_each(?) WHERE true${conflict}`).bind(JSON.stringify(batch)));
        batch = [];
        size = 0;
      };
      for (const r of t.rows) {
        const len = JSON.stringify(r).length;
        if (size + len > 400_000) flush();
        batch.push(r);
        size += len;
      }
      flush();
    }
    rowsWritten += t.rows.length;
  }

  // 3. Everyone signs in again.
  statements.push(db.prepare("DELETE FROM sessions"), db.prepare("DELETE FROM member_sessions"));

  try {
    await db.batch(statements);
  } catch (error) {
    await recordActivity(request, actor, "restore failed", "backup", String(id), `Restoring backup #${id} failed and was rolled back; nothing changed. (${(error as Error).message.slice(0, 200)})`);
    return { ok: false, error: `The restore could not be completed, so nothing was changed: ${(error as Error).message.slice(0, 300)}` };
  }
  await recordActivity(
    request,
    { id: null, email: actor.email },
    "restored",
    "backup",
    String(id),
    `${actor.name} restored backup #${id} (${b.kind}, ${b.createdAt}). Recovery checkpoint #${checkpoint.id} was saved first. Everyone was signed out.`,
  );
  return { ok: true, checkpointId: checkpoint.id, tables: tableNames.length, rows: rowsWritten };
}

// ── Module exports (readable JSON, no secrets) ───────────────────────────────

export const MODULES: Record<string, { label: string; tables: string[] }> = {
  content: { label: "Website content (products and their compliance files, news, FAQs, announcements, page text, SEO)", tables: ["categories", "products", "product_compliance", "product_ingredients", "product_tests", "product_reviews", "news_posts", "announcements", "faqs", "content_overrides", "content_drafts", "seo_overrides", "media"] },
  company: { label: "Company records (tasks, journal, documents, contacts, vendors, notes)", tables: ["tasks", "task_events", "journal_entries", "documents", "contacts", "vendors", "record_notes", "attachments", "private_files"] },
  inquiries: { label: "Inquiries and launch list", tables: ["inquiries", "launch_signups"] },
  finance: { label: "Finance (expenses, budget, contributions)", tables: ["expenses", "budget_items", "contributions"] },
  operations: { label: "Operations (assets, compliance, licenses, inspections, corrective actions, regulatory alerts, calendar, risks, incidents)", tables: ["assets", "asset_maintenance", "compliance_items", "calendar_events", "risks", "incidents", "licenses", "license_products", "inspections", "corrective_actions", "regulatory_alerts", "alert_products"] },
  legal: { label: "Legal research (authorities library and research history)", tables: ["legal_authorities", "authority_products", "research_questions", "research_question_authorities"] },
  business: { label: "Business records (profile, ownership, contracts, insurance, IP, facilities, production, tax, vendor checks)", tables: ["company_profile", "ownership", "contracts", "insurance_policies", "ip_assets", "facilities", "production_plans", "tax_filings", "vendor_verifications"] },
  people_records: { label: "People records (founders, employees, contractors)", tables: ["people_records"] },
  people: { label: "Team accounts and members (no passwords or codes)", tables: ["users", "members", "member_saved_products"] },
};
const SECRET_COLUMNS = new Set(["password_hash", "totp_secret", "recovery_codes", "totp_last_step", "phone"]);

export async function exportModule(request: Request, actor: AdminUser, module: string): Promise<string | null> {
  assertCan(actor, "export");
  const m = MODULES[module];
  if (!m) return null;
  const present = await existingTables();
  const out: Record<string, Record<string, unknown>[]> = {};
  // Restricted documents and owners-only journal entries (and their notes and
  // files) stay out of the export for anyone who cannot open them in the admin.
  const seesRestricted = can(actor, "documents.restricted");
  const HIDDEN_DOCS = "SELECT id FROM documents WHERE restricted = 1";
  const HIDDEN_JOURNAL = "SELECT id FROM journal_entries WHERE visibility <> 'team'";
  const hiddenEntity = `((entity_type = 'document' AND entity_id IN (${HIDDEN_DOCS})) OR (entity_type = 'journal' AND entity_id IN (${HIDDEN_JOURNAL})))`;
  const LIMITED: Record<string, string> = {
    documents: "SELECT * FROM documents WHERE restricted = 0",
    journal_entries: "SELECT * FROM journal_entries WHERE visibility = 'team'",
    record_notes: `SELECT * FROM record_notes WHERE NOT ${hiddenEntity}`,
    attachments: `SELECT * FROM attachments WHERE NOT ${hiddenEntity}`,
    private_files: `SELECT * FROM private_files WHERE id NOT IN (SELECT file_id FROM attachments WHERE ${hiddenEntity})`,
  };
  for (const t of m.tables) {
    if (!present.has(t)) continue;
    const rows = await all<Record<string, unknown>>(!seesRestricted && LIMITED[t] ? LIMITED[t] : `SELECT * FROM ${t}`);
    out[t] = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !SECRET_COLUMNS.has(k))));
  }
  await recordActivity(request, actor, "exported", "module", module, `Exported ${m.label}.`);
  return JSON.stringify({ format: "retreats-canna-co-export", module, exportedAt: nowIso(), tables: out }, null, 2);
}
