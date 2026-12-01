// Email test: makes the real app send every kind of email it can send, then
// checks each one in Mailpit: it arrived, to the right person, from the right
// sender, with a subject, an HTML and a plain-text version, working links,
// no leftover "undefined"/"null", and Reply-To on form alerts. Also checks
// that an email failure is recorded (not swallowed) by stopping Mailpit.
//
//   npm run dev:test:email

import { randomBytes } from "node:crypto";

import { E2E_BASE, startE2eApp } from "./e2e-app.mjs";
import { bold, killTree, mailpit, readPids, Report, startMailpit, writePids } from "./lib.mjs";

const report = new Report("Email end-to-end test");
const t = (name, ok, detail) => report.check("Emails", name, ok, detail);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(path, { method, form, cookie = "rcc_age=yes" } = {}) {
  method ??= form ? "POST" : "GET";
  const headers = { Cookie: cookie, "CF-Connecting-IP": `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` };
  let body;
  if (form) {
    body = new URLSearchParams(form);
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    headers.Origin = E2E_BASE;
  }
  const r = await fetch(E2E_BASE + path, { method, headers, body, redirect: "manual" });
  return { status: r.status, text: await r.text(), location: r.headers.get("Location") ?? "", cookies: r.headers.getSetCookie?.() ?? [] };
}
const token = (html) => html.match(/name="formToken"[^>]*value="([^"]*)"/)?.[1] ?? "";

async function inspect(label, mail, { to, links = [], replyTo } = {}) {
  t(`${label}: delivered to Mailpit`, Boolean(mail), mail?.Subject ?? "not received");
  if (!mail) return;
  t(`${label}: right recipient`, mail.To?.some((x) => x.Address.toLowerCase() === to.toLowerCase()), mail.To?.map((x) => x.Address).join(", "));
  t(`${label}: sender is the configured address`, mail.From?.Address === "e2e-sender@example.test", mail.From?.Address);
  t(`${label}: has a subject`, (mail.Subject ?? "").length > 5, mail.Subject);
  t(`${label}: has an HTML version`, (mail.HTML ?? "").includes("<"), `${(mail.HTML ?? "").length} chars`);
  t(`${label}: has a plain-text version`, (mail.Text ?? "").length > 40, `${(mail.Text ?? "").length} chars`);
  t(`${label}: no "undefined" or "null" left in the text`, !/\bundefined\b|\bnull\b/.test(`${mail.Text}${mail.HTML}`));
  if (replyTo) t(`${label}: Reply-To is the visitor`, mail.ReplyTo?.some((x) => x.Address === replyTo), mail.ReplyTo?.map((x) => x.Address).join(", ") || "none");
  for (const path of links) {
    const m = mail.Text.match(new RegExp(`https?://[^\\s"<>]+${path.replace(/\//g, "\\/")}[^\\s"<>]*`));
    t(`${label}: contains a ${path} link`, Boolean(m), m?.[0]?.replace(/token=[^&\s]+/, "token=…"));
    if (m) {
      const u = new URL(m[0]);
      const r = await req(u.pathname + u.search);
      t(`${label}: ${path} link opens`, r.status === 200 || r.status === 302, `HTTP ${r.status}`);
    }
  }
}

export async function runEmailTests({ save = true } = {}) {
  let app;
  try {
    console.log(bold("Starting a fresh copy of the app with Mailpit…"));
    app = await startE2eApp();
    app.sql("UPDATE settings SET value = 'inbox@example.test' WHERE key = 'contact_email'");
    const email = `mail-${randomBytes(4).toString("hex")}@example.test`;
    const pass = `Mail-${randomBytes(8).toString("hex")}`;

    // 1. Verification
    let t0 = Date.now();
    let page = await req("/account/sign-up");
    await pause(3200);
    await req("/account/sign-up", { form: { formToken: token(page.text), fax_number: "", name: "Mail Test", email, password: pass, confirm: pass, ageConfirmed: "on", termsAccepted: "on" } });
    await inspect("Verification email", await mailpit.waitFor(email, { subject: "Confirm", after: t0 - 1000 }), { to: email, links: ["/account/verify"] });

    // 2. Already registered (sign-up again with the same email)
    t0 = Date.now();
    page = await req("/account/sign-up");
    await pause(3200);
    await req("/account/sign-up", { form: { formToken: token(page.text), fax_number: "", name: "Mail Test", email, password: pass, confirm: pass, ageConfirmed: "on", termsAccepted: "on" } });
    const dupe = await mailpit.waitFor(email, { after: t0 - 500 });
    await inspect("'Already registered' email", dupe, { to: email, links: ["/account/sign-in", "/account/forgot"] });

    // 3. Password reset
    t0 = Date.now();
    await req("/account/forgot", { form: { email } });
    await inspect("Password reset email", await mailpit.waitFor(email, { subject: "Reset", after: t0 - 1000 }), { to: email, links: ["/account/reset"] });

    // 4. Contact form alert to the company inbox
    t0 = Date.now();
    page = await req("/contact");
    await pause(3200);
    const visitor = `visitor-${randomBytes(3).toString("hex")}@example.test`;
    const sent = await req("/inquiry/general", { form: { formToken: token(page.text), fax_number: "", name: "Email Test Visitor", email: visitor, inquiryType: "general", message: "Testing the form alert email from the end-to-end suite." } });
    t("Contact form accepted", sent.status === 200, `HTTP ${sent.status}`);
    await inspect("Form alert email", await mailpit.waitFor("inbox@example.test", { after: t0 - 1000 }), { to: "inbox@example.test", replyTo: visitor });

    // 5. Every attempt recorded
    const events = app.sql("SELECT kind, status, transport FROM email_events ORDER BY id");
    t("Every email recorded in email_events", events.length >= 4, events.map((e) => `${e.kind}:${e.status}`).join(", "));
    t("All recorded as sent through the SMTP path", events.every((e) => e.status === "sent" && e.transport === "mailpit"));

    // 6. A failure is caught, not swallowed: stop Mailpit and send again.
    const pids = readPids();
    killTree(pids.mailpit);
    delete pids.mailpit;
    writePids(pids);
    await pause(1500);
    t0 = Date.now();
    await req("/account/forgot", { form: { email } });
    const failedRow = app.sql("SELECT status, error_code FROM email_events ORDER BY id DESC LIMIT 1")[0];
    t("With the mail server down, the failure is recorded", failedRow?.status === "failed", `${failedRow?.status} ${failedRow?.error_code}`);
    const err = app.sql("SELECT severity, category, root_cause FROM error_events WHERE category = 'smtp' ORDER BY last_seen DESC LIMIT 1")[0];
    t("…and captured as a critical SMTP error with a root cause", err?.severity === "critical" && err.root_cause.length > 10, err?.root_cause);
    const health = await fetch(`${E2E_BASE}/health/email`).then((r) => r.json());
    t("…and /health/email turns red", health.status === "red", health.checks?.[0]?.summary);
    await startMailpit();
    const healthy = await fetch(`${E2E_BASE}/health/email`).then((r) => r.json());
    t("Mail server back: /health/email green again (live SMTP login)", healthy.status !== "red", healthy.checks?.[0]?.details?.[0]);
  } catch (error) {
    report.add("Run", "Email test completed", "FAIL", error.stack ?? error.message);
  } finally {
    app?.stop();
    await startMailpit().catch(() => {});
  }
  const c = report.counts();
  const file = save ? report.save("email-e2e", c.FAIL ? "FAIL" : "PASS") : "";
  console.log(`\n${bold(`${c.PASS} passed, ${c.FAIL} failed`)}${file ? `  → ${file}` : ""}`);
  return { ok: !c.FAIL, counts: c, file };
}

if (process.argv[1]?.endsWith("test-email.mjs")) {
  const { ok } = await runEmailTests();
  process.exit(ok ? 0 : 1);
}
