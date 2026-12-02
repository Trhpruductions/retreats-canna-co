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
// Everyone must use it: every team account (enforced in the admin layout's
// middleware) and every member account (enforced by requireMember). Codes come
// only from an authenticator app; nothing is sent by email, text or chat.

import { decryptField, encryptField, encryptionConfigured, isEncrypted } from "~/lib/crypto.server";
import qrcode from "qrcode-generator";

import { all, first, nowIso, run } from "~/lib/db.server";
import { readCookie, writeCookie, clearCookie } from "~/lib/http.server";
import { isHttps } from "~/lib/env.server";
import { rateLimit, waitText } from "~/lib/ratelimit.server";
import { ipHash, randomToken, sha256Hex, timingSafeEqual } from "~/lib/security.server";
import { SITE } from "~/lib/site";
import { ROLES, type Role } from "~/lib/admin/labels";

/** Every team role must use two-step sign-in. */
export const TWO_STEP_REQUIRED_ROLES: readonly Role[] = ROLES;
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

// ── Whose two-step state: a team account or a member account ────────────────
// Both keep the same four columns; only the table differs. The table name is
// never taken from input.

export type AccountKind = "user" | "member";
const TABLE: Record<AccountKind, "users" | "members"> = { user: "users", member: "members" };

type TwoStepRow = { totp_secret: string | null; totp_enabled: number; totp_last_step: number; recovery_codes: string };

/**
 * The Authy secret is encrypted at rest (crypto.server.ts). Reading a secret
 * still stored in plain text encrypts it in place, so existing accounts are
 * protected without anyone setting Authy up again.
 */
async function stateFor(kind: AccountKind, id: number): Promise<TwoStepRow | null> {
  const row = await first<TwoStepRow>(`SELECT totp_secret, totp_enabled, totp_last_step, recovery_codes FROM ${TABLE[kind]} WHERE id = ?`, id);
  if (!row?.totp_secret) return row;
  const stored = row.totp_secret;
  const secret = await decryptField(stored);
  if (!isEncrypted(stored) && encryptionConfigured()) {
    await run(`UPDATE ${TABLE[kind]} SET totp_secret = ? WHERE id = ? AND totp_secret = ?`, await encryptField(secret), id, stored);
  }
  return { ...row, totp_secret: secret };
}

export async function isTwoStepOn(id: number, kind: AccountKind = "user"): Promise<boolean> {
  return (await stateFor(kind, id))?.totp_enabled === 1;
}

export async function remainingRecoveryCodes(id: number, kind: AccountKind = "user"): Promise<number> {
  const row = await stateFor(kind, id);
  try {
    return (JSON.parse(row?.recovery_codes || "[]") as string[]).length;
  } catch {
    return 0;
  }
}

/** Starts (or restarts) setup: a fresh secret, not yet switched on. Refused while it is on. */
export async function beginEnrolment(id: number, kind: AccountKind = "user"): Promise<string | null> {
  if (await isTwoStepOn(id, kind)) return null;
  const secret = newSecret();
  await run(`UPDATE ${TABLE[kind]} SET totp_secret = ?, totp_enabled = 0, totp_last_step = 0, updated_at = ? WHERE id = ? AND totp_enabled = 0`, await encryptField(secret), nowIso(), id);
  return secret;
}

/** The secret being set up, if setup has started and is not finished. */
export async function pendingSecret(id: number, kind: AccountKind = "user"): Promise<string | null> {
  const row = await stateFor(kind, id);
  return row && row.totp_enabled === 0 && row.totp_secret ? row.totp_secret : null;
}

/** Finishes setup when the app's code is right. Returns ten new recovery codes to show once, or null. */
export async function confirmEnrolment(id: number, code: string, kind: AccountKind = "user"): Promise<string[] | null> {
  const row = await stateFor(kind, id);
  if (!row?.totp_secret || row.totp_enabled === 1) return null;
  const step = await matchingStep(row.totp_secret, code, row.totp_last_step);
  if (step === null) return null;
  const codes = newRecoveryCodes();
  const on = await run(
    `UPDATE ${TABLE[kind]} SET totp_enabled = 1, totp_last_step = ?, recovery_codes = ?, updated_at = ? WHERE id = ? AND totp_enabled = 0`,
    step,
    await hashRecoveryCodes(codes),
    nowIso(),
    id,
  );
  return on.changes ? codes : null;
}

/**
 * Checks a code from the app, or one of the recovery codes (which is then
 * used up). Returns how it matched, or null.
 */
export async function verifySecondStep(id: number, input: string, kind: AccountKind = "user"): Promise<"app" | "recovery" | null> {
  const row = await stateFor(kind, id);
  if (!row || row.totp_enabled !== 1 || !row.totp_secret) return null;

  const step = await matchingStep(row.totp_secret, input, row.totp_last_step);
  if (step !== null) {
    // Only one sign-in can claim a step, even if two arrive at once.
    const claimed = await run(`UPDATE ${TABLE[kind]} SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?`, step, id, step);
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
  const used = await run(`UPDATE ${TABLE[kind]} SET recovery_codes = ? WHERE id = ? AND recovery_codes = ?`, JSON.stringify(rest), id, row.recovery_codes);
  return used.changes ? "recovery" : null;
}

/** New recovery codes (the old ones stop working). The caller checks the person's password first. */
export async function regenerateRecoveryCodes(id: number, kind: AccountKind = "user"): Promise<string[] | null> {
  if (!(await isTwoStepOn(id, kind))) return null;
  const codes = newRecoveryCodes();
  await run(`UPDATE ${TABLE[kind]} SET recovery_codes = ?, updated_at = ? WHERE id = ?`, await hashRecoveryCodes(codes), nowIso(), id);
  return codes;
}

/** Forgets the app and the recovery codes (lost phone, reset by an owner or admin). Setup is then required again. */
export async function clearTwoStep(id: number, kind: AccountKind = "user"): Promise<void> {
  await run(`UPDATE ${TABLE[kind]} SET totp_secret = NULL, totp_enabled = 0, totp_last_step = 0, recovery_codes = '', updated_at = ? WHERE id = ?`, nowIso(), id);
}

// ── The pause between password and code ─────────────────────────────────────
// After a correct password the person is not signed in yet. They get a
// short-lived, single-use "challenge" (cookie + hashed row) that only lets
// them type a code, five tries at most, from the same connection.

const CHALLENGE_MINUTES = 5;
const MAX_TRIES = 5;
const CHALLENGE: Record<AccountKind, { table: string; column: string; cookie: string }> = {
  user: { table: "login_challenges", column: "user_id", cookie: "rcc_2step" },
  member: { table: "member_login_challenges", column: "member_id", cookie: "rcc_m2step" },
};
const challengeCookieName = (request: Request, kind: AccountKind) => (isHttps(request) ? `__Host-${CHALLENGE[kind].cookie}` : CHALLENGE[kind].cookie);

export async function startChallenge(request: Request, id: number, next: string, kind: AccountKind = "user"): Promise<string> {
  const c = CHALLENGE[kind];
  const token = randomToken(32);
  const now = new Date();
  await run(`DELETE FROM ${c.table} WHERE expires_at <= ? OR ${c.column} = ?`, now.toISOString(), id);
  await run(
    `INSERT INTO ${c.table} (token_hash, ${c.column}, next, tries, ip_hash, created_at, expires_at) VALUES (?, ?, ?, 0, ?, ?, ?)`,
    await sha256Hex(token),
    id,
    next,
    await ipHash(request),
    now.toISOString(),
    new Date(now.getTime() + CHALLENGE_MINUTES * 60_000).toISOString(),
  );
  return writeCookie(request, challengeCookieName(request, kind), token, { maxAgeSeconds: CHALLENGE_MINUTES * 60, sameSite: "Strict" });
}

export type Challenge = { kind: AccountKind; tokenHash: string; userId: number; next: string; tries: number };

/** The challenge this browser holds, if it is still valid and from the same connection. */
export async function readChallenge(request: Request, kind: AccountKind = "user"): Promise<Challenge | null> {
  const c = CHALLENGE[kind];
  const token = readCookie(request, challengeCookieName(request, kind));
  if (!token || token.length < 20) return null;
  const tokenHash = await sha256Hex(token);
  const row = await first<{ id: number; next: string; tries: number; ip_hash: string; expires_at: string }>(
    `SELECT ${c.column} AS id, next, tries, ip_hash, expires_at FROM ${c.table} WHERE token_hash = ?`,
    tokenHash,
  );
  if (!row || row.expires_at <= nowIso() || row.tries >= MAX_TRIES) return null;
  if (row.ip_hash !== (await ipHash(request))) return null;
  return { kind, tokenHash, userId: row.id, next: row.next, tries: row.tries };
}

/** Counts a wrong code; after the fifth the challenge is gone and the password must be entered again. */
export async function failChallenge(challenge: Challenge): Promise<number> {
  const c = CHALLENGE[challenge.kind];
  await run(`UPDATE ${c.table} SET tries = tries + 1 WHERE token_hash = ?`, challenge.tokenHash);
  const left = MAX_TRIES - (challenge.tries + 1);
  if (left <= 0) await run(`DELETE FROM ${c.table} WHERE token_hash = ?`, challenge.tokenHash);
  return Math.max(0, left);
}

export async function endChallenge(request: Request, challenge: Challenge | null, kind: AccountKind = "user"): Promise<string> {
  if (challenge) await run(`DELETE FROM ${CHALLENGE[challenge.kind].table} WHERE token_hash = ?`, challenge.tokenHash);
  return clearCookie(request, challengeCookieName(request, challenge?.kind ?? kind));
}

/** Limits code guessing per connection, across challenges and password resets. */
export async function codeAttemptAllowed(request: Request): Promise<{ allowed: true } | { allowed: false; message: string }> {
  const limit = await rateLimit("two-step-ip", await ipHash(request), 10, 15 * 60);
  return limit.allowed ? { allowed: true } : { allowed: false, message: `Too many code attempts. Try again ${waitText(limit.retryAfterSeconds)}.` };
}

/** Everyone with two-step on, for the Users screen. */
export async function twoStepStatus(): Promise<Map<number, boolean>> {
  const rows = await all<{ id: number; on: number }>("SELECT id, totp_enabled AS on FROM users");
  return new Map(rows.map((r) => [r.id, r.on === 1]));
}
