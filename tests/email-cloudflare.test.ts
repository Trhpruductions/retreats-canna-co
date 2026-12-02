// Email through Cloudflare first, with the company Gmail as the automatic
// backup (EMAIL_PROVIDER = "cloudflare" in wrangler.jsonc).

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gmail: { to: string; subject: string }[] = [];
let gmailWorks = true;
vi.mock("worker-mailer", () => ({
  WorkerMailer: {
    async send(_options: unknown, message: { to: string; subject: string }) {
      if (!gmailWorks) throw new Error("535 BadCredentials");
      gmail.push({ to: message.to, subject: message.subject });
    },
    async connect() {
      if (!gmailWorks) throw new Error("535 BadCredentials");
      return { close: async () => {} };
    },
  },
}));

import { emailTransport, sendEmail } from "~/lib/email.server";
import { checkEmail } from "~/lib/health.server";
import type { TestD1 } from "./d1";
import { freshDatabase, outbox } from "./setup-db";

const vars = env as unknown as Record<string, unknown>;
let db: TestD1;
const mail = (to: string) => ({ kind: "verify" as const, to, subject: "Confirm", text: "Hello", html: "<p>Hello</p>" });
const events = () => db.db.prepare("SELECT transport, status, error_code FROM email_events ORDER BY id").all() as { transport: string; status: string; error_code: string }[];

/** Cloudflare as on the Workers Free plan: only verified addresses get through. */
function freePlanBinding(verified: string[]) {
  vars.EMAIL = {
    async send(message: { to: string; subject: string; text: string }) {
      if (!verified.includes(String(message.to))) throw Object.assign(new Error("destination address is not a verified address"), { code: "E_RECIPIENT_NOT_ALLOWED" });
      outbox.push({ to: String(message.to), subject: message.subject, text: message.text });
      return { messageId: "cf-1" };
    },
  };
}

beforeEach(async () => {
  db = await freshDatabase();
  gmail.length = 0;
  gmailWorks = true;
  vars.EMAIL_PROVIDER = "cloudflare";
  vars.SMTP_USER = "company@gmail.example";
  vars.SMTP_PASS = "not-a-real-password-for-tests";
});
afterEach(() => {
  delete vars.EMAIL_PROVIDER;
  delete vars.SMTP_USER;
  delete vars.SMTP_PASS;
});

describe("Cloudflare first", () => {
  it("sends through Cloudflare, not Gmail, when Cloudflare accepts", async () => {
    expect(emailTransport()).toBe("cloudflare");
    expect((await sendEmail(mail("member@example.com"))).sent).toBe(true);
    expect(outbox.map((m) => m.to)).toEqual(["member@example.com"]);
    expect(gmail).toHaveLength(0);
    expect(events()).toEqual([{ transport: "cloudflare", status: "sent", error_code: "" }]);
    const health = await checkEmail(true);
    expect(health.status).toBe("green");
    expect(health.summary).toMatch(/Cloudflare/);
  });

  it("a recipient Cloudflare refuses (free plan) still gets the email through the Gmail backup", async () => {
    freePlanBinding(["owner@example.com"]);
    expect((await sendEmail(mail("owner@example.com"))).sent).toBe(true);
    expect((await sendEmail(mail("member@example.com"))).sent).toBe(true);
    expect(outbox.map((m) => m.to)).toEqual(["owner@example.com"]);
    expect(gmail.map((m) => m.to)).toEqual(["member@example.com"]);
    expect(events()).toEqual([
      { transport: "cloudflare", status: "sent", error_code: "" },
      { transport: "cloudflare", status: "failed", error_code: "FALLBACK_E_RECIPIENT_NOT_ALLOWED" },
      { transport: "smtp", status: "sent", error_code: "" },
    ]);
    // A fallback that worked is a warning, not an outage.
    const err = db.db.prepare("SELECT severity, root_cause FROM error_events").get() as { severity: string; root_cause: string };
    expect(err.severity).toBe("warning");
    expect(err.root_cause).toMatch(/Gmail backup sent it/);
    const health = await checkEmail(false);
    expect(health.status).toBe("yellow");
    expect(health.details.join(" ")).toMatch(/Gmail backup in 24 h: 1/);
  });

  it("if both Cloudflare and Gmail fail, the failure is recorded as critical and health turns red", async () => {
    freePlanBinding([]);
    gmailWorks = false;
    expect((await sendEmail(mail("member@example.com"))).sent).toBe(false);
    const severities = (db.db.prepare("SELECT severity FROM error_events").all() as { severity: string }[]).map((r) => r.severity);
    expect(severities).toContain("critical");
    expect((await checkEmail(false)).status).toBe("red");
  });

  it("without a Gmail backup, a Cloudflare refusal is a critical failure", async () => {
    delete vars.SMTP_USER;
    delete vars.SMTP_PASS;
    freePlanBinding([]);
    expect((await sendEmail(mail("member@example.com"))).sent).toBe(false);
    expect(events()).toEqual([{ transport: "cloudflare", status: "failed", error_code: "E_RECIPIENT_NOT_ALLOWED" }]);
  });

  it("without EMAIL_PROVIDER the company Gmail is used, as before", async () => {
    delete vars.EMAIL_PROVIDER;
    expect(emailTransport()).toBe("smtp");
    expect((await sendEmail(mail("member@example.com"))).sent).toBe(true);
    expect(gmail.map((m) => m.to)).toEqual(["member@example.com"]);
    expect(outbox).toHaveLength(0);
  });

  it("Gmail first (EMAIL_PROVIDER = gmail): if Gmail fails, Cloudflare sends it", async () => {
    vars.EMAIL_PROVIDER = "gmail";
    freePlanBinding(["member@example.com"]);
    expect((await sendEmail(mail("member@example.com"))).sent).toBe(true);
    expect(gmail.map((m) => m.to)).toEqual(["member@example.com"]);
    expect(outbox).toHaveLength(0);
    gmailWorks = false;
    expect((await sendEmail(mail("member@example.com"))).sent).toBe(true);
    expect(outbox.map((m) => m.to)).toEqual(["member@example.com"]);
    expect(events()).toEqual([
      { transport: "smtp", status: "sent", error_code: "" },
      { transport: "smtp", status: "failed", error_code: "FALLBACK_E_SMTP" },
      { transport: "cloudflare", status: "sent", error_code: "" },
    ]);
  });
});
