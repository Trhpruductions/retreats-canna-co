// Member accounts: sign-up, email confirmation, sign-in, password reset,
// privacy (no account discovery), deletion, and separation from the admin.

import { beforeEach, describe, expect, it } from "vitest";

import { getUser } from "~/lib/auth.server";
import {
  changeMemberPassword,
  confirmEmail,
  resendConfirmation,
  deleteOwnAccount,
  exportOwnData,
  getMember,
  linkIsValid,
  requestPasswordReset,
  resetPassword,
  signInMember,
  signUp,
  type SignUpInput,
} from "~/lib/members.server";
import { issueFormToken } from "~/lib/security.server";
import type { TestD1 } from "./d1";
import { freshDatabase, outbox, siteRequest } from "./setup-db";

let db: TestD1;
const PASSWORD = "mountain-sunrise-passphrase";
const cookieFrom = (setCookie: string) => setCookie.split(";")[0];
const count = (sql: string, ...args: (string | number)[]) => (db.db.prepare(sql).get(...args) as { n: number }).n;
const linkFrom = (text: string, path: string) => {
  const match = text.match(new RegExp(`https?://[^\\s]+${path}\\?token=([A-Za-z0-9_\\-%]+)`));
  return match ? decodeURIComponent(match[1]) : "";
};

async function input(overrides: Partial<SignUpInput> = {}): Promise<SignUpInput> {
  return {
    name: "Jordan Member",
    email: "jordan@example.com",
    password: PASSWORD,
    confirm: PASSWORD,
    ageConfirmed: true,
    termsAccepted: true,
    launchUpdates: false,
    formToken: await issueFormToken(Date.now() - 60_000),
    trap: "",
    ...overrides,
  };
}

async function confirmedMember(email = "jordan@example.com") {
  await signUp(siteRequest("/account/sign-up", { method: "POST" }), await input({ email }));
  const token = linkFrom(outbox.at(-1)!.text, "/account/verify");
  const confirmed = await confirmEmail(siteRequest("/account/verify", { method: "POST" }), token);
  if (!confirmed.ok) throw new Error("confirm failed");
  return cookieFrom(confirmed.cookie);
}

beforeEach(async () => {
  db = await freshDatabase();
});

describe("sign-up", () => {
  it("creates an unconfirmed account and emails a confirmation link", async () => {
    const result = await signUp(siteRequest("/account/sign-up", { method: "POST" }), await input());
    expect(result.ok).toBe(true);
    expect(count("SELECT COUNT(*) n FROM members WHERE email_verified_at IS NULL")).toBe(1);
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe("jordan@example.com");
    expect(linkFrom(outbox[0].text, "/account/verify")).not.toBe("");
    // The password is never stored as typed.
    const stored = (db.db.prepare("SELECT password_hash h FROM members").get() as { h: string }).h;
    expect(stored).not.toContain(PASSWORD);
  });

  it("requires 21+, the terms, a password (any length, not empty or a common word) and a real form", async () => {
    const req = () => siteRequest("/account/sign-up", { method: "POST" });
    expect((await signUp(req(), await input({ ageConfirmed: false }))).ok).toBe(false);
    expect((await signUp(req(), await input({ termsAccepted: false }))).ok).toBe(false);
    expect((await signUp(req(), await input({ password: "", confirm: "" }))).ok).toBe(false);
    expect((await signUp(req(), await input({ password: "password1", confirm: "password1" }))).ok).toBe(false);
    expect((await signUp(req(), await input({ formToken: "forged.token" }))).ok).toBe(false);
    expect(count("SELECT COUNT(*) n FROM members")).toBe(0);
  });

  it("quietly ignores bots that fill the hidden field", async () => {
    const result = await signUp(siteRequest("/account/sign-up", { method: "POST" }), await input({ trap: "555-0100" }));
    expect(result.ok).toBe(true);
    expect(count("SELECT COUNT(*) n FROM members")).toBe(0);
    expect(outbox).toHaveLength(0);
  });

  it("gives the same answer for an email that already has an account, and makes no second account", async () => {
    await confirmedMember();
    const again = await signUp(siteRequest("/account/sign-up", { method: "POST" }), await input({ name: "Someone Else" }));
    expect(again.ok).toBe(true);
    expect(count("SELECT COUNT(*) n FROM members")).toBe(1);
    expect(outbox.at(-1)!.subject).toMatch(/tried to sign up/);
  });
});

describe("email confirmation", () => {
  it("must happen before signing in, and the link works only once", async () => {
    await signUp(siteRequest("/account/sign-up", { method: "POST" }), await input());
    const before = await signInMember(siteRequest("/account/sign-in", { method: "POST" }), "jordan@example.com", PASSWORD);
    expect(before.ok).toBe(false);
    if (!before.ok) expect(before.unconfirmed).toBe(true);

    const token = linkFrom(outbox[0].text, "/account/verify");
    expect(await linkIsValid(token, "verify")).toBe(true);
    const first = await confirmEmail(siteRequest("/account/verify", { method: "POST" }), token);
    expect(first.ok).toBe(true);
    expect((await confirmEmail(siteRequest("/account/verify", { method: "POST" }), token)).ok).toBe(false);

    const after = await signInMember(siteRequest("/account/sign-in", { method: "POST" }), "jordan@example.com", PASSWORD);
    expect(after.ok).toBe(true);
  });

  it("an older confirmation email still works after a new one is sent, and confirming ends them all", async () => {
    await signUp(siteRequest("/account/sign-up", { method: "POST" }), await input());
    const first = linkFrom(outbox[0].text, "/account/verify");
    expect((await resendConfirmation(siteRequest("/account/sign-in", { method: "POST" }), "jordan@example.com")).ok).toBe(true);
    const second = linkFrom(outbox.at(-1)!.text, "/account/verify");
    expect(second).not.toBe(first);
    expect(await linkIsValid(first, "verify")).toBe(true);
    expect(await linkIsValid(second, "verify")).toBe(true);
    expect((await confirmEmail(siteRequest("/account/verify", { method: "POST" }), first)).ok).toBe(true);
    expect(await linkIsValid(second, "verify")).toBe(false);
    expect((await signInMember(siteRequest("/account/sign-in", { method: "POST" }), "jordan@example.com", PASSWORD)).ok).toBe(true);
  });

  it("does not reveal 'unconfirmed' to someone with the wrong password", async () => {
    await signUp(siteRequest("/account/sign-up", { method: "POST" }), await input());
    const wrong = await signInMember(siteRequest("/account/sign-in", { method: "POST" }), "jordan@example.com", "not-the-right-password");
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.unconfirmed).toBeFalsy();
  });
});

describe("sessions", () => {
  it("signs in, and a member session is never an admin session", async () => {
    const cookie = await confirmedMember();
    expect((await getMember(siteRequest("/account", { cookie })))?.email).toBe("jordan@example.com");
    const token = cookie.split("=")[1];
    expect(await getUser(siteRequest("/admin", { cookie: `__Host-rcc_session=${token}` }))).toBeNull();
  });

  it("limits password guessing from one connection", async () => {
    await confirmedMember();
    let last;
    for (let i = 0; i < 7; i++) {
      last = await signInMember(siteRequest("/account/sign-in", { method: "POST", headers: { "CF-Connecting-IP": "198.51.100.77" } }), "jordan@example.com", "guess-guess-guess");
    }
    expect(last?.ok).toBe(false);
    if (last && !last.ok) expect(last.status).toBe(429);
  });
});

describe("forgotten password", () => {
  it("answers the same for unknown emails and sends nothing", async () => {
    const result = await requestPasswordReset(siteRequest("/account/forgot", { method: "POST" }), "nobody@example.com");
    expect(result.ok).toBe(true);
    expect(outbox).toHaveLength(0);
  });

  it("resets with a single-use link, signs out other devices, and the old password stops working", async () => {
    const oldCookie = await confirmedMember();
    await requestPasswordReset(siteRequest("/account/forgot", { method: "POST" }), "jordan@example.com");
    const token = linkFrom(outbox.at(-1)!.text, "/account/reset");
    const done = await resetPassword(siteRequest("/account/reset", { method: "POST" }), token, "a-brand-new-passphrase", "a-brand-new-passphrase");
    expect(done.ok).toBe(true);
    expect(await getMember(siteRequest("/account", { cookie: oldCookie }))).toBeNull();
    expect(outbox.at(-1)!.subject).toMatch(/was changed/);
    expect((await signInMember(siteRequest("/account/sign-in", { method: "POST" }), "jordan@example.com", PASSWORD)).ok).toBe(false);
    expect((await signInMember(siteRequest("/account/sign-in", { method: "POST" }), "jordan@example.com", "a-brand-new-passphrase")).ok).toBe(true);
    const again = await resetPassword(siteRequest("/account/reset", { method: "POST" }), token, "yet-another-passphrase", "yet-another-passphrase");
    expect(again.ok).toBe(false);
  });
});

describe("the member's own account", () => {
  it("changes the password only with the current one", async () => {
    const cookie = await confirmedMember();
    const member = (await getMember(siteRequest("/account", { cookie })))!;
    const wrong = await changeMemberPassword(siteRequest("/account", { method: "POST" }), member, { current: "nope-nope-nope-nope", next: "next-long-passphrase", confirm: "next-long-passphrase" });
    expect(wrong.ok).toBe(false);
    const right = await changeMemberPassword(siteRequest("/account", { method: "POST" }), member, { current: PASSWORD, next: "next-long-passphrase", confirm: "next-long-passphrase" });
    expect(right.ok).toBe(true);
  });

  it("exports their data without the password hash", async () => {
    const cookie = await confirmedMember();
    const member = (await getMember(siteRequest("/account", { cookie })))!;
    const data = JSON.stringify(await exportOwnData(member));
    expect(data).toContain("jordan@example.com");
    expect(data).not.toContain("pbkdf2");
  });

  it("deletes everything, but only with the password", async () => {
    const cookie = await confirmedMember();
    const member = (await getMember(siteRequest("/account", { cookie })))!;
    expect((await deleteOwnAccount(member, "wrong-password-here")).ok).toBe(false);
    expect((await deleteOwnAccount(member, PASSWORD)).ok).toBe(true);
    expect(count("SELECT COUNT(*) n FROM members")).toBe(0);
    expect(count("SELECT COUNT(*) n FROM member_sessions")).toBe(0);
    expect(await getMember(siteRequest("/account", { cookie }))).toBeNull();
  });
});
