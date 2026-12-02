// Disaster-recovery drill (Specialization Phase 6), run by every release check.
//
// Takes a copy of the newest production export, backs it up with files,
// copies it off-site (encrypted), then throws the whole main database away.
// Recovery starts from an empty database: an owner is set up again, the
// off-site copy is brought back (decrypted + verified) and restored. Every
// table must come back with the same rows, and the whole recovery is timed.
// Skipped without PROD_BACKUP_SQL (it needs data that is not in the repository).

import { existsSync, readFileSync } from "node:fs";

import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { createBackup, restoreBackup } from "~/lib/admin/backup.server";
import { bringBackOffsite, copyOffsite, listOffsite } from "~/lib/admin/offsite.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import { database, resetDatabaseState } from "~/lib/db.server";
import { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

const backup = process.env.PROD_BACKUP_SQL ?? "";
const TABLES = ["users", "settings", "categories", "media", "products", "news_posts", "faqs", "inquiries", "members", "contacts", "vendors", "documents", "tasks", "legal_authorities", "research_questions", "regulatory_alerts", "calendar_events"];

describe.skipIf(!backup || !existsSync(backup))("disaster-recovery drill on a copy of production", () => {
  it("everything comes back from the off-site copy after the main database is lost", async () => {
    const vars = env as unknown as Record<string, unknown>;
    vars.DATA_KEY = Buffer.alloc(32, 3).toString("base64");
    await freshDatabase();
    const prod = new TestD1();
    prod.db.exec("PRAGMA foreign_keys = OFF;");
    prod.db.exec(readFileSync(backup, "utf8"));
    prod.db.exec("PRAGMA foreign_keys = ON;");
    vars.DB = prod;
    resetDatabaseState();
    await database();

    const counts = (db: TestD1) => Object.fromEntries(TABLES.map((t) => [t, (db.db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n]));
    const before = counts(prod);
    const ownerRow = prod.db.prepare("SELECT id, email, name FROM users WHERE role = 'owner' AND disabled = 0 ORDER BY id LIMIT 1").get() as { id: number; email: string; name: string } | undefined;
    const prodOwner = { id: ownerRow?.id ?? 0, email: ownerRow?.email ?? "", name: ownerRow?.name ?? "", role: "owner", disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: true } as AdminUser;

    const b = await createBackup(prodOwner, "manual", { includeFiles: true, label: "Drill" });
    const copied = await copyOffsite(b.id);
    if (!copied.ok) throw new Error(copied.error);
    const offsite = vars.OFFSITE_DB;

    // The main database is gone. Recovery starts here.
    const started = performance.now();
    const empty = await freshDatabase();
    vars.OFFSITE_DB = offsite;
    const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Recovery", email: "recovery@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
    if (!setup.ok) throw new Error(`setup: ${JSON.stringify(setup)}`);
    const owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
    const [latest] = (await listOffsite(owner))!;
    const back = await bringBackOffsite(siteRequest("/admin", { method: "POST" }), owner, latest.id);
    if (!back.ok) throw new Error(back.error);
    const restored = await restoreBackup(siteRequest("/admin", { method: "POST" }), owner, back.backupId);
    if (!restored.ok) throw new Error(restored.error);
    const seconds = (performance.now() - started) / 1000;

    expect(counts(empty)).toEqual(before);
    expect(empty.db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    console.log(`[restore drill] ${Object.values(before).reduce((a, n) => a + n, 0)} rows in ${TABLES.length} checked tables, backup ${copied.ok ? "copied" : ""} off-site, recovered from an empty database in ${seconds.toFixed(2)} s`);
    expect(seconds).toBeLessThan(60);
    delete vars.DATA_KEY;
  });
});
