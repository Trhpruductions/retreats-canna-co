// Phase 8 quality check against the real app (fresh database, email through
// Mailpit). Complements test-auth.mjs (sign-in) and test-email.mjs (email):
//
//   1. Every public page answers, has its title, description, canonical link
//      and legal notices, and shows no broken values (undefined, NaN …).
//   2. Every internal link and image on the public site resolves.
//   3. The public forms (inquiries, launch list) work and reject bad input.
//   4. Every admin page opens for the owner, and every "new …" form answers an
//      empty submission with validation messages (never a crash).
//   5. Each of the five roles sees exactly the pages its permissions allow;
//      every other admin page and write is refused by the server.
//   6. Security: headers, cookies, cross-site form posts, private caching.
//
//   npm run dev:test:qa

import { randomBytes } from "node:crypto";

import { Browser, code, field, localSetupCode, pause, setupKey } from "./browser.mjs";
import { E2E_BASE, startE2eApp } from "./e2e-app.mjs";
import { bold, incident, mailpit, Report, writeIncident } from "./lib.mjs";

const report = new Report("Phase 8 quality check");
const S = (section) => (name, ok, detail) => report.check(section, name, ok, detail);

const PUBLIC_PAGES = [
  "/",
  "/about",
  "/products",
  "/cultivation",
  "/compliance",
  "/partnerships",
  "/investors",
  "/community",
  "/news",
  "/careers",
  "/contact",
  "/faq",
  "/press",
  "/launch-list",
  "/inquiry/general",
  "/inquiry/investor",
  "/inquiry/manufacturer",
  "/inquiry/supplier",
  "/legal",
  "/legal/privacy",
  "/legal/terms",
  "/legal/disclaimer",
  "/legal/age-verification",
  "/legal/regulatory-disclosures",
  "/account/sign-in",
  "/account/sign-up",
  "/account/forgot",
];

// Admin pages and the capability each needs (null = any signed-in team member).
const ADMIN_PAGES = [
  ["/admin", null],
  ["/admin/account", null],
  ["/admin/products", "content.read"],
  ["/admin/products/new", "content.write"],
  ["/admin/products/import", "content.write"],
  ["/admin/products/1/compliance", "content.read"],
  ["/admin/categories", "content.read"],
  ["/admin/news", "content.read"],
  ["/admin/news/new", "content.write"],
  ["/admin/announcements", "content.read"],
  ["/admin/faqs", "content.read"],
  ["/admin/content", "content.read"],
  ["/admin/content/about", "content.read"],
  ["/admin/history", "content.read"],
  ["/admin/seo", "content.read"],
  ["/admin/media", "content.read"],
  ["/admin/inbox", "inquiries.read"],
  ["/admin/launch-list", "inquiries.read"],
  ["/admin/members", "members.manage"],
  ["/admin/tasks", "tasks.read"],
  ["/admin/tasks/new", "tasks.write"],
  ["/admin/calendar", "tasks.read"],
  ["/admin/calendar/new", "tasks.write"],
  ["/admin/journal", "journal.read"],
  ["/admin/journal/new", "journal.write"],
  ["/admin/documents", "documents.read"],
  ["/admin/documents/new", "documents.write"],
  ["/admin/contacts", "contacts.read"],
  ["/admin/contacts/new", "contacts.write"],
  ["/admin/vendors", "contacts.read"],
  ["/admin/vendors/new", "contacts.write"],
  ["/admin/finance", "finance.read"],
  ["/admin/expenses", "finance.read"],
  ["/admin/expenses/new", "finance.write"],
  ["/admin/budget", "finance.read"],
  ["/admin/budget/new", "finance.write"],
  ["/admin/contributions", "finance.read"],
  ["/admin/contributions/new", "finance.write"],
  ["/admin/assets", "operations.read"],
  ["/admin/assets/new", "operations.write"],
  ["/admin/compliance", "operations.read"],
  ["/admin/compliance/new", "operations.write"],
  ["/admin/risks", "operations.read"],
  ["/admin/risks/new", "operations.write"],
  ["/admin/incidents", "operations.read"],
  ["/admin/incidents/new", "operations.write"],
  ["/admin/compliance-center", "operations.read"],
  ["/admin/compliance-center?all=1", "operations.read"],
  ["/admin/licenses/new", "operations.write"],
  ["/admin/inspections/new", "operations.write"],
  ["/admin/corrective-actions/new", "operations.write"],
  ["/admin/alerts/new", "operations.write"],
  ["/admin/legal", "operations.read"],
  ["/admin/legal/authorities/new", "operations.write"],
  ["/admin/legal/research/new", "operations.write"],
  ["/admin/executive", null],
  ["/admin/ai", null],
  ["/admin/company", null],
  ["/admin/company/contracts", "documents.read"],
  ["/admin/company/contracts/new", "documents.write"],
  ["/admin/company/insurance", "documents.read"],
  ["/admin/company/people", "users.manage"],
  ["/admin/company/facilities", "operations.read"],
  ["/admin/company/tax", "finance.read"],
  ["/admin/company/ownership", "finance.read"],
  ["/admin/users", "users.manage"],
  ["/admin/settings", "settings.manage"],
  ["/admin/system", "settings.manage"],
  ["/admin/activity", "activity.read"],
  ["/admin/backups", "export"],
];

// Mirrors app/lib/admin/labels.ts ROLE_CAPABILITIES (checked against the
// pages, so a drift between the two shows up as a failure here).
const ROLE_CAPS = {
  owner: "*",
  admin: [
    "content.read", "content.write", "inquiries.read", "inquiries.write", "users.manage", "members.manage", "settings.manage", "activity.read", "export",
    "tasks.read", "tasks.write", "journal.read", "journal.write", "documents.read", "documents.write", "contacts.read", "contacts.write",
    "finance.read", "finance.write", "operations.read", "operations.write",
  ],
  editor: ["content.read", "content.write", "tasks.read", "tasks.write", "journal.read"],
  relations: ["content.read", "inquiries.read", "inquiries.write", "tasks.read", "tasks.write", "journal.read", "contacts.read", "contacts.write"],
  viewer: ["content.read", "tasks.read", "journal.read"],
};
const allows = (role, cap) => cap === null || ROLE_CAPS[role] === "*" || ROLE_CAPS[role].includes(cap);

const BROKEN = [/>\s*undefined\s*</, />\s*null\s*</, /\bNaN\b/, /\[object Object\]/, /\$-?NaN/, /Invalid Date/];
const brokenValue = (html) => {
  const body = html.replace(/<script[\s\S]*?<\/script>/g, "");
  return BROKEN.map((re) => body.match(re)?.[0]).find(Boolean) ?? "";
};
const attr = (html, re) => html.match(re)?.[1] ?? "";

// Reads every <input>, <select> and <textarea> of the first form whose action
// matches, and fills them with plausible values (overrides win).
function fillForm(html, overrides = {}) {
  const values = {};
  for (const m of html.matchAll(/<input\b[^>]*>/g)) {
    const tag = m[0];
    const name = attr(tag, /\bname="([^"]+)"/);
    if (!name) continue;
    const type = attr(tag, /\btype="([^"]+)"/) || "text";
    const value = attr(tag, /\bvalue="([^"]*)"/);
    if (type === "hidden") values[name] = value;
    else if (type === "checkbox") values[name] = value || "on";
    else if (type === "radio") values[name] ??= value;
    else if (type === "email") values[name] = `qa-${randomBytes(3).toString("hex")}@example.test`;
    else if (type === "tel") values[name] = "555-0100";
    else if (type === "url" || /inputMode="url"/.test(tag)) values[name] = "https://example.test";
    else if (type === "number") values[name] = "1";
    else if (type === "date") values[name] = new Date().toISOString().slice(0, 10);
    else values[name] = name === "fax_number" ? "" : "QA check value";
  }
  for (const m of html.matchAll(/<select\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const opts = [...m[2].matchAll(/<option\b[^>]*\bvalue="([^"]*)"/g)].map((o) => o[1]).filter(Boolean);
    values[m[1]] = opts[0] ?? "";
  }
  for (const m of html.matchAll(/<textarea\b[^>]*\bname="([^"]+)"/g)) values[m[1]] = "This is an automated quality-check message, long enough to pass the minimum length rules.";
  return { ...values, ...overrides };
}

// ═════════════════════════════════════════════════════════════════════════════
async function publicSite() {
  console.log(bold("\nPUBLIC PAGES"));
  const p = S("Public pages");
  const v = new Browser();
  const links = new Set();
  const images = new Set();
  for (const path of PUBLIC_PAGES) {
    const r = await v.get(path);
    const text = r.text.replace(/<!-- -->/g, "");
    const title = attr(r.text, /<title>([^<]*)<\/title>/);
    const description = attr(r.text, /<meta name="description" content="([^"]*)"/);
    const canonical = attr(r.text, /<link rel="canonical" href="([^"]*)"/);
    const problems = [];
    if (r.status !== 200) problems.push(`HTTP ${r.status}`);
    if (!title) problems.push("no <title>");
    // Account pages are kept out of search (noindex), so they need no description.
    if (!description && !path.startsWith("/account")) problems.push("no meta description");
    if (path.startsWith("/account") && !/name="robots" content="noindex/.test(r.text)) problems.push("account page not noindex");
    if (!path.startsWith("/account") && !canonical) problems.push("no canonical link");
    if (!/<html[^>]*\blang="en/.test(r.text)) problems.push("no lang");
    if (!/name="viewport"/.test(r.text)) problems.push("no viewport meta");
    if (!/adults 21 and older|21\+|21 or older/i.test(text)) problems.push("no age notice");
    if (!/disclaimer/i.test(r.text)) problems.push("no disclaimer link");
    const bad = brokenValue(r.text);
    if (bad) problems.push(`shows "${bad}"`);
    if ((r.text.match(/<h1\b/g) ?? []).length !== 1) problems.push(`${(r.text.match(/<h1\b/g) ?? []).length} <h1>`);
    const noAlt = [...r.text.matchAll(/<img\b(?![^>]*\balt=)[^>]*>/g)].length;
    if (noAlt) problems.push(`${noAlt} image(s) without alt`);
    p(`${path}`, problems.length === 0, problems.join("; ") || title);
    for (const m of r.text.matchAll(/\bhref="(\/[^"#?]*)/g)) if (!m[1].startsWith("//")) links.add(m[1]);
    for (const m of r.text.matchAll(/\bsrc="(\/[^"]+)"/g)) images.add(m[1]);
    for (const m of r.text.matchAll(/\bsrcset="([^"]+)"/g)) for (const part of m[1].split(",")) images.add(part.trim().split(/\s+/)[0]);
  }
  // A published article and a product page (first of each).
  const news = await v.get("/news");
  const article = attr(news.text, /href="(\/news\/[a-z0-9-]+)"/);
  if (article) {
    const r = await v.get(article);
    p(`Article ${article}`, r.status === 200 && !brokenValue(r.text) && /application\/ld\+json/.test(r.text), `HTTP ${r.status}`);
  }
  const products = await v.get("/products");
  const product = attr(products.text, /href="(\/products\/[a-z0-9-]+)"/);
  if (product) {
    const r = await v.get(product);
    p(`Product ${product}`, r.status === 200 && !brokenValue(r.text), `HTTP ${r.status}`);
  }
  const missing = await v.get("/this-page-does-not-exist");
  p("Unknown address answers 404 with the site's page", missing.status === 404 && /<title>/.test(missing.text), `HTTP ${missing.status}`);
  const robots = await v.get("/robots.txt");
  p("robots.txt keeps /admin and /account out of search", robots.status === 200 && /Disallow: \/admin/.test(robots.text) && /Sitemap:/.test(robots.text));
  const sitemap = await v.get("/sitemap.xml");
  const sitemapUrls = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  p("sitemap.xml lists the public pages", sitemap.status === 200 && sitemapUrls.length >= 15, `${sitemapUrls.length} addresses`);
  p("sitemap.xml has no private addresses", !sitemapUrls.some((u) => /^\/(admin|account)/.test(u)));
  const gate = await new Browser().request("/", {});
  const ageless = new Browser();
  ageless.jar.delete("rcc_age");
  const gated = await ageless.get("/");
  p("Age check appears for a first-time visitor", gated.status === 200 && /21/.test(gated.text) && gate.status === 200);
  for (const path of ["/philosophy", "/company", "/journal", "/sustainability"]) {
    const r = await v.get(path);
    p(`Old address ${path} redirects permanently`, r.status === 301 || r.status === 308, `${r.status} → ${r.location}`);
  }

  console.log(bold("\nLINKS AND IMAGES"));
  const l = S("Links and images");
  for (const u of sitemapUrls) links.add(u);
  const broken = [];
  for (const href of [...links].sort()) {
    if (/^\/(admin|@|account\/(sign-out|data|saved))/.test(href)) continue;
    const r = await v.get(href);
    if (r.status >= 400 && !(r.status === 405)) broken.push(`${href} (${r.status})`);
  }
  l(`All ${links.size} internal links resolve`, broken.length === 0, broken.join(", "));
  const brokenImg = [];
  for (const src of images) {
    const res = await fetch(E2E_BASE + src, { method: "GET" });
    if (!res.ok) brokenImg.push(`${src} (${res.status})`);
    await res.arrayBuffer();
  }
  l(`All ${images.size} images and scripts load`, brokenImg.length === 0, brokenImg.join(", "));
}

// ═════════════════════════════════════════════════════════════════════════════
async function publicForms(app) {
  console.log(bold("\nPUBLIC FORMS"));
  const f = S("Public forms");
  for (const kind of ["general", "investor", "manufacturer", "supplier"]) {
    const b = new Browser();
    const page = await b.get(`/inquiry/${kind}`);
    const empty = await b.post(`/inquiry/${kind}`, { formToken: field(page.text, "formToken"), fax_number: "" });
    f(`${kind} inquiry: empty form is refused with messages`, empty.status === 400 && /required|Please/i.test(empty.text), `HTTP ${empty.status}`);
    await pause(3200);
    const before = app.sql("SELECT COUNT(*) n FROM inquiries")[0].n;
    const sent = await b.post(`/inquiry/${kind}`, fillForm(page.text.slice(page.text.indexOf(`action="/inquiry/${kind}"`) - 200), { fax_number: "" }));
    const after = app.sql("SELECT COUNT(*) n FROM inquiries")[0].n;
    f(`${kind} inquiry: a complete form is saved`, sent.status === 200 && after === before + 1, `HTTP ${sent.status}, ${after - before} saved${sent.status !== 200 ? `: ${sent.text.match(/"errors":\{[^}]*\}/)?.[0] ?? ""}` : ""}`);
  }
  const bot = new Browser();
  const botPage = await bot.get("/inquiry/general");
  const beforeBot = app.sql("SELECT COUNT(*) n FROM inquiries")[0].n;
  await bot.post("/inquiry/general", fillForm(botPage.text, { fax_number: "spam" }));
  f("Spam trap: a filled hidden field is accepted silently and not saved", app.sql("SELECT COUNT(*) n FROM inquiries")[0].n === beforeBot);
  const fast = await bot.post("/inquiry/general", fillForm(botPage.text, { fax_number: "" }));
  f("A form sent faster than a person can type is refused", fast.status >= 400, `HTTP ${fast.status}`);

  const ll = new Browser();
  const llPage = await ll.get("/launch-list");
  const noConsent = await ll.post("/launch-list", { formToken: field(llPage.text, "formToken"), fax_number: "", email: "qa-list@example.test" });
  f("Launch list: refused without the 21+ consent box", noConsent.status === 400 && /21/.test(noConsent.text), `HTTP ${noConsent.status}`);
  await pause(3200);
  const sentAt = Date.now();
  const joined = await ll.post("/launch-list", { formToken: field(llPage.text, "formToken"), fax_number: "", email: "qa-list@example.test", consent: "yes" });
  const pending = app.sql("SELECT confirmed_at FROM launch_signups WHERE email = 'qa-list@example.test'")[0];
  f("Launch list: with consent, the address waits for email confirmation", joined.status === 200 && pending && pending.confirmed_at === null, `HTTP ${joined.status}`);
  const mail = await mailpit.waitFor("qa-list@example.test", { subject: "launch list", after: sentAt - 1000 });
  const link = (mail?.Text ?? "").match(/https?:\/\/[^\s]+\/launch-list\/confirm\?token=([A-Za-z0-9_%-]+)/);
  f("Launch list: a confirmation email with a link is sent", Boolean(link), mail ? "no link in the email" : "no email");
  if (link) {
    const token = decodeURIComponent(link[1]);
    const page = await ll.get(`/launch-list/confirm?token=${encodeURIComponent(token)}`);
    f("Launch list: opening the link only shows a button", page.status === 200 && /add me to the list/i.test(page.text) && app.sql("SELECT confirmed_at FROM launch_signups WHERE email = 'qa-list@example.test'")[0]?.confirmed_at === null);
    const done = await ll.post(`/launch-list/confirm?token=${encodeURIComponent(token)}`, { token });
    f("Launch list: pressing the button confirms the address", done.status === 200 && Boolean(app.sql("SELECT confirmed_at FROM launch_signups WHERE email = 'qa-list@example.test'")[0]?.confirmed_at), `HTTP ${done.status}`);
    const again = await ll.post(`/launch-list/confirm?token=${encodeURIComponent(token)}`, { token });
    f("Launch list: the link works only once", again.status === 400, `HTTP ${again.status}`);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
async function signInWithAuthy(b, email, password) {
  const r = await b.post("/admin/login", { email, password, next: "" });
  if (r.status !== 302) throw new Error(`Login for ${email} answered ${r.status}`);
  return r;
}

async function makeOwner() {
  const b = new Browser();
  const email = `qa-owner-${randomBytes(3).toString("hex")}@example.test`;
  const password = `Owner-${randomBytes(9).toString("hex")}`;
  const made = await b.post("/admin/setup", { setupCode: localSetupCode(), name: "QA Owner", email, password, confirm: password });
  if (made.status !== 302) throw new Error(`Owner setup answered ${made.status}`);
  await b.post("/admin/account", { intent: "twostep-start" });
  const key = setupKey((await b.get("/admin/account")).text);
  const on = await b.post("/admin/account", { intent: "twostep-confirm", password, code: await code(key) });
  if (on.status !== 200) throw new Error("Owner Authy setup failed");
  return { b, email, password, key };
}

/** Creates a team member with a role, then signs them in, changes the temporary password and sets up Authy, as a new person would. */
async function makeMember(owner, role) {
  const email = `qa-${role}-${randomBytes(3).toString("hex")}@example.test`;
  const temp = `Temp-${randomBytes(9).toString("hex")}`;
  const made = await owner.b.post("/admin/users", { name: `QA ${role}`, email, role, password: temp });
  if (made.status !== 302) throw new Error(`Creating the ${role} answered ${made.status}`);
  const b = new Browser();
  await signInWithAuthy(b, email, temp);
  const forced = await b.follow(await b.get("/admin/tasks"));
  const password = `Mine-${randomBytes(9).toString("hex")}`;
  let changedOk = true;
  if (forced.path === "/admin/account") {
    const changed = await b.post("/admin/account", { intent: "password", current: temp, next: password, confirm: password });
    changedOk = changed.status === 302;
    await signInWithAuthy(b, email, password);
  }
  await b.post("/admin/account", { intent: "twostep-start" });
  const key = setupKey((await b.get("/admin/account")).text);
  const on = await b.post("/admin/account", { intent: "twostep-confirm", password: changedOk ? password : temp, code: await code(key) });
  if (on.status !== 200) throw new Error(`Authy setup for the ${role} failed (${on.status})`);
  return { b, email, password, key, role, forcedToAccount: forced.path === "/admin/account" };
}

async function adminPages(owner) {
  console.log(bold("\nADMIN PAGES (owner)"));
  const a = S("Admin pages");
  for (const [path] of ADMIN_PAGES) {
    const r = await owner.b.get(path);
    const bad = brokenValue(r.text);
    const cache = r.status === 200;
    a(`${path}`, r.status === 200 && !bad && cache, `HTTP ${r.status}${bad ? `, shows "${bad}"` : ""}`);
  }
  const res = await fetch(`${E2E_BASE}/admin/finance`, { headers: { Cookie: [...owner.b.jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
  a("Admin pages are never cached", /no-store/.test(res.headers.get("Cache-Control") ?? ""), res.headers.get("Cache-Control"));
  a("Admin pages are kept out of search engines", /noindex/.test(res.headers.get("X-Robots-Tag") ?? "") || /noindex/.test(await res.text()), res.headers.get("X-Robots-Tag"));

  console.log(bold("\nADMIN FORMS (empty submission)"));
  const fm = S("Admin forms");
  for (const [path] of ADMIN_PAGES.filter(([p]) => p.endsWith("/new"))) {
    const page = await owner.b.get(path);
    const hasForm = /<form\b[^>]*method="post"/i.test(page.text);
    const r = await owner.b.post(path, {});
    fm(`${path}: empty form gives messages, not a crash`, hasForm && r.status === 400 && /required|Please|must|Enter|Choose|Give/i.test(r.text), `form ${hasForm ? "present" : "MISSING"}, HTTP ${r.status}`);
  }
}

async function roles(owner, app) {
  console.log(bold("\nROLES"));
  const rr = S("Roles and permissions");
  for (const role of ["admin", "editor", "relations", "viewer"]) {
    let m;
    try {
      m = await makeMember(owner, role);
    } catch (error) {
      rr(`${role}: account set up`, false, error.message);
      continue;
    }
    rr(`${role}: a new account must change its temporary password and set up Authy first`, m.forcedToAccount);
    const wrong = [];
    for (const [path, cap] of ADMIN_PAGES) {
      const r = await m.b.get(path);
      const expected = allows(role, cap);
      const got = r.status === 200;
      if (expected !== got) wrong.push(`${path} ${expected ? "should open" : "should be refused"} (HTTP ${r.status})`);
      if (!expected && r.status === 200) continue;
      if (!expected && !(r.status === 403 || r.status === 302 || r.status === 404)) wrong.push(`${path} refused with HTTP ${r.status}`);
    }
    rr(`${role}: sees exactly the ${ADMIN_PAGES.filter(([, c]) => allows(role, c)).length} pages its role allows`, wrong.length === 0, wrong.join("; "));
    // Writes the role may not make are refused by the server even when posted directly.
    const writes = [
      ["/admin/expenses/new", "finance.write", { date: "2026-01-01", amount: "1.00", description: "Not allowed", category: "supplies", status: "paid" }],
      ["/admin/users", "users.manage", { name: "Sneaky", email: "sneaky@example.test", role: "owner", password: "a-long-password-123456" }],
      ["/admin/tasks/new", "tasks.write", { title: "Role write check", status: "not_started", priority: "normal", category: "formation" }],
      ["/admin/news/new", "content.write", { title: "Role news check", slug: "", category: "business", excerpt: "x", body: "A body long enough to save as a draft article.", status: "draft", intent: "save" }],
      ["/admin/settings", "settings.manage", { contactEmail: "attacker@example.test" }],
      ["/admin/backups", "export", { intent: "create", label: "not allowed" }],
      ["/admin/products/1/compliance", "compliance.manage", { intent: "review", area: "classification", decision: "rejected", notes: "role check" }],
    ];
    const leaks = [];
    for (const [path, cap, form] of writes) {
      if (allows(role, cap)) continue;
      const r = await m.b.post(path, form);
      if (r.status < 400 && !(r.status === 302 && /login/.test(r.location))) leaks.push(`${path} answered ${r.status}`);
    }
    rr(`${role}: writes outside its role are refused by the server`, leaks.length === 0, leaks.join("; "));
    if (role === "admin") {
      const promote = await m.b.post("/admin/users", { name: "Second owner", email: "owner2@example.test", role: "owner", password: "a-long-password-123456" });
      rr("admin: cannot create an owner", promote.status === 400 || promote.status === 403, `HTTP ${promote.status}`);
      const restore = await m.b.post("/admin/backups", { intent: "restore", id: "1", confirm: "RESTORE", password: m.password });
      rr("admin: cannot restore a backup", restore.status >= 400 || /owner/i.test(restore.text), `HTTP ${restore.status}`);
    }
  }
  const sneaky = app.sql("SELECT COUNT(*) n FROM users WHERE email IN ('sneaky@example.test', 'owner2@example.test')")[0].n;
  rr("No account was created by a refused request", sneaky === 0, `${sneaky} found`);
  const anon = new Browser();
  const leaks = [];
  for (const [path] of ADMIN_PAGES) {
    const r = await anon.get(path);
    if (!(r.status === 302 && r.location.includes("/admin/login"))) leaks.push(`${path} → ${r.status}`);
  }
  rr("Signed out: every admin page sends you to sign in", leaks.length === 0, leaks.join("; "));
}

// ═════════════════════════════════════════════════════════════════════════════
async function security(owner) {
  console.log(bold("\nSECURITY"));
  const s = S("Security");
  const res = await fetch(`${E2E_BASE}/`, { headers: { Cookie: "rcc_age=yes" } });
  const h = (k) => res.headers.get(k) ?? "";
  s("Content-Security-Policy set", /default-src/.test(h("Content-Security-Policy")), h("Content-Security-Policy").slice(0, 120));
  s("Clickjacking blocked (frame-ancestors / X-Frame-Options)", /frame-ancestors 'none'|frame-ancestors 'self'/.test(h("Content-Security-Policy")) || /DENY|SAMEORIGIN/i.test(h("X-Frame-Options")));
  s("X-Content-Type-Options nosniff", h("X-Content-Type-Options") === "nosniff");
  s("Referrer-Policy set", Boolean(h("Referrer-Policy")), h("Referrer-Policy"));
  s("Request id on every answer", Boolean(h("X-Request-Id")));
  // Cookies.
  const b = new Browser();
  const login = await fetch(`${E2E_BASE}/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: E2E_BASE, Cookie: "rcc_age=yes", "CF-Connecting-IP": b.ip },
    body: new URLSearchParams({ email: owner.email, password: owner.password, next: "" }),
    redirect: "manual",
  });
  const cookies = login.headers.getSetCookie?.() ?? [];
  const challenge = cookies.find((c) => /^(__Host-)?rcc_/.test(c)) ?? "";
  // Local HTTP cannot use __Host-/Secure; tests/auth.test.ts checks those over HTTPS.
  s("Sign-in cookie is HttpOnly and SameSite", /HttpOnly/i.test(challenge) && /SameSite=(Lax|Strict)/i.test(challenge), challenge.replace(/=[^;]+/, "=…"));
  // Cross-site form post.
  const csrf = await owner.b.post("/admin/tasks/new", { title: "Cross-site", status: "not_started", priority: "normal", category: "formation" }, { headers: { Origin: "https://evil.example" } });
  s("A form posted from another website is refused", csrf.status === 403, `HTTP ${csrf.status}`);
  // Private files and exports when signed out.
  // (/health/all is open on the local test copy by design; production requires
  // a sign-in or HEALTH_TOKEN, checked by the release gate against the live site.)
  for (const path of ["/admin/files/1", "/admin/export", "/admin/finance/export/expenses.csv", "/admin/operations/export/assets.csv", "/admin/backups/download", "/account/data"]) {
    const r = await new Browser().get(path);
    s(`Signed out: ${path} is not served`, r.status === 302 || r.status === 401 || r.status === 403 || r.status === 404, `HTTP ${r.status}`);
  }
  // Brute force.
  const guesser = new Browser("203.0.113.77");
  let limited = false;
  for (let i = 0; i < 12; i++) {
    const r = await guesser.post("/admin/login", { email: owner.email, password: `wrong-guess-${i}-xx`, next: "" });
    if (r.status === 429 || /too many/i.test(r.text)) {
      limited = true;
      break;
    }
  }
  s("Repeated wrong passwords are slowed down", limited);
  // Errors never leak internals.
  const weird = await new Browser().get("/products/%E0%A4%A");
  s("A malformed address shows no stack trace", !/at\s+[\w.<>]+\s+\([^)]*:\d+:\d+\)|\.server\.ts/.test(weird.text) && weird.status < 500, `HTTP ${weird.status}`);
}

// ═════════════════════════════════════════════════════════════════════════════
async function persistence(owner, app) {
  console.log(bold("\nDATABASE PERSISTENCE"));
  const d = S("Persistence");
  const title = `QA persisted task ${randomBytes(3).toString("hex")}`;
  const made = await owner.b.post("/admin/tasks/new", { title, description: "", status: "not_started", priority: "normal", category: "formation", dueDate: "", assigneeId: "" });
  d("Task saved", made.status === 302, made.location);
  const id = made.location.match(/\/admin\/tasks\/(\d+)/)?.[1];
  d("Stored in the database", app.sql("SELECT COUNT(*) n FROM tasks WHERE title = ?", title)[0].n === 1);
  const edited = await owner.b.post(`/admin/tasks/${id}`, { title: `${title} (edited)`, description: "Changed", status: "in_progress", priority: "high", category: "formation", dueDate: "", assigneeId: "" });
  d("Edit saved", edited.status === 302, edited.location);
  const row = app.sql("SELECT status, priority FROM tasks WHERE id = ?", Number(id))[0];
  d("Edit stored", row?.status === "in_progress" && row?.priority === "high", JSON.stringify(row));
  d("Edit is in the audit log", app.sql("SELECT COUNT(*) n FROM activity_log WHERE entity_type = 'task' AND entity_id = ?", String(id))[0].n >= 2);
  const list = await owner.b.get("/admin/tasks");
  d("List shows the edited task", list.text.includes(`${title} (edited)`));
}

// ═════════════════════════════════════════════════════════════════════════════
export async function runQaTests({ save = true } = {}) {
  let app;
  try {
    console.log(bold("Starting a fresh copy of the app with Mailpit…"));
    app = await startE2eApp();
    console.log(`App: ${E2E_BASE}  (log: ${app.logFile})`);
    await publicSite();
    await publicForms(app);
    const owner = await makeOwner();
    await adminPages(owner);
    await persistence(owner, app);
    await roles(owner, app);
    await security(owner);
    const errors = app.sql("SELECT fingerprint, message, count FROM error_events WHERE severity IN ('critical', 'error') ORDER BY count DESC LIMIT 10");
    report.check("Errors captured during the run", "No server errors were recorded (refusals the test provoked are warnings)", errors.length === 0, errors.map((e) => `${e.count}× ${e.message}`).join("; "));
  } catch (error) {
    let state = "";
    if (app) {
      const answering = await fetch(`${E2E_BASE}/health`, { signal: AbortSignal.timeout(3000) }).then((r) => r.status).catch((e) => e.cause?.code ?? e.message);
      let alive = false;
      try {
        process.kill(app.pid, 0);
        alive = true;
      } catch {
        /* gone */
      }
      state = ` [test app process ${alive ? "still running" : "gone"}, /health: ${answering}, cause: ${error.cause?.code ?? "n/a"}]`;
    }
    report.add("Run", "Test run completed", "FAIL", (error.stack ?? error.message) + state);
    const file = writeIncident(incident({ system: "Quality check", component: "End-to-end QA", error: error.message, rootCause: "The QA run could not finish; see the report and the app log.", action: app ? `Open ${app.logFile}` : "Run npm run dev:health" }));
    console.log(`Incident report: ${file}`);
  } finally {
    app?.stop();
  }
  const c = report.counts();
  const verdict = c.FAIL ? "FAIL" : "PASS";
  const file = save ? report.save("qa-e2e", verdict) : "";
  console.log(`\n${bold(`${c.PASS} passed, ${c.FAIL} failed, ${c.WARNING} warnings`)}${file ? `  → ${file}` : ""}`);
  return { ok: !c.FAIL, counts: c, file };
}

if (process.argv[1]?.endsWith("test-qa.mjs")) {
  const { ok } = await runQaTests();
  process.exit(ok ? 0 : 1);
}
