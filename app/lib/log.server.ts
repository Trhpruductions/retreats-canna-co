// One place for everything that goes wrong (and every email and sign-in event).
//
//   • Structured JSON log lines (console → `wrangler tail` in production, the
//     dev-stack log files locally), each with the request id.
//   • error_events: errors grouped by a fingerprint (category + message +
//     location), with a count, first/last seen, the latest request id, a
//     sanitised context and a plain-English root cause where one is known.
//   • email_events and auth_events: what the monitoring dashboard counts.
//
// Never logged: passwords, password hashes, tokens, session cookies, codes,
// secrets, full email addresses. Recording never throws: a broken log must
// not break the request it is describing.

import { AsyncLocalStorage } from "node:async_hooks";

import { env } from "~/lib/env.server";

// ── The request being handled ────────────────────────────────────────────────

export type RequestContext = { requestId: string; method: string; path: string; ipHash?: string };
const store = new AsyncLocalStorage<RequestContext>();

export const runWithRequest = <T>(ctx: RequestContext, fn: () => T): T => store.run(ctx, fn);
export const currentRequest = (): RequestContext | undefined => store.getStore();
export const requestId = (): string => store.getStore()?.requestId ?? "";

export function newRequestId(request: Request): string {
  const ray = request.headers.get("cf-ray");
  if (ray && /^[A-Za-z0-9-]{6,40}$/.test(ray)) return ray;
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export const environment = (): string => (import.meta.env.MODE === "development" ? "development" : import.meta.env.MODE === "test" ? "test" : "production");

// ── Sanitising ───────────────────────────────────────────────────────────────

const SECRET_KEY = /pass|pwd|token|secret|cookie|authorization|hash|credential|recovery|session|otp|^code$|^auth$|key$/i;
const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const LONG_TOKEN = /\b[A-Za-z0-9_-]{32,}\b/g;

/** "j•••@gmail.com" */
export const maskEmail = (value: string) => value.replace(EMAIL, "$1•••@$2");

/** Masks emails and long token-like strings in free text. */
export function scrubText(text: string, max = 2000): string {
  return text.replace(EMAIL, "$1•••@$2").replace(LONG_TOKEN, "[redacted]").replace(/([?&](token|code)=)[^&\s"']+/gi, "$1[redacted]").slice(0, max);
}

/** A copy safe to store: secret-looking keys removed, text scrubbed, size limited. */
export function sanitize(value: unknown, depth = 0): unknown {
  if (value == null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return scrubText(value, 500);
  if (depth > 3) return "[…]";
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitize(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 40)) {
      out[k] = SECRET_KEY.test(k) ? "[redacted]" : sanitize(v, depth + 1);
    }
    return out;
  }
  return String(value).slice(0, 200);
}

// ── Log lines ────────────────────────────────────────────────────────────────

export type Level = "debug" | "info" | "warn" | "error" | "critical";

export function log(level: Level, message: string, fields: Record<string, unknown> = {}): void {
  const ctx = store.getStore();
  const line = {
    ts: new Date().toISOString(),
    level,
    msg: scrubText(message, 500),
    requestId: ctx?.requestId,
    method: ctx?.method,
    path: ctx?.path,
    env: environment(),
    ...(sanitize(fields) as Record<string, unknown>),
  };
  try {
    const text = JSON.stringify(line);
    if (level === "error" || level === "critical") console.error(text);
    else if (level === "warn") console.warn(text);
    else console.log(text);
  } catch {
    /* never let logging break a request */
  }
}

// ── Errors ───────────────────────────────────────────────────────────────────

export type Severity = "critical" | "error" | "warning";
export type ErrorCategory =
  | "server"
  | "render"
  | "http"
  | "database"
  | "migration"
  | "email"
  | "smtp"
  | "auth"
  | "session"
  | "token"
  | "config"
  | "frontend"
  | "api"
  | "security";

type CaptureInput = {
  severity?: Severity;
  category: ErrorCategory;
  status?: number;
  location?: string;
  context?: Record<string, unknown>;
  rootCause?: string;
  endpoint?: string;
  method?: string;
  requestId?: string;
};

const MAX_ERROR_ROWS = 2000;

/** Where in our code an error came from: the first stack frame inside app/ or workers/. */
function locationOf(error: unknown): string {
  const stack = error instanceof Error ? error.stack ?? "" : "";
  const frame = stack.split("\n").find((l) => /(app|workers)[/\\][^)]+:\d+/.test(l) && !l.includes("log.server"));
  return frame ? (frame.match(/((?:app|workers)[/\\][^):]+:\d+)/)?.[1] ?? "").replace(/\\/g, "/") : "";
}

/** A best guess at the cause, in plain words, for the errors we know. */
export function rootCauseFor(message: string, category: string): string {
  const m = message.toLowerCase();
  if (/535|badcredentials|username and password not accepted/.test(m)) return "The email account rejected the login: SMTP_USER / SMTP_PASS (Gmail app password) is wrong or was revoked.";
  if (/d1_error|d1 .*network connection lost|storage caused object to be reset|database is (locked|busy)/.test(m))
    return "A brief Cloudflare database hiccup (often during a deploy or a long export). Reads are retried automatically; if it keeps happening, check the Cloudflare status page.";
  if (/econnrefused|connection refused|failed to connect|cannot connect|proxy request failed|network connection lost|connect.*1025/.test(m)) return "Could not reach the mail server. Locally: start Mailpit (npm run dev:stack). In production: check SMTP_HOST / SMTP_PORT.";
  if (/timed? ?out|timeout/.test(m) && (category === "smtp" || category === "email")) return "The mail server did not answer in time.";
  if (/no such table|no such column/.test(m)) return "The database schema is behind the code: a migration did not run.";
  if (/unique constraint|constraint failed/.test(m)) return "A database rule was broken (duplicate or missing linked record).";
  if (/d1_error|database is not connected|db binding/.test(m)) return "The database binding is missing or D1 is unavailable.";
  if (/session_secret|secret is missing|too short/.test(m)) return "A required secret is missing or too short.";
  return "";
}

/** Records an error (grouped). Returns the request id so a page can show it. Never throws. */
export async function captureError(error: unknown, input: CaptureInput): Promise<string> {
  const ctx = store.getStore();
  const rid = input.requestId ?? ctx?.requestId ?? "";
  const message = scrubText(error instanceof Error ? `${error.name}: ${error.message}` : String(error), 1000);
  const location = input.location ?? locationOf(error);
  const severity = input.severity ?? "error";
  const endpoint = (input.endpoint ?? ctx?.path ?? "").slice(0, 300);
  const method = (input.method ?? ctx?.method ?? "").slice(0, 10);
  const rootCause = input.rootCause ?? rootCauseFor(message, input.category);
  const stack = error instanceof Error ? scrubText(error.stack ?? "", 4000) : "";
  log(severity === "warning" ? "warn" : severity === "critical" ? "critical" : "error", message, {
    category: input.category,
    severity,
    status: input.status,
    location,
    rootCause,
    context: input.context,
  });
  try {
    const db = (env as unknown as { DB?: D1Database }).DB;
    if (!db) return rid;
    // Normalise numbers and ids out of the message so repeats group together.
    const shape = message.replace(/\d+/g, "#").replace(/[0-9a-f]{8,}/gi, "#").slice(0, 300);
    const fpSource = `${input.category}|${shape}|${location}|${input.status ?? ""}|${input.category === "http" ? endpoint : ""}`;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fpSource));
    const fingerprint = Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
    const now = new Date().toISOString();
    const context = JSON.stringify(sanitize(input.context ?? {})).slice(0, 4000);
    await db
      .prepare(
        `INSERT INTO error_events (fingerprint, severity, category, message, location, endpoint, method, status, environment, stack, context, root_cause, count, first_seen, last_seen, last_request_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
         ON CONFLICT(fingerprint) DO UPDATE SET count = count + 1, last_seen = excluded.last_seen, last_request_id = excluded.last_request_id,
           endpoint = excluded.endpoint, method = excluded.method, context = excluded.context, stack = excluded.stack,
           severity = CASE WHEN excluded.severity = 'critical' THEN 'critical' ELSE severity END`,
      )
      .bind(fingerprint, severity, input.category, message, location, endpoint, method, input.status ?? null, environment(), stack, context, rootCause, now, now, rid)
      .run();
    // Keep the table bounded (oldest problems go first).
    if (Math.random() < 0.05) {
      await db.prepare(`DELETE FROM error_events WHERE id NOT IN (SELECT id FROM error_events ORDER BY last_seen DESC LIMIT ${MAX_ERROR_ROWS})`).run();
    }
  } catch {
    /* the error table itself may be what is broken; the log line above still exists */
  }
  return rid;
}

// ── Email and sign-in events ─────────────────────────────────────────────────

export async function recordEmailEvent(input: { kind: string; to: string; transport: string; sent: boolean; code?: string; detail?: string }): Promise<void> {
  log(input.sent ? "info" : "error", input.sent ? "email sent" : "email failed", {
    kind: input.kind,
    to: maskEmail(input.to),
    transport: input.transport,
    errorCode: input.code,
    detail: input.detail,
  });
  try {
    const db = (env as unknown as { DB?: D1Database }).DB;
    if (!db) return;
    await db
      .prepare("INSERT INTO email_events (created_at, kind, recipient, transport, status, error_code, error_detail, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(new Date().toISOString(), input.kind, maskEmail(input.to), input.transport, input.sent ? "sent" : "failed", input.code ?? "", scrubText(input.detail ?? "", 500), requestId())
      .run();
    if (Math.random() < 0.02) await db.prepare("DELETE FROM email_events WHERE created_at < ?").bind(new Date(Date.now() - 90 * 864e5).toISOString()).run();
  } catch {
    /* ignore */
  }
}

export type AuthEvent =
  | "register"
  | "verify"
  | "login"
  | "login_code"
  | "twostep_setup"
  | "reset_request"
  | "reset"
  | "logout";

export async function recordAuthEvent(accountType: "member" | "team", event: AuthEvent, ok: boolean, detail = ""): Promise<void> {
  log(ok ? "info" : "warn", `auth ${event} ${ok ? "ok" : "failed"}`, { accountType, event, detail });
  try {
    const db = (env as unknown as { DB?: D1Database }).DB;
    if (!db) return;
    await db
      .prepare("INSERT INTO auth_events (created_at, account_type, event, outcome, detail, ip_hash, request_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(new Date().toISOString(), accountType, event, ok ? "ok" : "fail", scrubText(detail, 300), store.getStore()?.ipHash ?? "", requestId())
      .run();
    if (Math.random() < 0.02) await db.prepare("DELETE FROM auth_events WHERE created_at < ?").bind(new Date(Date.now() - 90 * 864e5).toISOString()).run();
  } catch {
    /* ignore */
  }
}
