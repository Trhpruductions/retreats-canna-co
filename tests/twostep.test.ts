// Two-step sign-in: the code maths (against the RFC 6238 test vector), setup,
// the sign-in pause, replay protection, recovery codes and owner resets.

import { beforeEach, describe, expect, it } from "vitest";

import { createUser, resetTwoStep } from "~/lib/admin/people.server";
import { createFirstOwner, getUser, signIn, userForSignIn, type AdminUser } from "~/lib/auth.server";
import {
  base32Encode,
  beginEnrolment,
  codeForStep,
  confirmEnrolment,
  currentStep,
  failChallenge,
  isAccountPath,
  readChallenge,
  twoStepRequired,
  verifySecondStep,
} from "~/lib/twofactor.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

const OWNER = { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42" };
let db: TestD1;
let owner: AdminUser;

const cookieFrom = (setCookie: string) => setCookie.split(";")[0];
const secretOf = (id: number) => (db.db.prepare("SELECT totp_secret s FROM users WHERE id = ?").get(id) as { s: string }).s;

beforeEach(async () => {
  db = await freshDatabase();
  const result = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { ...OWNER, setupCode: "test-setup-code-123456" });
  if (!result.ok) throw new Error("setup failed");
  owner = (await getUser(siteRequest("/admin", { cookie: cookieFrom(result.cookie) })))!;
});

async function enable(userId: number): Promise<{ secret: string; codes: string[] }> {
  await beginEnrolment(userId);
  const secret = secretOf(userId);
  const codes = await confirmEnrolment(userId, await codeForStep(secret, currentStep()));
  if (!codes) throw new Error("enrolment failed");
  return { secret, codes };
}

describe("codes", () => {
  it("matches the RFC 6238 test vector", async () => {
    // Secret "12345678901234567890", T = 59 s (step 1): 8-digit 94287082 → 6-digit 287082.
    const secret = base32Encode(new TextEncoder().encode("12345678901234567890"));
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(await codeForStep(secret, 1)).toBe("287082");
  });

  it("lets the account page through, including its in-app data requests", () => {
    expect(isAccountPath("/admin/account")).toBe(true);
    expect(isAccountPath("/admin/account.data")).toBe(true);
    expect(isAccountPath("/admin/account/")).toBe(true);
    expect(isAccountPath("/admin")).toBe(false);
    expect(isAccountPath("/admin/users.data")).toBe(false);
    expect(isAccountPath("/admin/accounts")).toBe(false);
  });

  it("is required for owners and admins only", () => {
    expect(twoStepRequired("owner")).toBe(true);
    expect(twoStepRequired("admin")).toBe(true);
    expect(twoStepRequired("editor")).toBe(false);
  });
});

describe("setup", () => {
  it("only switches on with a correct code, and gives ten recovery codes", async () => {
    await beginEnrolment(owner.id);
    expect(await confirmEnrolment(owner.id, "000000")).toBeNull();
    const { codes } = await enable(owner.id);
    expect(codes).toHaveLength(10);
    expect((await userForSignIn(owner.id))?.twoStepEnabled).toBe(true);
    // Only hashes are stored, never the codes.
    const stored = (db.db.prepare("SELECT recovery_codes r FROM users WHERE id = ?").get(owner.id) as { r: string }).r;
    for (const code of codes) expect(stored).not.toContain(code);
  });
});

describe("signing in with two-step on", () => {
  it("does not create a session from the password alone", async () => {
    await enable(owner.id);
    db.db.prepare("DELETE FROM sessions").run();
    const result = await signIn(siteRequest("/admin/login", { method: "POST" }), OWNER.email, OWNER.password);
    expect(result.ok && result.step).toBe("code");
    expect((db.db.prepare("SELECT COUNT(*) n FROM sessions").get() as { n: number }).n).toBe(0);
    if (!result.ok) return;
    // The challenge cookie is not a session.
    expect(await getUser(siteRequest("/admin", { cookie: cookieFrom(result.cookie).replace("rcc_2step", "rcc_session") }))).toBeNull();
  });

  it("accepts the next code once and refuses it a second time", async () => {
    const { secret } = await enable(owner.id);
    const next = await codeForStep(secret, currentStep() + 1);
    expect(await verifySecondStep(owner.id, next)).toBe("app");
    expect(await verifySecondStep(owner.id, next)).toBeNull();
  });

  it("refuses a code from long ago and a wrong code", async () => {
    const { secret } = await enable(owner.id);
    expect(await verifySecondStep(owner.id, await codeForStep(secret, currentStep() - 5))).toBeNull();
    expect(await verifySecondStep(owner.id, "123456")).toBeNull();
  });

  it("lets each recovery code work exactly once", async () => {
    const { codes } = await enable(owner.id);
    expect(await verifySecondStep(owner.id, codes[0].toUpperCase())).toBe("recovery");
    expect(await verifySecondStep(owner.id, codes[0])).toBeNull();
    expect(await verifySecondStep(owner.id, codes[1])).toBe("recovery");
  });

  it("ends the sign-in after five wrong codes, and only works from the same connection", async () => {
    await enable(owner.id);
    const result = await signIn(siteRequest("/admin/login", { method: "POST" }), OWNER.email, OWNER.password);
    if (!result.ok || result.step !== "code") throw new Error("expected the code step");
    const cookie = cookieFrom(result.cookie);

    const elsewhere = siteRequest("/admin/login/code", { cookie, headers: { "CF-Connecting-IP": "198.51.100.200" } });
    expect(await readChallenge(elsewhere)).toBeNull();

    const here = siteRequest("/admin/login/code", { cookie });
    for (let i = 0; i < 5; i++) {
      const challenge = await readChallenge(here);
      expect(challenge).not.toBeNull();
      await failChallenge(challenge!);
    }
    expect(await readChallenge(here)).toBeNull();
  });
});

describe("lost phone", () => {
  it("lets an owner reset someone else, but not an admin, and not yourself", async () => {
    const req = siteRequest("/admin/users", { method: "POST" });
    const made = await createUser(req, owner, { name: "Ed", email: "ed@example.com", role: "editor", password: "another-long-passphrase-77" });
    if (!made.ok) throw new Error("create failed");
    await enable(made.id);
    const admin = await createUser(req, owner, { name: "Ad", email: "ad@example.com", role: "admin", password: "another-long-passphrase-77" });
    if (!admin.ok) throw new Error("create failed");
    const adminUser = (await userForSignIn(admin.id))!;

    expect((await resetTwoStep(req, adminUser, made.id)).ok).toBe(false);
    expect((await resetTwoStep(req, owner, owner.id)).ok).toBe(false);
    expect((await resetTwoStep(req, owner, made.id)).ok).toBe(true);
    expect((await userForSignIn(made.id))?.twoStepEnabled).toBe(false);
  });
});
