// Off-site backup copies (Specialization Phase 6).
//
// Every automatic backup (and any backup an owner chooses) is encrypted with
// DATA_KEY and copied into a SEPARATE database (OFFSITE_DB), so a damaged or
// wiped main database still has a way back. The last 30 copies are kept.
// A copy is brought back by importing it into Backups, where it is verified
// (fingerprints) before anyone can restore it. No new service, no cost.

import { backupBytes, getBackup, importBackupFile } from "~/lib/admin/backup.server";
import { assertCan, recordActivity, type AdminUser } from "~/lib/auth.server";
import { decryptBytes, encryptBytes } from "~/lib/crypto.server";
import { nowIso } from "~/lib/db.server";
import { env } from "~/lib/env.server";
import { log } from "~/lib/log.server";

const KEEP = 30;
const CHUNK = 900 * 1024;

export type OffsiteCopy = { id: number; sourceBackupId: number; sourceCreatedAt: string; kind: string; includesFiles: boolean; size: number; createdAt: string };

function offsite(): D1Database | null {
  return ((env as unknown as Record<string, unknown>).OFFSITE_DB as D1Database | undefined) ?? null;
}

async function ensureTables(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS offsite_copies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_backup_id INTEGER NOT NULL,
        source_created_at TEXT NOT NULL,
        kind TEXT NOT NULL,
        includes_files INTEGER NOT NULL DEFAULT 0,
        content_sha256 TEXT NOT NULL,
        size INTEGER NOT NULL,
        created_at TEXT NOT NULL
      )`,
    ),
    db.prepare(`CREATE TABLE IF NOT EXISTS offsite_chunks (copy_id INTEGER NOT NULL, seq INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (copy_id, seq))`),
  ]);
}

export const offsiteConfigured = () => Boolean(offsite());

/** Copies one stored backup off-site, encrypted. Returns the copy id, or why it could not. */
export async function copyOffsite(backupId: number): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const db = offsite();
  if (!db) return { ok: false, error: "The off-site database is not connected (OFFSITE_DB)." };
  const [summary, bytes] = await Promise.all([getBackup(backupId), backupBytes(backupId)]);
  if (!summary || !bytes) return { ok: false, error: "That backup no longer exists." };
  const sealed = await encryptBytes(bytes);
  if (!sealed) return { ok: false, error: "DATA_KEY is not configured, so the copy would not be encrypted. Nothing was copied." };
  await ensureTables(db);
  const made = await db
    .prepare("INSERT INTO offsite_copies (source_backup_id, source_created_at, kind, includes_files, content_sha256, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(backupId, summary.createdAt, summary.kind, summary.includesFiles ? 1 : 0, summary.contentSha256, sealed.length, nowIso())
    .run();
  const id = Number(made.meta.last_row_id);
  try {
    for (let seq = 0, off = 0; off < sealed.length; seq++, off += CHUNK) {
      await db.prepare("INSERT INTO offsite_chunks (copy_id, seq, data) VALUES (?, ?, ?)").bind(id, seq, sealed.subarray(off, off + CHUNK)).run();
    }
  } catch (error) {
    await db.batch([db.prepare("DELETE FROM offsite_chunks WHERE copy_id = ?").bind(id), db.prepare("DELETE FROM offsite_copies WHERE id = ?").bind(id)]);
    throw error;
  }
  // Keep the newest KEEP copies.
  const old = await db.prepare("SELECT id FROM offsite_copies ORDER BY id DESC LIMIT -1 OFFSET ?").bind(KEEP).all<{ id: number }>();
  for (const o of old.results) await db.batch([db.prepare("DELETE FROM offsite_chunks WHERE copy_id = ?").bind(o.id), db.prepare("DELETE FROM offsite_copies WHERE id = ?").bind(o.id)]);
  log("info", "off-site backup copy made", { backupId, copyId: id, bytes: sealed.length });
  return { ok: true, id };
}

export async function listOffsite(actor: AdminUser): Promise<OffsiteCopy[] | null> {
  assertCan(actor, "export");
  const db = offsite();
  if (!db) return null;
  await ensureTables(db);
  const { results } = await db
    .prepare("SELECT id, source_backup_id, source_created_at, kind, includes_files, size, created_at FROM offsite_copies ORDER BY id DESC LIMIT 50")
    .all<{ id: number; source_backup_id: number; source_created_at: string; kind: string; includes_files: number; size: number; created_at: string }>();
  return results.map((r) => ({
    id: r.id,
    sourceBackupId: r.source_backup_id,
    sourceCreatedAt: r.source_created_at,
    kind: r.kind,
    includesFiles: r.includes_files === 1,
    size: r.size,
    createdAt: r.created_at,
  }));
}

/** Owner copies a backup off-site by hand. */
export async function copyOffsiteNow(request: Request, actor: AdminUser, backupId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  if (actor.role !== "owner") return { ok: false, error: "Only an owner can make off-site copies." };
  const r = await copyOffsite(backupId);
  if (!r.ok) return r;
  await recordActivity(request, actor, "copied off-site", "backup", String(backupId), `Copied backup #${backupId} to the off-site database (copy #${r.id}), encrypted.`);
  return { ok: true };
}

/**
 * Brings an off-site copy back into Backups: decrypted, then imported, which
 * verifies its fingerprints. Restoring it is then the normal, owner-only step.
 */
export async function bringBackOffsite(request: Request, actor: AdminUser, copyId: number): Promise<{ ok: true; backupId: number } | { ok: false; error: string }> {
  if (actor.role !== "owner") return { ok: false, error: "Only an owner can bring back an off-site copy." };
  const db = offsite();
  if (!db) return { ok: false, error: "The off-site database is not connected." };
  const copy = await db.prepare("SELECT source_backup_id, source_created_at FROM offsite_copies WHERE id = ?").bind(copyId).first<{ source_backup_id: number; source_created_at: string }>();
  if (!copy) return { ok: false, error: "That off-site copy no longer exists." };
  const { results } = await db.prepare("SELECT data FROM offsite_chunks WHERE copy_id = ? ORDER BY seq").bind(copyId).all<{ data: ArrayBuffer | Uint8Array | number[] }>();
  const parts = results.map((r) => (r.data instanceof Uint8Array ? r.data : Array.isArray(r.data) ? Uint8Array.from(r.data) : new Uint8Array(r.data)));
  const sealed = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    sealed.set(p, off);
    off += p.length;
  }
  let bytes: Uint8Array;
  try {
    bytes = await decryptBytes(sealed);
  } catch (error) {
    return { ok: false, error: `The copy could not be decrypted: ${(error as Error).message}` };
  }
  const imported = await importBackupFile(request, actor, bytes, `offsite-copy-${copyId}-of-backup-${copy.source_backup_id}.json.gz`);
  if (!imported.ok) return { ok: false, error: `The copy did not pass verification: ${imported.problems.join(" ")}` };
  await recordActivity(request, actor, "brought back", "backup", String(imported.id), `Brought back off-site copy #${copyId} (backup #${copy.source_backup_id} of ${copy.source_created_at}) as backup #${imported.id}, verified.`);
  return { ok: true, backupId: imported.id };
}
