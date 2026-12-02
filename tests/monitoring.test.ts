// The monitoring layer: secrets never reach the logs, errors are grouped, a
// failed email is recorded (not swallowed), and the health checks report the
// real state.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { sendEmail } from "~/lib/email.server";
import { checkAuth, checkDatabase, checkEmail, configProblems } from "~/lib/health.server";
import { incidentReport } from "~/lib/incident";
import { captureError, maskEmail, recordAuthEvent, rootCauseFor, sanitize, scrubText } from "~/lib/log.server";
import type { TestD1 } from "./d1";
import { freshDatabase } from "./setup-db";

let db: TestD1;
const vars = env as unknown as Record<string, unknown>;
beforeEach(async () => {
  db = await freshDatabase();
});

describe("sanitising", () => {
  it("removes secret-looking fields and masks emails and tokens", () => {
    const out = sanitize({ password: "hunter2-hunter2", sessionToken: "abc", code: "123456", note: "write to jordan@example.com", nested: { apiKey: "x", ok: 1 } }) as Record<string, unknown>;
    expect(out.password).toBe("[redacted]");
    expect(out.sessionToken).toBe("[redacted]");
    expect(out.code).toBe("[redacted]");
    expect(out.note).toBe("write to j•••@example.com");
    expect((out.nested as Record<string, unknown>).apiKey).toBe("[redacted]");
    expect(scrubText("link /account/reset?token=Zm9vYmFyYmF6cXV4enl4enl4enl4enl4enl4enl4")).not.toContain("Zm9vYmFy");
    expect(maskEmail("hank@gmail.com")).toBe("h•••@gmail.com");
  });

  it("names known causes in plain words", () => {
    expect(rootCauseFor("535-5.7.8 Username and Password not accepted", "smtp")).toMatch(/app password/);
    expect(rootCauseFor("connect ECONNREFUSED 127.0.0.1:1025", "smtp")).toMatch(/Mailpit/);
    expect(rootCauseFor("Error: D1_ERROR: Network connection lost.", "render")).toMatch(/database hiccup/);
    expect(rootCauseFor("no such table: members", "database")).toMatch(/migration/);
  });
});

describe("error capture", () => {
  it("groups repeats of the same error into one row with a count", async () => {
    for (let i = 0; i < 3; i++) await captureError(new Error(`Query failed for id ${i}`), { category: "database", severity: "error" });
    const rows = db.db.prepare("SELECT count, category FROM error_events").all() as { count: number; category: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(3);
  });

  it("never stores a password given in the context", async () => {
    await captureError(new Error("Login failed"), { category: "auth", context: { password: "Sup3r-secret-pass", email: "a@b.co" } });
    const stored = JSON.stringify(db.db.prepare("SELECT * FROM error_events").all());
    expect(stored).not.toContain("Sup3r-secret-pass");
    expect(stored).not.toContain("a@b.co");
  });

  it("formats an incident report", () => {
    const text = incidentReport({
      severity: "critical",
      category: "smtp",
      message: "Error: 535 BadCredentials",
      endpoint: "/account/forgot",
      method: "POST",
      status: 500,
      location: "app/lib/email.server.ts:90",
      rootCause: "The email account rejected the login",
      count: 2,
      firstSeen: "2026-12-01T04:00:00Z",
      lastSeen: "2026-12-01T04:30:00Z",
      requestId: "8F2A1234",
      environment: "production",
    });
    expect(text).toContain("CRITICAL INCIDENT");
    expect(text).toContain("SYSTEM: Email");
    expect(text).toContain("REQUEST ID: 8F2A1234");
    expect(text).toContain("RELEASE STATUS: BLOCKED");
  });
});

describe("email", () => {
  it("records every send, and a failure is recorded and captured (not swallowed)", async () => {
    expect((await sendEmail({ kind: "test", to: "x@example.com", subject: "Hi", text: "Hello", html: "<p>Hello</p>" })).sent).toBe(true);
    vars.EMAIL = {
      async send() {
        throw Object.assign(new Error("delivery refused"), { code: "E_SENDER" });
      },
    };
    expect((await sendEmail({ kind: "reset", to: "x@example.com", subject: "Hi", text: "Hello", html: "<p>Hello</p>" })).sent).toBe(false);
    const events = db.db.prepare("SELECT kind, status, recipient FROM email_events ORDER BY id").all() as { kind: string; status: string; recipient: string }[];
    expect(events.map((e) => `${e.kind}:${e.status}`)).toEqual(["test:sent", "reset:failed"]);
    expect(events[0].recipient).toBe("x•••@example.com");
    const err = db.db.prepare("SELECT severity, category FROM error_events").get() as { severity: string; category: string };
    expect(err).toEqual({ severity: "critical", category: "email" });
    const health = await checkEmail(false);
    expect(health.status).toBe("red");
  });

  it("with no way to send email, says so loudly", async () => {
    delete vars.EMAIL;
    expect((await sendEmail({ to: "x@example.com", subject: "Hi", text: "Hello", html: "<p>Hello</p>" })).sent).toBe(false);
    const err = db.db.prepare("SELECT category, root_cause FROM error_events").get() as { category: string; root_cause: string };
    expect(err.category).toBe("config");
    expect(err.root_cause).toMatch(/SMTP_USER/);
  });
});

describe("health checks", () => {
  it("database: a real query and every schema step", async () => {
    const r = await checkDatabase();
    expect(r.status).toBe("green");
    expect(r.details.join(" ")).toMatch(/Schema steps applied: (\d+)\/\1/);
  });

  it("auth: secret, hashing and authenticator maths all checked", async () => {
    const r = await checkAuth();
    expect(r.details.join(" ")).toContain("Password hashing (PBKDF2): OK");
    expect(r.details.join(" ")).toContain("RFC 6238 vector): OK");
    // No owner exists in a fresh database: a warning, not "all good".
    expect(r.status).toBe("yellow");
  });

  it("auth: a missing session secret is red", async () => {
    vars.SESSION_SECRET = "";
    expect((await checkAuth()).status).toBe("red");
    expect(configProblems().missing).toContain("SESSION_SECRET");
  });

  it("sign-in events are counted", async () => {
    await recordAuthEvent("member", "login", false, "wrong email or password");
    const row = db.db.prepare("SELECT account_type, event, outcome FROM auth_events").get();
    expect(row).toEqual({ account_type: "member", event: "login", outcome: "fail" });
  });
});

describe("database retries", () => {
  it("retries a brief D1 connection drop on reads, but not other errors", async () => {
    const { withRetry } = await import("~/lib/db.server");
    let n = 0;
    const flaky = () => {
      n += 1;
      if (n < 2) throw new Error("D1_ERROR: Network connection lost.");
      return Promise.resolve("ok");
    };
    expect(await withRetry(flaky)).toBe("ok");
    expect(n).toBe(2);
    let m = 0;
    await expect(
      withRetry(() => {
        m += 1;
        throw new Error("no such table: nope");
      }),
    ).rejects.toThrow(/no such table/);
    expect(m).toBe(1);
  });
});
