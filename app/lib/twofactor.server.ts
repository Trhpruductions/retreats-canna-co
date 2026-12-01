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
import type { Role } from "~/lib/admin/labels";

/** Roles that may not use the admin area without two-step sign-in. */
export const TWO_STEP_REQUIRED_ROLES: readonly Role[] = ["owner", "admin"];
export const twoStepRequired = (role: Role) => TWO_STEP_REQUIRED_ROLES.includes(role);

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
};

async function stateFor(userId: number): Promise<TwoStepRow | null> {
  return first<TwoStepRow>("SELECT totp_secret, totp_enabled, totp_last_step, recovery_codes FROM users WHERE id = ?", userId);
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
 * Finishes setup when the code from the app is right. Returns the recovery
 * codes to show once, or null when the code is wrong.
 */
export async function confirmEnrolment(userId: number, code: string): Promise<string[] | null> {
  const row = await stateFor(userId);
  if (!row?.totp_secret || row.totp_enabled === 1) return null;
  const step = await matchingStep(row.totp_secret, code, row.totp_last_step);
  if (step === null) return null;
  const codes = newRecoveryCodes();
  await run(
    "UPDATE users SET totp_enabled = 1, totp_last_step = ?, recovery_codes = ?, updated_at = ? WHERE id = ?",
    step,
    await hashRecoveryCodes(codes),
    nowIso(),
    userId,
  );
  return codes;
}

/**
 * Checks a sign-in code: a 6-digit app code, or one of the recovery codes
 * (which is then used up). Returns how it matched, or null.
 */
export async function verifySecondStep(userId: number, input: string): Promise<"app" | "recovery" | null> {
  const row = await stateFor(userId);
  if (!row?.totp_secret || row.totp_enabled !== 1) return null;

  const step = await matchingStep(row.totp_secret, input, row.totp_last_step);
  if (step !== null) {
    // Only one sign-in can claim a step, even if two arrive at once.
    const claimed = await run("UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?", step, userId, step);
    return claimed.changes ? "app" : null;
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

/** New recovery codes (the old ones stop working). Needs a current app code. */
export async function regenerateRecoveryCodes(userId: number, code: string): Promise<string[] | null> {
  if ((await verifySecondStep(userId, code)) !== "app") return null;
  const codes = newRecoveryCodes();
  await run("UPDATE users SET recovery_codes = ?, updated_at = ? WHERE id = ?", await hashRecoveryCodes(codes), nowIso(), userId);
  return codes;
}

/** Switches two-step sign-in off and forgets the secret (lost phone, or leaving a role that needs it). */
export async function clearTwoStep(userId: number): Promise<void> {
  await run(
    "UPDATE users SET totp_secret = NULL, totp_enabled = 0, totp_last_step = 0, recovery_codes = '', updated_at = ? WHERE id = ?",
    nowIso(),
    userId,
  );
}

// ── The pause between password and code ─────────────────────────────────────
// After a correct password the person is not signed in yet. They get a
// short-lived, single-use "challenge" (cookie + hashed row) that only lets
// them type a code, five tries at most.

const CHALLENGE_MINUTES = 5;
const MAX_TRIES = 5;
const challengeCookieName = (request: Request) => (isHttps(request) ? "__Host-rcc_2step" : "rcc_2step");

export async function startChallenge(request: Request, userId: number, next: string): Promise<string> {
  const token = randomToken(32);
  const now = new Date();
  await run("DELETE FROM login_challenges WHERE expires_at <= ? OR user_id = ?", now.toISOString(), userId);
  await run(
    "INSERT INTO login_challenges (token_hash, user_id, next, tries, ip_hash, created_at, expires_at) VALUES (?, ?, ?, 0, ?, ?, ?)",
    await sha256Hex(token),
    userId,
    next,
    await ipHash(request),
    now.toISOString(),
    new Date(now.getTime() + CHALLENGE_MINUTES * 60_000).toISOString(),
  );
  return writeCookie(request, challengeCookieName(request), token, { maxAgeSeconds: CHALLENGE_MINUTES * 60, sameSite: "Strict" });
}

export type Challenge = { tokenHash: string; userId: number; next: string; tries: number };

/** The challenge this browser holds, if it is still valid and from the same connection. */
export async function readChallenge(request: Request): Promise<Challenge | null> {
  const token = readCookie(request, challengeCookieName(request));
  if (!token || token.length < 20) return null;
  const tokenHash = await sha256Hex(token);
  const row = await first<{ user_id: number; next: string; tries: number; ip_hash: string; expires_at: string }>(
    "SELECT user_id, next, tries, ip_hash, expires_at FROM login_challenges WHERE token_hash = ?",
    tokenHash,
  );
  if (!row || row.expires_at <= nowIso() || row.tries >= MAX_TRIES) return null;
  if (row.ip_hash !== (await ipHash(request))) return null;
  return { tokenHash, userId: row.user_id, next: row.next, tries: row.tries };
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
  const rows = await all<{ id: number; totp_enabled: number }>("SELECT id, totp_enabled FROM users");
  return new Map(rows.map((r) => [r.id, r.totp_enabled === 1]));
}
