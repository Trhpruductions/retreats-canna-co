// Receives a submitted inquiry form: screens out automated submissions,
// validates every field on the server, applies sending limits, and stores the
// inquiry where only signed-in administrators can read it.

import { first, nowIso, run } from "~/lib/db.server";
import { newInquiryMessage, sendEmail } from "~/lib/email.server";
import { env, publicSiteUrl } from "~/lib/env.server";
import {
  INQUIRY_FORMS,
  isInquiryKind,
  validateInquiry,
  type InquiryKind,
  type InquiryResult,
  type InquiryValues,
} from "~/lib/inquiries";
import { rateLimit, waitText } from "~/lib/ratelimit.server";
import { checkFormToken, ipHash } from "~/lib/security.server";

/** The hidden field real visitors never fill in. Automated senders usually do. */
export const TRAP_FIELD = "fax_number";

export type InquiryOutcome = { result: InquiryResult; status: number };

const LIMIT_SHORT = { limit: 5, windowSeconds: 10 * 60 };
const LIMIT_DAY = { limit: 25, windowSeconds: 24 * 60 * 60 };

export async function handleInquiry(request: Request, kindParam: string | undefined): Promise<InquiryOutcome> {
  if (!isInquiryKind(kindParam)) {
    return {
      status: 404,
      result: { status: "error", kind: "general", values: {}, message: "That form does not exist." },
    };
  }
  const kind: InquiryKind = kindParam;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(kind, {}, 400, "The form could not be read. Please try again.");
  }
  const raw: Record<string, unknown> = {};
  for (const field of INQUIRY_FORMS[kind].fields) raw[field.name] = form.get(field.name);

  const validation = validateInquiry(kind, raw);
  const values = validation.values;

  // 1. The trap field. Answer as if it worked, so the sender learns nothing.
  if (String(form.get(TRAP_FIELD) ?? "").trim() !== "") return { status: 200, result: { status: "sent", kind } };

  // 2. The signed, timed token every genuine form carries.
  const verdict = await checkFormToken(form.get("formToken"));
  if (verdict === "missing" || verdict === "forged") {
    return fail(kind, values, 400, "This form has expired. Please reload the page and send it again.");
  }
  if (verdict === "expired") {
    return fail(kind, values, 400, "This form was open for a long time. Please send it once more.");
  }
  if (verdict === "too_fast") {
    return fail(kind, values, 400, "That was very quick. Please check your message and send it again.");
  }

  // 3. The fields themselves.
  if (!validation.ok) return { status: 400, result: { status: "invalid", kind, values, errors: validation.errors } };

  // 4. Sending limits per visitor.
  const sender = await ipHash(request);
  const short = await rateLimit("inquiry", sender, LIMIT_SHORT.limit, LIMIT_SHORT.windowSeconds);
  const day = short.allowed ? await rateLimit("inquiry-day", sender, LIMIT_DAY.limit, LIMIT_DAY.windowSeconds) : short;
  if (!short.allowed || !day.allowed) {
    const wait = waitText(!short.allowed ? short.retryAfterSeconds : day.retryAfterSeconds);
    return fail(kind, values, 429, `You have sent several messages in a short time. Please try again ${wait}.`);
  }

  // 5. Store it. A repeat of the same message within two minutes (a double
  //    click, a refresh) is acknowledged without being stored twice.
  try {
    const details = JSON.stringify(values);
    const since = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const duplicate = await first<{ id: number }>(
      "SELECT id FROM inquiries WHERE kind = ? AND email = ? AND details = ? AND created_at >= ? LIMIT 1",
      kind,
      values.email ?? "",
      details,
      since,
    );
    if (!duplicate) {
      const now = nowIso();
      await run(
        `INSERT INTO inquiries (kind, name, email, company, details, status, ip_hash, user_agent, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'new', ?, ?, ?, ?)`,
        kind,
        values.name ?? "",
        values.email ?? "",
        values.company ?? "",
        details,
        sender,
        (request.headers.get("User-Agent") ?? "").slice(0, 300),
        now,
        now,
      );
      await notifyInbox(request, kind, values);
    }
  } catch (error) {
    console.error("inquiry could not be stored", error);
    return fail(kind, values, 500, "Your message could not be saved just now. Please try again in a moment.");
  }

  return { status: 200, result: { status: "sent", kind } };
}

/**
 * Emails the company inbox (the public contact email in Settings, or the
 * sending Gmail address) about a new inquiry. A failed email never loses the
 * inquiry: it is already saved in the admin inbox.
 */
async function notifyInbox(request: Request, kind: InquiryKind, values: InquiryValues): Promise<void> {
  try {
    const setting = await first<{ value: string }>("SELECT value FROM settings WHERE key = 'contact_email'");
    const smtpUser = (env as unknown as Record<string, unknown>).SMTP_USER;
    const to = (setting?.value ?? "").trim() || (typeof smtpUser === "string" ? smtpUser.trim() : "");
    if (!(to.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))) return;
    // At most 30 alert emails an hour: a flood of fake inquiries stays in the inbox
    // page but cannot use up the company mailbox's daily sending allowance.
    const cap = await rateLimit("inquiry-alert-email", "all", 30, 60 * 60);
    if (!cap.allowed) return;
    const spec = INQUIRY_FORMS[kind];
    const fields = spec.fields.map((f) => {
      const raw = String(values[f.name] ?? "");
      const option = f.options?.find((o) => o.value === raw);
      return { label: f.label, value: option ? option.label : raw };
    });
    const outcome = await sendEmail(
      newInquiryMessage(to, { formTitle: spec.title, fields, senderEmail: String(values.email ?? ""), adminUrl: `${publicSiteUrl(request)}/admin/inbox` }),
    );
    if (!outcome.sent) console.error("inquiry notification not sent", outcome.code);
  } catch (error) {
    console.error("inquiry notification failed", error);
  }
}

function fail(kind: InquiryKind, values: InquiryValues, status: number, message: string): InquiryOutcome {
  return { status, result: { status: "error", kind, values, message } };
}
