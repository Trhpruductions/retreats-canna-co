// Outgoing email. The ways out, chosen in this order:
//
//   1. Production with EMAIL_PROVIDER = "cloudflare" (wrangler.jsonc) → the
//      Cloudflare Email Service binding (EMAIL), sent from
//      no-reply@retreatscannaco.com. If Cloudflare refuses a message (on the
//      Workers Free plan it delivers only to addresses verified in the
//      Cloudflare account) and SMTP_USER/SMTP_PASS are set, the same message
//      goes out through the company Gmail instead, so nothing is lost.
//   2. SMTP_USER + SMTP_PASS set → that mailbox over SMTP (Gmail: ~500 a day),
//      with the Cloudflare binding as the backup if Gmail fails. Used in
//      production since 2026-12-02: Cloudflare-sent mail from the new domain
//      was accepted by Gmail but never reached sign-up inboxes.
//   3. Running in development (npm run dev / the dev stack) → Mailpit on this
//      computer (127.0.0.1:1025, inbox at http://localhost:8025). Nothing
//      leaves the machine, so no test email can reach a real person.
//   4. Otherwise the Cloudflare EMAIL binding on its own.
//
// Every attempt is recorded (email_events) and every failure is captured with
// its cause (error_events), so a broken mailbox shows up on the monitoring
// page instead of silently swallowing sign-up and reset emails.

import { env } from "~/lib/env.server";
import { captureError, recordEmailEvent } from "~/lib/log.server";
import { SITE } from "~/lib/site";

export const FROM_ADDRESS = SITE.email.noReply;

export type EmailKind = "launch-confirm" | "verify" | "already-registered" | "reset" | "password-changed" | "account-deleted" | "inquiry" | "test" | "other";
export type OutgoingEmail = { to: string; subject: string; text: string; html: string; replyTo?: string; kind?: EmailKind };

export type SendOutcome = { sent: true } | { sent: false; code: string };

export type SmtpConfig = { host: string; port: number; user: string; pass: string; from: string; transport: "smtp" | "mailpit" };

const isDevelopment = () => import.meta.env.MODE === "development";

/** Error codes for a Cloudflare refusal that the Gmail backup then delivered. */
export const FALLBACK_PREFIX = "FALLBACK_";

/** Cloudflare first? Never in development, where email must stay on this computer. */
export function cloudflareIsPrimary(): boolean {
  const vars = env as unknown as Record<string, unknown>;
  return !isDevelopment() && vars.EMAIL_PROVIDER === "cloudflare" && Boolean(vars.EMAIL);
}

/** The SMTP server to use, if any (see the order above). */
export function smtpConfig(): SmtpConfig | null {
  const vars = env as unknown as Record<string, unknown>;
  const str = (k: string) => (typeof vars[k] === "string" ? (vars[k] as string).trim() : "");
  const user = str("SMTP_USER");
  const pass = typeof vars.SMTP_PASS === "string" ? vars.SMTP_PASS.replace(/\s+/g, "") : "";
  if (user && pass) {
    const host = str("SMTP_HOST") || "smtp.gmail.com";
    const port = Number(vars.SMTP_PORT) || 465;
    const transport = host === "127.0.0.1" || host === "localhost" ? "mailpit" : "smtp";
    return { host, port, user, pass, from: str("SMTP_FROM") || user, transport };
  }
  if (isDevelopment() && str("DEV_MAIL") !== "off") {
    return {
      host: str("MAILPIT_SMTP_HOST") || "127.0.0.1",
      port: Number(vars.MAILPIT_SMTP_PORT) || 1025,
      user: "dev",
      pass: "dev",
      from: "dev-no-reply@retreatscannaco.test",
      transport: "mailpit",
    };
  }
  return null;
}

export type EmailTransport = "smtp" | "mailpit" | "cloudflare" | "none";
export function emailTransport(): EmailTransport {
  if (cloudflareIsPrimary()) return "cloudflare";
  const smtp = smtpConfig();
  if (smtp) return smtp.transport;
  return (env as unknown as { EMAIL?: unknown }).EMAIL ? "cloudflare" : "none";
}
export const emailDeliveryMode = (): "own-mailbox" | "cloudflare" => (cloudflareIsPrimary() || !smtpConfig() ? "cloudflare" : "own-mailbox");

function mailerOptions(config: SmtpConfig) {
  const secure = config.port === 465;
  return {
    host: config.host,
    port: config.port,
    secure,
    startTls: !secure,
    credentials: { username: config.user, password: config.pass },
    authType: ["plain", "login"] as ("plain" | "login")[],
    socketTimeoutMs: 15_000,
    responseTimeoutMs: 15_000,
  };
}

async function sendWithSmtp(config: SmtpConfig, message: OutgoingEmail): Promise<SendOutcome> {
  try {
    // Loaded only when used: it needs the Workers sockets API.
    const { WorkerMailer } = await import("worker-mailer");
    await WorkerMailer.send(mailerOptions(config), {
      from: { name: SITE.name, email: config.from },
      to: message.to,
      ...(message.replyTo ? { reply: message.replyTo } : {}),
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { sent: true };
  } catch (error) {
    await captureError(error, {
      severity: "critical",
      category: "smtp",
      context: { transport: config.transport, host: config.host, port: config.port, kind: message.kind ?? "other" },
    });
    return { sent: false, code: config.transport === "mailpit" ? "E_MAILPIT" : "E_SMTP" };
  }
}

/** Connects and logs in to the mail server without sending anything (health check). */
export async function checkSmtpConnection(): Promise<{ ok: boolean; transport: EmailTransport; detail: string }> {
  const config = smtpConfig();
  const transport = emailTransport();
  if (transport === "cloudflare" && config) {
    // Cloudflare cannot be tested without sending; check the Gmail backup can log in.
    try {
      const { WorkerMailer } = await import("worker-mailer");
      const mailer = await WorkerMailer.connect(mailerOptions(config));
      await mailer.close();
      return { ok: true, transport, detail: `Cloudflare Email Service binding present; Gmail backup logged in to ${config.host}:${config.port}` };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await captureError(error, { severity: "error", category: "smtp", context: { check: "health", transport: "smtp-backup", host: config.host, port: config.port } });
      // Cloudflare still sends; only the backup is down.
      return { ok: true, transport, detail: `Cloudflare Email Service binding present; Gmail BACKUP login failed: ${message.slice(0, 200)}` };
    }
  }
  if (!config) return { ok: transport === "cloudflare", transport, detail: transport === "cloudflare" ? "Cloudflare EMAIL binding (verified addresses only on the free plan)" : "No email transport configured" };
  try {
    const { WorkerMailer } = await import("worker-mailer");
    const mailer = await WorkerMailer.connect(mailerOptions(config));
    await mailer.close();
    return { ok: true, transport, detail: `Logged in to ${config.host}:${config.port}` };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await captureError(error, { severity: "critical", category: "smtp", context: { check: "health", transport, host: config.host, port: config.port } });
    return { ok: false, transport, detail: message.slice(0, 300) };
  }
}

async function sendWithCloudflare(binding: SendEmail, message: OutgoingEmail): Promise<SendOutcome & { error?: unknown }> {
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
    return { sent: false, code: String((error as { code?: string }).code ?? "E_CLOUDFLARE"), error };
  }
}

export async function sendEmail(input: OutgoingEmail): Promise<SendOutcome> {
  // Replies to website email go to support@ (forwarded to the company inbox),
  // unless the message names its own Reply-To (an inquiry alert replies to the visitor).
  const message: OutgoingEmail = { ...input, replyTo: input.replyTo ?? SITE.email.support };
  const kind = message.kind ?? "other";
  const binding = (env as unknown as { EMAIL?: SendEmail }).EMAIL;
  const smtp = smtpConfig();

  // 1. Cloudflare first, Gmail as the backup.
  if (cloudflareIsPrimary() && binding) {
    const cf = await sendWithCloudflare(binding, message);
    if (cf.sent) {
      await recordEmailEvent({ kind, to: message.to, transport: "cloudflare", sent: true });
      return { sent: true };
    }
    const detail = cf.error instanceof Error ? cf.error.message : String(cf.error ?? "");
    if (smtp && smtp.transport === "smtp") {
      const backup = await sendWithSmtp(smtp, message);
      await recordEmailEvent({ kind, to: message.to, transport: "cloudflare", sent: false, code: `${FALLBACK_PREFIX}${cf.code}`, detail });
      await captureError(cf.error, {
        severity: backup.sent ? "warning" : "critical",
        category: "email",
        rootCause: backup.sent
          ? "Cloudflare refused this recipient (the Workers Free plan delivers only to verified addresses); the Gmail backup sent it."
          : "Cloudflare refused the message and the Gmail backup failed too.",
        context: { transport: "cloudflare", kind, errorCode: cf.code },
      });
      await recordEmailEvent({ kind, to: message.to, transport: smtp.transport, sent: backup.sent, code: backup.sent ? undefined : backup.code });
      return backup;
    }
    await captureError(cf.error, { severity: "critical", category: "email", context: { transport: "cloudflare", kind, errorCode: cf.code } });
    await recordEmailEvent({ kind, to: message.to, transport: "cloudflare", sent: false, code: cf.code, detail });
    return { sent: false, code: cf.code };
  }

  // 2/3. SMTP (Gmail, or Mailpit in development).
  if (smtp) {
    const outcome = await sendWithSmtp(smtp, message);
    // The company Gmail failed (login, daily limit): Cloudflare is the backup, so nothing is lost.
    if (!outcome.sent && smtp.transport === "smtp" && binding && !isDevelopment()) {
      await recordEmailEvent({ kind, to: message.to, transport: smtp.transport, sent: false, code: `${FALLBACK_PREFIX}${outcome.code}` });
      const cf = await sendWithCloudflare(binding, message);
      if (!cf.sent) await captureError(cf.error, { severity: "critical", category: "email", context: { transport: "cloudflare-backup", kind, errorCode: cf.code } });
      await recordEmailEvent({ kind, to: message.to, transport: "cloudflare", sent: cf.sent, code: cf.sent ? undefined : cf.code });
      return cf.sent ? { sent: true } : { sent: false, code: cf.code };
    }
    await recordEmailEvent({ kind, to: message.to, transport: smtp.transport, sent: outcome.sent, code: outcome.sent ? undefined : outcome.code });
    return outcome;
  }

  // 4. Cloudflare on its own.
  if (binding) {
    const cf = await sendWithCloudflare(binding, message);
    if (!cf.sent) await captureError(cf.error, { severity: "critical", category: "email", context: { transport: "cloudflare", kind, errorCode: cf.code } });
    await recordEmailEvent({ kind, to: message.to, transport: "cloudflare", sent: cf.sent, code: cf.sent ? undefined : cf.code });
    return cf.sent ? { sent: true } : { sent: false, code: cf.code };
  }

  await captureError(new Error("No email transport is configured (no SMTP_USER/SMTP_PASS and no EMAIL binding)"), {
    severity: "critical",
    category: "config",
    rootCause: "Set EMAIL_PROVIDER and the EMAIL binding in wrangler.jsonc, or SMTP_USER and SMTP_PASS as Worker secrets, or run the dev stack so Mailpit is used.",
  });
  await recordEmailEvent({ kind, to: message.to, transport: "none", sent: false, code: "E_NO_TRANSPORT" });
  return { sent: false, code: "E_NO_TRANSPORT" };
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
    `Questions? Reply to this email or write to ${SITE.email.support}.`,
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
<tr><td style="padding:16px 28px 24px;border-top:1px solid #23232b;font-size:12px;color:#85858f">${escapeHtml(SITE.slogan)} Questions? Reply to this email or write to <a href="mailto:${SITE.email.support}" style="color:#00e676">${SITE.email.support}</a>.</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}

export function verifyEmailMessage(to: string, name: string, url: string): OutgoingEmail {
  return {
    kind: "verify",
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

export function launchConfirmMessage(to: string, url: string): OutgoingEmail {
  return {
    kind: "launch-confirm",
    to,
    subject: `Confirm your place on the ${SITE.name} launch list`,
    ...layout(
      "One click to join the launch list",
      [
        "Someone, hopefully you, asked to hear from us about the launch and the topics they picked. Confirm it was you and we will add this address.",
        "The link works for 7 days.",
      ],
      { label: "Yes, add me to the list", url },
      "If this was not you, ignore this email: the address is not added and we will not write again.",
    ),
  };
}

export function alreadyRegisteredMessage(to: string, signInUrl: string, resetUrl: string): OutgoingEmail {
  return {
    kind: "already-registered",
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
    kind: "reset",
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
    kind: "password-changed",
    to,
    subject: `Your ${SITE.name} password was changed`,
    ...layout(
      "Your password was changed",
      ["The password for your account was just changed, and you were signed out on other devices."],
      { label: "This wasn't me — reset it", url: resetUrl },
    ),
  };
}

export function accountDeletedMessage(to: string): OutgoingEmail {
  return {
    kind: "account-deleted",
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
    kind: "inquiry",
    to,
    replyTo: (input.senderEmail.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.senderEmail)) ? input.senderEmail : undefined,
    subject: oneLine(`New ${input.formTitle.toLowerCase()}${name ? ` from ${name}` : ""}`),
    ...layout(
      input.formTitle,
      [...input.fields.filter((f) => f.value.trim()).map((f) => `${f.label}: ${f.value}`), "Reply to this email to answer them directly."],
      { label: "Open it in the admin inbox", url: input.adminUrl },
    ),
  };
}
