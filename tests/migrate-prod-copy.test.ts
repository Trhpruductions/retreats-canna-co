// Runs every schema step (migration) against a copy of the newest production
// backup, so a migration that would fail on real data is caught before it
// ships. The release check points PROD_BACKUP_SQL at the newest backup; without
// it this test is skipped (it needs data that is not in the repository).

import { existsSync, readFileSync } from "node:fs";

import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { database, migrationStatus, resetDatabaseState } from "~/lib/db.server";
import { TestD1 } from "./d1";

const backup = process.env.PROD_BACKUP_SQL ?? "";

describe.skipIf(!backup || !existsSync(backup))("migrations on a copy of production", () => {
  it("apply cleanly and keep the existing rows", async () => {
    const db = new TestD1();
    // A D1 export is plain SQL; foreign keys are checked after loading.
    db.db.exec("PRAGMA foreign_keys = OFF;");
    db.db.exec(readFileSync(backup, "utf8"));
    db.db.exec("PRAGMA foreign_keys = ON;");
    const count = (t: string) => (db.db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n;
    const before = { users: count("users"), products: count("products"), members: count("members"), inquiries: count("inquiries") };

    const vars = env as unknown as Record<string, unknown>;
    vars.DB = db;
    vars.SESSION_SECRET = "test-session-secret-that-is-long-enough-0123456789";
    resetDatabaseState();
    await database();

    const status = await migrationStatus();
    expect(status.missing).toEqual([]);
    expect({ users: count("users"), products: count("products"), members: count("members"), inquiries: count("inquiries") }).toEqual(before);
    const fk = db.db.prepare("PRAGMA foreign_key_check").all();
    expect(fk).toEqual([]);
  });
});
