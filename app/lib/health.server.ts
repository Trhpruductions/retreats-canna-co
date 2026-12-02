// Health checks that test the real thing, not just "the server answered":
//   database → a real query, and every schema step applied
//   email    → a real SMTP connection and login (nothing sent), plus recent failures
//   auth     → secrets present, a password hashed and checked, the authenticator
//              maths against the RFC 6238 test vector, the sign-in tables present
//   config   → required settings present (names only, never values)
//   frontend → errors reported by visitors' browsers in the last 24 hours
//   services → build, environment, and Mailpit when running locally
// Status: green = working, yellow = working with a warning, red = broken.

import { first, migrationStatus } from "~/lib/db.server";
import { checkSmtpConnection, emailTransport, FALLBACK_PREFIX, smtpConfig } from "~/lib/email.server";
import { env } from "~/lib/env.server";
import { environment } from "~/lib/log.server";
import { hashPassword, verifyPassword } from "~/lib/security.server";
import { base32Encode, codeForStep } from "~/lib/twofactor.server";

export type Light = "green" | "yellow" | "red";
export type CheckResult = { name: string; status: Light; summary: string; details: string[]; ms: number };

declare const __BUILD_INFO__: { commit: string; branch: string; builtAt: string; dirty: boolean } | undefined;
export const buildInfo = () =>
  typeof __BUILD_INFO__ !== "undefined" ? __BUILD_INFO__ : { commit: "unknown", branch: "unknown", builtAt: "unknown", dirty: false };

const worst = (lights: Light[]): Light => (lights.includes("red") ? "red" : lights.includes("yellow") ? "yellow" : "green");
const since = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();

async function timed(name: string, fn: () => Promise<Omit<CheckResult, "name" | "ms">>): Promise<CheckResult> {
  const start = Date.now();
  try {
    return { name, ...(await fn()), ms: Date.now() - start };
  } catch (error) {
    return { name, status: "red", summary: `Check failed: ${(error as Error).message}`.slice(0, 300), details: [], ms: Date.now() - start };
  }
}

export function checkDatabase(): Promise<CheckResult> {
  return timed("database", async () => {
    const one = await first<{ ok: number }>("SELECT 1 AS ok");
    if (one?.ok !== 1) return { status: "red", summary: "The test query returned nothing", details: [] };
    const m = await migrationStatus();
    const errors = await first<{ n: number }>("SELECT COUNT(*) n FROM error_events WHERE category IN ('database','migration') AND last_seen > ?", since(24));
    const details = [`Query OK`, `Schema steps applied: ${m.applied.length}/${m.expected.length}`, `Database errors in 24 h: ${errors?.n ?? 0}`];
    if (m.missing.length) return { status: "red", summary: `Schema steps missing: ${m.missing.join(", ")}`, details };
    return { status: (errors?.n ?? 0) > 0 ? "yellow" : "green", summary: (errors?.n ?? 0) > 0 ? "Working; some queries failed recently" : "Working", details };
  });
}

export function checkEmail(live: boolean): Promise<CheckResult> {
  return timed("email", async () => {
    const transport = emailTransport();
    const failed = await first<{ n: number }>("SELECT COUNT(*) n FROM email_events WHERE status = 'failed' AND error_code NOT LIKE ? AND created_at > ?", `${FALLBACK_PREFIX}%`, since(24));
    const fellBack = await first<{ n: number }>("SELECT COUNT(*) n FROM email_events WHERE error_code LIKE ? AND created_at > ?", `${FALLBACK_PREFIX}%`, since(24));
    const sent = await first<{ n: number }>("SELECT COUNT(*) n FROM email_events WHERE status = 'sent' AND created_at > ?", since(24));
    const last = await first<{ status: string; created_at: string; error_code: string }>("SELECT status, created_at, error_code FROM email_events WHERE error_code NOT LIKE ? ORDER BY id DESC LIMIT 1", `${FALLBACK_PREFIX}%`);
    const details = [
      `Transport: ${transport}`,
      `Sent in 24 h: ${sent?.n ?? 0}, failed: ${failed?.n ?? 0}`,
      ...(transport === "cloudflare" ? [`Refused by Cloudflare and sent by the Gmail backup in 24 h: ${fellBack?.n ?? 0}`] : []),
      last ? `Last attempt: ${last.status}${last.error_code ? ` (${last.error_code})` : ""} at ${last.created_at}` : "No email attempted yet",
    ];
    if (transport === "none") return { status: "red", summary: "No way to send email is configured", details };
    if (live) {
      const conn = await checkSmtpConnection();
      details.unshift(`Live connection: ${conn.ok ? "OK" : "FAILED"} - ${conn.detail}`);
      if (!conn.ok) return { status: "red", summary: `Cannot log in to the mail server: ${conn.detail}`.slice(0, 300), details };
    }
    if (last?.status === "failed") {
      // A live login just worked: the server is back, but the last real email did not go out.
      if (live) return { status: "yellow", summary: "Mail server reachable again; the most recent email had failed", details };
      return { status: "red", summary: "The most recent email failed to send", details };
    }
    if (transport === "cloudflare") {
      if (!smtpConfig()) return { status: "yellow", summary: "Cloudflare only, no Gmail backup: on the free plan it delivers only to verified addresses", details };
      if ((fellBack?.n ?? 0) > 0) return { status: "yellow", summary: "Sending through Cloudflare; some emails needed the Gmail backup (Workers Free plan)", details };
      return { status: "green", summary: "Sending through Cloudflare (Gmail as backup)", details };
    }
    return { status: (failed?.n ?? 0) > 0 ? "yellow" : "green", summary: live ? "Mail server login OK" : "Configured", details };
  });
}

export function checkAuth(): Promise<CheckResult> {
  return timed("auth", async () => {
    const details: string[] = [];
    const lights: Light[] = [];
    const secret = (env as unknown as Record<string, unknown>).SESSION_SECRET;
    const secretOk = typeof secret === "string" && secret.length >= 32;
    details.push(`SESSION_SECRET: ${secretOk ? "present" : "MISSING or too short"}`);
    lights.push(secretOk ? "green" : "red");

    const sample = `health-${crypto.randomUUID()}`;
    const hashed = await hashPassword(sample);
    const roundTrip = (await verifyPassword(sample, hashed)) && !(await verifyPassword(`${sample}x`, hashed)) && !hashed.includes(sample);
    details.push(`Password hashing (PBKDF2): ${roundTrip ? "OK" : "FAILED"}`);
    lights.push(roundTrip ? "green" : "red");

    const totpOk = (await codeForStep(base32Encode(new TextEncoder().encode("12345678901234567890")), 1)) === "287082";
    details.push(`Authenticator codes (RFC 6238 vector): ${totpOk ? "OK" : "FAILED"}`);
    lights.push(totpOk ? "green" : "red");

    for (const table of ["users", "sessions", "members", "member_sessions", "member_tokens", "login_challenges", "member_login_challenges", "user_tokens"]) {
      const row = await first<{ n: number }>("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table' AND name = ?", table);
      if (!row?.n) {
        details.push(`Table ${table}: MISSING`);
        lights.push("red");
      }
    }
    const owners = await first<{ n: number; secured: number }>("SELECT COUNT(*) n, SUM(totp_enabled = 1) secured FROM users WHERE role = 'owner' AND disabled = 0");
    details.push(`Owners: ${owners?.n ?? 0} (with Authy: ${owners?.secured ?? 0})`);
    if (!owners?.n) lights.push("yellow");
    const failures = await first<{ n: number }>("SELECT COUNT(*) n FROM auth_events WHERE outcome = 'fail' AND created_at > ?", since(1));
    details.push(`Failed sign-in steps in the last hour: ${failures?.n ?? 0}`);
    if ((failures?.n ?? 0) > 50) lights.push("yellow");
    const status = worst(lights);
    return { status, summary: status === "green" ? "Working" : status === "yellow" ? "Working, with warnings" : "Broken", details };
  });
}

const atobLength = (v: string) => {
  try {
    return atob(v.trim()).length;
  } catch {
    return -1;
  }
};

/** Required settings, by name only. */
export function configProblems(): { missing: string[]; invalid: string[] } {
  const vars = env as unknown as Record<string, unknown>;
  const has = (k: string) => typeof vars[k] === "string" && (vars[k] as string).trim() !== "";
  const missing: string[] = [];
  const invalid: string[] = [];
  if (!has("SESSION_SECRET")) missing.push("SESSION_SECRET");
  else if ((vars.SESSION_SECRET as string).length < 32) invalid.push("SESSION_SECRET is shorter than 32 characters");
  if (!vars.DB) missing.push("DB (D1 binding)");
  const prod = environment() === "production";
  if (prod) {
    if (!has("SMTP_USER")) missing.push("SMTP_USER");
    if (!has("SMTP_PASS")) missing.push("SMTP_PASS");
    if (has("SMTP_PASS") && (vars.SMTP_PASS as string).replace(/\s+/g, "").length !== 16 && (smtpConfig()?.host ?? "").includes("gmail")) {
      invalid.push("SMTP_PASS is not 16 letters (a Gmail app password is 16)");
    }
    if (has("SITE_URL") && !(vars.SITE_URL as string).startsWith("https://")) invalid.push("SITE_URL must start with https:// in production");
    if (has("ADMIN_SETUP_TOKEN")) invalid.push("ADMIN_SETUP_TOKEN is still set; delete it once the owner account exists");
    if (!has("DATA_KEY")) missing.push("DATA_KEY (encryption key for sensitive records)");
    else if (atobLength(vars.DATA_KEY as string) !== 32) invalid.push("DATA_KEY must be 32 random bytes, base64-encoded");
  }
  return { missing, invalid };
}

export function checkConfig(): Promise<CheckResult> {
  return timed("config", async () => {
    const { missing, invalid } = configProblems();
    const details = [...missing.map((m) => `MISSING CONFIGURATION: ${m}`), ...invalid.map((m) => `INVALID CONFIGURATION: ${m}`)];
    if (missing.length) return { status: "red", summary: `${missing.length} required setting(s) missing`, details };
    if (invalid.length) return { status: "yellow", summary: `${invalid.length} setting(s) need attention`, details };
    return { status: "green", summary: "All required settings present", details: [`Environment: ${environment()}`] };
  });
}

export function checkFrontend(): Promise<CheckResult> {
  return timed("frontend", async () => {
    const row = await first<{ n: number; c: number }>(
      "SELECT COUNT(*) n, COALESCE(SUM(count),0) c FROM error_events WHERE category IN ('frontend','api','render') AND severity != 'warning' AND last_seen > ?",
      since(24),
    );
    const details = [`Distinct browser/page errors in 24 h: ${row?.n ?? 0} (${row?.c ?? 0} occurrences)`, "Based on errors reported by visitors' browsers and page rendering."];
    return { status: (row?.n ?? 0) > 0 ? "yellow" : "green", summary: (row?.n ?? 0) > 0 ? "Pages are failing for some visitors" : "No page errors reported", details };
  });
}

export function checkServices(): Promise<CheckResult> {
  return timed("services", async () => {
    const b = buildInfo();
    const details = [`Environment: ${environment()}`, `Build: ${b.commit}${b.dirty ? " (uncommitted changes)" : ""} on ${b.branch}, ${b.builtAt}`];
    let status: Light = "green";
    if (environment() === "development") {
      try {
        const res = await fetch("http://127.0.0.1:8025/api/v1/info", { signal: AbortSignal.timeout(2000) });
        const info = (await res.json()) as { Version?: string; Messages?: number };
        details.push(`Mailpit ${info.Version ?? ""}: running, ${info.Messages ?? 0} message(s) captured`);
      } catch {
        details.push("Mailpit: NOT RUNNING (start it with npm run dev:stack)");
        status = "red";
      }
    }
    const recentCritical = await first<{ n: number }>("SELECT COUNT(*) n FROM error_events WHERE severity = 'critical' AND last_seen > ?", since(1));
    details.push(`Critical errors in the last hour: ${recentCritical?.n ?? 0}`);
    if ((recentCritical?.n ?? 0) > 0 && status === "green") status = "yellow";
    return { status, summary: status === "green" ? "Running" : status === "yellow" ? "Running, recent critical errors" : "A required service is down", details };
  });
}

export const CHECKS = ["database", "email", "auth", "config", "frontend", "services"] as const;
export type CheckName = (typeof CHECKS)[number];

export async function runChecks(names: readonly CheckName[], liveEmail: boolean): Promise<{ status: Light; checks: CheckResult[] }> {
  const map: Record<CheckName, () => Promise<CheckResult>> = {
    database: checkDatabase,
    email: () => checkEmail(liveEmail),
    auth: checkAuth,
    config: checkConfig,
    frontend: checkFrontend,
    services: checkServices,
  };
  const checks = await Promise.all(names.map((n) => map[n]()));
  return { status: worst(checks.map((c) => c.status)), checks };
}
