// Cryptography the server relies on: random tokens, password hashing, signed
// form tokens, and the one-way hashing of visitor addresses. Everything uses
// the Web Crypto API, which is available on Cloudflare Workers and in Node.

import { env } from "~/lib/env.server";

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** An unguessable token (256 bits by default), safe to put in a cookie or address. */
export function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256Hex(input: string | ArrayBuffer | Uint8Array): Promise<string> {
  const data = typeof input === "string" ? encoder.encode(input) : input;
  return toHex(await crypto.subtle.digest("SHA-256", data as BufferSource));
}

/** Compares two strings without leaking, through timing, where they differ. */
export function timingSafeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

// ── The site's secret ────────────────────────────────────────────────────────

/**
 * SESSION_SECRET signs form tokens and scrambles visitor addresses. It must be
 * long, random and private: set it in .dev.vars locally and with
 * `wrangler secret put SESSION_SECRET` on Cloudflare. The site refuses to
 * handle sign-ins or forms without it rather than fall back to a weak value.
 */
function siteSecret(): string {
  const secret = env.SESSION_SECRET;
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("SESSION_SECRET is missing or too short. It needs at least 32 random characters.");
  }
  return secret;
}

let signingKey: Promise<CryptoKey> | null = null;
let signingKeyFor: string | null = null;

function hmacKey(): Promise<CryptoKey> {
  const secret = siteSecret();
  if (!signingKey || signingKeyFor !== secret) {
    signingKeyFor = secret;
    signingKey = crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  }
  return signingKey;
}

export async function hmacHex(message: string): Promise<string> {
  return toHex(await crypto.subtle.sign("HMAC", await hmacKey(), encoder.encode(message)));
}

// ── Visitor addresses ────────────────────────────────────────────────────────

/** The visitor's network address as Cloudflare reports it. "local" during development. */
export function clientIp(request: Request): string {
  return request.headers.get("CF-Connecting-IP")?.trim() || "local";
}

/**
 * A scrambled form of the visitor's address. It lets the site count attempts
 * and spot repeat senders without ever storing the address itself, and it
 * cannot be turned back into the address without the site's secret.
 */
/**
 * Waits until at least `ms` have passed since `started`, so a page answers in
 * the same time whether or not an email was sent (a faster "no account" answer
 * would reveal which addresses have accounts). Waiting uses no CPU time.
 */
export async function evenResponseTime(started: number, ms = 2500): Promise<void> {
  if (import.meta.env.MODE === "test") return;
  const left = ms - (Date.now() - started);
  if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
}

export async function ipHash(request: Request): Promise<string> {
  return (await hmacHex(`ip:${networkOf(clientIp(request))}`)).slice(0, 32);
}

/**
 * The address rate limits count by. One IPv6 connection usually controls a
 * whole /64 (18 quintillion addresses), so IPv6 is counted by its /64 network;
 * otherwise rotating addresses would get around every per-visitor limit.
 */
export function networkOf(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("%")[0].split("::");
  const left = head ? head.split(":") : [];
  const right = ip.includes("::") && tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return `${groups.slice(0, 4).map((g) => (g || "0").replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

// ── Passwords ────────────────────────────────────────────────────────────────

// PBKDF2-HMAC-SHA256. 100,000 rounds is the most Cloudflare Workers allows.
const PBKDF2_ROUNDS = 100_000;

async function pbkdf2(password: string, salt: Uint8Array, rounds: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: rounds },
    key,
    256,
  );
  return new Uint8Array(bits);
}

/** Returns a string safe to store: algorithm, rounds, salt and hash. Never the password. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ROUNDS);
  return `pbkdf2-sha256$${PBKDF2_ROUNDS}$${toBase64Url(salt)}$${toBase64Url(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, roundsText, saltText, hashText] = stored.split("$");
  const rounds = Number(roundsText);
  if (scheme !== "pbkdf2-sha256" || !Number.isInteger(rounds) || rounds < 1 || !saltText || !hashText) return false;
  try {
    const actual = await pbkdf2(password, fromBase64Url(saltText), rounds);
    return timingSafeEqual(toBase64Url(actual), hashText);
  } catch {
    return false;
  }
}

/** A stored hash for no real password, so a wrong email costs the same time as a wrong password. */
export const DUMMY_PASSWORD_HASH =
  "pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

/** Owner decision 2026-12-02: passwords may be any length; they only cannot be empty. */
export const PASSWORD_MIN_LENGTH = 1;

/** Returns what is wrong with a new password, or null when it is acceptable. */
export function passwordProblem(password: string, email = ""): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return "Enter a password.";
  if (/^(.)\1+$/.test(password)) return "Use more than one repeated character.";
  const lower = password.toLowerCase();
  const local = email.toLowerCase().split("@")[0];
  if (local && local.length >= 4 && lower.includes(local)) return "Do not use your email address in the password.";
  if (["password", "retreats", "123456", "qwerty", "letmein"].some((word) => lower.includes(word)))
    return "That password is too easy to guess. Avoid common words like “password” or the company name.";
  return null;
}

// ── Form tokens ──────────────────────────────────────────────────────────────

const FORM_MIN_SECONDS = 3;
const FORM_MAX_SECONDS = 6 * 60 * 60;

/**
 * A token placed in every public form when the page is drawn. It records the
 * time, signed so it cannot be forged. On submission the server can tell that
 * the form really came from this site, was not filled in faster than a person
 * could manage, and is not a stale copy replayed later.
 */
export async function issueFormToken(now = Date.now()): Promise<string> {
  const issued = Math.floor(now / 1000).toString(36);
  return `${issued}.${(await hmacHex(`form:${issued}`)).slice(0, 32)}`;
}

export type FormTokenVerdict = "ok" | "missing" | "forged" | "too_fast" | "expired";

export async function checkFormToken(token: unknown, now = Date.now()): Promise<FormTokenVerdict> {
  if (typeof token !== "string" || !token.includes(".")) return "missing";
  const [issued, signature] = token.split(".");
  const expected = (await hmacHex(`form:${issued}`)).slice(0, 32);
  if (!timingSafeEqual(signature ?? "", expected)) return "forged";
  const age = Math.floor(now / 1000) - parseInt(issued, 36);
  if (!Number.isFinite(age) || age < 0) return "forged";
  if (age < FORM_MIN_SECONDS) return "too_fast";
  if (age > FORM_MAX_SECONDS) return "expired";
  return "ok";
}
