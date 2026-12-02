// Specialization Phase 6: sensitive fields are encrypted at rest, Authy
// secrets are encrypted (old plain ones on first read) and sign-in still
// works, and backups are copied off-site encrypted and can be brought back.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createBackup } from "~/lib/admin/backup.server";
import { bringBackOffsite, copyOffsite, copyOffsiteNow, listOffsite } from "~/lib/admin/offsite.server";
import { createUser } from "~/lib/admin/people.server";
import { getRegisterRow, listRegister, saveRegisterRow } from "~/lib/admin/registers.server";
import { afterSignIn, createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import { decryptBytes, decryptField, encryptBytes, encryptField, isEncrypted } from "~/lib/crypto.server";
import { beginEnrolment, codeForStep, confirmEnrolment, verifySecondStep } from "~/lib/twofactor.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

const vars = env as unknown as Record<string, unknown>;
const KEY = Buffer.alloc(32, 7).toString("base64");
let db: TestD1;
let owner: AdminUser;
let admin: AdminUser;
const req = () => siteRequest("/admin", { method: "POST" });
const step = () => Math.floor(Date.now() / 1000 / 30);

beforeEach(async () => {
  vars.DATA_KEY = KEY;
  db = await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
  const made = await createUser(req(), owner, { name: "Ada", email: "admin@example.com", role: "admin", password: "another-long-passphrase-77" });
  if (!made.ok) throw new Error("user");
  admin = { id: made.id, email: "admin@example.com", name: "Ada", role: "admin", disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: true } as AdminUser;
});
afterEach(() => {
  delete vars.DATA_KEY;
});

describe("field encryption", () => {
  it("round-trips, uses a fresh IV each time, and passes plain values through", async () => {
    const a = await encryptField("policy 123");
    const b = await encryptField("policy 123");
    expect(isEncrypted(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(a).not.toContain("policy");
    expect(await decryptField(a)).toBe("policy 123");
    expect(await decryptField("old plain value")).toBe("old plain value");
    expect(await encryptField("")).toBe("");
  });

  it("a tampered value or the wrong key is refused, not misread", async () => {
    const a = await encryptField("secret");
    await expect(decryptField(a.slice(0, -4) + "AAAA")).rejects.toThrow();
    vars.DATA_KEY = Buffer.alloc(32, 9).toString("base64");
    await expect(decryptField(a)).rejects.toThrow();
  });

  it("without a key, values are stored as they are, and encrypted ones say why they cannot be read", async () => {
    const a = await encryptField("secret");
    delete vars.DATA_KEY;
    expect(await encryptField("plain")).toBe("plain");
    await expect(decryptField(a)).rejects.toThrow(/DATA_KEY/);
    expect(await encryptBytes(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("a key of the wrong length is refused", async () => {
    vars.DATA_KEY = Buffer.alloc(16, 1).toString("base64");
    await expect(encryptField("x")).rejects.toThrow(/32 random bytes/);
  });

  it("whole files round-trip", async () => {
    const data = new TextEncoder().encode("backup body ".repeat(1000));
    const sealed = (await encryptBytes(data))!;
    expect(new TextDecoder().decode(sealed.subarray(0, 4))).toBe("RCB1");
    expect(await decryptBytes(sealed)).toEqual(data);
    await expect(decryptBytes(data)).rejects.toThrow(/Not an encrypted/);
  });
});

describe("sensitive register fields", () => {
  it("are stored encrypted, read back plainly, and are not searchable", async () => {
    const made = await saveRegisterRow(req(), owner, "insurance", null, {
      name: "General liability",
      kind: "general_liability",
      insurer: "Acme Mutual",
      policy_number: "GL-998877",
      premium_cents: "",
      limits: "",
      coverage: "",
      starts_on: "",
      ends_on: "",
      status: "quoted",
      notes: "Broker is Jo",
    });
    if (!made.ok) throw new Error(JSON.stringify(made.errors));
    const raw = db.db.prepare("SELECT policy_number, notes, name FROM insurance_policies WHERE id = ?").get(made.id) as Record<string, string>;
    expect(isEncrypted(raw.policy_number)).toBe(true);
    expect(isEncrypted(raw.notes)).toBe(true);
    expect(raw.name).toBe("General liability");
    const row = await getRegisterRow(owner, "insurance", made.id);
    expect(row?.policy_number).toBe("GL-998877");
    expect(row?.notes).toBe("Broker is Jo");
    expect((await listRegister(owner, "insurance", { q: "GL-998877" })).rows).toHaveLength(0);
    expect((await listRegister(owner, "insurance", { q: "General" })).rows).toHaveLength(1);
  });
});

describe("Authy secrets", () => {
  it("are stored encrypted and sign-in still works", async () => {
    const secret = (await beginEnrolment(owner.id))!;
    const raw = db.db.prepare("SELECT totp_secret FROM users WHERE id = ?").get(owner.id) as { totp_secret: string };
    expect(isEncrypted(raw.totp_secret)).toBe(true);
    expect(await confirmEnrolment(owner.id, await codeForStep(secret, step()))).toHaveLength(10);
    expect(await verifySecondStep(owner.id, await codeForStep(secret, step() + 1))).toBe("app");
  });

  it("an old plain secret keeps working and is encrypted the first time it is read", async () => {
    delete vars.DATA_KEY;
    const secret = (await beginEnrolment(owner.id))!;
    expect(await confirmEnrolment(owner.id, await codeForStep(secret, step()))).toHaveLength(10);
    expect((db.db.prepare("SELECT totp_secret FROM users WHERE id = ?").get(owner.id) as { totp_secret: string }).totp_secret).toBe(secret);
    vars.DATA_KEY = KEY;
    expect(await verifySecondStep(owner.id, await codeForStep(secret, step() + 1))).toBe("app");
    expect(isEncrypted((db.db.prepare("SELECT totp_secret FROM users WHERE id = ?").get(owner.id) as { totp_secret: string }).totp_secret)).toBe(true);
  });
});

describe("off-site copies", () => {
  it("copies a backup encrypted, and an owner can bring it back verified", async () => {
    const b = await createBackup(owner, "manual", { label: "Before off-site" });
    const made = await copyOffsite(b.id);
    if (!made.ok) throw new Error(made.error);
    const off = vars.OFFSITE_DB as TestD1;
    const chunk = off.db.prepare("SELECT data FROM offsite_chunks WHERE copy_id = ? AND seq = 0").get(made.id) as { data: Uint8Array };
    expect(new TextDecoder().decode(chunk.data.subarray(0, 4))).toBe("RCB1");
    const copies = (await listOffsite(owner))!;
    expect(copies[0]).toMatchObject({ id: made.id, sourceBackupId: b.id });

    expect((await bringBackOffsite(req(), admin, made.id)).ok).toBe(false);
    const back = await bringBackOffsite(req(), owner, made.id);
    if (!back.ok) throw new Error(back.error);
    expect(back.backupId).not.toBe(b.id);
    const log = db.db.prepare("SELECT COUNT(*) n FROM activity_log WHERE action = 'brought back'").get() as { n: number };
    expect(log.n).toBe(1);
  });

  it("refuses to copy without a key, and only owners copy by hand", async () => {
    const b = await createBackup(owner, "manual");
    expect((await copyOffsiteNow(req(), admin, b.id)).ok).toBe(false);
    delete vars.DATA_KEY;
    const r = await copyOffsite(b.id);
    expect(r.ok).toBe(false);
    expect((vars.OFFSITE_DB as TestD1).db.prepare("SELECT name FROM sqlite_master WHERE name = 'offsite_copies'").get()).toBeUndefined();
  });

  it("a copy made with another key cannot be brought back", async () => {
    const b = await createBackup(owner, "manual");
    const made = await copyOffsite(b.id);
    if (!made.ok) throw new Error(made.error);
    vars.DATA_KEY = Buffer.alloc(32, 9).toString("base64");
    const back = await bringBackOffsite(req(), owner, made.id);
    expect(back.ok).toBe(false);
  });
});

describe("redirects after sign-in", () => {
  it("only ever go to an admin page on this site", () => {
    for (const bad of ["//evil.example/", "https://evil.example/", "/\\evil.example", "/admin@evil.example", "/%2F%2Fevil.example", "javascript:alert(1)", "/admin/../../evil", "/administrator", "/admin/\\evil.example", null, 42]) {
      const to = afterSignIn(bad);
      expect(to).toMatch(/^\/admin(\/|\?|$)/);
      expect(new URL(to, "https://retreatscannaco.com").origin).toBe("https://retreatscannaco.com");
      expect(new URL(to, "https://retreatscannaco.com").pathname).toMatch(/^\/admin(\/|$)/);
    }
    expect(afterSignIn("//evil.example/")).toBe("/admin");
    expect(afterSignIn("/admin/products?x=1")).toBe("/admin/products?x=1");
  });
});

describe("password length (owner decision 2026-12-02)", () => {
  it("any length is allowed, only empty is refused", async () => {
    const { passwordProblem } = await import("~/lib/security.server");
    expect(passwordProblem("")).toMatch(/Enter a password/);
    expect(passwordProblem("k")).toBeNull();
    expect(passwordProblem("x7")).toBeNull();
    expect(passwordProblem("long ".repeat(400) + "phrase")).toBeNull();
  });
});
