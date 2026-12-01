// Email, text and Discord sign-in codes, and "Log in with Discord / Google".
// Outside services (Twilio, Discord, Google) are replaced with stubs; nothing
// leaves the machine.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import { memberIdByVerifiedEmail, removeUnconfirmedMember, signInMember, signUp } from "~/lib/members.server";
import {
  finishOAuth,
  hasLinkGrant,
  linkGrantCookie,
  linkIdentity,
  linkedFor,
  pendingSignupCookie,
  readPendingSignup,
  startOAuth,
  unlinkIdentity,
  type OAuthProfile,
} from "~/lib/oauth.server";
import { issueFormToken } from "~/lib/security.server";
import { checkCode, sendCode } from "~/lib/two-step-codes.server";
import {
  beginEnrolment,
  confirmDiscordMethod,
  confirmEmailMethod,
  confirmSmsMethod,
  hasSecondStepAfter,
  methodsFor,
  readChallenge,
  startChallenge,
  turnOffMethod,
  verifySecondStep,
} from "~/lib/twofactor.server";
import type { TestD1 } from "./d1";
import { freshDatabase, outbox, siteRequest } from "./setup-db";

const vars = env as unknown as Record<string, unknown>;
const OWNER = { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42" };
const DISCORD_ID = "123456789012345678";
let db: TestD1;
let owner: AdminUser;

const cookieFrom = (setCookie: string) => setCookie.split(";")[0];
const codeIn = (text: string) => /\b(\d{6})\b/.exec(text)?.[1] ?? "";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(async () => {
  db = await freshDatabase();
  for (const k of ["DISCORD_BOT_TOKEN", "DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_VERIFY_SERVICE_SID"]) delete vars[k];
  const result = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { ...OWNER, setupCode: "test-setup-code-123456" });
  if (!result.ok) throw new Error("setup failed");
  owner = (await getUser(siteRequest("/admin", { cookie: cookieFrom(result.cookie) })))!;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("email codes", () => {
  it("turn on only with the emailed code, then sign in once per code", async () => {
    const sent = await sendCode(siteRequest(), owner, "enroll_email", "email", owner.email);
    expect(sent.ok).toBe(true);
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe(owner.email);
    const code = codeIn(outbox[0].text);
    expect(code).toMatch(/^\d{6}$/);
    // Only a keyed hash is stored.
    const stored = JSON.stringify(db.db.prepare("SELECT * FROM login_codes").all());
    expect(stored).not.toContain(code);

    expect(await confirmEmailMethod(owner.id, code === "000000" ? "111111" : "000000")).toBeNull();
    const on = await confirmEmailMethod(owner.id, code);
    expect(on?.recoveryCodes).toHaveLength(10);
    expect((await methodsFor(owner.id)).email).toBe(true);

    await sendCode(siteRequest(), owner, "signin", "email", owner.email);
    const signin = codeIn(outbox[1].text);
    expect(await verifySecondStep(owner.id, signin)).toBe("email");
    expect(await verifySecondStep(owner.id, signin)).toBeNull();
  });

  it("stop working after five wrong tries", async () => {
    await sendCode(siteRequest(), owner, "enroll_email", "email", owner.email);
    const code = codeIn(outbox[0].text);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect(await checkCode(owner.id, "enroll_email", wrong, ["email"])).toBeNull();
    expect(await confirmEmailMethod(owner.id, code)).toBeNull();
  });

  it("are not accepted at sign-in unless the method is on", async () => {
    await sendCode(siteRequest(), owner, "signin", "email", owner.email);
    expect(await verifySecondStep(owner.id, codeIn(outbox[0].text))).toBeNull();
  });

  it("limit how many codes one person can request", async () => {
    for (let i = 0; i < 3; i++) expect((await sendCode(siteRequest(), owner, "enroll_email", "email", owner.email)).ok).toBe(true);
    const fourth = await sendCode(siteRequest(), owner, "enroll_email", "email", owner.email);
    expect(fourth.ok).toBe(false);
    expect(outbox).toHaveLength(3);
  });
});

describe("text-message codes (Twilio Verify)", () => {
  it("are off without the Twilio keys", async () => {
    expect((await sendCode(siteRequest(), owner, "enroll_sms", "sms", "+15125550142")).ok).toBe(false);
  });

  it("turn on for the number Twilio confirmed", async () => {
    vars.TWILIO_ACCOUNT_SID = `AC${"a".repeat(32)}`;
    vars.TWILIO_AUTH_TOKEN = "test-auth-token-0123456789";
    vars.TWILIO_VERIFY_SERVICE_SID = `VA${"b".repeat(32)}`;
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push(String(url));
      const body = new URLSearchParams(String(init.body));
      if (String(url).endsWith("/Verifications")) return json({ status: "pending" });
      return json({ status: body.get("Code") === "424242" ? "approved" : "pending" });
    });
    expect((await sendCode(siteRequest(), owner, "enroll_sms", "sms", "+15125550142")).ok).toBe(true);
    expect(await confirmSmsMethod(owner.id, "111111")).toBeNull();
    const on = await confirmSmsMethod(owner.id, "424242");
    expect(on?.phone).toBe("+15125550142");
    const m = await methodsFor(owner.id);
    expect(m.sms).toBe(true);
    expect(m.phone).toBe("+15125550142");
    expect(calls.every((u) => u.startsWith("https://verify.twilio.com/"))).toBe(true);
  });
});

describe("Discord codes", () => {
  const profile: OAuthProfile = { provider: "discord", subject: DISCORD_ID, email: "founder@example.com", emailVerified: true, name: "Founder" };

  it("need a linked Discord account and the bot token", async () => {
    expect(await confirmDiscordMethod(owner.id, "123456")).toBeNull();
    await linkIdentity(profile, "user", owner.id);
    expect((await sendCode(siteRequest(), owner, "enroll_discord", "discord", DISCORD_ID)).ok).toBe(false);
  });

  it("arrive as a DM to the linked account and turn the method on", async () => {
    vars.DISCORD_BOT_TOKEN = `bot.${"x".repeat(60)}`;
    await linkIdentity(profile, "user", owner.id);
    const messages: string[] = [];
    let recipient = "";
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      if (String(url).endsWith("/users/@me/channels")) {
        recipient = String(body.recipient_id);
        return json({ id: "999" });
      }
      messages.push(String(body.content));
      return json({ id: "1" });
    });
    expect((await sendCode(siteRequest(), owner, "enroll_discord", "discord", DISCORD_ID)).ok).toBe(true);
    expect(recipient).toBe(DISCORD_ID);
    const on = await confirmDiscordMethod(owner.id, codeIn(messages[0]));
    expect(on).not.toBeNull();
    expect((await methodsFor(owner.id)).discord).toBe(true);

    // Unlinking Discord means its codes stop counting.
    await unlinkIdentity("discord", "user", owner.id);
    expect((await methodsFor(owner.id)).discord).toBe(false);
  });
});

describe("turning methods off", () => {
  it("keeps at least one method when the role needs two-step", async () => {
    await sendCode(siteRequest(), owner, "enroll_email", "email", owner.email);
    await confirmEmailMethod(owner.id, codeIn(outbox[0].text));
    expect((await turnOffMethod(owner.id, "email", true)).ok).toBe(false);
    expect((await turnOffMethod(owner.id, "email", false)).ok).toBe(true);
    expect((await turnOffMethod(owner.id, "email", false)).ok).toBe(false);
  });
});

describe("Log in with Discord / Google", () => {
  beforeEach(() => {
    vars.GOOGLE_CLIENT_ID = "google-client-id-123";
    vars.GOOGLE_CLIENT_SECRET = "google-client-secret-0123456789";
  });

  async function begin(next = "/account") {
    const started = await startOAuth(siteRequest("/auth/google/start"), "google", "member", next);
    if (!started) throw new Error("not available");
    const state = new URL(started.url).searchParams.get("state")!;
    return { started, state, cookie: cookieFrom(started.cookie) };
  }

  function stubGoogle(me: Record<string, unknown>) {
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (String(url).startsWith("https://oauth2.googleapis.com/token")) {
        const body = new URLSearchParams(String(init.body));
        // PKCE: the verifier must travel with the code.
        if (!body.get("code_verifier")) return json({ error: "invalid_grant" }, 400);
        return json({ access_token: "at" });
      }
      return json(me);
    });
  }

  it("is unavailable without keys", async () => {
    delete vars.GOOGLE_CLIENT_ID;
    expect(await startOAuth(siteRequest(), "google", "member", "/account")).toBeNull();
  });

  it("sends the browser to Google with state and PKCE", async () => {
    const { started, state } = await begin();
    const url = new URL(started.url);
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe("https://retreatscannaco.com/auth/google/callback");
    expect(state.length).toBeGreaterThan(20);
    expect(started.cookie).toContain("HttpOnly");
  });

  it("accepts the matching state and reads the profile", async () => {
    const { state, cookie } = await begin("/account");
    stubGoogle({ sub: "google-sub-12345", email: "Member@Example.com", email_verified: true, name: "Member" });
    const result = await finishOAuth(siteRequest(`/auth/google/callback?state=${state}&code=abc`, { cookie }), "google");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.profile.email).toBe("member@example.com");
      expect(result.profile.emailVerified).toBe(true);
      expect(result.next).toBe("/account");
    }
  });

  it("refuses a wrong state, a missing cookie, and the wrong provider", async () => {
    const { state, cookie } = await begin();
    stubGoogle({ sub: "google-sub-12345", email: "m@example.com", email_verified: true });
    expect((await finishOAuth(siteRequest(`/auth/google/callback?state=x${state}&code=abc`, { cookie }), "google")).ok).toBe(false);
    expect((await finishOAuth(siteRequest(`/auth/google/callback?state=${state}&code=abc`), "google")).ok).toBe(false);
    expect((await finishOAuth(siteRequest(`/auth/discord/callback?state=${state}&code=abc`, { cookie }), "discord")).ok).toBe(false);
  });

  it("refuses a tampered state cookie", async () => {
    const { state, cookie } = await begin();
    const [name, value] = cookie.split("=");
    const [body, mac] = value.split(".");
    const forged = btoa(JSON.stringify({ ...JSON.parse(atob(body)), m: "team" })).replace(/=+$/, "");
    stubGoogle({ sub: "google-sub-12345", email: "m@example.com", email_verified: true });
    const result = await finishOAuth(siteRequest(`/auth/google/callback?state=${state}&code=abc`, { cookie: `${name}=${forged}.${mac}` }), "google");
    expect(result.ok).toBe(false);
  });

  it("never returns to another site", async () => {
    const { state, cookie } = await begin("//evil.example/steal");
    stubGoogle({ sub: "google-sub-12345", email: "m@example.com", email_verified: true });
    const result = await finishOAuth(siteRequest(`/auth/google/callback?state=${state}&code=abc`, { cookie }), "google");
    expect(result.ok && result.next.startsWith("/") && !result.next.startsWith("//")).toBe(true);
  });

  it("will not link one outside account to two people", async () => {
    const profile: OAuthProfile = { provider: "google", subject: "google-sub-12345", email: "m@example.com", emailVerified: true, name: "M" };
    expect((await linkIdentity(profile, "user", owner.id)).ok).toBe(true);
    expect((await linkIdentity(profile, "user", owner.id + 1)).ok).toBe(false);
    expect(await linkedFor("user", owner.id)).toHaveLength(1);
  });
});

describe("security fixes", () => {
  const discord: OAuthProfile = { provider: "discord", subject: DISCORD_ID, email: "founder@example.com", emailVerified: true, name: "Founder" };

  it("never swaps a linked account silently; unlinking turns Discord codes off", async () => {
    expect((await linkIdentity(discord, "user", owner.id)).ok).toBe(true);
    const other = { ...discord, subject: "987654321098765432" };
    expect((await linkIdentity(other, "user", owner.id)).ok).toBe(false);
    db.db.prepare("UPDATE users SET discord_2fa = 1 WHERE id = ?").run(owner.id);
    await unlinkIdentity("discord", "user", owner.id);
    expect((db.db.prepare("SELECT discord_2fa d FROM users WHERE id = ?").get(owner.id) as { d: number }).d).toBe(0);
    expect((await linkIdentity(other, "user", owner.id)).ok).toBe(true);
  });

  it("does not accept a code through the same outside account used to sign in", async () => {
    await sendCode(siteRequest(), owner, "enroll_email", "email", owner.email);
    await confirmEmailMethod(owner.id, codeIn(outbox[0].text));
    // Email codes only: after a Google sign-in there is no independent second step.
    expect(await hasSecondStepAfter(owner.id, "google")).toBe(false);
    expect(await hasSecondStepAfter(owner.id, "discord")).toBe(true);
    await sendCode(siteRequest(), owner, "signin", "email", owner.email);
    const code = codeIn(outbox[1].text);
    expect(await verifySecondStep(owner.id, code, ["email"])).toBeNull();
    expect(await verifySecondStep(owner.id, code)).toBe("email");
  });

  it("remembers how a sign-in challenge started", async () => {
    const cookie = cookieFrom(await startChallenge(siteRequest(), owner.id, "/admin", "discord"));
    expect((await readChallenge(siteRequest("/admin/login/code", { cookie })))?.via).toBe("discord");
  });

  it("only lets the password-confirmed person link, for that provider, briefly", async () => {
    const cookie = cookieFrom(await linkGrantCookie(siteRequest(), owner.id, "discord"));
    expect(await hasLinkGrant(siteRequest("/auth/discord/start", { cookie }), owner.id, "discord")).toBe(true);
    expect(await hasLinkGrant(siteRequest("/auth/google/start", { cookie }), owner.id, "google")).toBe(false);
    expect(await hasLinkGrant(siteRequest("/auth/discord/start", { cookie }), owner.id + 1, "discord")).toBe(false);
    expect(await hasLinkGrant(siteRequest("/auth/discord/start"), owner.id, "discord")).toBe(false);
    const [name, value] = cookie.split("=");
    const forged = value.replace(/^\d+/, String(owner.id + 1));
    expect(await hasLinkGrant(siteRequest("/", { cookie: `${name}=${forged}` }), owner.id + 1, "discord")).toBe(false);
  });

  it("handles names in any script and emoji", async () => {
    const profile: OAuthProfile = { provider: "google", subject: "google-sub-12345", email: "m@example.com", emailVerified: true, name: "Łukasz 山田 🌿" };
    const cookie = cookieFrom(await pendingSignupCookie(siteRequest(), profile));
    expect((await readPendingSignup(siteRequest("/account/complete", { cookie })))?.name).toBe("Łukasz 山田 🌿");
  });

  it("does not let a password set on an unconfirmed account survive a provider sign-in", async () => {
    const password = "attacker-chosen-passphrase-1";
    await signUp(siteRequest("/account/sign-up", { method: "POST" }), {
      name: "Someone",
      email: "victim@example.com",
      password,
      confirm: password,
      ageConfirmed: true,
      termsAccepted: true,
      launchUpdates: false,
      formToken: await issueFormToken(Date.now() - 60_000),
      trap: "",
    });
    expect(await memberIdByVerifiedEmail("victim@example.com")).toBeNull();
    await removeUnconfirmedMember("victim@example.com");
    expect(db.db.prepare("SELECT COUNT(*) n FROM members WHERE email = ?").get("victim@example.com")).toEqual({ n: 0 });
    expect((await signInMember(siteRequest("/account/sign-in", { method: "POST" }), "victim@example.com", password)).ok).toBe(false);
  });

  it("ties a link attempt to the account that started it", async () => {
    vars.GOOGLE_CLIENT_ID = "google-client-id-123";
    vars.GOOGLE_CLIENT_SECRET = "google-client-secret-0123456789";
    const started = (await startOAuth(siteRequest(), "google", "link-user", "/admin/account", owner.id))!;
    const state = new URL(started.url).searchParams.get("state")!;
    vi.stubGlobal("fetch", async (url: string) =>
      String(url).includes("token") ? json({ access_token: "at" }) : json({ sub: "google-sub-12345", email: "m@example.com", email_verified: true }),
    );
    const result = await finishOAuth(siteRequest(`/auth/google/callback?state=${state}&code=abc`, { cookie: cookieFrom(started.cookie) }), "google");
    expect(result.ok && result.accountId).toBe(owner.id);
  });

  it("only counts a second step that can actually be delivered", async () => {
    db.db.prepare("UPDATE users SET sms_2fa = 1, phone = '+15125550142' WHERE id = ?").run(owner.id);
    expect(await hasSecondStepAfter(owner.id, "discord")).toBe(false);
    await beginEnrolment(owner.id);
    expect(await turnOffMethod(owner.id, "sms", false)).toEqual({ ok: true });
  });
});
