// Outgoing email through Cloudflare Email Service (the EMAIL binding in
// wrangler.jsonc), always from no-reply@retreatscannaco.com. Used only for
// account messages a person asked for: confirming their email, resetting a
// password, and telling them about changes to their account. Never marketing.
//
// On the Workers Free plan Cloudflare delivers only to verified destination
// addresses; to anyone else the send fails. Callers treat a failure as
// "could not send right now" and never reveal more than that.

import { env } from "~/lib/env.server";
import { SITE } from "~/lib/site";

export const FROM_ADDRESS = "no-reply@retreatscannaco.com";

export type OutgoingEmail = { to: string; subject: string; text: string; html: string; replyTo?: string };

export type SendOutcome = { sent: true } | { sent: false; code: string };

type SmtpConfig = { host: string; port: number; user: string; pass: string; from: string };

/**
 * The owner's own mailbox (for example Gmail with an app password), used when
 * these Cloudflare secrets are set: SMTP_USER and SMTP_PASS, and optionally
 * SMTP_HOST (default smtp.gmail.com), SMTP_PORT (default 465) and SMTP_FROM
 * (default SMTP_USER). Mail then goes out from that address to anyone,
 * without Cloudflare's paid plan. Gmail allows about 500 messages a day.
 */
function smtpConfig(): SmtpConfig | null {
  const vars = env as unknown as Record<string, unknown>;
  const user = typeof vars.SMTP_USER === "string" ? vars.SMTP_USER.trim() : "";
  const pass = typeof vars.SMTP_PASS === "string" ? vars.SMTP_PASS.replace(/\s+/g, "") : "";
  if (!user || !pass) return null;
  const host = typeof vars.SMTP_HOST === "string" && vars.SMTP_HOST.trim() ? vars.SMTP_HOST.trim() : "smtp.gmail.com";
  const port = Number(vars.SMTP_PORT) || 465;
  const from = typeof vars.SMTP_FROM === "string" && vars.SMTP_FROM.trim() ? vars.SMTP_FROM.trim() : user;
  return { host, port, user, pass, from };
}

export const emailDeliveryMode = (): "own-mailbox" | "cloudflare" => (smtpConfig() ? "own-mailbox" : "cloudflare");

async function sendWithSmtp(config: SmtpConfig, message: OutgoingEmail): Promise<SendOutcome> {
  try {
    // Loaded only when used: it needs the Workers sockets API.
    const { WorkerMailer } = await import("worker-mailer");
    await WorkerMailer.send(
      {
        host: config.host,
        port: config.port,
        secure: config.port === 465,
        startTls: config.port !== 465,
        credentials: { username: config.user, password: config.pass },
        authType: ["plain", "login"],
        socketTimeoutMs: 15_000,
        responseTimeoutMs: 15_000,
      },
      {
        from: { name: SITE.name, email: config.from },
        to: message.to,
        ...(message.replyTo ? { reply: message.replyTo } : {}),
        subject: message.subject,
        text: message.text,
        html: message.html,
      },
    );
    return { sent: true };
  } catch (error) {
    console.error("email not sent (own mailbox)", (error as Error).message);
    return { sent: false, code: "E_SMTP" };
  }
}

export async function sendEmail(message: OutgoingEmail): Promise<SendOutcome> {
  const smtp = smtpConfig();
  if (smtp) return sendWithSmtp(smtp, message);
  const binding = (env as unknown as { EMAIL?: SendEmail }).EMAIL;
  if (!binding) return { sent: false, code: "E_NO_BINDING" };
  try {
    await binding.send({
      from: { email: FROM_ADDRESS, name: SITE.name },
      to: message.to,
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { sent: true };
  } catch (error) {
    const code = (error as { code?: string }).code ?? "E_UNKNOWN";
    console.error("email not sent", code, (error as Error).message);
    return { sent: false, code };
  }
}

// ── Templates ────────────────────────────────────────────────────────────────
// Plain, readable, and the same in text and HTML. Links are full https
// addresses so they work from any mail app.

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

function layout(heading: string, paragraphs: string[], action?: { label: string; url: string }, footnote?: string): { text: string; html: string } {
  const text = [
    heading,
    "",
    ...paragraphs.flatMap((p) => [p, ""]),
    ...(action ? [`${action.label}: ${action.url}`, ""] : []),
    ...(footnote ? [footnote, ""] : []),
    `${SITE.name} · ${SITE.slogan}`,
    "This is an automatic message about your account. Replies are not read.",
  ].join("\n");

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#050506;color:#f5f5f7;font-family:Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050506"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#0e0e11;border:1px solid #23232b;border-radius:16px">
<tr><td style="padding:28px 28px 8px"><p style="margin:0;color:#00e676;font-size:13px;letter-spacing:.08em;text-transform:uppercase">${escapeHtml(SITE.name)}</p>
<h1 style="margin:12px 0 0;font-size:22px;line-height:1.3;color:#f5f5f7">${escapeHtml(heading)}</h1></td></tr>
<tr><td style="padding:8px 28px 4px;font-size:15px;line-height:1.6;color:#d4d4dc">${paragraphs.map((p) => `<p style="margin:0 0 14px">${escapeHtml(p)}</p>`).join("")}</td></tr>
${action ? `<tr><td style="padding:4px 28px 20px"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#00e676;color:#050506;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${escapeHtml(action.label)}</a>
<p style="margin:14px 0 0;font-size:12px;color:#85858f;word-break:break-all">Or copy this address: ${escapeHtml(action.url)}</p></td></tr>` : ""}
${footnote ? `<tr><td style="padding:0 28px 20px;font-size:13px;color:#85858f">${escapeHtml(footnote)}</td></tr>` : ""}
<tr><td style="padding:16px 28px 24px;border-top:1px solid #23232b;font-size:12px;color:#85858f">${escapeHtml(SITE.slogan)} This is an automatic message about your account. Replies are not read.</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}

export function verifyEmailMessage(to: string, name: string, url: string): OutgoingEmail {
  return {
    to,
    subject: `Confirm your email for ${SITE.name}`,
    ...layout(
      `Welcome, ${name}`,
      ["Thanks for creating an account. Confirm this is your email address to finish setting it up.", "The link works for 24 hours."],
      { label: "Confirm my email", url },
      "If you did not create an account, you can ignore this email; nothing will happen.",
    ),
  };
}

export function alreadyRegisteredMessage(to: string, signInUrl: string, resetUrl: string): OutgoingEmail {
  return {
    to,
    subject: `Someone tried to sign up with your email`,
    ...layout(
      "You already have an account",
      [
        "Someone, probably you, tried to create a new account with this email address. You already have one, so no new account was made.",
        `Sign in at ${signInUrl}`,
      ],
      { label: "Reset my password", url: resetUrl },
      "If this was not you, you can ignore this email. Your account has not changed.",
    ),
  };
}

export function resetPasswordMessage(to: string, url: string): OutgoingEmail {
  return {
    to,
    subject: `Reset your ${SITE.name} password`,
    ...layout(
      "Reset your password",
      ["We received a request to reset the password for this account.", "The link works for 1 hour and only once."],
      { label: "Choose a new password", url },
      "If you did not ask for this, ignore this email. Your password has not changed.",
    ),
  };
}

export function passwordChangedMessage(to: string, resetUrl: string): OutgoingEmail {
  return {
    to,
    subject: `Your ${SITE.name} password was changed`,
    ...layout(
      "Your password was changed",
      ["The password for your account was just changed, and you were signed out on other devices."],
      { label: "This wasn't me — reset it", url: resetUrl },
    ),
  };
}

export function twoStepCodeMessage(to: string, name: string, code: string, signingIn: boolean): OutgoingEmail {
  return {
    to,
    subject: signingIn ? `${code} is your ${SITE.name} sign-in code` : `${code} is your ${SITE.name} verification code`,
    ...layout(
      signingIn ? "Your sign-in code" : "Confirm email codes for two-step sign-in",
      [
        `Hi ${name}, your code is ${code}.`,
        "It works once, for the next 10 minutes. Nobody from the company will ever ask you for it.",
      ],
      undefined,
      signingIn
        ? "If you did not just try to sign in, someone may know your password: change it under My account."
        : "If you did not ask for this, you can ignore this email.",
    ),
  };
}

export function accountDeletedMessage(to: string): OutgoingEmail {
  return {
    to,
    subject: `Your ${SITE.name} account was deleted`,
    ...layout("Your account was deleted", [
      "Your account and the information stored with it have been removed, as you asked.",
      "You are welcome back any time.",
    ]),
  };
}

/**
 * Tells the company inbox that a form came in. Reply goes straight to the
 * sender. Visitor text is escaped by layout() and kept plain in the subject.
 */
export function newInquiryMessage(
  to: string,
  input: { formTitle: string; fields: { label: string; value: string }[]; senderEmail: string; adminUrl: string },
): OutgoingEmail {
  const oneLine = (v: string) => v.replace(/\s+/g, " ").slice(0, 120);
  const name = input.fields.find((f) => f.label.toLowerCase().includes("name"))?.value ?? "";
  return {
    to,
    replyTo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.senderEmail) ? input.senderEmail : undefined,
    subject: oneLine(`New ${input.formTitle.toLowerCase()}${name ? ` from ${name}` : ""}`),
    ...layout(
      input.formTitle,
      [...input.fields.filter((f) => f.value.trim()).map((f) => `${f.label}: ${f.value}`), "Reply to this email to answer them directly."],
      { label: "Open it in the admin inbox", url: input.adminUrl },
    ),
  };
}
