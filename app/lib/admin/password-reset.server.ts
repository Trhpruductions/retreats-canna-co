// Forgotten password for team accounts.
//
//   1. /admin/forgot: the person types their email. If a team account uses it,
//      a one-hour, single-use link is emailed (only its hash is stored). The
//      page answers the same either way, so it cannot reveal who is on the team.
//   2. /admin/reset?token=…: the link alone is not enough. The person must also
//      type the 6-digit code from their authenticator app (Authy), or one of
//      their recovery codes, before a new password is accepted. Someone who
//      gets into the mailbox still cannot take over the account.
//
// An account without two-step sign-in set up cannot reset this way; an owner
// sets a temporary password for it instead (Users page).

import { endAllSessions, recordActivity } from "~/lib/auth.server";
import { first, nowIso, run } from "~/lib/db.server";
import { passwordChangedMessage, resetPasswordMessage, sendEmail } from "~/lib/email.server";
import { publicSiteUrl } from "~/lib/env.server";
import { rateLimit, waitText } from "~/lib/ratelimit.server";
import { evenResponseTime, hashPassword, ipHash, passwordProblem, randomToken, sha256Hex } from "~/lib/security.server";
import { codeAttemptAllowed, verifySecondStep } from "~/lib/twofactor.server";

const LINK_MS = 60 * 60 * 1000;

export type Errors = Record<string, string>;

/** Emails a reset link if a team account (with two-step on) uses this email. Always the same answer. */
export async function requestTeamReset(request: Request, emailInput: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const email = emailInput.trim().toLowerCase();
  if (!(email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) || email.length > 200) return { ok: false, message: "Enter a valid email address." };
  const perVisitor = await rateLimit("team-forgot-ip", await ipHash(request), 5, 60 * 60);
  const perEmail = await rateLimit("team-forgot-email", email, 3, 60 * 60);
  if (!perVisitor.allowed || !perEmail.allowed) {
    const wait = (perVisitor.allowed ? perEmail : perVisitor).retryAfterSeconds;
    return { ok: false, message: `Too many requests. Try again ${waitText(wait)}.` };
  }
  const started = Date.now();
  const row = await first<{ id: number; disabled: number; totp_enabled: number }>("SELECT id, disabled, totp_enabled FROM users WHERE email = ?", email);
  if (row && row.disabled === 0 && row.totp_enabled === 1) {
    const token = randomToken(32);
    const now = Date.now();
    await run("DELETE FROM user_tokens WHERE user_id = ? OR expires_at <= ?", row.id, new Date(now).toISOString());
    await run(
      "INSERT INTO user_tokens (token_hash, user_id, purpose, created_at, expires_at) VALUES (?, ?, 'reset', ?, ?)",
      await sha256Hex(token),
      row.id,
      new Date(now).toISOString(),
      new Date(now + LINK_MS).toISOString(),
    );
    await sendEmail(resetPasswordMessage(email, `${publicSiteUrl(request)}/admin/reset?token=${encodeURIComponent(token)}`));
    await recordActivity(request, { id: row.id, email }, "password reset requested", "user", String(row.id), "A password reset link was emailed.");
  }
  await evenResponseTime(started);
  return { ok: true };
}

async function tokenOwner(token: string): Promise<{ userId: number; tokenHash: string } | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const tokenHash = await sha256Hex(token);
  const row = await first<{ user_id: number; expires_at: string }>("SELECT user_id, expires_at FROM user_tokens WHERE token_hash = ? AND purpose = 'reset'", tokenHash);
  if (!row || row.expires_at <= nowIso()) return null;
  return { userId: row.user_id, tokenHash };
}

/** Whether a reset link is still good (for showing the form). */
export async function teamResetLinkValid(token: string): Promise<boolean> {
  return (await tokenOwner(token)) !== null;
}

/** Sets a new password from a reset link plus a code from the app (or a recovery code). Signs out everywhere. */
export async function resetTeamPassword(
  request: Request,
  input: { token: string; code: string; password: string; confirm: string },
): Promise<{ ok: true } | { ok: false; status: number; errors: Errors }> {
  const expired = { form: "This reset link has expired or was already used. Ask for a new one." };
  const owner = await tokenOwner(input.token);
  if (!owner) return { ok: false, status: 400, errors: expired };
  const user = await first<{ id: number; email: string; name: string; disabled: number; totp_enabled: number }>(
    "SELECT id, email, name, disabled, totp_enabled FROM users WHERE id = ?",
    owner.userId,
  );
  if (!user || user.disabled === 1 || user.totp_enabled !== 1) return { ok: false, status: 400, errors: expired };

  const errors: Errors = {};
  const weak = passwordProblem(input.password, user.email);
  if (weak) errors.password = weak;
  else if (input.password !== input.confirm) errors.confirm = "The two passwords do not match.";
  if (Object.keys(errors).length) return { ok: false, status: 400, errors };

  // The code is checked last, after the cheap checks, so a typo in the new
  // password does not burn a code.
  const limit = await codeAttemptAllowed(request);
  if (!limit.allowed) return { ok: false, status: 429, errors: { code: limit.message } };
  const perAccount = await rateLimit("team-reset-code", String(user.id), 5, 15 * 60);
  if (!perAccount.allowed) return { ok: false, status: 429, errors: { code: `Too many wrong codes. Try again ${waitText(perAccount.retryAfterSeconds)}.` } };
  const actor = { id: user.id, email: user.email };
  const method = await verifySecondStep(user.id, input.code.trim().slice(0, 40));
  if (!method) {
    await recordActivity(request, actor, "password reset failed", "user", String(user.id), "A wrong code was entered on the password reset page.");
    return { ok: false, status: 400, errors: { code: "That code did not work. Use the newest code from your app, or a recovery code." } };
  }

  // Use the link up; only one request can.
  const used = await run("DELETE FROM user_tokens WHERE token_hash = ?", owner.tokenHash);
  if (!used.changes) return { ok: false, status: 400, errors: expired };
  await run("UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?", await hashPassword(input.password), nowIso(), user.id);
  await run("DELETE FROM user_tokens WHERE user_id = ?", user.id);
  await endAllSessions(user.id);
  await recordActivity(request, actor, "password reset", "user", String(user.id), `${user.name} reset their password with an emailed link and ${method === "app" ? "an app code" : "a recovery code"}.`);
  await sendEmail(passwordChangedMessage(user.email, `${publicSiteUrl(request)}/admin/forgot`));
  return { ok: true };
}
