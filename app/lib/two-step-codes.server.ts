// Sign-in codes delivered by email or by text message, as alternatives to an
// authenticator app (lib/twofactor.server.ts).
//
//   • Email: the site makes a random 6-digit code, sends it to the account's
//     email address, and keeps only a keyed hash (HMAC with SESSION_SECRET).
//   • Text: Twilio Verify sends the code and checks it; the site never sees
//     it. Text messages stay off until the owner adds the three TWILIO_*
//     secrets in Cloudflare.
//   • Discord: the company's bot sends the code as a direct message to the
//     Discord account linked to the person's team account (only a keyed hash
//     is kept). Needs DISCORD_BOT_TOKEN; the person must share a server with
//     the bot or allow DMs from it.
//
// Every code works once, for 10 minutes, with 5 tries. Sending is limited per
// person and per connection so the feature cannot be used to flood an inbox
// or a phone, or to run up a text-message bill.

import { env } from "~/lib/env.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import { sendEmail, twoStepCodeMessage } from "~/lib/email.server";
import { rateLimit, waitText } from "~/lib/ratelimit.server";
import { hmacHex, ipHash, timingSafeEqual } from "~/lib/security.server";

export type CodeChannel = "email" | "sms" | "discord";
export type CodePurpose = "signin" | "enroll_email" | "enroll_sms" | "enroll_discord" | "confirm";

const CODE_MINUTES = 10;
const MAX_TRIES = 5;

/** A uniformly random 6-digit code (no modulo bias). */
export function newNumericCode(): string {
  const limit = 4_294_000_000; // largest multiple of 1,000,000 below 2^32
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return String(buf[0] % 1_000_000).padStart(6, "0");
  }
}

const codeHash = (userId: number, purpose: CodePurpose, code: string) => hmacHex(`login-code:${userId}:${purpose}:${code}`);

// ── Phone numbers ────────────────────────────────────────────────────────────

/** A phone number in international form (+15125550142), or null if it is not one. US numbers may be typed without +1. */
export function normalisePhone(input: string): string | null {
  const trimmed = input.trim();
  const digits = trimmed.replace(/[^\d]/g, "");
  if (trimmed.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/** "•••• 0142", so a number is never shown in full after it is saved. */
export const maskPhone = (phone: string | null) => (phone ? `•••• ${phone.slice(-4)}` : "");

/** "h•••@gmail.com" */
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  return domain ? `${name.slice(0, 1)}•••@${domain}` : email;
}

// ── Twilio Verify (text messages) ────────────────────────────────────────────

type TwilioConfig = { accountSid: string; authToken: string; serviceSid: string };

function twilioConfig(): TwilioConfig | null {
  const vars = env as unknown as Record<string, unknown>;
  const accountSid = vars.TWILIO_ACCOUNT_SID;
  const authToken = vars.TWILIO_AUTH_TOKEN;
  const serviceSid = vars.TWILIO_VERIFY_SERVICE_SID;
  if (typeof accountSid !== "string" || typeof authToken !== "string" || typeof serviceSid !== "string") return null;
  if (!/^AC[0-9a-f]{32}$/i.test(accountSid) || !/^VA[0-9a-f]{32}$/i.test(serviceSid) || authToken.length < 16) return null;
  return { accountSid, authToken, serviceSid };
}

/** Whether text-message codes can be used at all (the Twilio secrets are set). */
export const smsAvailable = () => twilioConfig() !== null;

async function twilio(path: "Verifications" | "VerificationCheck", body: Record<string, string>): Promise<Record<string, unknown> | null> {
  const config = twilioConfig();
  if (!config) return null;
  try {
    const response = await fetch(`https://verify.twilio.com/v2/Services/${config.serviceSid}/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${config.accountSid}:${config.authToken}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(body),
    });
    // A wrong code is a 404 from VerificationCheck once the verification is used up or expired.
    if (!response.ok) {
      if (response.status !== 404) console.error("twilio verify", path, response.status);
      return null;
    }
    return (await response.json()) as Record<string, unknown>;
  } catch (error) {
    console.error("twilio verify unreachable", error);
    return null;
  }
}

// ── Discord (direct message from the company's bot) ──────────────────────────

function discordBotToken(): string | null {
  const token = (env as unknown as Record<string, unknown>).DISCORD_BOT_TOKEN;
  return typeof token === "string" && token.length > 50 ? token : null;
}

export const discordDmAvailable = () => discordBotToken() !== null;

/** "Discord (Name)" so the exact account is never spelled out. */
export const maskDiscord = (label: string) => `Discord (${label})`;

async function discordDm(userDiscordId: string, content: string): Promise<boolean> {
  const token = discordBotToken();
  if (!token || !/^\d{15,25}$/.test(userDiscordId)) return false;
  const headers = { Authorization: `Bot ${token}`, "Content-Type": "application/json" };
  try {
    const channel = await fetch("https://discord.com/api/v10/users/@me/channels", {
      method: "POST",
      headers,
      body: JSON.stringify({ recipient_id: userDiscordId }),
    });
    if (!channel.ok) {
      console.error("discord dm channel", channel.status);
      return false;
    }
    const { id } = (await channel.json()) as { id?: string };
    if (!id) return false;
    const sent = await fetch(`https://discord.com/api/v10/channels/${id}/messages`, {
      method: "POST",
      headers,
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    });
    if (!sent.ok) console.error("discord dm send", sent.status);
    return sent.ok;
  } catch (error) {
    console.error("discord unreachable", error);
    return false;
  }
}

// ── Sending ──────────────────────────────────────────────────────────────────

export type SendResult = { ok: true; to: string } | { ok: false; message: string };

/**
 * Sends a code. Earlier unused codes for the same purpose and channel stop
 * working, so only the newest one counts.
 */
export async function sendCode(
  request: Request,
  user: { id: number; email: string; name: string },
  purpose: CodePurpose,
  channel: CodeChannel,
  destination: string,
): Promise<SendResult> {
  const perPerson = await rateLimit("two-step-send-user", String(user.id), 3, 15 * 60);
  const perVisitor = perPerson.allowed ? await rateLimit("two-step-send-ip", await ipHash(request), 6, 15 * 60) : perPerson;
  if (!perPerson.allowed || !perVisitor.allowed) {
    const wait = (perPerson.allowed ? perVisitor : perPerson).retryAfterSeconds;
    return { ok: false, message: `Too many codes sent. Try again ${waitText(wait)}.` };
  }

  const now = new Date();
  const expires = new Date(now.getTime() + CODE_MINUTES * 60_000).toISOString();
  await run("DELETE FROM login_codes WHERE (user_id = ? AND purpose = ? AND channel = ?) OR expires_at <= ?", user.id, purpose, channel, now.toISOString());

  if (channel === "email") {
    const code = newNumericCode();
    await run(
      "INSERT INTO login_codes (user_id, purpose, channel, destination, code_hash, tries, created_at, expires_at) VALUES (?, ?, 'email', ?, ?, 0, ?, ?)",
      user.id,
      purpose,
      destination,
      await codeHash(user.id, purpose, code),
      now.toISOString(),
      expires,
    );
    const sent = await sendEmail(twoStepCodeMessage(destination, user.name, code, purpose === "signin"));
    if (!sent.sent) {
      await run("DELETE FROM login_codes WHERE user_id = ? AND purpose = ? AND channel = 'email'", user.id, purpose);
      return { ok: false, message: "The email could not be sent right now. Use another way to get your code." };
    }
    return { ok: true, to: maskEmail(destination) };
  }

  if (channel === "discord") {
    // destination is the linked Discord user id.
    const code = newNumericCode();
    await run(
      "INSERT INTO login_codes (user_id, purpose, channel, destination, code_hash, tries, created_at, expires_at) VALUES (?, ?, 'discord', ?, ?, 0, ?, ?)",
      user.id,
      purpose,
      destination,
      await codeHash(user.id, purpose, code),
      now.toISOString(),
      expires,
    );
    const what = purpose === "signin" ? "sign-in" : "verification";
    const ok = await discordDm(
      destination,
      `Your Retreats Canna Co. ${what} code is **${code}**. It works once, for 10 minutes. Nobody from the company will ever ask you for it.`,
    );
    if (!ok) {
      await run("DELETE FROM login_codes WHERE user_id = ? AND purpose = ? AND channel = 'discord'", user.id, purpose);
      return { ok: false, message: "The Discord message could not be sent. Make sure you share a server with the Retreats bot and allow direct messages from it." };
    }
    return { ok: true, to: "your Discord DMs" };
  }

  if (!smsAvailable()) return { ok: false, message: "Text messages are not connected yet." };
  const started = await twilio("Verifications", { To: destination, Channel: "sms" });
  if (!started) return { ok: false, message: "The text could not be sent right now. Check the number, or use another way to get your code." };
  await run(
    "INSERT INTO login_codes (user_id, purpose, channel, destination, code_hash, tries, created_at, expires_at) VALUES (?, ?, 'sms', ?, NULL, 0, ?, ?)",
    user.id,
    purpose,
    destination,
    now.toISOString(),
    expires,
  );
  return { ok: true, to: maskPhone(destination) };
}

// ── Checking ─────────────────────────────────────────────────────────────────

type CodeRow = { id: number; channel: CodeChannel; destination: string; code_hash: string | null; tries: number; expires_at: string };

/** Which channels have a live code waiting for this person and purpose (for the page to show). */
export async function pendingChannels(userId: number, purpose: CodePurpose): Promise<{ channel: CodeChannel; to: string }[]> {
  const rows = await all<{ channel: CodeChannel; destination: string }>(
    "SELECT channel, destination FROM login_codes WHERE user_id = ? AND purpose = ? AND expires_at > ? AND tries < ? ORDER BY id DESC",
    userId,
    purpose,
    nowIso(),
    MAX_TRIES,
  );
  return rows.map((r) => ({
    channel: r.channel,
    to: r.channel === "email" ? maskEmail(r.destination) : r.channel === "sms" ? maskPhone(r.destination) : "your Discord DMs",
  }));
}

/**
 * Checks a typed code against the live codes for this purpose (newest first)
 * on the allowed channels. On a match the code is used up and the channel and
 * destination are returned; otherwise every live code loses a try.
 */
export async function checkCode(
  userId: number,
  purpose: CodePurpose,
  input: string,
  allowed: readonly CodeChannel[],
): Promise<{ channel: CodeChannel; destination: string } | null> {
  const code = input.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code) || !allowed.length) return null;
  const rows = await all<CodeRow>(
    `SELECT id, channel, destination, code_hash, tries, expires_at FROM login_codes
     WHERE user_id = ? AND purpose = ? AND expires_at > ? AND tries < ? ORDER BY id DESC`,
    userId,
    purpose,
    nowIso(),
    MAX_TRIES,
  );
  const live = rows.filter((r) => allowed.includes(r.channel));
  if (!live.length) return null;

  for (const row of live) {
    let ok = false;
    if ((row.channel === "email" || row.channel === "discord") && row.code_hash) {
      ok = timingSafeEqual(row.code_hash, await codeHash(userId, purpose, code));
    } else if (row.channel === "sms") {
      const result = await twilio("VerificationCheck", { To: row.destination, Code: code });
      ok = result?.status === "approved";
    }
    if (ok) {
      // Only one request can use a code, even if two arrive at once.
      const used = await run("DELETE FROM login_codes WHERE id = ?", row.id);
      return used.changes ? { channel: row.channel, destination: row.destination } : null;
    }
  }
  for (const row of live) {
    await run("UPDATE login_codes SET tries = tries + 1 WHERE id = ?", row.id);
  }
  return null;
}

/** Forgets every waiting code for a person (when two-step is reset or turned off). */
export async function clearCodes(userId: number): Promise<void> {
  await run("DELETE FROM login_codes WHERE user_id = ?", userId);
}

export async function liveCodeCount(userId: number): Promise<number> {
  return (await first<{ n: number }>("SELECT COUNT(*) n FROM login_codes WHERE user_id = ? AND expires_at > ?", userId, nowIso()))?.n ?? 0;
}
