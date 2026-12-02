// Sign-in, sessions, roles and the activity log, run against a real migrated
// database (tests/d1.ts) with the site's real server code.

import { beforeEach, describe, expect, it } from "vitest";

import { createUser, deleteUser, updateUser, changeOwnPassword } from "~/lib/admin/people.server";
import { assertCan, createFirstOwner, getUser, signIn, signOut, type AdminUser } from "~/lib/auth.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

const OWNER = { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42" };
const SETUP_CODE = "test-setup-code-123456";

let db: TestD1;

const cookieFrom = (setCookie: string) => setCookie.split(";")[0];
const rows = <T>(sql: string, ...args: (string | number | null)[]) => db.db.prepare(sql).all(...args) as T[];
const one = <T>(sql: string, ...args: (string | number | null)[]) => db.db.prepare(sql).get(...args) as T;

async function setUpOwner(): Promise<{ cookie: string; owner: AdminUser }> {
  const result = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { ...OWNER, setupCode: SETUP_CODE });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  const cookie = cookieFrom(result.cookie);
  const owner = await getUser(siteRequest("/admin", { cookie }));
  if (!owner) throw new Error("owner not signed in");
  return { cookie, owner };
}

async function addUser(actor: AdminUser, role: string, email: string) {
  const result = await createUser(siteRequest("/admin/users", { method: "POST" }), actor, {
    name: `Person ${role}`,
    email,
    role,
    password: "another-long-passphrase-77",
  });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  const row = one<{ id: number; role: string; email: string; name: string }>("SELECT id, role, email, name FROM users WHERE id = ?", result.id);
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    disabled: false,
    createdAt: "",
    lastLoginAt: null,
    mustChangePassword: true,
  } as AdminUser;
}

beforeEach(async () => {
  db = await freshDatabase();
});

describe("database", () => {
  it("applies every migration, including the security step", () => {
    const ids = rows<{ id: number }>("SELECT id FROM schema_migrations ORDER BY id").map((r) => r.id);
    expect(ids).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
    const sessionCols = rows<{ name: string }>("PRAGMA table_info(sessions)").map((c) => c.name);
    expect(sessionCols).toContain("last_seen_at");
  });
});

describe("first-time setup", () => {
  it("refuses a wrong setup code and records the attempt", async () => {
    const result = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { ...OWNER, setupCode: "wrong-code-000000" });
    expect(result.ok).toBe(false);
    expect(one<{ n: number }>("SELECT COUNT(*) n FROM users").n).toBe(0);
    expect(one<{ action: string }>("SELECT action FROM activity_log ORDER BY id DESC LIMIT 1").action).toBe("setup failed");
  });

  it("creates the first owner once, then refuses to run again", async () => {
    const { owner } = await setUpOwner();
    expect(owner.role).toBe("owner");
    const again = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), {
      ...OWNER,
      email: "someone@example.com",
      setupCode: SETUP_CODE,
    });
    expect(again.ok).toBe(false);
    expect(one<{ n: number }>("SELECT COUNT(*) n FROM users").n).toBe(1);
  });

  it("over HTTPS the session cookie is __Host-, HttpOnly, Secure and SameSite", async () => {
    const result = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { ...OWNER, setupCode: SETUP_CODE });
    if (!result.ok) throw new Error("setup");
    expect(result.cookie).toMatch(/^__Host-rcc_session=/);
    expect(result.cookie).toMatch(/; HttpOnly/);
    expect(result.cookie).toMatch(/; Secure/);
    expect(result.cookie).toMatch(/SameSite=(Lax|Strict)/);
    expect(result.cookie).toMatch(/Path=\//);
    expect(result.cookie).not.toMatch(/Domain=/i);
  });
});

describe("sign-in", () => {
  beforeEach(async () => {
    await setUpOwner();
  });

  it("signs in with the right password and gives a working session", async () => {
    const result = await signIn(siteRequest("/admin/login", { method: "POST" }), OWNER.email, OWNER.password);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cookie).toContain("HttpOnly");
    expect(result.cookie).toContain("Secure");
    const user = await getUser(siteRequest("/admin", { cookie: cookieFrom(result.cookie) }));
    expect(user?.email).toBe(OWNER.email);
  });

  it("gives the same answer for a wrong password and an unknown email, and logs both", async () => {
    const wrongPassword = await signIn(siteRequest("/admin/login", { method: "POST" }), OWNER.email, "not-the-password-at-all");
    const unknown = await signIn(siteRequest("/admin/login", { method: "POST" }), "nobody@example.com", "not-the-password-at-all");
    expect(wrongPassword.ok || unknown.ok).toBe(false);
    if (wrongPassword.ok || unknown.ok) return;
    expect(wrongPassword.message).toBe(unknown.message);
    const failures = rows<{ summary: string }>("SELECT summary FROM activity_log WHERE action = 'sign-in failed'");
    expect(failures).toHaveLength(2);
  });

  it("blocks repeated guessing from one connection without locking the owner out elsewhere", async () => {
    const attacker = { "CF-Connecting-IP": "198.51.100.9" };
    let last;
    for (let i = 0; i < 7; i++) {
      last = await signIn(siteRequest("/admin/login", { method: "POST", headers: attacker }), OWNER.email, "guess-guess-guess-1");
    }
    expect(last?.ok).toBe(false);
    if (last && !last.ok) expect(last.status).toBe(429);
    expect(rows("SELECT id FROM activity_log WHERE action = 'sign-in blocked'")).toHaveLength(1);

    // The real owner, on their own connection, still gets in.
    const owner = await signIn(siteRequest("/admin/login", { method: "POST" }), OWNER.email, OWNER.password);
    expect(owner.ok).toBe(true);
  });
});

describe("sessions", () => {
  it("ends on sign-out", async () => {
    const { cookie } = await setUpOwner();
    await signOut(siteRequest("/admin/logout", { method: "POST", cookie }));
    expect(await getUser(siteRequest("/admin", { cookie }))).toBeNull();
  });

  it("ends after an hour without use", async () => {
    const { cookie } = await setUpOwner();
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    db.db.prepare("UPDATE sessions SET last_seen_at = ?").run(twoHoursAgo);
    expect(await getUser(siteRequest("/admin", { cookie }))).toBeNull();
    expect(one<{ n: number }>("SELECT COUNT(*) n FROM sessions").n).toBe(0);
  });

  it("ends when the account is disabled", async () => {
    const { cookie, owner } = await setUpOwner();
    db.db.prepare("UPDATE users SET disabled = 1 WHERE id = ?").run(owner.id);
    expect(await getUser(siteRequest("/admin", { cookie }))).toBeNull();
  });

  it("ignores a forged cookie", async () => {
    await setUpOwner();
    expect(await getUser(siteRequest("/admin", { cookie: "__Host-rcc_session=forged-token-value-1234567890" }))).toBeNull();
  });
});

describe("roles and permissions", () => {
  it("lets each role do only what it is meant to", async () => {
    const { owner } = await setUpOwner();
    const viewer = await addUser(owner, "viewer", "viewer@example.com");
    const editor = await addUser(owner, "editor", "editor@example.com");
    const relations = await addUser(owner, "relations", "relations@example.com");

    expect(() => assertCan(viewer, "content.write")).toThrow();
    expect(() => assertCan(viewer, "inquiries.read")).toThrow();
    expect(() => assertCan(editor, "content.write")).not.toThrow();
    expect(() => assertCan(editor, "users.manage")).toThrow();
    expect(() => assertCan(editor, "inquiries.read")).toThrow();
    expect(() => assertCan(relations, "inquiries.write")).not.toThrow();
    expect(() => assertCan(relations, "content.write")).toThrow();
    expect(() => assertCan(owner, "compliance.manage")).not.toThrow();
  });

  it("refuses with 403, not a silent pass", async () => {
    const { owner } = await setUpOwner();
    const viewer = await addUser(owner, "viewer", "viewer@example.com");
    try {
      assertCan(viewer, "users.manage");
      expect.unreachable();
    } catch (error) {
      expect((error as Response).status).toBe(403);
    }
  });

  it("does not let an admin create, change or remove admins or owners", async () => {
    const { owner } = await setUpOwner();
    const admin = await addUser(owner, "admin", "admin@example.com");
    const otherAdmin = await addUser(owner, "admin", "admin2@example.com");
    const req = siteRequest("/admin/users", { method: "POST" });

    const makeAdmin = await createUser(req, admin, { name: "New", email: "new@example.com", role: "admin", password: "another-long-passphrase-77" });
    expect(makeAdmin.ok).toBe(false);
    const resetAdmin = await updateUser(req, admin, otherAdmin.id, { name: otherAdmin.name, role: "admin", disabled: false, newPassword: "hijack-passphrase-123456" });
    expect(resetAdmin.ok).toBe(false);
    const promote = await updateUser(req, admin, (await addUser(owner, "editor", "e@example.com")).id, { name: "E", role: "owner", disabled: false, newPassword: "" });
    expect(promote.ok).toBe(false);
    const removeOwner = await deleteUser(req, admin, owner.id);
    expect(removeOwner.ok).toBe(false);

    // Managing editors is still allowed.
    const editor = await createUser(req, admin, { name: "Ed", email: "ed@example.com", role: "editor", password: "another-long-passphrase-77" });
    expect(editor.ok).toBe(true);
  });

  it("never lets the last active owner be removed or demoted, even by an owner", async () => {
    const { owner } = await setUpOwner();
    const second = await addUser(owner, "owner", "owner2@example.com");
    const req = siteRequest("/admin/users", { method: "POST" });

    // With two owners, one may demote the other...
    const demote = await updateUser(req, owner, second.id, { name: second.name, role: "admin", disabled: false, newPassword: "" });
    expect(demote.ok).toBe(true);
    // ...but nobody can change their own role, so the remaining owner stays.
    const self = await updateUser(req, owner, owner.id, { name: owner.name, role: "admin", disabled: false, newPassword: "" });
    expect(self.ok).toBe(false);
    expect(one<{ n: number }>("SELECT COUNT(*) n FROM users WHERE role = 'owner' AND disabled = 0").n).toBe(1);
  });

  it("makes a person replace a password someone else chose", async () => {
    const { owner } = await setUpOwner();
    const editor = await addUser(owner, "editor", "editor@example.com");
    const signedIn = await signIn(siteRequest("/admin/login", { method: "POST" }), editor.email, "another-long-passphrase-77");
    expect(signedIn.ok).toBe(true);
    if (!signedIn.ok || signedIn.step !== "done") return;
    expect(signedIn.user.mustChangePassword).toBe(true);

    const changed = await changeOwnPassword(siteRequest("/admin/account", { method: "POST" }), signedIn.user, {
      current: "another-long-passphrase-77",
      next: "my-very-own-passphrase-2026",
      confirm: "my-very-own-passphrase-2026",
    });
    expect(changed.ok).toBe(true);
    expect(one<{ m: number }>("SELECT must_change_password m FROM users WHERE id = ?", editor.id).m).toBe(0);
  });

  it("limits guessing the current password when changing it", async () => {
    const { owner } = await setUpOwner();
    let last;
    for (let i = 0; i < 6; i++) {
      last = await changeOwnPassword(siteRequest("/admin/account", { method: "POST" }), owner, {
        current: "wrong-current-password",
        next: "brand-new-passphrase-2026",
        confirm: "brand-new-passphrase-2026",
      });
    }
    expect(last?.ok).toBe(false);
    if (last && !last.ok) expect(last.errors.form).toMatch(/Too many attempts/);
  });
});

describe("activity log", () => {
  it("cannot be edited or deleted", async () => {
    await setUpOwner();
    expect(() => db.db.prepare("UPDATE activity_log SET summary = 'changed'").run()).toThrow(/cannot be changed/);
    expect(() => db.db.prepare("DELETE FROM activity_log").run()).toThrow(/cannot be changed/);
  });

  it("keeps a deleted person's history, with their email", async () => {
    const { owner } = await setUpOwner();
    const editor = await addUser(owner, "editor", "gone@example.com");
    await signIn(siteRequest("/admin/login", { method: "POST" }), editor.email, "another-long-passphrase-77");
    const removed = await deleteUser(siteRequest("/admin/users", { method: "POST" }), owner, editor.id);
    expect(removed.ok).toBe(true);
    const history = rows<{ user_id: number | null; user_email: string }>("SELECT user_id, user_email FROM activity_log WHERE user_email = ?", "gone@example.com");
    expect(history.length).toBeGreaterThan(0);
    expect(history.every((h) => h.user_id === null)).toBe(true);
  });
});
