// Security hardening (2026-12-02): limits that stop floods and leaks.

import { beforeEach, describe, expect, it } from "vitest";

import { exportModule } from "~/lib/admin/backup.server";
import { createUser } from "~/lib/admin/people.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import { confirmLaunchSignup, purgeUnconfirmedLaunchSignups } from "~/lib/launch.server";
import { purgeUnconfirmedMembers } from "~/lib/members.server";
import { networkOf, sha256Hex } from "~/lib/security.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

let db: TestD1;
let owner: AdminUser;
let admin: AdminUser;
const req = () => siteRequest("/admin", { method: "POST" });

beforeEach(async () => {
  db = await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
  const made = await createUser(req(), owner, { name: "Ada", email: "admin@example.com", role: "admin", password: "another-long-passphrase-77" });
  if (!made.ok) throw new Error("user");
  admin = { id: made.id, email: "admin@example.com", name: "Ada", role: "admin", disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: true } as AdminUser;
});

describe("rate limits count IPv6 by network", () => {
  it("groups a /64, keeps IPv4 as it is", () => {
    expect(networkOf("203.0.113.9")).toBe("203.0.113.9");
    expect(networkOf("2001:db8:1:2:aaaa::1")).toBe(networkOf("2001:db8:1:2:ffff:ffff:ffff:ffff"));
    expect(networkOf("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
    expect(networkOf("2001:db8:1:3::1")).not.toBe(networkOf("2001:db8:1:2::1"));
    expect(networkOf("::1")).toBe("0:0:0:0::/64");
  });
});

describe("module export", () => {
  it("leaves restricted documents and owners-only journal entries out for an admin", async () => {
    const now = new Date().toISOString();
    db.db.prepare("INSERT INTO documents (title, restricted, created_at, updated_at) VALUES ('Open doc', 0, ?, ?), ('Secret doc', 1, ?, ?)").run(now, now, now, now);
    db.db.prepare("INSERT INTO journal_entries (entry_date, title, body, visibility, created_at, updated_at) VALUES ('2026-12-01', 'Team note', 'x', 'team', ?, ?), ('2026-12-01', 'Owner note', 'private', 'owners', ?, ?)").run(now, now, now, now);
    db.db.prepare("INSERT INTO record_notes (entity_type, entity_id, body, user_name, created_at) VALUES ('document', 2, 'secret note', 'Founder', ?)").run(now);

    const forAdmin = JSON.parse((await exportModule(req(), admin, "company"))!);
    expect(forAdmin.tables.documents.map((d: { title: string }) => d.title)).toEqual(["Open doc"]);
    expect(forAdmin.tables.journal_entries.map((j: { title: string }) => j.title)).toEqual(["Team note"]);
    expect(forAdmin.tables.record_notes).toHaveLength(0);

    const forOwner = JSON.parse((await exportModule(req(), owner, "company"))!);
    expect(forOwner.tables.documents).toHaveLength(2);
    expect(forOwner.tables.journal_entries).toHaveLength(2);
    expect(forOwner.tables.record_notes).toHaveLength(1);
  });
});

describe("unconfirmed sign-ups", () => {
  it("are removed after 7 days; confirmed and recent ones stay", async () => {
    const old = new Date(Date.now() - 8 * 86400000).toISOString();
    const recent = new Date().toISOString();
    const insert = db.db.prepare("INSERT INTO members (name, email, password_hash, email_verified_at, created_at, updated_at, age_confirmed_at, terms_accepted_at) VALUES (?, ?, 'x', ?, ?, ?, '2026-01-01', '2026-01-01')");
    insert.run("Old", "old@example.com", null, old, old);
    insert.run("Confirmed", "ok@example.com", old, old, old);
    insert.run("New", "new@example.com", null, recent, recent);
    expect(await purgeUnconfirmedMembers()).toBe(1);
    const left = (db.db.prepare("SELECT email FROM members ORDER BY email").all() as { email: string }[]).map((r) => r.email);
    expect(left).toEqual(["new@example.com", "ok@example.com"]);
  });
});

describe("launch list double opt-in", () => {
  it("a confirm link works once and before it expires; unconfirmed addresses go after 7 days", async () => {
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();
    const insert = db.db.prepare("INSERT INTO launch_signups (email, interests, consent_text, created_at, confirm_token_hash, confirm_expires_at, confirmed_at) VALUES (?, '', 'x', ?, ?, ?, ?)");
    const good = "g".repeat(40);
    const late = "l".repeat(40);
    insert.run("good@example.com", iso(now), await sha256Hex(good), iso(now + 86400000), null);
    insert.run("late@example.com", iso(now - 8 * 86400000), await sha256Hex(late), iso(now - 86400000), null);
    insert.run("kept@example.com", iso(now - 30 * 86400000), null, null, iso(now - 30 * 86400000));
    expect(await confirmLaunchSignup(late)).toBe(false);
    expect(await confirmLaunchSignup(good)).toBe(true);
    expect(await confirmLaunchSignup(good)).toBe(false);
    expect(await purgeUnconfirmedLaunchSignups()).toBe(1);
    const left = (db.db.prepare("SELECT email FROM launch_signups ORDER BY email").all() as { email: string }[]).map((r) => r.email);
    expect(left).toEqual(["good@example.com", "kept@example.com"]);
  });
});
