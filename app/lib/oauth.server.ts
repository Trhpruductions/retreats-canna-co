// "Log in with Discord" and "Log in with Google" (OAuth 2.0 / OpenID Connect).
//
// Safety:
//   • a fresh random `state` per attempt, kept in a short-lived, signed,
//     HttpOnly cookie and compared on return, so nobody can slip their own
//     login into someone else's browser;
//   • PKCE (S256) with Google, and the code is exchanged server-side with the
//     client secret, which never reaches the browser;
//   • an outside account is matched to an existing MEMBER by email only when
//     the provider says the email is verified;
//   • TEAM accounts are never matched by email: a person links Discord or
//     Google from My account while signed in, and two-step sign-in still
//     applies after an outside login.
//
// The buttons only appear once the provider's keys are set in Cloudflare:
//   DISCORD_CLIENT_ID + DISCORD_CLIENT_SECRET, GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET.

import { first, nowIso, run } from "~/lib/db.server";
import { env, isHttps, publicSiteUrl } from "~/lib/env.server";
import { clearCookie, readCookie, safeReturnPath, writeCookie } from "~/lib/http.server";
import { hmacHex, randomToken, timingSafeEqual } from "~/lib/security.server";

export const PROVIDERS = ["discord", "google"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_LABELS: Record<Provider, string> = { discord: "Discord", google: "Google" };
export const isProvider = (v: unknown): v is Provider => (PROVIDERS as readonly unknown[]).includes(v);

/** member: sign in or sign up a member · team: sign in a team account · link-user / link-member: attach to the signed-in account. */
export type OAuthMode = "member" | "team" | "link-user" | "link-member";
const MODES: readonly OAuthMode[] = ["member", "team", "link-user", "link-member"];

type Config = { clientId: string; clientSecret: string };

function config(provider: Provider): Config | null {
  const vars = env as unknown as Record<string, unknown>;
  const id = vars[provider === "discord" ? "DISCORD_CLIENT_ID" : "GOOGLE_CLIENT_ID"];
  const secret = vars[provider === "discord" ? "DISCORD_CLIENT_SECRET" : "GOOGLE_CLIENT_SECRET"];
  if (typeof id !== "string" || typeof secret !== "string" || id.length < 8 || secret.length < 16) return null;
  return { clientId: id.trim(), clientSecret: secret.trim() };
}

export const providerAvailable = (p: Provider) => config(p) !== null;
export const availableProviders = () => PROVIDERS.filter(providerAvailable);

const redirectUri = (request: Request, provider: Provider) => `${publicSiteUrl(request)}/auth/${provider}/callback`;

// ── The state cookie ─────────────────────────────────────────────────────────

const STATE_MINUTES = 10;
const stateCookieName = (request: Request) => (isHttps(request) ? "__Host-rcc_oauth" : "rcc_oauth");

/** u: the signed-in account a link attempt is for (0 when not linking). */
type StatePayload = { s: string; v: string; m: OAuthMode; n: string; p: Provider; e: number; u: number };

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

/** JSON → URL-safe base64, for any text (names may hold emoji or non-Latin letters). */
function encodeJson(value: unknown): string {
  return b64url(new TextEncoder().encode(JSON.stringify(value)));
}

function decodeJson<T>(body: string): T {
  const b64 = body.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

async function sealState(payload: StatePayload): Promise<string> {
  const body = encodeJson(payload);
  return `${body}.${(await hmacHex(`oauth-state:${body}`)).slice(0, 40)}`;
}

async function openState(sealed: string | null): Promise<StatePayload | null> {
  if (!sealed || !sealed.includes(".")) return null;
  const [body, mac] = sealed.split(".");
  if (!timingSafeEqual(mac ?? "", (await hmacHex(`oauth-state:${body}`)).slice(0, 40))) return null;
  try {
    const payload = decodeJson<StatePayload>(body ?? "");
    if (!MODES.includes(payload.m) || !isProvider(payload.p) || payload.e < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Where to send the browser to start, plus the cookie that remembers this attempt. */
export async function startOAuth(request: Request, provider: Provider, mode: OAuthMode, next: string, accountId = 0): Promise<{ url: string; cookie: string } | null> {
  const c = config(provider);
  if (!c) return null;
  const state = randomToken(24);
  const verifier = randomToken(48);
  const payload: StatePayload = { s: state, v: verifier, m: mode, n: safeReturnPath(next, mode === "member" || mode === "link-member" ? "/account" : "/admin"), p: provider, e: Date.now() + STATE_MINUTES * 60_000, u: accountId };
  const cookie = writeCookie(request, stateCookieName(request), await sealState(payload), { maxAgeSeconds: STATE_MINUTES * 60, sameSite: "Lax" });
  const params = new URLSearchParams({ client_id: c.clientId, redirect_uri: redirectUri(request, provider), response_type: "code", state });
  if (provider === "discord") {
    params.set("scope", "identify email");
    params.set("prompt", "none");
    return { url: `https://discord.com/oauth2/authorize?${params}`, cookie };
  }
  params.set("scope", "openid email profile");
  params.set("code_challenge", await pkceChallenge(verifier));
  params.set("code_challenge_method", "S256");
  params.set("prompt", "select_account");
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`, cookie };
}

export type OAuthProfile = { provider: Provider; subject: string; email: string; emailVerified: boolean; name: string };

export type CallbackResult =
  | { ok: true; profile: OAuthProfile; mode: OAuthMode; next: string; accountId: number; clearCookie: string }
  | { ok: false; reason: string; mode: OAuthMode | null; clearCookie: string };

/** Checks the return from the provider and fetches who the person is there. */
export async function finishOAuth(request: Request, provider: Provider): Promise<CallbackResult> {
  const url = new URL(request.url);
  const cleared = clearCookie(request, stateCookieName(request));
  const saved = await openState(readCookie(request, stateCookieName(request)));
  const fail = (reason: string): CallbackResult => ({ ok: false, reason, mode: saved?.m ?? null, clearCookie: cleared });
  if (!saved || saved.p !== provider) return fail("This sign-in link has expired. Please try again.");
  const returned = url.searchParams.get("state") ?? "";
  if (!timingSafeEqual(returned, saved.s)) return fail("This sign-in could not be confirmed. Please try again.");
  if (url.searchParams.get("error")) return fail(`${PROVIDER_LABELS[provider]} sign-in was cancelled.`);
  const code = url.searchParams.get("code");
  const c = config(provider);
  if (!code || !c) return fail("Sign-in is not available right now.");

  try {
    const tokenBody = new URLSearchParams({
      client_id: c.clientId,
      client_secret: c.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(request, provider),
    });
    if (provider === "google") tokenBody.set("code_verifier", saved.v);
    const tokenResponse = await fetch(provider === "discord" ? "https://discord.com/api/oauth2/token" : "https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: tokenBody,
    });
    if (!tokenResponse.ok) {
      console.error("oauth token", provider, tokenResponse.status);
      return fail(`${PROVIDER_LABELS[provider]} did not confirm the sign-in. Please try again.`);
    }
    const { access_token: accessToken } = (await tokenResponse.json()) as { access_token?: string };
    if (!accessToken) return fail("Sign-in failed. Please try again.");
    const meResponse = await fetch(provider === "discord" ? "https://discord.com/api/v10/users/@me" : "https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!meResponse.ok) return fail("Your account details could not be read. Please try again.");
    const me = (await meResponse.json()) as Record<string, unknown>;
    const profile: OAuthProfile =
      provider === "discord"
        ? {
            provider,
            subject: String(me.id ?? ""),
            email: String(me.email ?? "").toLowerCase(),
            emailVerified: me.verified === true,
            name: String(me.global_name ?? me.username ?? "").slice(0, 80),
          }
        : {
            provider,
            subject: String(me.sub ?? ""),
            email: String(me.email ?? "").toLowerCase(),
            emailVerified: me.email_verified === true,
            name: String(me.name ?? "").slice(0, 80),
          };
    if (!/^[A-Za-z0-9_-]{5,64}$/.test(profile.subject)) return fail("Your account details could not be read.");
    return { ok: true, profile, mode: saved.m, next: saved.n, accountId: Number(saved.u) || 0, clearCookie: cleared };
  } catch (error) {
    console.error("oauth unreachable", provider, error);
    return fail(`${PROVIDER_LABELS[provider]} could not be reached. Please try again.`);
  }
}

// ── Linked accounts ──────────────────────────────────────────────────────────

export type AccountType = "user" | "member";

export async function findLinked(provider: Provider, subject: string, type: AccountType): Promise<number | null> {
  const row = await first<{ account_id: number }>("SELECT account_id FROM oauth_identities WHERE provider = ? AND subject = ? AND account_type = ?", provider, subject, type);
  if (row) await run("UPDATE oauth_identities SET last_used_at = ? WHERE provider = ? AND subject = ? AND account_type = ?", nowIso(), provider, subject, type);
  return row?.account_id ?? null;
}

export type LinkedIdentity = { provider: Provider; displayName: string; email: string; subject: string };

export async function linkedFor(type: AccountType, accountId: number): Promise<LinkedIdentity[]> {
  const { all } = await import("~/lib/db.server");
  const rows = await all<{ provider: Provider; display_name: string; email: string; subject: string }>(
    "SELECT provider, display_name, email, subject FROM oauth_identities WHERE account_type = ? AND account_id = ? ORDER BY provider",
    type,
    accountId,
  );
  return rows.map((r) => ({ provider: r.provider, displayName: r.display_name, email: r.email, subject: r.subject }));
}

/** Links an outside account. Refuses if it is already linked to a different account. */
export async function linkIdentity(profile: OAuthProfile, type: AccountType, accountId: number): Promise<{ ok: true } | { ok: false; message: string }> {
  const other = await first<{ account_id: number }>("SELECT account_id FROM oauth_identities WHERE provider = ? AND subject = ? AND account_type = ?", profile.provider, profile.subject, type);
  if (other && other.account_id !== accountId) return { ok: false, message: `That ${PROVIDER_LABELS[profile.provider]} account is already linked to someone else.` };
  if (other) return { ok: true };
  // One account per provider, and never a silent swap: the old one must be
  // unlinked first (which, for team accounts, needs the password and turns
  // Discord codes off).
  const current = await first("SELECT 1 FROM oauth_identities WHERE provider = ? AND account_type = ? AND account_id = ?", profile.provider, type, accountId);
  if (current) return { ok: false, message: `Unlink your current ${PROVIDER_LABELS[profile.provider]} account first.` };
  await run(
    "INSERT INTO oauth_identities (provider, subject, account_type, account_id, email, display_name, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    profile.provider,
    profile.subject,
    type,
    accountId,
    profile.email,
    profile.name,
    nowIso(),
    nowIso(),
  );
  return { ok: true };
}

export async function unlinkIdentity(provider: Provider, type: AccountType, accountId: number): Promise<boolean> {
  const result = await run("DELETE FROM oauth_identities WHERE provider = ? AND account_type = ? AND account_id = ?", provider, type, accountId);
  // Discord codes always go to the linked Discord account; with none linked they are off.
  if (provider === "discord" && type === "user") await run("UPDATE users SET discord_2fa = 0 WHERE id = ?", accountId);
  return result.changes > 0;
}

// ── Permission to link (team accounts) ───────────────────────────────────────
// Linking an outside account to a team account needs the password first: My
// account checks it and hands the browser a signed, 5-minute, single-purpose
// cookie that /auth/<provider>/start?for=link-user requires.

const GRANT_MINUTES = 5;
const grantCookieName = (request: Request) => (isHttps(request) ? "__Host-rcc_link" : "rcc_link");

export async function linkGrantCookie(request: Request, userId: number, provider: Provider): Promise<string> {
  const body = `${userId}.${provider}.${Date.now() + GRANT_MINUTES * 60_000}`;
  return writeCookie(request, grantCookieName(request), `${body}.${(await hmacHex(`oauth-link:${body}`)).slice(0, 40)}`, { maxAgeSeconds: GRANT_MINUTES * 60, sameSite: "Lax" });
}

export async function hasLinkGrant(request: Request, userId: number, provider: Provider): Promise<boolean> {
  const raw = readCookie(request, grantCookieName(request));
  if (!raw) return false;
  const parts = raw.split(".");
  if (parts.length !== 4) return false;
  const [id, p, expires, mac] = parts;
  const body = `${id}.${p}.${expires}`;
  if (!timingSafeEqual(mac, (await hmacHex(`oauth-link:${body}`)).slice(0, 40))) return false;
  return id === String(userId) && p === provider && Number(expires) > Date.now();
}

export const clearLinkGrant = (request: Request) => clearCookie(request, grantCookieName(request));

// ── New members from Discord or Google ───────────────────────────────────────
// Someone new who signs in with Discord or Google still has to confirm they
// are 21+ and accept the Terms before an account exists. Their provider
// details wait in a signed, 15-minute cookie meanwhile (nothing is stored).

const PENDING_MINUTES = 15;
const pendingCookieName = (request: Request) => (isHttps(request) ? "__Host-rcc_join" : "rcc_join");
type Pending = { p: Provider; s: string; m: string; n: string; e: number };

export async function pendingSignupCookie(request: Request, profile: OAuthProfile): Promise<string> {
  const body = encodeJson({ p: profile.provider, s: profile.subject, m: profile.email, n: profile.name, e: Date.now() + PENDING_MINUTES * 60_000 } satisfies Pending);
  return writeCookie(request, pendingCookieName(request), `${body}.${(await hmacHex(`oauth-join:${body}`)).slice(0, 40)}`, { maxAgeSeconds: PENDING_MINUTES * 60, sameSite: "Lax" });
}

export async function readPendingSignup(request: Request): Promise<OAuthProfile | null> {
  const raw = readCookie(request, pendingCookieName(request));
  if (!raw || !raw.includes(".")) return null;
  const [body, mac] = raw.split(".");
  if (!timingSafeEqual(mac ?? "", (await hmacHex(`oauth-join:${body}`)).slice(0, 40))) return null;
  try {
    const p = decodeJson<Pending>(body ?? "");
    if (!isProvider(p.p) || p.e < Date.now()) return null;
    // Only verified emails are ever put in this cookie (see the callback).
    return { provider: p.p, subject: p.s, email: p.m, emailVerified: true, name: p.n };
  } catch {
    return null;
  }
}

export const clearPendingSignup = (request: Request) => clearCookie(request, pendingCookieName(request));

/** Short codes for errors shown after a redirect, so no outside text is ever reflected into a page. */
export const OAUTH_ERRORS = {
  expired: "That sign-in attempt expired or could not be confirmed. Please try again.",
  failed: "Discord or Google did not confirm the sign-in. Please try again.",
  unlinked: "That account is not linked to a team account yet. Sign in with your email and password, then link it under My account.",
  unverified: "Your email at that service is not verified, so it cannot be used to create an account. Verify it there first, or sign up with email.",
  taken: "That account is already linked to someone else.",
  disabled: "This account is disabled.",
  unavailable: "That sign-in option is not available right now.",
  password: "Your account's two-step sign-in goes through that same account, so sign in with your email and password instead.",
  reauth: "Enter your password to link an account.",
  replace: "Unlink the account that is linked now before linking a different one.",
} as const;
export type OAuthErrorCode = keyof typeof OAUTH_ERRORS;
export const oauthErrorMessage = (code: string | null) => (code && code in OAUTH_ERRORS ? OAUTH_ERRORS[code as OAuthErrorCode] : null);
