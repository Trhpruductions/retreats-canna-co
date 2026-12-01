// Two-step sign-in: a 6-digit code from an authenticator app (Google
// Authenticator, Microsoft Authenticator, Authy, 1Password…), after the
// password. A stolen or guessed password alone can no longer open the admin.
//
// Standard TOTP (RFC 6238): HMAC-SHA1, 30-second steps, 6 digits. A code is
// accepted for the step before and after the current one (clock drift), and
// never twice: the last step used is stored, so a code seen over a shoulder
// cannot be replayed. Each person also gets ten single-use recovery codes for
// a lost phone; only their SHA-256 hashes are stored.
//
// Owners and admins must use it (enforced in the admin layout's middleware).

import qrcode from "qrcode-generator";

import { all, first, nowIso, run } from "~/lib/db.server";
import { readCookie, writeCookie, clearCookie } from "~/lib/http.server";
import { isHttps } from "~/lib/env.server";
import { rateLimit, waitText } from "~/lib/ratelimit.server";
import { ipHash, randomToken, sha256Hex, timingSafeEqual } from "~/lib/security.server";
import { SITE } from "~/lib/site";
import { checkCode, clearCodes, discordDmAvailable, smsAvailable, type CodeChannel } from "~/lib/two-step-codes.server";
import type { Role } from "~/lib/admin/labels";

/** Roles that may not use the admin area without two-step sign-in. */
export const TWO_STEP_REQUIRED_ROLES: readonly Role[] = ["owner", "admin"];
export const twoStepRequired = (role: Role) => TWO_STEP_REQUIRED_ROLES.includes(role);

/**
 * Whether a request is for "My account", the one admin page open to someone
 * who still has to choose a password or set up two-step sign-in. In-app
 * navigation asks for "/admin/account.data" (React Router's data request), so
 * that must count too, or the redirect would loop and the page's own forms
 * could never be sent.
 */
export function isAccountPath(pathname: string): boolean {
  const path = pathname.replace(/\.data$/, "").replace(/\/+$/, "");
  return path === "/admin/account";
}

const STEP_SECONDS = 30;
const DIGITS = 6;
const RECOVERY_CODE_COUNT = 10;

// ── Base32 (RFC 4648), the format authenticator apps expect ──────────────────

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Uint8Array {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    value = (value << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

// ── Codes ────────────────────────────────────────────────────────────────────

/** The 6-digit code for one 30-second step. */
export async function codeForStep(secretBase32: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", base32Decode(secretBase32) as BufferSource, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const counter = new Uint8Array(8);
  let n = step;
  for (let i = 7; i >= 0; i -= 1) {
    counter[i] = n & 255;
    n = Math.floor(n / 256);
  }
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const offset = mac[mac.length - 1] & 15;
  const binary = ((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 10 ** DIGITS).padStart(DIGITS, "0");
}

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP_SECONDS);

/**
 * The step a code belongs to (now, or one step either side), or null. Steps at
 * or before `lastUsedStep` are refused, so no code works twice.
 */
export async function matchingStep(secretBase32: string, code: string, lastUsedStep: number, now = Date.now()): Promise<number | null> {
  const digits = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(digits)) return null;
  const step = currentStep(now);
  for (const candidate of [step - 1, step, step + 1]) {
    if (candidate <= lastUsedStep) continue;
    if (timingSafeEqual(await codeForStep(secretBase32, candidate), digits)) return candidate;
  }
  return null;
}

export function newSecret(): string {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

/** What the authenticator app reads from the QR code. */
export function otpauthUri(secretBase32: string, email: string): string {
  const issuer = SITE.name;
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

/** The QR code as an image address (drawn on the server; no script involved). */
export function qrDataUrl(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createDataURL(5, 4);
}

/** The setup key split into groups of four, easier to type by hand. */
export const groupedKey = (secret: string) => secret.replace(/(.{4})/g, "$1 ").trim();

// ── Recovery codes ───────────────────────────────────────────────────────────

const normaliseRecovery = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, "");

export function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const raw = base32Encode(crypto.getRandomValues(new Uint8Array(8))).toLowerCase().slice(0, 12);
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
  });
}

async function hashRecovery(code: string): Promise<string> {
  return sha256Hex(`recovery:${normaliseRecovery(code)}`);
}

export async function hashRecoveryCodes(codes: string[]): Promise<string> {
  return JSON.stringify(await Promise.all(codes.map(hashRecovery)));
}

// ── The person's two-step state ──────────────────────────────────────────────

type TwoStepRow = {
  totp_secret: string | null;
  totp_enabled: number;
  totp_last_step: number;
  recovery_codes: string;
  email_2fa: number;
  sms_2fa: number;
  discord_2fa: number;
  phone: string | null;
  email: string;
};

async function stateFor(userId: number): Promise<TwoStepRow | null> {
  return first<TwoStepRow>(
    "SELECT totp_secret, totp_enabled, totp_last_step, recovery_codes, email_2fa, sms_2fa, discord_2fa, phone, email FROM users WHERE id = ?",
    userId,
  );
}

// ── Which ways a person can receive a code ───────────────────────────────────

export type TwoStepMethod = "app" | "email" | "sms" | "discord";
export type TwoStepMethods = Record<TwoStepMethod, boolean>;

export async function methodsFor(userId: number): Promise<TwoStepMethods & { phone: string | null; discordId: string | null }> {
  const row = await stateFor(userId);
  const discordId = await linkedDiscordId(userId);
  return {
    app: row?.totp_enabled === 1,
    email: row?.email_2fa === 1,
    sms: row?.sms_2fa === 1,
    discord: row?.discord_2fa === 1 && discordId !== null,
    phone: row?.phone ?? null,
    discordId,
  };
}

/** The Discord account linked to this team account, if any (its user id). */
export async function linkedDiscordId(userId: number): Promise<string | null> {
  const row = await first<{ subject: string }>("SELECT subject FROM oauth_identities WHERE provider = 'discord' AND account_type = 'user' AND account_id = ?", userId);
  return row?.subject ?? null;
}

/** Turns on Discord codes once the person types the code the bot sent to their linked Discord account. */
export async function confirmDiscordMethod(userId: number, code: string): Promise<{ recoveryCodes: string[] | null } | null> {
  const discordId = await linkedDiscordId(userId);
  if (!discordId) return null;
  const match = await checkCode(userId, "enroll_discord", code, ["discord"]);
  if (!match || match.destination !== discordId) return null;
  await run("UPDATE users SET discord_2fa = 1, updated_at = ? WHERE id = ?", nowIso(), userId);
  return { recoveryCodes: await ensureRecoveryCodes(userId) };
}

/** Recovery codes are made with the first method a person turns on, never silently replaced. Returns new codes, or null if some already exist. */
async function ensureRecoveryCodes(userId: number): Promise<string[] | null> {
  const row = await stateFor(userId);
  let existing: string[] = [];
  try {
    existing = JSON.parse(row?.recovery_codes || "[]") as string[];
  } catch {
    existing = [];
  }
  if (existing.length) return null;
  const codes = newRecoveryCodes();
  await run("UPDATE users SET recovery_codes = ?, updated_at = ? WHERE id = ?", await hashRecoveryCodes(codes), nowIso(), userId);
  return codes;
}

/**
 * Turns on email codes once the person types the code that was emailed to
 * their account address. Returns { recoveryCodes } (new codes, or null if
 * they already had some), or null when the code is wrong.
 */
export async function confirmEmailMethod(userId: number, code: string): Promise<{ recoveryCodes: string[] | null } | null> {
  const row = await stateFor(userId);
  if (!row) return null;
  const match = await checkCode(userId, "enroll_email", code, ["email"]);
  // The code must have gone to the address the account uses now.
  if (!match || match.destination.toLowerCase() !== row.email.toLowerCase()) return null;
  await run("UPDATE users SET email_2fa = 1, updated_at = ? WHERE id = ?", nowIso(), userId);
  return { recoveryCodes: await ensureRecoveryCodes(userId) };
}

/** Turns on text-message codes for the number the code was sent to. */
export async function confirmSmsMethod(userId: number, code: string): Promise<{ recoveryCodes: string[] | null; phone: string } | null> {
  const match = await checkCode(userId, "enroll_sms", code, ["sms"]);
  if (!match) return null;
  await run("UPDATE users SET sms_2fa = 1, phone = ?, updated_at = ? WHERE id = ?", match.destination, nowIso(), userId);
  return { recoveryCodes: await ensureRecoveryCodes(userId), phone: match.destination };
}

/**
 * Turns one method off. Someone whose role needs two-step sign-in must keep
 * at least one other method on. (The caller checks the person's password.)
 */
export async function turnOffMethod(userId: number, method: TwoStepMethod, required: boolean): Promise<{ ok: true } | { ok: false; message: string }> {
  const m = await methodsFor(userId);
  if (!m[method]) return { ok: false, message: "That method is already off." };
  const all: TwoStepMethod[] = ["app", "email", "sms", "discord"];
  const left = all.filter((k) => k !== method && m[k]).length;
  if (required && left === 0) return { ok: false, message: "Your role needs two-step sign-in. Turn on another method first." };
  const now = nowIso();
  if (method === "app") await run("UPDATE users SET totp_secret = NULL, totp_enabled = 0, totp_last_step = 0, updated_at = ? WHERE id = ?", now, userId);
  if (method === "email") await run("UPDATE users SET email_2fa = 0, updated_at = ? WHERE id = ?", now, userId);
  if (method === "sms") await run("UPDATE users SET sms_2fa = 0, phone = NULL, updated_at = ? WHERE id = ?", now, userId);
  if (method === "discord") await run("UPDATE users SET discord_2fa = 0, updated_at = ? WHERE id = ?", now, userId);
  // With every method off, the recovery codes go too.
  if (left === 0) await run("UPDATE users SET recovery_codes = '' WHERE id = ?", userId);
  return { ok: true };
}

export async function remainingRecoveryCodes(userId: number): Promise<number> {
  const row = await stateFor(userId);
  try {
    return (JSON.parse(row?.recovery_codes || "[]") as string[]).length;
  } catch {
    return 0;
  }
}

/** Starts (or restarts) setup: a fresh secret, not yet switched on. */
export async function beginEnrolment(userId: number): Promise<string> {
  const secret = newSecret();
  await run("UPDATE users SET totp_secret = ?, totp_enabled = 0, totp_last_step = 0, updated_at = ? WHERE id = ?", secret, nowIso(), userId);
  return secret;
}

/** The secret being set up, if setup has started and is not finished. */
export async function pendingSecret(userId: number): Promise<string | null> {
  const row = await stateFor(userId);
  return row && row.totp_enabled === 0 && row.totp_secret ? row.totp_secret : null;
}

/**
 * Finishes app setup when the code from the app is right. Returns the
 * recovery codes to show once (an empty list when the person already had
 * some from another method), or null when the code is wrong.
 */
export async function confirmEnrolment(userId: number, code: string): Promise<string[] | null> {
  const row = await stateFor(userId);
  if (!row?.totp_secret || row.totp_enabled === 1) return null;
  const step = await matchingStep(row.totp_secret, code, row.totp_last_step);
  if (step === null) return null;
  await run("UPDATE users SET totp_enabled = 1, totp_last_step = ?, updated_at = ? WHERE id = ?", step, nowIso(), userId);
  return (await ensureRecoveryCodes(userId)) ?? [];
}

/**
 * Checks a sign-in code: a 6-digit code from the app, a code sent by email or
 * text (only for methods the person has turned on, and only after one was
 * requested), or one of the recovery codes (which is then used up). Returns
 * how it matched, or null.
 */
export async function verifySecondStep(userId: number, input: string, excluded: readonly CodeChannel[] = []): Promise<"app" | "email" | "sms" | "discord" | "recovery" | null> {
  const row = await stateFor(userId);
  if (!row) return null;
  const discordId = row.discord_2fa === 1 ? await linkedDiscordId(userId) : null;
  const anyOn = row.totp_enabled === 1 || row.email_2fa === 1 || row.sms_2fa === 1 || discordId !== null;
  if (!anyOn) return null;

  if (row.totp_enabled === 1 && row.totp_secret) {
    const step = await matchingStep(row.totp_secret, input, row.totp_last_step);
    if (step !== null) {
      // Only one sign-in can claim a step, even if two arrive at once.
      const claimed = await run("UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?", step, userId, step);
      if (claimed.changes) return "app";
    }
  }

  const channels: CodeChannel[] = [];
  if (row.email_2fa === 1 && !excluded.includes("email")) channels.push("email");
  if (row.sms_2fa === 1) channels.push("sms");
  if (discordId && !excluded.includes("discord")) channels.push("discord");
  if (channels.length && /^\d{6}$/.test(input.replace(/\s+/g, ""))) {
    const match = await checkCode(userId, "signin", input, channels);
    if (match) {
      // A code only counts if it went to where the account says now.
      if (match.channel === "email" && match.destination.toLowerCase() === row.email.toLowerCase()) return "email";
      if (match.channel === "sms" && match.destination === row.phone) return "sms";
      if (match.channel === "discord" && match.destination === discordId) return "discord";
      return null;
    }
  }

  if (normaliseRecovery(input).length !== 12) return null;
  let hashes: string[] = [];
  try {
    hashes = JSON.parse(row.recovery_codes || "[]") as string[];
  } catch {
    return null;
  }
  const wanted = await hashRecovery(input);
  const index = hashes.findIndex((h) => timingSafeEqual(h, wanted));
  if (index < 0) return null;
  const rest = hashes.filter((_, i) => i !== index);
  const used = await run("UPDATE users SET recovery_codes = ? WHERE id = ? AND recovery_codes = ?", JSON.stringify(rest), userId, row.recovery_codes);
  return used.changes ? "recovery" : null;
}

/** New recovery codes (the old ones stop working). The caller checks the person's password first. */
export async function regenerateRecoveryCodes(userId: number): Promise<string[] | null> {
  const m = await methodsFor(userId);
  if (!m.app && !m.email && !m.sms && !m.discord) return null;
  const codes = newRecoveryCodes();
  await run("UPDATE users SET recovery_codes = ?, updated_at = ? WHERE id = ?", await hashRecoveryCodes(codes), nowIso(), userId);
  return codes;
}

/** Switches every two-step method off and forgets the secret and number (lost phone, owner reset). */
export async function clearTwoStep(userId: number): Promise<void> {
  await run(
    "UPDATE users SET totp_secret = NULL, totp_enabled = 0, totp_last_step = 0, email_2fa = 0, sms_2fa = 0, discord_2fa = 0, phone = NULL, recovery_codes = '', updated_at = ? WHERE id = ?",
    nowIso(),
    userId,
  );
  await clearCodes(userId);
}

// ── The pause between password and code ─────────────────────────────────────
// After a correct password the person is not signed in yet. They get a
// short-lived, single-use "challenge" (cookie + hashed row) that only lets
// them type a code, five tries at most.

const CHALLENGE_MINUTES = 5;
const MAX_TRIES = 5;
const challengeCookieName = (request: Request) => (isHttps(request) ? "__Host-rcc_2step" : "rcc_2step");

export type FirstStep = "password" | "discord" | "google";

/**
 * Code channels that cannot be the second step after this first step: a code
 * sent by Discord DM after a Discord login, or by email after a Google login,
 * would let one outside account supply both steps.
 */
export function excludedChannels(via: FirstStep): CodeChannel[] {
  if (via === "discord") return ["discord"];
  if (via === "google") return ["email"];
  return [];
}

/** Whether this person still has a second step that is not tied to how they started signing in. */
export async function hasSecondStepAfter(userId: number, via: FirstStep): Promise<boolean> {
  const m = await methodsFor(userId);
  const excluded = excludedChannels(via);
  return m.app || (m.sms && smsAvailable()) || (m.email && !excluded.includes("email")) || (m.discord && discordDmAvailable() && !excluded.includes("discord"));
}

export async function startChallenge(request: Request, userId: number, next: string, via: FirstStep = "password"): Promise<string> {
  const token = randomToken(32);
  const now = new Date();
  await run("DELETE FROM login_challenges WHERE expires_at <= ? OR user_id = ?", now.toISOString(), userId);
  await run(
    "INSERT INTO login_challenges (token_hash, user_id, next, tries, ip_hash, created_at, expires_at, via) VALUES (?, ?, ?, 0, ?, ?, ?, ?)",
    await sha256Hex(token),
    userId,
    next,
    await ipHash(request),
    now.toISOString(),
    new Date(now.getTime() + CHALLENGE_MINUTES * 60_000).toISOString(),
    via,
  );
  return writeCookie(request, challengeCookieName(request), token, { maxAgeSeconds: CHALLENGE_MINUTES * 60, sameSite: "Strict" });
}

export type Challenge = { tokenHash: string; userId: number; next: string; tries: number; via: FirstStep };

/** The challenge this browser holds, if it is still valid and from the same connection. */
export async function readChallenge(request: Request): Promise<Challenge | null> {
  const token = readCookie(request, challengeCookieName(request));
  if (!token || token.length < 20) return null;
  const tokenHash = await sha256Hex(token);
  const row = await first<{ user_id: number; next: string; tries: number; ip_hash: string; expires_at: string; via: string }>(
    "SELECT user_id, next, tries, ip_hash, expires_at, via FROM login_challenges WHERE token_hash = ?",
    tokenHash,
  );
  if (!row || row.expires_at <= nowIso() || row.tries >= MAX_TRIES) return null;
  if (row.ip_hash !== (await ipHash(request))) return null;
  const via: FirstStep = row.via === "discord" || row.via === "google" ? row.via : "password";
  return { tokenHash, userId: row.user_id, next: row.next, tries: row.tries, via };
}

/** Counts a wrong code; after the fifth the challenge is gone and the password must be entered again. */
export async function failChallenge(challenge: Challenge): Promise<number> {
  await run("UPDATE login_challenges SET tries = tries + 1 WHERE token_hash = ?", challenge.tokenHash);
  const left = MAX_TRIES - (challenge.tries + 1);
  if (left <= 0) await run("DELETE FROM login_challenges WHERE token_hash = ?", challenge.tokenHash);
  return Math.max(0, left);
}

export async function endChallenge(request: Request, challenge: Challenge | null): Promise<string> {
  if (challenge) await run("DELETE FROM login_challenges WHERE token_hash = ?", challenge.tokenHash);
  return clearCookie(request, challengeCookieName(request));
}

/** Limits code guessing per connection, across challenges. */
export async function codeAttemptAllowed(request: Request): Promise<{ allowed: true } | { allowed: false; message: string }> {
  const limit = await rateLimit("two-step-ip", await ipHash(request), 10, 15 * 60);
  return limit.allowed ? { allowed: true } : { allowed: false, message: `Too many code attempts. Try again ${waitText(limit.retryAfterSeconds)}.` };
}

/** Everyone with two-step on, for the Users screen. */
export async function twoStepStatus(): Promise<Map<number, boolean>> {
  const rows = await all<{ id: number; on: number }>("SELECT id, (totp_enabled = 1 OR email_2fa = 1 OR sms_2fa = 1 OR discord_2fa = 1) AS on FROM users");
  return new Map(rows.map((r) => [r.id, r.on === 1]));
}
