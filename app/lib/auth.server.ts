// Who may use the admin area and what each role may do.
//
// Sign-in is email + password. A successful sign-in creates a random session
// token; the browser keeps it in an HttpOnly cookie and the database keeps
// only its SHA-256 hash, so a copy of the database cannot be used to sign in.
// Every admin request is checked on the server: first that the session is
// valid (the admin layout's middleware), then that the role allows the action
// (assertCan, called inside each admin function).

import { createContext, redirect, type RouterContextProvider } from "react-router";

import { all, first, nowIso, run } from "~/lib/db.server";
import { env, isHttps } from "~/lib/env.server";
import { clearCookie, readCookie, safeReturnPath, writeCookie } from "~/lib/http.server";
import { clearRateLimit, rateLimit, waitText } from "~/lib/ratelimit.server";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  ipHash,
  passwordProblem,
  randomToken,
  sha256Hex,
  timingSafeEqual,
  verifyPassword,
} from "~/lib/security.server";

// ── Roles ────────────────────────────────────────────────────────────────────
// The role list and what each role may do live in lib/admin/labels.ts, so the
// admin screens can show them too. The checks below are what enforces them.

import { can, ROLE_LABELS, ROLES, type Capability, type Role } from "~/lib/admin/labels";

export { can, ROLE_LABELS, ROLES };
export type { Capability, Role };

export type AdminUser = {
  id: number;
  email: string;
  name: string;
  role: Role;
  disabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  /** Someone else set this password; the person must choose their own before doing anything else. */
  mustChangePassword: boolean;
  /** Signs in with a second step (authenticator app, email code or text code) as well as the password. */
  twoStepEnabled: boolean;
};

/** Stops the request with "403 Not allowed" unless the user's role includes the capability. */
export function assertCan(user: AdminUser, capability: Capability): void {
  if (!can(user, capability)) {
    throw new Response("You do not have permission to do that.", { status: 403, statusText: "Forbidden" });
  }
}

/** The signed-in administrator for this request. Set by the admin layout's middleware. */
export const adminUserContext = createContext<AdminUser | null>(null);

/**
 * The signed-in administrator, inside any admin loader or action. The admin
 * layout's middleware has already turned away anyone who is not signed in,
 * so this only fails if a route is wired up outside that layout.
 */
export function actorFrom(context: Readonly<RouterContextProvider>): AdminUser {
  const user = context.get(adminUserContext);
  if (!user) throw redirect("/admin/login");
  return user;
}

// ── Sessions ─────────────────────────────────────────────────────────────────

const SESSION_DAYS = 7;
/** A session not used for this long ends, even before its 7 days are up. */
export const SESSION_IDLE_MINUTES = 60;
/** How often "last used" is written back, so every click does not cost a database write. */
const TOUCH_EVERY_MS = 60_000;

/** "__Host-" pins the cookie to this exact site over HTTPS. Plain HTTP (local development) cannot use it. */
const sessionCookieName = (request: Request) => (isHttps(request) ? "__Host-rcc_session" : "rcc_session");

type UserRow = {
  id: number;
  email: string;
  name: string;
  role: Role;
  disabled: number;
  created_at: string;
  last_login_at: string | null;
  must_change_password?: number;
  totp_enabled?: number;
  email_2fa?: number;
  sms_2fa?: number;
  discord_2fa?: number;
};

export const toAdminUser = (row: UserRow): AdminUser => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  disabled: row.disabled === 1,
  createdAt: row.created_at,
  lastLoginAt: row.last_login_at,
  mustChangePassword: row.must_change_password === 1,
  twoStepEnabled: row.totp_enabled === 1 || row.email_2fa === 1 || row.sms_2fa === 1 || row.discord_2fa === 1,
});

/**
 * The signed-in user, or null. Expired sessions, sessions idle for more than
 * SESSION_IDLE_MINUTES, and disabled accounts all count as signed out.
 */
export async function getUser(request: Request): Promise<AdminUser | null> {
  const token = readCookie(request, sessionCookieName(request));
  if (!token || token.length < 20) return null;
  const tokenHash = await sha256Hex(token);
  const row = await first<UserRow & { expires_at: string; session_created_at: string; last_seen_at: string | null }>(
    `SELECT u.id, u.email, u.name, u.role, u.disabled, u.created_at, u.last_login_at, u.must_change_password, u.totp_enabled, u.email_2fa, u.sms_2fa, u.discord_2fa,
            s.expires_at, s.created_at AS session_created_at, s.last_seen_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    tokenHash,
  );
  if (!row || row.disabled === 1 || row.expires_at <= nowIso()) return null;

  const now = Date.now();
  const lastSeen = Date.parse(row.last_seen_at ?? row.session_created_at);
  if (!Number.isFinite(lastSeen) || now - lastSeen > SESSION_IDLE_MINUTES * 60_000) {
    await run("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
    return null;
  }
  if (now - lastSeen > TOUCH_EVERY_MS) {
    await run("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?", new Date(now).toISOString(), tokenHash);
  }
  return toAdminUser(row);
}

/**
 * The signed-in user, or a redirect to the sign-in page that remembers where
 * the person was going. Use `requireUser(request, "inquiries.read")` to also
 * demand a capability.
 */
export async function requireUser(request: Request, capability?: Capability): Promise<AdminUser> {
  const user = await getUser(request);
  if (!user) {
    const url = new URL(request.url);
    const next = request.method === "GET" ? `${url.pathname}${url.search}` : "/admin";
    throw redirect(`/admin/login?next=${encodeURIComponent(next)}`);
  }
  if (capability) assertCan(user, capability);
  return user;
}

async function startSession(request: Request, userId: number): Promise<string> {
  const token = randomToken(32);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await run(
    "INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at, ip_hash, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)",
    await sha256Hex(token),
    userId,
    now.toISOString(),
    now.toISOString(),
    expires.toISOString(),
    await ipHash(request),
    (request.headers.get("User-Agent") ?? "").slice(0, 300),
  );
  await run("DELETE FROM sessions WHERE expires_at <= ?", now.toISOString());
  return writeCookie(request, sessionCookieName(request), token, {
    maxAgeSeconds: SESSION_DAYS * 24 * 60 * 60,
    sameSite: "Lax",
  });
}

/** Ends the current session. Returns the header that removes the cookie. */
export async function signOut(request: Request): Promise<string> {
  const name = sessionCookieName(request);
  const token = readCookie(request, name);
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", await sha256Hex(token));
  return clearCookie(request, name);
}

/** Signs a user out everywhere (used when their password or role changes, or they are disabled). */
export async function endAllSessions(userId: number): Promise<void> {
  await run("DELETE FROM sessions WHERE user_id = ?", userId);
}

// ── Sign-in ──────────────────────────────────────────────────────────────────

export type SignInResult =
  | { ok: true; step: "done"; cookie: string; user: AdminUser }
  | { ok: true; step: "code"; cookie: string }
  | { ok: false; status: number; message: string };

const BAD_LOGIN = "That email and password do not match an account.";

/**
 * Checks an email and password. Wrong email and wrong password give the same
 * message and take the same time, and attempts are limited per visitor and
 * per account, so accounts cannot be discovered or guessed at speed.
 */
export async function signIn(request: Request, emailInput: string, password: string, next = "/admin"): Promise<SignInResult> {
  const email = emailInput.trim().toLowerCase();
  const visitor = await ipHash(request);

  const shownEmail = email.slice(0, 120) || "(no email)";

  // Two limits: per connection, and per account *from that connection*. The
  // second is keyed on both, so a stranger hammering the owner's email locks
  // out only themselves, never the owner signing in from elsewhere.
  const perVisitor = await rateLimit("login-ip", visitor, 10, 15 * 60);
  const perAccount = perVisitor.allowed ? await rateLimit("login-account", `${email || "(empty)"}|${visitor}`, 6, 15 * 60) : perVisitor;
  if (!perVisitor.allowed || !perAccount.allowed) {
    // Logged once per connection per window, so a flood cannot fill the log.
    if ((await rateLimit("login-blocked-log", visitor, 1, 15 * 60)).allowed) {
      await recordActivity(request, { id: null, email: shownEmail }, "sign-in blocked", "user", null, "Too many sign-in attempts from one connection; further attempts were refused for 15 minutes.");
    }
    const wait = (perVisitor.allowed ? perAccount : perVisitor).retryAfterSeconds;
    return { ok: false, status: 429, message: `Too many sign-in attempts. Try again ${waitText(wait)}.` };
  }

  const row = email
    ? await first<UserRow & { password_hash: string }>(
        "SELECT id, email, name, role, disabled, created_at, last_login_at, must_change_password, totp_enabled, email_2fa, sms_2fa, discord_2fa, password_hash FROM users WHERE email = ?",
        email,
      )
    : null;
  const matches = await verifyPassword(password, row?.password_hash ?? DUMMY_PASSWORD_HASH);
  if (!row || !matches || row.disabled === 1) {
    const why = !row ? "No account uses this email." : row.disabled === 1 ? "The account is disabled." : "Wrong password.";
    await recordActivity(request, { id: row?.id ?? null, email: row?.email ?? shownEmail }, "sign-in failed", "user", row ? String(row.id) : null, `A sign-in attempt failed. ${why}`);
    return { ok: false, status: 401, message: BAD_LOGIN };
  }

  await clearRateLimit("login-account", `${email}|${visitor}`);
  const user = toAdminUser(row);

  // With two-step sign-in on, the right password only opens a short,
  // single-use window to enter the code. No session exists yet.
  if (user.twoStepEnabled) {
    const { startChallenge } = await import("~/lib/twofactor.server");
    return { ok: true, step: "code", cookie: await startChallenge(request, user.id, afterSignIn(next)) };
  }
  return { ok: true, step: "done", ...(await completeSignIn(request, user, "password")) };
}

/** The last step of signing in: the session, the sign-in time, and the log line. */
export async function completeSignIn(
  request: Request,
  user: AdminUser,
  method: "password" | "app code" | "email code" | "text code" | "discord code" | "recovery code" | "discord" | "google",
): Promise<{ cookie: string; user: AdminUser }> {
  const cookie = await startSession(request, user.id);
  await run("UPDATE users SET last_login_at = ? WHERE id = ?", nowIso(), user.id);
  const how =
    method === "password"
      ? ""
      : method === "app code"
        ? " with an authenticator code"
        : method === "email code"
          ? " with an emailed code"
          : method === "text code"
            ? " with a texted code"
            : method === "discord code"
              ? " with a code sent on Discord"
              : method === "discord"
                ? " with Discord"
                : method === "google"
                  ? " with Google"
                  : " with a recovery code";
  await recordActivity(request, user, "signed in", "user", String(user.id), `${user.name} signed in${how}.`);
  return { cookie, user };
}

/** An account by id, for the second step of signing in. */
export async function userForSignIn(id: number): Promise<AdminUser | null> {
  const row = await first<UserRow>(
    "SELECT id, email, name, role, disabled, created_at, last_login_at, must_change_password, totp_enabled, email_2fa, sms_2fa, discord_2fa FROM users WHERE id = ?",
    id,
  );
  return row && row.disabled !== 1 ? toAdminUser(row) : null;
}

// ── First-time setup ─────────────────────────────────────────────────────────

/** True while nobody can sign in yet: the first owner account still has to be created. */
export async function needsSetup(): Promise<boolean> {
  const row = await first<{ n: number }>("SELECT COUNT(*) AS n FROM users");
  return (row?.n ?? 0) === 0;
}

export type AccountInput = { name: string; email: string; password: string };

export function accountProblems(input: AccountInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (name.length < 2 || name.length > 80) errors.name = "Enter a name between 2 and 80 characters.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) errors.email = "Enter a valid email address.";
  const weak = passwordProblem(input.password, email);
  if (weak) errors.password = weak;
  return errors;
}

export type SetupResult = { ok: true; cookie: string } | { ok: false; status: number; errors: Record<string, string> };

/**
 * Creates the first owner account. Only possible while no account exists, and
 * only with the one-time setup code (ADMIN_SETUP_TOKEN) known to whoever
 * deployed the site, so a stranger who finds a fresh site cannot claim it.
 */
export async function createFirstOwner(
  request: Request,
  input: AccountInput & { setupCode: string },
): Promise<SetupResult> {
  const visitor = await ipHash(request);
  const limit = await rateLimit("setup", visitor, 8, 15 * 60);
  if (!limit.allowed) {
    return { ok: false, status: 429, errors: { form: `Too many attempts. Try again ${waitText(limit.retryAfterSeconds)}.` } };
  }
  if (!(await needsSetup())) {
    return { ok: false, status: 409, errors: { form: "Setup has already been completed. Sign in instead." } };
  }
  const expected = env.ADMIN_SETUP_TOKEN;
  if (typeof expected !== "string" || expected.length < 12) {
    return {
      ok: false,
      status: 500,
      errors: { form: "The setup code has not been configured on the server (ADMIN_SETUP_TOKEN). See the README." },
    };
  }
  if (!timingSafeEqual(input.setupCode.trim(), expected)) {
    await recordActivity(request, { id: null, email: input.email.trim().toLowerCase().slice(0, 120) || "(no email)" }, "setup failed", "user", null, "Someone tried to create the first owner account with a wrong setup code.");
    return { ok: false, status: 403, errors: { setupCode: "That setup code is not correct." } };
  }
  const errors = accountProblems(input);
  if (Object.keys(errors).length) return { ok: false, status: 400, errors };

  const now = nowIso();
  const email = input.email.trim().toLowerCase();
  const { id } = await run(
    "INSERT INTO users (email, name, role, password_hash, disabled, created_at, updated_at) VALUES (?, ?, 'owner', ?, 0, ?, ?)",
    email,
    input.name.trim(),
    await hashPassword(input.password),
    now,
    now,
  );
  // If two people raced through setup, only the first account stands.
  const firstUser = await first<{ id: number }>("SELECT id FROM users ORDER BY id LIMIT 1");
  if (firstUser && firstUser.id !== id) {
    await run("DELETE FROM users WHERE id = ?", id);
    return { ok: false, status: 409, errors: { form: "Setup has already been completed. Sign in instead." } };
  }
  await recordActivity(request, { id, email }, "created", "user", String(id), "The first owner account was created.");
  return { ok: true, cookie: await startSession(request, id) };
}

/** Where to go after signing in: the page the person wanted, if it is inside the admin area. */
export function afterSignIn(next: unknown): string {
  const path = safeReturnPath(next, "/admin");
  return path === "/admin" || path.startsWith("/admin/") ? path : "/admin";
}

// ── Activity log ─────────────────────────────────────────────────────────────

export type ActivityEntry = {
  id: number;
  userEmail: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
};

/** Writes one line to the activity log: who did what to which thing. */
export async function recordActivity(
  request: Request,
  user: { id: number | null; email: string },
  action: string,
  entityType: string,
  entityId: string | null,
  summary: string,
): Promise<void> {
  try {
    await run(
      "INSERT INTO activity_log (user_id, user_email, action, entity_type, entity_id, summary, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      user.id,
      user.email,
      action,
      entityType,
      entityId,
      summary.slice(0, 300),
      await ipHash(request),
      nowIso(),
    );
  } catch (error) {
    // Logging must never be the reason a real action fails.
    console.error("activity could not be recorded", error);
  }
}

export async function listActivity(actor: AdminUser, limit = 100, offset = 0): Promise<ActivityEntry[]> {
  assertCan(actor, "activity.read");
  const rows = await all<{
    id: number;
    user_email: string;
    action: string;
    entity_type: string;
    entity_id: string | null;
    summary: string;
    created_at: string;
  }>(
    "SELECT id, user_email, action, entity_type, entity_id, summary, created_at FROM activity_log ORDER BY id DESC LIMIT ? OFFSET ?",
    Math.min(500, Math.max(1, limit)),
    Math.max(0, offset),
  );
  return rows.map((row) => ({
    id: row.id,
    userEmail: row.user_email,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    summary: row.summary,
    createdAt: row.created_at,
  }));
}
