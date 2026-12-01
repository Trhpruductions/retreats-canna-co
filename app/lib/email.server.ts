// Outgoing email. Three ways out, chosen in this order:
//
//   1. SMTP_USER + SMTP_PASS set (production: the company Gmail with an app
//      password) → that mailbox, over SMTP. Gmail allows about 500 a day.
//   2. Running in development (npm run dev / the dev stack) → Mailpit on this
//      computer (127.0.0.1:1025, inbox at http://localhost:8025). Nothing
//      leaves the machine, so no test email can reach a real person.
//   3. Otherwise the Cloudflare EMAIL binding (free plan: verified addresses only).
//
// Every attempt is recorded (email_events) and every failure is captured with
// its cause (error_events), so a broken mailbox shows up on the monitoring
// page instead of silently swallowing sign-up and reset emails.

import { env } from "~/lib/env.server";
import { captureError, recordEmailEvent } from "~/lib/log.server";
import { SITE } from "~/lib/site";

export const FROM_ADDRESS = "no-reply@retreatscannaco.com";

export type EmailKind = "verify" | "already-registered" | "reset" | "password-changed" | "account-deleted" | "inquiry" | "test" | "other";
export type OutgoingEmail = { to: string; subject: string; text: string; html: string; replyTo?: string; kind?: EmailKind };

export type SendOutcome = { sent: true } | { sent: false; code: string };

export type SmtpConfig = { host: string; port: number; user: string; pass: string; from: string; transport: "smtp" | "mailpit" };

const isDevelopment = () => import.meta.env.MODE === "development";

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
  const smtp = smtpConfig();
  if (smtp) return smtp.transport;
  return (env as unknown as { EMAIL?: unknown }).EMAIL ? "cloudflare" : "none";
}
export const emailDeliveryMode = (): "own-mailbox" | "cloudflare" => (smtpConfig() ? "own-mailbox" : "cloudflare");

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

export async function sendEmail(message: OutgoingEmail): Promise<SendOutcome> {
  const kind = message.kind ?? "other";
  const smtp = smtpConfig();
  let outcome: SendOutcome;
  let transport: EmailTransport;
  if (smtp) {
    transport = smtp.transport;
    outcome = await sendWithSmtp(smtp, message);
  } else {
    transport = "cloudflare";
    const binding = (env as unknown as { EMAIL?: SendEmail }).EMAIL;
    if (!binding) {
      transport = "none";
      outcome = { sent: false, code: "E_NO_TRANSPORT" };
      await captureError(new Error("No email transport is configured (no SMTP_USER/SMTP_PASS and no EMAIL binding)"), {
        severity: "critical",
        category: "config",
        rootCause: "Set SMTP_USER and SMTP_PASS (Gmail app password) as Worker secrets, or run the dev stack so Mailpit is used.",
      });
    } else {
      try {
        await binding.send({
          from: { email: FROM_ADDRESS, name: SITE.name },
          to: message.to,
          ...(message.replyTo ? { replyTo: message.replyTo } : {}),
          subject: message.subject,
          text: message.text,
          html: message.html,
        });
        outcome = { sent: true };
      } catch (error) {
        const code = (error as { code?: string }).code ?? "E_UNKNOWN";
        await captureError(error, { severity: "critical", category: "email", context: { transport: "cloudflare", kind, errorCode: code } });
        outcome = { sent: false, code };
      }
    }
  }
  await recordEmailEvent({ kind, to: message.to, transport, sent: outcome.sent, code: outcome.sent ? undefined : outcome.code });
  return outcome;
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
    replyTo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.senderEmail) ? input.senderEmail : undefined,
    subject: oneLine(`New ${input.formTitle.toLowerCase()}${name ? ` from ${name}` : ""}`),
    ...layout(
      input.formTitle,
      [...input.fields.filter((f) => f.value.trim()).map((f) => `${f.label}: ${f.value}`), "Reply to this email to answer them directly."],
      { label: "Open it in the admin inbox", url: input.adminUrl },
    ),
  };
}
