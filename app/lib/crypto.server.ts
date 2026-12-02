// Encryption of sensitive fields at rest (Specialization Phase 6).
//
// AES-256-GCM with a key held only as the Worker secret DATA_KEY (32 random
// bytes, base64). Encrypted values are stored as "enc:v1:<iv>:<ciphertext>".
// Reading a value that is not encrypted returns it unchanged, so existing
// rows keep working and are encrypted the next time they are saved (Authy
// secrets: the next time they are read).
//
// Without DATA_KEY (local development, tests) values are stored as they are,
// and the health check reports production without a key as a problem.
// Losing DATA_KEY makes encrypted fields unreadable: keep a copy safe (see
// docs/DISASTER-RECOVERY.md).

import { env } from "~/lib/env.server";

const PREFIX = "enc:v1:";
let cached: { raw: string; key: Promise<CryptoKey> } | null = null;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

function keyMaterial(): string | null {
  const raw = (env as unknown as Record<string, unknown>).DATA_KEY;
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

async function dataKey(): Promise<CryptoKey | null> {
  const raw = keyMaterial();
  if (!raw) return null;
  if (cached?.raw !== raw) {
    const bytes = unb64(raw);
    if (bytes.length !== 32) throw new Error("DATA_KEY must be 32 random bytes, base64-encoded.");
    cached = { raw, key: crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]) };
  }
  return cached.key;
}

export const encryptionConfigured = () => Boolean(keyMaterial());
export const isEncrypted = (value: unknown): boolean => typeof value === "string" && value.startsWith(PREFIX);

/** Encrypts a value for storage (empty values and missing keys pass through). */
export async function encryptField(value: string | null | undefined): Promise<string> {
  const plain = value ?? "";
  if (!plain || isEncrypted(plain)) return plain;
  const key = await dataKey();
  if (!key) return plain;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)));
  return `${PREFIX}${b64(iv)}:${b64(ct)}`;
}

/** Decrypts a stored value; plain values come back unchanged. */
export async function decryptField(value: string | null | undefined): Promise<string> {
  const stored = value ?? "";
  if (!isEncrypted(stored)) return stored;
  const key = await dataKey();
  if (!key) throw new Error("This value is encrypted, but DATA_KEY is not configured.");
  const [ivText, ctText] = stored.slice(PREFIX.length).split(":");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(ivText) }, key, unb64(ctText));
  return new TextDecoder().decode(plain);
}

const BYTES_MAGIC = new TextEncoder().encode("RCB1");

/** Encrypts a whole file (off-site backup copies): "RCB1" + 12-byte IV + ciphertext. Null when no key is configured. */
export async function encryptBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  const key = await dataKey();
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes as Uint8Array<ArrayBuffer>));
  const out = new Uint8Array(4 + 12 + ct.length);
  out.set(BYTES_MAGIC, 0);
  out.set(iv, 4);
  out.set(ct, 16);
  return out;
}

export async function decryptBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.length < 17 || !BYTES_MAGIC.every((b, i) => bytes[i] === b)) throw new Error("Not an encrypted backup copy.");
  const key = await dataKey();
  if (!key) throw new Error("DATA_KEY is not configured, so this copy cannot be decrypted.");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(4, 16) }, key, bytes.slice(16)));
}
