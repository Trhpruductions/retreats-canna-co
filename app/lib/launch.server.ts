// Receives launch-list signups, and the admin functions to read, export and
// remove them. Addresses are private: only signed-in administrators with the
// inquiries permission can see them, and every export is logged.

import { assertCan, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import { isLaunchInterest, LAUNCH_CONSENT_TEXT, LAUNCH_INTERESTS, validEmail, type LaunchResult } from "~/lib/launch";
import { rateLimit, waitText } from "~/lib/ratelimit.server";
import { launchConfirmMessage, sendEmail } from "~/lib/email.server";
import { publicSiteUrl } from "~/lib/env.server";
import { checkFormToken, ipHash, randomToken, sha256Hex } from "~/lib/security.server";

/** How long a confirmation link works, and how long an unconfirmed address is kept. */
const CONFIRM_DAYS = 7;

export async function handleLaunchSignup(request: Request): Promise<{ result: LaunchResult; status: number }> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return { status: 400, result: { status: "error", message: "The form could not be read. Please try again.", email: "" } };
  }
  const email = String(form.get("email") ?? "").trim().toLowerCase();

  // Hidden trap field: answer as if it worked.
  if (String(form.get("fax_number") ?? "").trim() !== "") return { status: 200, result: { status: "joined" } };

  const verdict = await checkFormToken(form.get("formToken"));
  if (verdict === "missing" || verdict === "forged" || verdict === "expired") {
    return { status: 400, result: { status: "error", message: "This form has expired. Please reload the page and try again.", email } };
  }
  if (verdict === "too_fast") {
    return { status: 400, result: { status: "error", message: "That was very quick. Please try again.", email } };
  }

  const errors: Record<string, string> = {};
  if (!validEmail(email)) errors.email = "Please enter a valid email address, like name@example.com.";
  if (form.get("consent") !== "yes") errors.consent = "Please tick the box to confirm you are 21 or older and agree to receive these emails.";
  const interests = form.getAll("interests").map(String).filter(isLaunchInterest);
  const chosen = interests.length ? interests : LAUNCH_INTERESTS.map((i) => i.value);
  if (Object.keys(errors).length) return { status: 400, result: { status: "invalid", errors, email } };

  const sender = await ipHash(request);
  const limit = await rateLimit("launch", sender, 5, 60 * 60);
  if (!limit.allowed) {
    return { status: 429, result: { status: "error", message: `Too many signups from here. Please try again ${waitText(limit.retryAfterSeconds)}.`, email } };
  }

  try {
    // An address joins only after its owner confirms by email (double opt-in),
    // so nobody can put someone else on the list. The answer is the same whether
    // or not the address was already there.
    const existing = await first<{ confirmed_at: string | null }>("SELECT confirmed_at FROM launch_signups WHERE email = ?", email);
    if (existing?.confirmed_at) {
      // Already confirmed: nothing to send. Topics change only through a new confirmation.
      return { status: 200, result: { status: "joined" } };
    }
    // At most 3 confirmation emails a day per address.
    const perEmail = await rateLimit("launch-confirm-email", email, 3, 24 * 60 * 60);
    if (!perEmail.allowed) return { status: 200, result: { status: "joined" } };
    const token = randomToken(32);
    const now = Date.now();
    await run(
      `INSERT INTO launch_signups (email, interests, consent_text, ip_hash, created_at, confirm_token_hash, confirm_expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (email) DO UPDATE SET interests = excluded.interests, consent_text = excluded.consent_text,
         confirm_token_hash = excluded.confirm_token_hash, confirm_expires_at = excluded.confirm_expires_at`,
      email,
      chosen.join(","),
      LAUNCH_CONSENT_TEXT,
      sender,
      new Date(now).toISOString(),
      await sha256Hex(token),
      new Date(now + CONFIRM_DAYS * 86400000).toISOString(),
    );
    const sent = await sendEmail(launchConfirmMessage(email, `${publicSiteUrl(request)}/launch-list/confirm?token=${encodeURIComponent(token)}`));
    if (!sent.sent) {
      return { status: 503, result: { status: "error", message: "We could not send the confirmation email just now. Please try again in a few minutes.", email } };
    }
  } catch (error) {
    console.error("launch signup could not be stored", error);
    return { status: 500, result: { status: "error", message: "That could not be saved just now. Please try again in a moment.", email } };
  }
  return { status: 200, result: { status: "joined" } };
}

/** Whether a confirmation link is still good, without using it (for showing the button). */
export async function launchLinkIsValid(token: string): Promise<boolean> {
  if (!token || token.length < 20 || token.length > 200) return false;
  const row = await first<{ confirm_expires_at: string | null }>(
    "SELECT confirm_expires_at FROM launch_signups WHERE confirm_token_hash = ? AND confirmed_at IS NULL",
    await sha256Hex(token),
  );
  return Boolean(row?.confirm_expires_at && row.confirm_expires_at > nowIso());
}

/** Confirms an address from its emailed link. The link works once. */
export async function confirmLaunchSignup(token: string): Promise<boolean> {
  if (!token || token.length < 20 || token.length > 200) return false;
  const now = nowIso();
  const r = await run(
    `UPDATE launch_signups SET confirmed_at = ?, confirm_token_hash = NULL, confirm_expires_at = NULL
     WHERE confirm_token_hash = ? AND confirmed_at IS NULL AND confirm_expires_at > ?`,
    now,
    await sha256Hex(token),
    now,
  );
  return (r.changes ?? 0) > 0;
}

/** Addresses never confirmed within 7 days are removed (run daily). */
export async function purgeUnconfirmedLaunchSignups(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - CONFIRM_DAYS * 86400000).toISOString();
  const r = await run("DELETE FROM launch_signups WHERE confirmed_at IS NULL AND created_at < ?", cutoff);
  return r.changes ?? 0;
}

// ── Admin ────────────────────────────────────────────────────────────────────

export type LaunchSignup = { id: number; email: string; interests: string[]; consentText: string; createdAt: string };

type Row = { id: number; email: string; interests: string; consent_text: string; created_at: string };

const toSignup = (row: Row): LaunchSignup => ({
  id: row.id,
  email: row.email,
  interests: row.interests ? row.interests.split(",") : [],
  consentText: row.consent_text,
  createdAt: row.created_at,
});

export async function listLaunchSignups(actor: AdminUser, q = ""): Promise<{ signups: LaunchSignup[]; total: number; pending: number }> {
  assertCan(actor, "inquiries.read");
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const rows = await all<Row>(
    `SELECT id, email, interests, consent_text, COALESCE(confirmed_at, created_at) AS created_at FROM launch_signups WHERE confirmed_at IS NOT NULL ${q ? "AND email LIKE ?" : ""} ORDER BY confirmed_at DESC LIMIT 500`,
    ...(q ? [like] : []),
  );
  const total = await first<{ n: number; pending: number }>("SELECT SUM(confirmed_at IS NOT NULL) AS n, SUM(confirmed_at IS NULL) AS pending FROM launch_signups");
  return { signups: rows.map(toSignup), total: total?.n ?? 0, pending: total?.pending ?? 0 };
}

/** Removes an address for good, e.g. when its owner asks to be taken off the list. */
export async function deleteLaunchSignup(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "inquiries.write");
  const result = await run("DELETE FROM launch_signups WHERE id = ?", id);
  if (!result.changes) return false;
  await recordActivity(request, actor, "deleted", "launch-signup", String(id), `Removed launch-list signup #${id}.`);
  return true;
}

/** Every signup as a spreadsheet, for importing into an email service. */
export async function launchSignupsCsv(request: Request, actor: AdminUser): Promise<string> {
  assertCan(actor, "inquiries.read");
  assertCan(actor, "export");
  // Only addresses whose owners confirmed them: the others never agreed to anything.
  const rows = await all<Row>("SELECT id, email, interests, consent_text, confirmed_at AS created_at FROM launch_signups WHERE confirmed_at IS NOT NULL ORDER BY confirmed_at");
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const lines = [["Email", "Topics", "Confirmed (UTC)", "Consent wording"].map(cell).join(",")];
  for (const row of rows) lines.push([row.email, row.interests, row.created_at, row.consent_text].map(cell).join(","));
  await recordActivity(request, actor, "exported", "launch-signup", null, `Downloaded ${rows.length} launch-list signups.`);
  return `﻿${lines.join("\r\n")}\r\n`;
}
