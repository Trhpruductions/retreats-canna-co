// Member accounts for the public: sign up with email, confirm the address,
// sign in, reset a forgotten password, keep a profile and saved products,
// download or delete everything.
//
// Kept apart from the team's admin accounts on purpose: own tables, own
// sessions, own cookie. Nothing here can open /admin.
//
// Security, the same standards as the team login:
//   • passwords: PBKDF2 (lib/security.server.ts), any length (owner decision), checked
//   • sessions: random token, only its hash stored, HttpOnly __Host- cookie,
//     30 days at most and 14 days without use
//   • sign-in limited per connection and per account-from-connection
//   • email links: random, single-use, short-lived, stored hashed
//   • nobody can learn whether an email has an account: sign-up, "resend"
//     and "forgot password" answer the same way either way
//   • sign-up carries the site's signed form token and the hidden trap field

import { redirect } from "react-router";

import { all, first, nowIso, run } from "~/lib/db.server";
import {
  accountDeletedMessage,
  alreadyRegisteredMessage,
  passwordChangedMessage,
  resetPasswordMessage,
  sendEmail,
  verifyEmailMessage,
} from "~/lib/email.server";
import { isHttps, publicSiteUrl } from "~/lib/env.server";
import { clearCookie, readCookie, safeReturnPath, writeCookie } from "~/lib/http.server";
import { clearRateLimit, rateLimit, waitText } from "~/lib/ratelimit.server";
import {
  checkFormToken,
  DUMMY_PASSWORD_HASH,
  evenResponseTime,
  hashPassword,
  ipHash,
  passwordProblem,
  randomToken,
  sha256Hex,
  verifyPassword,
} from "~/lib/security.server";

export type Member = {
  id: number;
  email: string;
  name: string;
  verified: boolean;
  launchUpdates: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  /** Signs in with a code from an authenticator app (Authy). Required before the account can be used. */
  twoStepEnabled: boolean;
};

type MemberRow = {
  id: number;
  email: string;
  name: string;
  email_verified_at: string | null;
  launch_updates: number;
  disabled: number;
  created_at: string;
  last_login_at: string | null;
  totp_enabled: number;
};

const COLUMNS = "id, email, name, email_verified_at, launch_updates, disabled, created_at, last_login_at, totp_enabled";

const toMember = (row: MemberRow): Member => ({
  id: row.id,
  email: row.email,
  name: row.name,
  verified: Boolean(row.email_verified_at),
  launchUpdates: row.launch_updates === 1,
  createdAt: row.created_at,
  lastLoginAt: row.last_login_at,
  twoStepEnabled: row.totp_enabled === 1,
});

const normaliseEmail = (value: string) => value.trim().toLowerCase();
const emailLooksValid = (email: string) => (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) && email.length <= 200;

export type Errors = Record<string, string>;

// ── Sessions ─────────────────────────────────────────────────────────────────

const SESSION_DAYS = 30;
const IDLE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const cookieName = (request: Request) => (isHttps(request) ? "__Host-rcc_member" : "rcc_member");

/** The signed-in member, or null. */
export async function getMember(request: Request): Promise<Member | null> {
  const token = readCookie(request, cookieName(request));
  if (!token || token.length < 20) return null;
  const tokenHash = await sha256Hex(token);
  const row = await first<MemberRow & { expires_at: string; last_seen_at: string }>(
    `SELECT m.id, m.email, m.name, m.email_verified_at, m.launch_updates, m.disabled, m.created_at, m.last_login_at, m.totp_enabled,
            s.expires_at, s.last_seen_at
     FROM member_sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ?`,
    tokenHash,
  );
  if (!row || row.disabled === 1 || row.expires_at <= nowIso()) return null;
  const now = Date.now();
  const lastSeen = Date.parse(row.last_seen_at);
  if (!Number.isFinite(lastSeen) || now - lastSeen > IDLE_DAYS * DAY_MS) {
    await run("DELETE FROM member_sessions WHERE token_hash = ?", tokenHash);
    return null;
  }
  if (now - lastSeen > 60_000) await run("UPDATE member_sessions SET last_seen_at = ? WHERE token_hash = ?", new Date(now).toISOString(), tokenHash);
  return toMember(row);
}

/**
 * The signed-in member, or a redirect to sign in that comes back here
 * afterwards. Until two-step sign-in (Authy) is set up, every account page
 * sends the member to /account/two-step; only that page passes
 * { setup: true } to be let through.
 */
export async function requireMember(request: Request, options: { setup?: boolean } = {}): Promise<Member> {
  const member = await getMember(request);
  if (!member) {
    const url = new URL(request.url);
    throw redirect(`/account/sign-in?next=${encodeURIComponent(request.method === "GET" ? url.pathname + url.search : "/account")}`);
  }
  if (!member.twoStepEnabled && !options.setup) throw redirect("/account/two-step");
  return member;
}

/** Finishes a member sign-in after the code step. */
export async function completeMemberSignIn(request: Request, memberId: number): Promise<string | null> {
  const row = await first<{ disabled: number }>("SELECT disabled FROM members WHERE id = ?", memberId);
  if (!row || row.disabled === 1) return null;
  return startSession(request, memberId);
}

async function startSession(request: Request, memberId: number): Promise<string> {
  const token = randomToken(32);
  const now = new Date();
  await run(
    "INSERT INTO member_sessions (token_hash, member_id, created_at, last_seen_at, expires_at, ip_hash, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)",
    await sha256Hex(token),
    memberId,
    now.toISOString(),
    now.toISOString(),
    new Date(now.getTime() + SESSION_DAYS * DAY_MS).toISOString(),
    await ipHash(request),
    (request.headers.get("User-Agent") ?? "").slice(0, 300),
  );
  await run("DELETE FROM member_sessions WHERE expires_at <= ?", now.toISOString());
  await run("UPDATE members SET last_login_at = ? WHERE id = ?", now.toISOString(), memberId);
  return writeCookie(request, cookieName(request), token, { maxAgeSeconds: SESSION_DAYS * 24 * 60 * 60, sameSite: "Lax" });
}

export async function signOutMember(request: Request): Promise<string> {
  const token = readCookie(request, cookieName(request));
  if (token) await run("DELETE FROM member_sessions WHERE token_hash = ?", await sha256Hex(token));
  return clearCookie(request, cookieName(request));
}

export async function endAllMemberSessions(memberId: number): Promise<void> {
  await run("DELETE FROM member_sessions WHERE member_id = ?", memberId);
}

/** Where to go after signing in: somewhere on this site, never another one. */
export const afterMemberSignIn = (next: unknown) => {
  const path = safeReturnPath(next, "/account");
  return path.startsWith("/admin") ? "/account" : path;
};

// ── Email links ──────────────────────────────────────────────────────────────

type Purpose = "verify" | "reset";
const LINK_LIFETIME: Record<Purpose, number> = { verify: 24 * 60 * 60 * 1000, reset: 60 * 60 * 1000 };

async function issueLink(request: Request, memberId: number, purpose: Purpose): Promise<string> {
  const token = randomToken(32);
  const now = Date.now();
  if (purpose === "verify") {
    // Every confirmation link sent stays good until it expires or the email is
    // confirmed: people often open an older email, and that must still work.
    await run("DELETE FROM member_tokens WHERE member_id = ? AND purpose = ? AND expires_at <= ?", memberId, purpose, new Date(now).toISOString());
  } else {
    // A password-reset link is replaced by the newest one.
    await run("DELETE FROM member_tokens WHERE member_id = ? AND purpose = ?", memberId, purpose);
  }
  await run(
    "INSERT INTO member_tokens (token_hash, member_id, purpose, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
    await sha256Hex(token),
    memberId,
    purpose,
    new Date(now).toISOString(),
    new Date(now + LINK_LIFETIME[purpose]).toISOString(),
  );
  const path = purpose === "verify" ? "/account/verify" : "/account/reset";
  return `${publicSiteUrl(request)}${path}?token=${encodeURIComponent(token)}`;
}

/** Whether a link is still good, without using it up (for showing the form). */
export async function linkIsValid(token: string, purpose: Purpose): Promise<boolean> {
  if (!token || token.length < 20) return false;
  const row = await first<{ expires_at: string }>(
    "SELECT expires_at FROM member_tokens WHERE token_hash = ? AND purpose = ?",
    await sha256Hex(token),
    purpose,
  );
  return Boolean(row && row.expires_at > nowIso());
}

/** Uses a link up. Returns whose it was, or null if it is unknown, used or expired. */
async function consumeLink(token: string, purpose: Purpose): Promise<number | null> {
  if (!token || token.length < 20) return null;
  const tokenHash = await sha256Hex(token);
  const row = await first<{ member_id: number; expires_at: string }>(
    "SELECT member_id, expires_at FROM member_tokens WHERE token_hash = ? AND purpose = ?",
    tokenHash,
    purpose,
  );
  if (!row) return null;
  const removed = await run("DELETE FROM member_tokens WHERE token_hash = ?", tokenHash);
  if (!removed.changes || row.expires_at <= nowIso()) return null;
  // Confirming uses up all of the member's other confirmation links too.
  if (purpose === "verify") await run("DELETE FROM member_tokens WHERE member_id = ? AND purpose = 'verify'", row.member_id);
  return row.member_id;
}

// ── Sign-up ──────────────────────────────────────────────────────────────────

export type SignUpInput = {
  name: string;
  email: string;
  password: string;
  confirm: string;
  ageConfirmed: boolean;
  termsAccepted: boolean;
  launchUpdates: boolean;
  formToken: unknown;
  trap: string;
};

export type SignUpResult = { ok: true; email: string; emailSent: boolean } | { ok: false; status: number; errors: Errors };

/**
 * Creates an unconfirmed account and emails a confirmation link. If the email
 * already has an account, that person is emailed instead and the answer here
 * is the same, so the form cannot be used to find out who has an account.
 */
export async function signUp(request: Request, input: SignUpInput): Promise<SignUpResult> {
  const visitor = await ipHash(request);
  const email = normaliseEmail(input.email);

  // Bots: the hidden field is filled, or the form was not really loaded here.
  // Pretend it worked, so they learn nothing.
  if (input.trap.trim()) return { ok: true, email, emailSent: true };
  const token = await checkFormToken(input.formToken);
  if (token === "forged" || token === "missing") return { ok: false, status: 400, errors: { form: "Please reload the page and try again." } };
  if (token === "expired") return { ok: false, status: 400, errors: { form: "This form was open too long. Please reload the page and try again." } };
  if (token === "too_fast") return { ok: false, status: 400, errors: { form: "That was very quick. Please check the form and send it again." } };

  const limit = await rateLimit("member-signup", visitor, 5, 60 * 60);
  if (!limit.allowed) return { ok: false, status: 429, errors: { form: `Too many sign-ups from this connection. Try again ${waitText(limit.retryAfterSeconds)}.` } };

  const errors: Errors = {};
  const name = input.name.trim();
  if (name.length < 2 || name.length > 80) errors.name = "Enter a name between 2 and 80 characters.";
  if (!emailLooksValid(email)) errors.email = "Enter a valid email address.";
  const weak = passwordProblem(input.password, email);
  if (weak) errors.password = weak;
  else if (input.password !== input.confirm) errors.confirm = "The two passwords do not match.";
  if (!input.ageConfirmed) errors.ageConfirmed = "You must be 21 or older to create an account.";
  if (!input.termsAccepted) errors.termsAccepted = "Please agree to the Terms and the Privacy Policy.";
  if (Object.keys(errors).length) return { ok: false, status: 400, errors };

  const existing = await first<{ id: number }>("SELECT id FROM members WHERE email = ?", email);
  if (existing) {
    // At most 2 "you already have an account" emails a day per address, so the
    // form cannot be used to flood someone's inbox. The answer looks the same either way.
    const perEmail = await rateLimit("member-signup-existing", email, 2, 24 * 60 * 60);
    if (!perEmail.allowed) return { ok: true, email, emailSent: true };
    const base = publicSiteUrl(request);
    const outcome = await sendEmail(alreadyRegisteredMessage(email, `${base}/account/sign-in`, `${base}/account/forgot`));
    return { ok: true, email, emailSent: outcome.sent };
  }

  const now = nowIso();
  const { id } = await run(
    `INSERT INTO members (email, name, password_hash, email_verified_at, age_confirmed_at, terms_accepted_at, launch_updates, disabled, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, 0, ?, ?)`,
    email,
    name,
    await hashPassword(input.password),
    now,
    now,
    input.launchUpdates ? 1 : 0,
    now,
    now,
  );
  const link = await issueLink(request, id, "verify");
  const outcome = await sendEmail(verifyEmailMessage(email, name, link));
  return { ok: true, email, emailSent: outcome.sent };
}

/** Confirms an email address from the emailed link, and signs the person in. */
export async function confirmEmail(request: Request, token: string): Promise<{ ok: true; cookie: string } | { ok: false }> {
  const memberId = await consumeLink(token, "verify");
  if (!memberId) return { ok: false };
  await run("UPDATE members SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ? AND disabled = 0", nowIso(), nowIso(), memberId);
  const row = await first<{ disabled: number }>("SELECT disabled FROM members WHERE id = ?", memberId);
  if (!row || row.disabled === 1) return { ok: false };
  return { ok: true, cookie: await startSession(request, memberId) };
}

/** Sends a fresh confirmation link. Same answer whether or not the email has an account. */
export async function resendConfirmation(request: Request, emailInput: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const email = normaliseEmail(emailInput);
  const perVisitor = await rateLimit("member-resend-ip", await ipHash(request), 5, 60 * 60);
  const perEmail = await rateLimit("member-resend-email", email || "(empty)", 3, 60 * 60);
  if (!perVisitor.allowed || !perEmail.allowed) return { ok: false, message: "Too many requests. Try again later." };
  const row = await first<{ id: number; name: string; email_verified_at: string | null; disabled: number }>(
    "SELECT id, name, email_verified_at, disabled FROM members WHERE email = ?",
    email,
  );
  if (row && !row.email_verified_at && row.disabled === 0) {
    await sendEmail(verifyEmailMessage(email, row.name, await issueLink(request, row.id, "verify")));
  }
  return { ok: true };
}

// ── Sign-in ──────────────────────────────────────────────────────────────────

export type MemberSignInResult =
  | { ok: true; step: "done"; cookie: string; member: Member }
  | { ok: true; step: "code"; cookie: string }
  | { ok: false; status: number; message: string; unconfirmed?: boolean };

const BAD_SIGN_IN = "That email and password do not match an account.";

export async function signInMember(request: Request, emailInput: string, password: string, next = "/account"): Promise<MemberSignInResult> {
  const email = normaliseEmail(emailInput);
  const visitor = await ipHash(request);
  const perVisitor = await rateLimit("member-login-ip", visitor, 10, 15 * 60);
  const perAccount = perVisitor.allowed ? await rateLimit("member-login-account", `${email || "(empty)"}|${visitor}`, 6, 15 * 60) : perVisitor;
  if (!perVisitor.allowed || !perAccount.allowed) {
    const wait = (perVisitor.allowed ? perAccount : perVisitor).retryAfterSeconds;
    return { ok: false, status: 429, message: `Too many sign-in attempts. Try again ${waitText(wait)}.` };
  }

  const row = email ? await first<MemberRow & { password_hash: string }>(`SELECT ${COLUMNS}, password_hash FROM members WHERE email = ?`, email) : null;
  const matches = await verifyPassword(password, row?.password_hash ?? DUMMY_PASSWORD_HASH);
  if (!row || !matches || row.disabled === 1) return { ok: false, status: 401, message: BAD_SIGN_IN };
  // Only after the right password: it is then safe to say the email is unconfirmed.
  if (!row.email_verified_at) {
    return { ok: false, status: 403, unconfirmed: true, message: "Please confirm your email first. We can send the link again." };
  }
  await clearRateLimit("member-login-account", `${email}|${visitor}`);
  if (row.totp_enabled === 1) {
    const { startChallenge } = await import("~/lib/twofactor.server");
    return { ok: true, step: "code", cookie: await startChallenge(request, row.id, afterMemberSignIn(next), "member") };
  }
  // Not set up yet (a brand-new account): signed in, and sent straight to setup.
  return { ok: true, step: "done", cookie: await startSession(request, row.id), member: toMember(row) };
}

/**
 * Sign-ups never confirmed within 7 days are removed (run daily), so the table
 * cannot be filled with other people's addresses. Returns how many went.
 */
export async function purgeUnconfirmedMembers(days = 7, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
  const r = await run("DELETE FROM members WHERE email_verified_at IS NULL AND created_at < ?", cutoff);
  return r.changes ?? 0;
}

// ── Forgotten password ───────────────────────────────────────────────────────

/** Emails a reset link if the account exists. Always the same answer. */
export async function requestPasswordReset(request: Request, emailInput: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const email = normaliseEmail(emailInput);
  if (!emailLooksValid(email)) return { ok: false, message: "Enter a valid email address." };
  const perVisitor = await rateLimit("member-forgot-ip", await ipHash(request), 5, 60 * 60);
  const perEmail = await rateLimit("member-forgot-email", email, 3, 60 * 60);
  if (!perVisitor.allowed || !perEmail.allowed) return { ok: false, message: "Too many requests. Try again later." };
  const started = Date.now();
  const row = await first<{ id: number; disabled: number }>("SELECT id, disabled FROM members WHERE email = ?", email);
  if (row && row.disabled === 0) await sendEmail(resetPasswordMessage(email, await issueLink(request, row.id, "reset")));
  await evenResponseTime(started);
  return { ok: true };
}

/** Sets a new password from a reset link. Signs out everywhere else, then signs in here. */
export async function resetPassword(
  request: Request,
  token: string,
  password: string,
  confirm: string,
  code = "",
): Promise<{ ok: true; cookie: string } | { ok: false; status: number; errors: Errors }> {
  if (!(await linkIsValid(token, "reset"))) return { ok: false, status: 400, errors: { form: "This reset link has expired or was already used. Ask for a new one." } };
  const tokenRow = await first<{ member_id: number }>("SELECT member_id FROM member_tokens WHERE token_hash = ?", await sha256Hex(token));
  const member = tokenRow ? await first<{ email: string; totp_enabled: number }>("SELECT email, totp_enabled FROM members WHERE id = ?", tokenRow.member_id) : null;

  const errors: Errors = {};
  const weak = passwordProblem(password, member?.email ?? "");
  if (weak) errors.password = weak;
  else if (password !== confirm) errors.confirm = "The two passwords do not match.";
  if (Object.keys(errors).length) return { ok: false, status: 400, errors };

  // Checked after the new password, so a typo there never uses up a
  // recovery code. The emailed link alone is not enough: the code from the app (or a
  // recovery code) proves it is really the owner of the account.
  if (member && tokenRow && member.totp_enabled === 1) {
    const { codeAttemptAllowed, verifySecondStep } = await import("~/lib/twofactor.server");
    const limit = await codeAttemptAllowed(request);
    if (!limit.allowed) return { ok: false, status: 429, errors: { code: limit.message } };
    const perAccount = await rateLimit("member-reset-code", String(tokenRow.member_id), 5, 15 * 60);
    if (!perAccount.allowed) return { ok: false, status: 429, errors: { code: `Too many wrong codes. Try again ${waitText(perAccount.retryAfterSeconds)}.` } };
    if (!(await verifySecondStep(tokenRow.member_id, code.trim().slice(0, 40), "member"))) {
      return { ok: false, status: 400, errors: { code: "That code did not work. Use the newest code from your app, or a recovery code." } };
    }
  }
  const memberId = await consumeLink(token, "reset");
  if (!memberId || !member) return { ok: false, status: 400, errors: { form: "This reset link has expired or was already used. Ask for a new one." } };
  const now = nowIso();
  // Reaching the link proves the person controls the inbox, so the address counts as confirmed.
  await run(
    "UPDATE members SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?",
    await hashPassword(password),
    now,
    now,
    memberId,
  );
  await endAllMemberSessions(memberId);
  await run("DELETE FROM member_tokens WHERE member_id = ?", memberId);
  await sendEmail(passwordChangedMessage(member.email, `${publicSiteUrl(request)}/account/forgot`));
  return { ok: true, cookie: await startSession(request, memberId) };
}

// ── The member's own account ─────────────────────────────────────────────────

export async function updateProfile(member: Member, input: { name: string; launchUpdates: boolean }): Promise<{ ok: true } | { ok: false; errors: Errors }> {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 80) return { ok: false, errors: { name: "Enter a name between 2 and 80 characters." } };
  await run("UPDATE members SET name = ?, launch_updates = ?, updated_at = ? WHERE id = ?", name, input.launchUpdates ? 1 : 0, nowIso(), member.id);
  return { ok: true };
}

export async function changeMemberPassword(
  request: Request,
  member: Member,
  input: { current: string; next: string; confirm: string },
): Promise<{ ok: true; cookie: string } | { ok: false; errors: Errors }> {
  const limit = await rateLimit("member-password-change", String(member.id), 5, 15 * 60);
  if (!limit.allowed) return { ok: false, errors: { form: `Too many attempts. Try again ${waitText(limit.retryAfterSeconds)}.` } };
  const row = await first<{ password_hash: string }>("SELECT password_hash FROM members WHERE id = ?", member.id);
  const errors: Errors = {};
  if (!row || !(await verifyPassword(input.current, row.password_hash))) errors.current = "That is not your current password.";
  const weak = passwordProblem(input.next, member.email);
  if (weak) errors.next = weak;
  else if (input.next === input.current) errors.next = "Choose a password different from your current one.";
  else if (input.next !== input.confirm) errors.confirm = "The two new passwords do not match.";
  if (Object.keys(errors).length) return { ok: false, errors };
  await run("UPDATE members SET password_hash = ?, updated_at = ? WHERE id = ?", await hashPassword(input.next), nowIso(), member.id);
  await endAllMemberSessions(member.id);
  await sendEmail(passwordChangedMessage(member.email, `${publicSiteUrl(request)}/account/forgot`));
  return { ok: true, cookie: await startSession(request, member.id) };
}

/** Deletes the account and everything stored with it. Needs the password. */
export async function deleteOwnAccount(member: Member, password: string): Promise<{ ok: true } | { ok: false; errors: Errors }> {
  const row = await first<{ password_hash: string }>("SELECT password_hash FROM members WHERE id = ?", member.id);
  if (!row || !(await verifyPassword(password, row.password_hash))) return { ok: false, errors: { deletePassword: "That is not your password." } };
  await run("DELETE FROM members WHERE id = ?", member.id);
  await sendEmail(accountDeletedMessage(member.email));
  return { ok: true };
}

/** Everything stored about a member, as a download (their right to a copy). */
export async function exportOwnData(member: Member): Promise<Record<string, unknown>> {
  const row = await first<Record<string, unknown>>(
    "SELECT email, name, email_verified_at, age_confirmed_at, terms_accepted_at, launch_updates, created_at, updated_at, last_login_at FROM members WHERE id = ?",
    member.id,
  );
  const saved = await all<{ product_slug: string; created_at: string }>("SELECT product_slug, created_at FROM member_saved_products WHERE member_id = ? ORDER BY created_at", member.id);
  const sessions = await all<{ created_at: string; last_seen_at: string; user_agent: string }>(
    "SELECT created_at, last_seen_at, user_agent FROM member_sessions WHERE member_id = ? ORDER BY created_at",
    member.id,
  );
  return { exportedAt: nowIso(), account: row, savedProducts: saved, signedInDevices: sessions, note: "Passwords are stored only as a one-way hash and are not included." };
}

// ── Saved products ───────────────────────────────────────────────────────────

export async function savedProductSlugs(memberId: number): Promise<string[]> {
  const rows = await all<{ product_slug: string }>("SELECT product_slug FROM member_saved_products WHERE member_id = ? ORDER BY created_at DESC", memberId);
  return rows.map((r) => r.product_slug);
}

/** Saves or removes a published product. Unknown or hidden products are ignored. */
export async function setSaved(member: Member, slug: string, saved: boolean): Promise<boolean> {
  const product = await first<{ slug: string }>("SELECT slug FROM products WHERE slug = ? AND published = 1", slug.slice(0, 120));
  if (!product) return false;
  if (saved) {
    await run("INSERT OR IGNORE INTO member_saved_products (member_id, product_slug, created_at) VALUES (?, ?, ?)", member.id, product.slug, nowIso());
  } else {
    await run("DELETE FROM member_saved_products WHERE member_id = ? AND product_slug = ?", member.id, product.slug);
  }
  return true;
}

/** Whether resetting with this link also needs a code from the app (two-step is on). */
export async function resetNeedsCode(token: string): Promise<boolean> {
  if (!token || token.length < 20) return false;
  const row = await first<{ totp_enabled: number }>(
    "SELECT m.totp_enabled FROM member_tokens t JOIN members m ON m.id = t.member_id WHERE t.token_hash = ? AND t.purpose = 'reset'",
    await sha256Hex(token),
  );
  return row?.totp_enabled === 1;
}

/** Checks a member's own password before a sensitive change (two-step setup, new recovery codes). Limited per account. */
export async function confirmMemberPassword(memberId: number, password: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const limit = await rateLimit("member-password-confirm", String(memberId), 5, 15 * 60);
  if (!limit.allowed) return { ok: false, message: `Too many attempts. Try again ${waitText(limit.retryAfterSeconds)}.` };
  const row = await first<{ password_hash: string }>("SELECT password_hash FROM members WHERE id = ?", memberId);
  if (!row || !(await verifyPassword(password, row.password_hash))) return { ok: false, message: "That is not your password." };
  await clearRateLimit("member-password-confirm", String(memberId));
  return { ok: true };
}
