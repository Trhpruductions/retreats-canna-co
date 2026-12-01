// Email + password + Authy (authenticator app) for everyone, and resetting a
// password needs the app code (or a recovery code) as well as the emailed link.

import { beforeEach, describe, expect, it } from "vitest";

import { requestTeamReset, resetTeamPassword, teamResetLinkValid } from "~/lib/admin/password-reset.server";
import { createFirstOwner, getUser, signIn } from "~/lib/auth.server";
import {
  confirmEmail,
  getMember,
  requestPasswordReset,
  requireMember,
  resetPassword,
  signInMember,
  signUp,
} from "~/lib/members.server";
import { issueFormToken } from "~/lib/security.server";
import { beginEnrolment, codeForStep, confirmEnrolment, currentStep, readChallenge, verifySecondStep } from "~/lib/twofactor.server";
import type { TestD1 } from "./d1";
import { freshDatabase, outbox, siteRequest } from "./setup-db";

const PASSWORD = "mountain-sunrise-passphrase";
const NEW_PASSWORD = "a-brand-new-river-passphrase";
const cookieFrom = (setCookie: string) => setCookie.split(";")[0];
const linkFrom = (text: string, path: string) => decodeURIComponent(text.match(new RegExp(`${path}\\?token=([A-Za-z0-9_\\-%]+)`))?.[1] ?? "");
let db: TestD1;

beforeEach(async () => {
  db = await freshDatabase();
});

const secretOf = (table: "users" | "members", id: number) => (db.db.prepare(`SELECT totp_secret s FROM ${table} WHERE id = ?`).get(id) as { s: string }).s;
/** A code for the NEXT step, so it never collides with one already used in the same 30 seconds. */
const nextCode = (secret: string) => codeForStep(secret, currentStep() + 1);

async function memberWithAuthy(): Promise<{ id: number; secret: string; recovery: string[] }> {
  await signUp(siteRequest("/account/sign-up", { method: "POST" }), {
    name: "Jordan Member",
    email: "jordan@example.com",
    password: PASSWORD,
    confirm: PASSWORD,
    ageConfirmed: true,
    termsAccepted: true,
    launchUpdates: false,
    formToken: await issueFormToken(Date.now() - 60_000),
    trap: "",
  });
  const confirmed = await confirmEmail(siteRequest("/account/verify", { method: "POST" }), linkFrom(outbox.at(-1)!.text, "/account/verify"));
  if (!confirmed.ok) throw new Error("confirm failed");
  const id = (db.db.prepare("SELECT id FROM members").get() as { id: number }).id;
  await beginEnrolment(id, "member");
  const secret = secretOf("members", id);
  const recovery = await confirmEnrolment(id, await codeForStep(secret, currentStep()), "member");
  if (!recovery) throw new Error("enrol failed");
  return { id, secret, recovery };
}

describe("members", () => {
  it("must set up Authy before using their account", async () => {
    await signUp(siteRequest("/account/sign-up", { method: "POST" }), {
      name: "New Person",
      email: "new@example.com",
      password: PASSWORD,
      confirm: PASSWORD,
      ageConfirmed: true,
      termsAccepted: true,
      launchUpdates: false,
      formToken: await issueFormToken(Date.now() - 60_000),
      trap: "",
    });
    const confirmed = await confirmEmail(siteRequest("/account/verify", { method: "POST" }), linkFrom(outbox.at(-1)!.text, "/account/verify"));
    if (!confirmed.ok) throw new Error("confirm failed");
    const req = siteRequest("/account", { cookie: cookieFrom(confirmed.cookie) });
    await expect(requireMember(req)).rejects.toMatchObject({ status: 302 });
    const thrown = await requireMember(req).catch((r: Response) => r);
    expect((thrown as Response).headers.get("Location")).toBe("/account/two-step");
    // The setup page itself is allowed.
    expect((await requireMember(req, { setup: true })).email).toBe("new@example.com");
  });

  it("sign in with password, then the app code; the password alone gives no session", async () => {
    const { id, secret } = await memberWithAuthy();
    const first = await signInMember(siteRequest("/account/sign-in", { method: "POST" }), "jordan@example.com", PASSWORD);
    expect(first.ok && first.step).toBe("code");
    if (!first.ok || first.step !== "code") return;
    const challengeCookie = cookieFrom(first.cookie);
    expect(await getMember(siteRequest("/account", { cookie: challengeCookie }))).toBeNull();
    const challenge = await readChallenge(siteRequest("/account/sign-in/code", { cookie: challengeCookie }), "member");
    expect(challenge?.userId).toBe(id);
    const code = await nextCode(secret);
    expect(await verifySecondStep(id, code, "member")).toBe("app");
    expect(await verifySecondStep(id, code, "member")).toBeNull();
  });

  it("need the app code (or a recovery code) to reset a password, not just the email link", async () => {
    const { id, secret, recovery } = await memberWithAuthy();
    await requestPasswordReset(siteRequest("/account/forgot", { method: "POST" }), "jordan@example.com");
    const token = linkFrom(outbox.at(-1)!.text, "/account/reset");
    const noCode = await resetPassword(siteRequest("/account/reset", { method: "POST" }), token, NEW_PASSWORD, NEW_PASSWORD, "");
    expect(noCode.ok).toBe(false);
    const wrong = await resetPassword(siteRequest("/account/reset", { method: "POST" }), token, NEW_PASSWORD, NEW_PASSWORD, "000000");
    expect(wrong.ok).toBe(false);
    // The link still works after a wrong code; a recovery code does it.
    const ok = await resetPassword(siteRequest("/account/reset", { method: "POST" }), token, NEW_PASSWORD, NEW_PASSWORD, recovery[0]);
    expect(ok.ok).toBe(true);
    expect((await signInMember(siteRequest("/account/sign-in", { method: "POST" }), "jordan@example.com", NEW_PASSWORD)).ok).toBe(true);
    expect(secret).toBeTruthy();
    expect(id).toBeGreaterThan(0);
  });
});

describe("team password reset", () => {
  const OWNER = { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42" };

  async function ownerWithAuthy() {
    const created = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { ...OWNER, setupCode: "test-setup-code-123456" });
    if (!created.ok) throw new Error("setup failed");
    const owner = (await getUser(siteRequest("/admin", { cookie: cookieFrom(created.cookie) })))!;
    await beginEnrolment(owner.id);
    const secret = secretOf("users", owner.id);
    await confirmEnrolment(owner.id, await codeForStep(secret, currentStep()));
    return { owner, secret };
  }

  it("emails a link only to a team account with Authy, and answers the same for anyone", async () => {
    await ownerWithAuthy();
    expect((await requestTeamReset(siteRequest("/admin/forgot", { method: "POST" }), "nobody@example.com")).ok).toBe(true);
    expect(outbox).toHaveLength(0);
    expect((await requestTeamReset(siteRequest("/admin/forgot", { method: "POST" }), OWNER.email)).ok).toBe(true);
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe(OWNER.email);
  });

  it("needs the app code; then the new password works, the old one does not, and the link is used up", async () => {
    const { secret } = await ownerWithAuthy();
    await requestTeamReset(siteRequest("/admin/forgot", { method: "POST" }), OWNER.email);
    const token = linkFrom(outbox[0].text, "/admin/reset");
    expect(await teamResetLinkValid(token)).toBe(true);

    const req = () => siteRequest("/admin/reset", { method: "POST" });
    expect((await resetTeamPassword(req(), { token, code: "000000", password: NEW_PASSWORD, confirm: NEW_PASSWORD })).ok).toBe(false);
    expect((await resetTeamPassword(req(), { token, code: "", password: NEW_PASSWORD, confirm: NEW_PASSWORD })).ok).toBe(false);
    const done = await resetTeamPassword(req(), { token, code: await nextCode(secret), password: NEW_PASSWORD, confirm: NEW_PASSWORD });
    expect(done.ok).toBe(true);
    expect(await teamResetLinkValid(token)).toBe(false);

    expect((await signIn(siteRequest("/admin/login", { method: "POST" }), OWNER.email, OWNER.password)).ok).toBe(false);
    const after = await signIn(siteRequest("/admin/login", { method: "POST" }), OWNER.email, NEW_PASSWORD);
    expect(after.ok && after.step).toBe("code");
  });

  it("refuses a forged link", async () => {
    await ownerWithAuthy();
    expect(await teamResetLinkValid("x".repeat(43))).toBe(false);
    const r = await resetTeamPassword(siteRequest("/admin/reset", { method: "POST" }), { token: "x".repeat(43), code: "123456", password: NEW_PASSWORD, confirm: NEW_PASSWORD });
    expect(r.ok).toBe(false);
  });
});
