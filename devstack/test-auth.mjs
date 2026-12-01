// End-to-end test of the whole sign-in system against the real app (fresh
// database) with real email through Mailpit. Drives it like a browser:
// cookies, forms, redirects; reads emails from Mailpit's API and follows
// their links; computes Authy codes from the setup key the page shows.
//
//   npm run dev:test:auth            (starts its own copy of the app on :4791)
//   node devstack/test-auth.mjs --report   (also writes a report)

import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { E2E_BASE, startE2eApp } from "./e2e-app.mjs";
import { bold, incident, mailpit, Report, ROOT, writeIncident } from "./lib.mjs";

const report = new Report("Sign-in system end-to-end test");
const S = (section) => (name, ok, detail) => report.check(section, name, ok, detail);

// ── A small browser ──────────────────────────────────────────────────────────
class Browser {
  constructor(ip = `198.51.100.${Math.floor(Math.random() * 200) + 20}`) {
    this.jar = new Map([["rcc_age", "yes"]]);
    this.ip = ip;
  }
  store(res) {
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair, ...attrs] = line.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      if (value === "" || attrs.some((a) => /max-age=0\b/i.test(a) || /expires=thu, 01 jan 1970/i.test(a))) this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }
  async request(path, { method = "GET", form, headers: extra = {}, raw } = {}) {
    const headers = { Cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "), Accept: "text/html", "CF-Connecting-IP": this.ip, ...extra };
    let body = raw;
    if (form) {
      body = new URLSearchParams(form);
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    }
    if (method !== "GET" && !("Origin" in extra)) headers.Origin = E2E_BASE;
    const res = await fetch(E2E_BASE + path, { method, headers, body, redirect: "manual" });
    this.store(res);
    return { status: res.status, location: res.headers.get("Location") ?? "", text: await res.text(), requestId: res.headers.get("X-Request-Id") ?? "" };
  }
  get(path) {
    return this.request(path);
  }
  post(path, form, opts = {}) {
    return this.request(path, { method: "POST", form, ...opts });
  }
  async follow(res, limit = 6) {
    let r = res;
    let path = "";
    while (r.status >= 300 && r.status < 400 && r.location && limit-- > 0) {
      const url = new URL(r.location, E2E_BASE);
      path = url.pathname;
      r = await this.get(url.pathname + url.search);
    }
    return { ...r, path };
  }
}

// ── Authy, simulated ─────────────────────────────────────────────────────────
function base32Decode(s) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const out = [];
  for (const c of s.toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    value = (value << 5) | A.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
function totp(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const o = mac[mac.length - 1] & 15;
  return String((((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3]) % 1e6).padStart(6, "0");
}
// The site refuses a code from a step already used, as Authy users would see
// after signing in twice inside 30 seconds. Use each step at most once.
const used = new Map();
async function code(secret) {
  for (;;) {
    const now = Math.floor(Date.now() / 30000);
    const last = used.get(secret) ?? -Infinity;
    for (const step of [now, now + 1]) {
      if (step > last) {
        used.set(secret, step);
        return totp(secret, step);
      }
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// .dev.vars wins over the e2e config's vars, so use the local test setup code when one is set there.
function localSetupCode() {
  try {
    const line = readFileSync(join(ROOT, ".dev.vars"), "utf8").split(/\r?\n/).find((l) => l.trim().startsWith("ADMIN_SETUP_TOKEN"));
    const m = line?.match(/=\s*"?([^"]+)"?\s*$/);
    if (m?.[1]) return m[1].trim();
  } catch {
    /* no .dev.vars */
  }
  return "e2e-setup-code-0123456789";
}

const field = (html, name) => html.match(new RegExp(`name="${name}"[^>]*value="([^"]*)"`))?.[1] ?? "";
const setupKey = (html) => html.match(/<code class="(?:acct__key|adm-key)">([^<]+)<\/code>/)?.[1]?.replace(/\s+/g, "") ?? "";
const linkIn = (text, path) => {
  const m = text?.match(new RegExp(`(https?://[^\\s"<>]+${path.replace(/\//g, "\\/")}\\?token=[A-Za-z0-9_%\\-]+)`));
  return m ? new URL(m[1]) : null;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function signUp(b, email, password, extra = {}) {
  const page = await b.get("/account/sign-up");
  const formToken = field(page.text, "formToken");
  await pause(3200); // the form refuses submissions faster than a person could type
  return b.post("/account/sign-up", { formToken, fax_number: "", name: "E2E Member", email, password, confirm: password, ageConfirmed: "on", termsAccepted: "on", ...extra });
}

// ═════════════════════════════════════════════════════════════════════════════
async function memberFlow(app) {
  console.log(bold("\nREGISTRATION"));
  const t = S("Registration");
  const b = new Browser();
  const email = `member-${randomBytes(4).toString("hex")}@example.test`;
  const pass1 = `Pass-${randomBytes(9).toString("hex")}`;
  const pass2 = `Pass-${randomBytes(9).toString("hex")}`;
  const t0 = Date.now();

  const signed = await signUp(b, email, pass1);
  t("1. Registration accepted", signed.status === 200 && signed.text.includes("Check your email"), `HTTP ${signed.status}`);
  t("   page confirms the email was sent", signed.text.includes("We sent a confirmation link"));
  const row = app.sql("SELECT id, email, password_hash, email_verified_at FROM members WHERE email = ?", email)[0];
  t("2. Member stored in the database", Boolean(row), row ? `id ${row.id}` : "no row");
  t("3. Password is hashed (PBKDF2-SHA256)", row?.password_hash?.startsWith("pbkdf2-sha256$100000$"), row?.password_hash?.split("$").slice(0, 2).join("$"));
  t("4. No plaintext password stored", !JSON.stringify(app.sql("SELECT * FROM members WHERE email = ?", email)).includes(pass1));
  t("5. Verification token stored (hash only)", app.sql("SELECT COUNT(*) n FROM member_tokens WHERE member_id = ? AND purpose = 'verify'", row?.id ?? 0)[0].n === 1);
  const vmail = await mailpit.waitFor(email, { after: t0 - 1000 });
  t("6-7. Verification email delivered and visible in Mailpit", Boolean(vmail), vmail ? `"${vmail.Subject}"` : "nothing arrived");
  const vlink = linkIn(vmail?.Text, "/account/verify");
  t("8. Verification link extracted", Boolean(vlink), vlink?.pathname);
  t("   email has HTML and text versions", Boolean(vmail?.HTML) && Boolean(vmail?.Text));
  t("   token in the email is not the stored value", vlink ? !JSON.stringify(app.sql("SELECT token_hash FROM member_tokens")).includes(vlink.searchParams.get("token")) : false);

  const early = await b.post("/account/sign-in", { email, password: pass1, next: "" });
  t("   sign-in refused before the email is confirmed", early.status === 403, `HTTP ${early.status}`);

  const vpage = await b.get(vlink.pathname + vlink.search);
  t("9. Verification page opens", vpage.status === 200, `HTTP ${vpage.status}`);
  const verified = await b.post(vlink.pathname + vlink.search, { token: vlink.searchParams.get("token") });
  t("10. Account becomes verified", verified.status === 302 && Boolean(app.sql("SELECT email_verified_at v FROM members WHERE email = ?", email)[0]?.v), `${verified.status} → ${verified.location}`);
  const reuse = await new Browser().post(vlink.pathname + vlink.search, { token: vlink.searchParams.get("token") });
  t("11. Verification token cannot be reused", reuse.status !== 302, `HTTP ${reuse.status}`);

  console.log(bold("\nAUTHY SETUP (required)"));
  const a = S("Authy setup");
  const setupPage = await b.follow(verified);
  a("New account is sent to Authy setup", setupPage.path === "/account/two-step", setupPage.path);
  const key = setupKey(setupPage.text);
  a("Setup page shows a QR code and key", setupPage.text.includes("data:image") && key.length >= 16);
  const blocked = await b.get("/account");
  a("Account pages stay closed until Authy is set up", blocked.status === 302 && blocked.location.endsWith("/account/two-step"), blocked.location);
  a("Setup refuses a wrong code", (await b.post("/account/two-step", { password: pass1, code: "000000" })).status === 400);
  a("Setup refuses a wrong password", (await b.post("/account/two-step", { password: "not-my-password", code: "123456" })).status === 400);
  const setup = await b.post("/account/two-step", { password: pass1, code: await code(key) });
  const recovery = [...setup.text.matchAll(/<code>([a-z2-7]{4}-[a-z2-7]{4}-[a-z2-7]{4})<\/code>/g)].map((m) => m[1]);
  a("Setup turns Authy on and shows 10 recovery codes", setup.status === 200 && recovery.length === 10, `${recovery.length} codes`);
  a("Recovery codes stored only as hashes", !JSON.stringify(app.sql("SELECT recovery_codes FROM members WHERE email = ?", email)).includes(recovery[0] ?? "x"));

  console.log(bold("\nLOGIN"));
  const l = S("Login");
  const home = await b.get("/account");
  l("Protected page opens with the session", home.status === 200 && home.text.includes(email), `HTTP ${home.status}`);
  l("Session stored server-side (hashed)", app.sql("SELECT COUNT(*) n FROM member_sessions WHERE member_id = ?", row.id)[0].n >= 1);
  const out = await b.post("/account/sign-out", {});
  l("5. Logout", out.status === 302);
  const after = await b.get("/account");
  l("6. Session invalidated after logout", after.status === 302 && after.location.includes("/account/sign-in"), after.location);
  const bad = await b.post("/account/sign-in", { email, password: "Wrong-password-123", next: "" });
  l("7-8. Wrong password rejected safely (same message as unknown email)", bad.status === 401 && bad.text.includes("do not match"), `HTTP ${bad.status}`);
  const unknown = await new Browser().post("/account/sign-in", { email: "nobody-here@example.test", password: "Whatever-123456", next: "" });
  l("   unknown email gives the same answer (no account guessing)", unknown.status === 401 && unknown.text.includes("do not match"));
  const good = await b.post("/account/sign-in", { email, password: pass1, next: "" });
  l("1. Correct password accepted → Authy code step", good.status === 302 && good.location.endsWith("/account/sign-in/code"), good.location);
  l("   password alone does not create a session", (await b.get("/account")).status === 302);
  l("   wrong Authy code rejected", (await b.post("/account/sign-in/code", { code: "000000" })).status === 400);
  const done = await b.post("/account/sign-in/code", { code: await code(key) });
  l("2-3. Correct code signs in and creates a session", done.status === 302, done.location);
  l("4. Protected page opens", (await b.get("/account")).status === 200);
  await b.post("/account/sign-out", {});

  console.log(bold("\nPASSWORD RESET"));
  const r = S("Password reset");
  const t1 = Date.now();
  const forgot = await b.post("/account/forgot", { email });
  r("1. Reset requested", forgot.status === 200, `HTTP ${forgot.status}`);
  const rmail = await mailpit.waitFor(email, { subject: "Reset", after: t1 - 1000 });
  r("2-3. Reset email delivered and visible in Mailpit", Boolean(rmail), rmail?.Subject);
  const rlink = linkIn(rmail?.Text, "/account/reset");
  r("4. Reset link extracted", Boolean(rlink));
  const token = rlink?.searchParams.get("token") ?? "";
  const rpage = await b.get(rlink.pathname + rlink.search);
  r("5. Reset link valid; page asks for the Authy code", rpage.status === 200 && rpage.text.includes("Code from Authy"));
  r("   refused without the Authy code", (await b.post("/account/reset", { token, password: pass2, confirm: pass2, code: "" })).status === 400);
  r("   refused with a wrong code", (await b.post("/account/reset", { token, password: pass2, confirm: pass2, code: "000000" })).status === 400);
  r("   refused with a weak password", (await b.post("/account/reset", { token, password: "short", confirm: "short", code: "123456" })).status === 400);
  const t2 = Date.now();
  const reset = await b.post("/account/reset", { token, password: pass2, confirm: pass2, code: await code(key) });
  r("6. New password set (link + Authy code)", reset.status === 302, `${reset.status} → ${reset.location}`);
  const stored = app.sql("SELECT password_hash FROM members WHERE email = ?", email)[0]?.password_hash ?? "";
  r("7. New password stored securely", stored.startsWith("pbkdf2-sha256$") && stored !== row.password_hash && !stored.includes(pass2));
  r("   'password changed' notice emailed", Boolean(await mailpit.waitFor(email, { subject: "changed", after: t2 - 1000 })));
  await b.post("/account/sign-out", {});
  const old = await b.post("/account/sign-in", { email, password: pass1, next: "" });
  r("9. Old password no longer works", old.status === 401, `HTTP ${old.status}`);
  const fresh = await b.post("/account/sign-in", { email, password: pass2, next: "" });
  r("8. New password works", fresh.status === 302 && fresh.location.endsWith("/account/sign-in/code"), fresh.location);
  const viaRecovery = await b.post("/account/sign-in/code", { code: recovery[0] });
  r("   lost-phone recovery code signs in (once)", viaRecovery.status === 302);
  await b.post("/account/sign-out", {});
  r("10. Reset token cannot be reused", (await b.post("/account/reset", { token, password: pass1, confirm: pass1, code: await code(key) })).status === 400);

  return { email, pass2, key, memberId: row.id, browser: b };
}

// ═════════════════════════════════════════════════════════════════════════════
async function securityTests(app, m) {
  console.log(bold("\nSECURITY"));
  const s = S("Security");

  // Tokens
  const b = new Browser();
  const t0 = Date.now();
  await b.post("/account/forgot", { email: m.email });
  const mail = await mailpit.waitFor(m.email, { subject: "Reset", after: t0 - 1000 });
  const link = linkIn(mail?.Text, "/account/reset");
  app.sql("UPDATE member_tokens SET expires_at = '2000-01-01T00:00:00.000Z' WHERE member_id = ?", m.memberId);
  const expired = await b.get(link.pathname + link.search);
  s("Expired reset token refused", expired.status === 200 && expired.text.includes("expired"));
  s("Expired token cannot set a password", (await b.post("/account/reset", { token: link.searchParams.get("token"), password: "Another-pass-12345", confirm: "Another-pass-12345", code: await code(m.key) })).status === 400);
  s("Invalid (made-up) token refused", (await b.get(`/account/reset?token=${"A".repeat(43)}`)).text.includes("expired"));
  s("Missing token refused", (await b.get("/account/reset")).text.includes("expired"));
  s("Invalid verification token refused", (await b.post(`/account/verify?token=${"B".repeat(43)}`, { token: "B".repeat(43) })).status !== 302);
  s("Team reset: made-up token refused", (await b.post("/admin/reset", { token: "C".repeat(43), code: "123456", password: "Whatever-pass-123", confirm: "Whatever-pass-123" })).status === 400);

  // Bad input
  const before = app.sql("SELECT COUNT(*) n FROM members")[0].n;
  const dup = await signUp(new Browser(), m.email, "Some-other-pass-123");
  s("Duplicate account: same answer as a new sign-up (no account guessing)", dup.status === 200 && dup.text.includes("Check your email"));
  s("Duplicate account: no second account created", app.sql("SELECT COUNT(*) n FROM members")[0].n === before);
  s("Invalid email address rejected", (await signUp(new Browser(), "not-an-email", "Valid-pass-12345")).status === 400);
  s("Weak password rejected", (await signUp(new Browser(), `weak-${randomBytes(3).toString("hex")}@example.test`, "short")).status === 400);
  s("Under-21 / terms not accepted rejected", (await signUp(new Browser(), `kid-${randomBytes(3).toString("hex")}@example.test`, "Valid-pass-12345", { ageConfirmed: "" })).status === 400);
  const malformed = await new Browser().request("/account/sign-in", { method: "POST", raw: "%%%garbage{{", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: E2E_BASE } });
  s("Malformed request handled without a server error", malformed.status < 500, `HTTP ${malformed.status}`);
  const empty = await new Browser().post("/account/sign-in", {});
  s("Empty sign-in rejected without a server error", empty.status >= 400 && empty.status < 500, `HTTP ${empty.status}`);
  const sqli = await new Browser().post("/account/sign-in", { email: "' OR '1'='1' --", password: "' OR '1'='1' --", next: "" });
  s("SQL injection in sign-in rejected", sqli.status === 401);
  const injector = new Browser();
  const sqliAdmin = await injector.post("/admin/login", { email: "admin'--", password: "' OR 1=1 --", next: "" });
  // Before an owner exists the login page redirects to setup; either way no session may result.
  s("SQL injection in team login rejected", (sqliAdmin.status === 401 || sqliAdmin.location.includes("/admin/setup")) && (await injector.get("/admin")).status === 302, `HTTP ${sqliAdmin.status}`);
  s("Tables intact after injection attempts", app.sql("SELECT COUNT(*) n FROM members")[0].n === before);

  // Cross-site requests
  const foreign = await new Browser().post("/account/sign-in", { email: m.email, password: m.pass2, next: "" }, { headers: { Origin: "https://evil.example" } });
  s("Form posts from another website refused (CSRF)", foreign.status === 403, `HTTP ${foreign.status}`);

  // Unauthorized
  const anon = new Browser();
  for (const path of ["/account", "/account/data", "/admin", "/admin/system", "/admin/members", "/admin/users"]) {
    const res = await anon.get(path);
    s(`Signed-out visitor kept out of ${path}`, res.status === 302 && /sign-in|login/.test(res.location), res.location);
  }
  const memberOnly = new Browser();
  await memberOnly.post("/account/sign-in", { email: m.email, password: m.pass2, next: "" });
  await memberOnly.post("/account/sign-in/code", { code: await code(m.key) });
  s("A member session cannot open the admin area", (await memberOnly.get("/admin")).status === 302);

  // Brute force / rate limits
  const attacker = new Browser("203.0.113.250");
  let last;
  for (let i = 0; i < 8; i++) last = await attacker.post("/account/sign-in", { email: m.email, password: `guess-${i}-xxxxxx`, next: "" });
  s("Password guessing is rate-limited (429)", last.status === 429, `HTTP ${last.status}`);
  const owner = new Browser("203.0.113.251");
  const ok = await owner.post("/account/sign-in", { email: m.email, password: m.pass2, next: "" });
  s("The real member can still sign in from elsewhere during an attack", ok.status === 302);
  const codeGuesser = new Browser("203.0.113.252");
  await codeGuesser.post("/account/sign-in", { email: m.email, password: m.pass2, next: "" });
  let tries = 0;
  let res;
  do {
    res = await codeGuesser.post("/account/sign-in/code", { code: String(100000 + tries) });
    tries += 1;
  } while (res.status === 400 && tries < 10);
  s("Code guessing ends the sign-in after 5 wrong codes", res.status === 302 && res.location.includes("expired"), `after ${tries} tries → ${res.location || res.status}`);

  // Session expiry
  const sessionUser = new Browser();
  await sessionUser.post("/account/sign-in", { email: m.email, password: m.pass2, next: "" });
  await sessionUser.post("/account/sign-in/code", { code: await code(m.key) });
  s("Fresh session works", (await sessionUser.get("/account")).status === 200);
  app.sql("UPDATE member_sessions SET last_seen_at = '2000-01-01T00:00:00.000Z' WHERE member_id = ?", m.memberId);
  s("Idle session expires", (await sessionUser.get("/account")).status === 302);
}

// ═════════════════════════════════════════════════════════════════════════════
async function teamFlow(app) {
  console.log(bold("\nTEAM (admin area)"));
  const t = S("Team sign-in");
  const b = new Browser();
  const email = `owner-${randomBytes(3).toString("hex")}@example.test`;
  const pass1 = `Owner-${randomBytes(9).toString("hex")}`;
  const pass2 = `Owner-${randomBytes(9).toString("hex")}`;

  t("Owner setup page opens on an empty site", (await b.get("/admin/setup")).status === 200);
  const created = await b.post("/admin/setup", { setupCode: localSetupCode(), name: "E2E Owner", email, password: pass1, confirm: pass1 });
  t("Owner account created", created.status === 302, `${created.status} → ${created.location}`);
  t("Setup page closes once an owner exists", (await new Browser().get("/admin/setup")).status === 302);
  const forced = await b.follow(await b.get("/admin"));
  t("New owner must set up Authy before anything else", forced.path === "/admin/account", forced.path);
  await b.post("/admin/account", { intent: "twostep-start" });
  const key = setupKey((await b.get("/admin/account")).text);
  t("Authy setup key shown", key.length >= 16);
  t("Setup refuses a wrong password", (await b.post("/admin/account", { intent: "twostep-confirm", password: "wrong-password-123", code: "123456" })).status === 400);
  const on = await b.post("/admin/account", { intent: "twostep-confirm", password: pass1, code: await code(key) });
  t("Authy turned on", on.status === 200 && on.text.includes("recovery codes"));
  t("Dashboard opens", (await b.get("/admin")).status === 200);
  t("System page opens for the owner", (await b.get("/admin/system")).status === 200);
  await b.post("/admin/logout", {});
  t("Logged out", (await b.get("/admin")).status === 302);

  t("Wrong password rejected", (await b.post("/admin/login", { email, password: "nope-nope-nope-1", next: "" })).status === 401);
  const right = await b.post("/admin/login", { email, password: pass1, next: "" });
  t("Right password → Authy code step", right.status === 302 && right.location.endsWith("/admin/login/code"), right.location);
  t("Wrong code rejected", (await b.post("/admin/login/code", { code: "000000" })).status === 400);
  t("Right code signs in", (await b.post("/admin/login/code", { code: await code(key) })).status === 302);
  t("Dashboard opens", (await b.get("/admin")).status === 200);
  await b.post("/admin/logout", {});

  const tr = S("Team password reset");
  const t0 = Date.now();
  tr("Reset requested", (await b.post("/admin/forgot", { email })).status === 200);
  const mail = await mailpit.waitFor(email, { subject: "Reset", after: t0 - 1000 });
  tr("Reset email delivered to Mailpit", Boolean(mail), mail?.Subject);
  const link = linkIn(mail?.Text, "/admin/reset");
  tr("Reset link extracted", Boolean(link));
  const token = link?.searchParams.get("token") ?? "";
  tr("Refused with a wrong code", (await b.post("/admin/reset", { token, code: "000000", password: pass2, confirm: pass2 })).status === 400);
  const done = await b.post("/admin/reset", { token, code: await code(key), password: pass2, confirm: pass2 });
  tr("New password set with link + Authy code", done.status === 302 && done.location.includes("/admin/login?reset=1"), done.location);
  tr("Reset link cannot be reused", (await b.post("/admin/reset", { token, code: await code(key), password: pass1, confirm: pass1 })).status === 400);
  tr("Old password refused", (await b.post("/admin/login", { email, password: pass1, next: "" })).status === 401);
  const fresh = await b.post("/admin/login", { email, password: pass2, next: "" });
  tr("New password accepted", fresh.status === 302 && fresh.location.endsWith("/admin/login/code"));
  tr("Signed in with new password + code", (await b.post("/admin/login/code", { code: await code(key) })).status === 302);
  tr("Dashboard opens", (await b.get("/admin")).status === 200);

  // Finance (Phase 4), as the signed-in owner.
  const f = S("Finance pages");
  const overview = await b.get("/admin/finance");
  f("Finance overview opens", overview.status === 200 && overview.text.includes("Finance"), `HTTP ${overview.status}`);
  const budget = await b.get("/admin/budget");
  f("Budget shows the owner's two estimates totalling $10,581.06", budget.status === 200 && budget.text.includes("$10,581.06") && budget.text.includes("Cultivator kit and six-tent figure"));
  f("Budget marks them as not verified", budget.text.includes("not yet verified"));
  const madeExpense = await b.post("/admin/expenses/new", {
    date: new Date().toISOString().slice(0, 10),
    amount: "149.99",
    description: "E2E test purchase",
    category: "supplies",
    status: "paid",
    vendorId: "",
    vendorName: "Test Store",
    paymentMethod: "card",
    reference: "E2E-1",
    budgetItemId: "",
    asset: "",
    reimbursedOn: "",
    taxNotes: "",
    notes: "",
  });
  f("Expense recorded", madeExpense.status === 302 && /\/admin\/expenses\/\d+/.test(madeExpense.location), madeExpense.location);
  const page = await b.get(new URL(madeExpense.location, E2E_BASE).pathname);
  f("Expense page warns about the missing receipt", page.status === 200 && page.text.includes("No receipt attached yet"));
  const list = await b.get("/admin/expenses");
  f("Expense list shows it with its total", list.text.includes("E2E test purchase") && list.text.includes("$149.99"));
  const csvRes = await b.get("/admin/finance/export/expenses.csv");
  f("Expenses CSV downloads", csvRes.status === 200 && csvRes.text.includes("E2E test purchase") && csvRes.text.includes("149.99"));
  const finDash = await b.get("/admin");
  f("Dashboard shows the real finance totals", finDash.text.includes("$149.99") && finDash.text.includes("Startup expenses paid"));
  const anonCsv = await new Browser().get("/admin/finance/export/expenses.csv");
  f("CSV is not available signed out", anonCsv.status === 302);

  // Operations (Phase 5), as the signed-in owner.
  const o = S("Operations pages");
  for (const path of ["/admin/calendar", "/admin/calendar?view=week", "/admin/calendar?view=list", "/admin/assets", "/admin/compliance", "/admin/risks"]) {
    const r = await b.get(path);
    o(`${path} opens`, r.status === 200, `HTTP ${r.status}`);
  }
  const today = new Date().toISOString().slice(0, 10);
  const comp = await b.post("/admin/compliance/new", {
    requirement: "E2E: confirm business registration",
    category: "formation",
    responsibleId: "",
    status: "verified",
    deadline: "",
    reviewDate: "",
    evidenceType: "professional",
    verificationSource: "Attorney",
    reviewer: "",
    lastVerified: today,
    notes: "",
  });
  o("Compliance refuses 'Verified' without an attached document", comp.status === 400 && comp.text.includes("attach the supporting document"), `HTTP ${comp.status}`);
  const ev = await b.post("/admin/calendar/new", { title: "E2E insurance renewal", category: "insurance_renewal", date: today, time: "10:30", endDate: "", recurrence: "yearly", repeatUntil: "", location: "", notes: "" });
  o("Calendar event saved", ev.status === 302, ev.location);
  const cal = await b.get(`/admin/calendar?view=week&date=${today}`);
  o("Event appears on the week view", cal.text.includes("E2E insurance renewal") && cal.text.includes("10:30"));
  const assetCsv = await b.get("/admin/operations/export/assets.csv");
  o("Asset CSV downloads", assetCsv.status === 200 && assetCsv.text.includes("Asset ID"));

  // Content workflow (Phase 6): draft → preview → publish, history, SEO.
  const cw = S("Content publishing");
  const marker = `E2E draft line ${randomBytes(3).toString("hex")}`;
  const visitor = new Browser();
  const editPage = await b.get("/admin/content/about");
  cw("Page text editor opens", editPage.status === 200);
  const saved = await b.post("/admin/content/about", { heroLede: marker });
  cw("Saving page text keeps it as a draft", saved.status === 302 && saved.location.includes("saved=1"), saved.location);
  cw("Visitors do NOT see the draft", !(await visitor.get("/about")).text.includes(marker));
  cw("Visitors cannot preview it either", !(await visitor.get("/about?preview=draft")).text.includes(marker));
  const prev = await b.get("/about?preview=draft");
  cw("The editor's preview shows the draft with a banner", prev.text.includes(marker) && prev.text.includes("Preview: unpublished changes"));
  const pub = await b.post("/admin/content/about", { intent: "publish" });
  cw("Publish", pub.status === 302 && pub.location.includes("published=1"), pub.location);
  cw("Visitors now see the published text", (await visitor.get("/about")).text.includes(marker));
  const hist = await b.get("/admin/history?type=page&key=about");
  cw("History lists the published version", hist.status === 200 && hist.text.includes("published"));
  const seoSave = await b.post("/admin/seo", { page: "/press", seoTitle: "Press kit and brand files", seoDescription: "Approved descriptions and emblem files.", seoImage: "", seoImageAlt: "" });
  cw("Search & sharing text saved", seoSave.status === 302, seoSave.location);
  cw("…and used in the page's meta tags", (await visitor.get("/press")).text.includes("Approved descriptions and emblem files."));
  const draftPost = await b.post("/admin/news/new", { title: "E2E draft article", slug: "e2e-draft-article", category: "business", excerpt: "Not public yet.", body: "This article is a draft for the end-to-end test of previews.", status: "draft", publishedAt: "", intent: "save" });
  cw("Draft article saved", draftPost.status === 302, draftPost.location);
  cw("Draft article is hidden from visitors", (await visitor.get("/news/e2e-draft-article")).status === 404);
  cw("…but the editor can preview it", (await b.get("/news/e2e-draft-article?preview=draft")).text.includes("E2E draft article"));

  // Backups & recovery (Phase 7): prove restore, not just export.
  const bk = S("Backups & recovery");
  const backupsPage = await b.get("/admin/backups");
  bk("Backups page opens", backupsPage.status === 200);
  const madeBackup = await b.post("/admin/backups", { intent: "create", label: "E2E before damage", includeFiles: "on" });
  const backupId = madeBackup.location.match(/made=(\d+)/)?.[1];
  bk("Backup made", madeBackup.status === 302 && Boolean(backupId), madeBackup.location);
  const verifyRes = await b.post("/admin/backups", { intent: "verify", id: backupId });
  bk("Backup verifies as intact", verifyRes.text.includes("is intact"));
  const wrongPw = await b.post("/admin/backups/download", { intent: "download", id: backupId, password: "not-my-password" });
  bk("Download refused with a wrong password", wrongPw.status === 302 && wrongPw.location.includes("error="), wrongPw.location);
  const dlRes = await fetch(`${E2E_BASE}/admin/backups/download`, {
    method: "POST",
    headers: { Cookie: [...b.jar].map(([k, v]) => `${k}=${v}`).join("; "), Origin: E2E_BASE, "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": b.ip },
    body: new URLSearchParams({ intent: "download", id: backupId, password: pass2 }),
  });
  const backupFile = new Uint8Array(await dlRes.arrayBuffer());
  bk(
    "Download with the password gives a gzip backup file",
    dlRes.status === 200 && backupFile[0] === 0x1f && backupFile[1] === 0x8b && (dlRes.headers.get("Content-Disposition") ?? "").includes(".json.gz"),
    `HTTP ${dlRes.status}, ${backupFile.length} bytes, starts ${backupFile[0]?.toString(16)} ${backupFile[1]?.toString(16)}, type ${dlRes.headers.get("Content-Type")}, disposition ${dlRes.headers.get("Content-Disposition")}`,
  );
  // Damage: delete the E2E expense and the published About text.
  app.sql("DELETE FROM expenses");
  app.sql("DELETE FROM content_overrides WHERE page = 'about'");
  bk("Damage done (expense gone)", !(await b.get("/admin/expenses")).text.includes("E2E test purchase"));
  const noType = await b.post("/admin/backups", { intent: "restore", id: backupId, confirm: "restore", password: pass2 });
  bk("Restore refused without typing RESTORE exactly", noType.status === 400 && noType.text.includes("Type RESTORE"));
  const restoredRes = await b.post("/admin/backups", { intent: "restore", id: backupId, confirm: "RESTORE", password: pass2 });
  bk("Restore runs and signs everyone out", restoredRes.status === 302 && restoredRes.location.includes("/admin/login?restored="), restoredRes.location);
  bk("…including this browser", (await b.get("/admin")).status === 302);
  const relogin = await b.post("/admin/login", { email, password: pass2, next: "" });
  bk("Sign in again after the restore", relogin.status === 302 && relogin.location.endsWith("/admin/login/code"));
  bk("…with the Authy code", (await b.post("/admin/login/code", { code: await code(key) })).status === 302);
  bk("The deleted expense is back", (await b.get("/admin/expenses")).text.includes("E2E test purchase"));
  bk("The published About text is back", (await new Browser().get("/about")).text.includes(marker));
  const backupHist = await b.get("/admin/backups");
  bk("A recovery checkpoint was saved before the restore", backupHist.text.includes("Recovery checkpoint") && backupHist.text.includes(`Before restoring backup #${backupId}`));
  bk("The restore is in the audit log", (await b.get("/admin/activity")).text.includes(`restored backup #${backupId}`));
  // The daily schedule.
  const cronRes = await fetch(`${E2E_BASE}/cdn-cgi/handler/scheduled?cron=0+9+*+*+*`).catch(() => null);
  await pause(1500);
  const afterCron = await b.get("/admin/backups");
  bk("The daily schedule makes an automatic backup", Boolean(cronRes) && afterCron.text.includes("Automatic (daily)"), cronRes ? `HTTP ${cronRes.status}` : "no response");
  const staleSession = new Browser();
  staleSession.jar = new Map(b.jar);
  app.sql("UPDATE sessions SET last_seen_at = '2000-01-01T00:00:00.000Z'");
  tr("Idle team session expires", (await staleSession.get("/admin")).status === 302);
}

// ═════════════════════════════════════════════════════════════════════════════
export async function runAuthTests({ save = true } = {}) {
  let app;
  try {
    console.log(bold("Starting a fresh copy of the app with Mailpit…"));
    app = await startE2eApp();
    console.log(`App: ${E2E_BASE}  (log: ${app.logFile})`);
    const m = await memberFlow(app);
    await securityTests(app, m);
    await teamFlow(app);
    const h = await fetch(`${E2E_BASE}/health/all`).then((r) => r.json());
    const hs = S("Health after the run");
    for (const c of h.checks) report.add("Health after the run", `${c.name}: ${c.summary}`, c.status === "red" ? "FAIL" : c.status === "yellow" ? "WARNING" : "PASS", c.details.join("; "));
    hs("Overall health not red", h.status !== "red", h.status);
  } catch (error) {
    report.add("Run", "Test run completed", "FAIL", error.stack ?? error.message);
    const file = writeIncident(
      incident({ system: "Authentication", component: "End-to-end test", error: error.message, rootCause: "The test could not finish; see the stack trace in the report and the app log.", action: app ? `Open ${app.logFile}` : "Run npm run dev:health" }),
    );
    console.log(`Incident report: ${file}`);
  } finally {
    app?.stop();
  }
  const c = report.counts();
  const verdict = c.FAIL ? "FAIL" : "PASS";
  const file = save ? report.save("auth-e2e", verdict) : "";
  console.log(`\n${bold(`${c.PASS} passed, ${c.FAIL} failed, ${c.WARNING} warnings`)}${file ? `  → ${file}` : ""}`);
  return { ok: !c.FAIL, counts: c, file };
}

if (process.argv[1]?.endsWith("test-auth.mjs")) {
  const { ok } = await runAuthTests();
  process.exit(ok ? 0 : 1);
}
