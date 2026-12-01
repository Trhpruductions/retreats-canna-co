// Receives launch-list signups, and the admin functions to read, export and
// remove them. Addresses are private: only signed-in administrators with the
// inquiries permission can see them, and every export is logged.

import { assertCan, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import { isLaunchInterest, LAUNCH_CONSENT_TEXT, LAUNCH_INTERESTS, validEmail, type LaunchResult } from "~/lib/launch";
import { rateLimit, waitText } from "~/lib/ratelimit.server";
import { checkFormToken, ipHash } from "~/lib/security.server";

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
    // Signing up again updates the topics; it never reveals whether the address was already on the list.
    await run(
      `INSERT INTO launch_signups (email, interests, consent_text, ip_hash, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (email) DO UPDATE SET interests = excluded.interests, consent_text = excluded.consent_text`,
      email,
      chosen.join(","),
      LAUNCH_CONSENT_TEXT,
      sender,
      nowIso(),
    );
  } catch (error) {
    console.error("launch signup could not be stored", error);
    return { status: 500, result: { status: "error", message: "That could not be saved just now. Please try again in a moment.", email } };
  }
  return { status: 200, result: { status: "joined" } };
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

export async function listLaunchSignups(actor: AdminUser, q = ""): Promise<{ signups: LaunchSignup[]; total: number }> {
  assertCan(actor, "inquiries.read");
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const rows = await all<Row>(
    `SELECT id, email, interests, consent_text, created_at FROM launch_signups ${q ? "WHERE email LIKE ?" : ""} ORDER BY created_at DESC LIMIT 500`,
    ...(q ? [like] : []),
  );
  const total = await first<{ n: number }>("SELECT COUNT(*) AS n FROM launch_signups");
  return { signups: rows.map(toSignup), total: total?.n ?? 0 };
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
  const rows = await all<Row>("SELECT id, email, interests, consent_text, created_at FROM launch_signups ORDER BY created_at");
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const lines = [["Email", "Topics", "Signed up (UTC)", "Consent wording"].map(cell).join(",")];
  for (const row of rows) lines.push([row.email, row.interests, row.created_at, row.consent_text].map(cell).join(","));
  await recordActivity(request, actor, "exported", "launch-signup", null, `Downloaded ${rows.length} launch-list signups.`);
  return `﻿${lines.join("\r\n")}\r\n`;
}
