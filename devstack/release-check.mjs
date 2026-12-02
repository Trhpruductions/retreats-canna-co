// The release gate. Nothing ships unless this passes:
//
//    1 dependencies        installed, no critical vulnerabilities (npm audit)
//    2 environment         local + production settings present (names only)
//    3 build               production build succeeds
//    4 types               TypeScript strict type check
//    5 lint                (no linter configured → reported as a warning, not faked)
//    6 unit + integration  vitest (real SQL on SQLite)
//    7 migrations          every schema step applied to a copy of the newest production backup
//    8 sign-in end-to-end  registration, verification, Authy, login, logout, reset, security
//    9 email end-to-end    every email kind through SMTP into Mailpit, failure capture
//   10 security            secret scan of tracked files, ignore rules, audit
//   11 production config   wrangler.jsonc, domains, logging
//   12 production health   https://retreatscannaco.com/health (and /health/all with HEALTH_TOKEN)
//
// Any failure in a critical step → RELEASE BLOCKED (exit code 1).
//   npm run release:check            everything
//   npm run release:check -- --quick skip the two end-to-end suites

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { checkEnvironment, devVars } from "./env-check.mjs";
import { bold, green, incident, red, Report, ROOT, runCommand, writeIncident, yellow } from "./lib.mjs";

const quick = process.argv.includes("--quick");
const report = new Report("Release check");
const critical = new Set();
const step = (n, title) => console.log(bold(`\n[${n}] ${title}`));
const fail = (section, name, detail, isCritical = true) => {
  report.add(section, name, "FAIL", detail);
  if (isCritical) critical.add(section);
};
const pass = (section, name, detail) => report.add(section, name, "PASS", detail);
const warn = (section, name, detail) => report.add(section, name, "WARNING", detail);
const tail = (text, n = 25) => text.trim().split(/\r?\n/).slice(-n).join("\n");

// 1 ── Dependencies
step(1, "Dependencies");
{
  const S = "1. Dependencies";
  const ls = runCommand("npm", ["ls", "--omit=dev", "--depth=0"], { quiet: true });
  ls.ok ? pass(S, "Production dependencies installed and consistent") : fail(S, "npm ls reports problems", tail(ls.output, 8));
  const audit = runCommand("npm", ["audit", "--omit=dev", "--json"], { quiet: true, timeoutMs: 120_000 });
  try {
    const v = JSON.parse(audit.output.slice(audit.output.indexOf("{"))).metadata?.vulnerabilities ?? {};
    if (v.critical) fail(S, "Critical vulnerabilities in production dependencies", JSON.stringify(v));
    else if (v.high) warn(S, "High-severity vulnerabilities", JSON.stringify(v));
    else pass(S, "No critical or high vulnerabilities (npm audit)", JSON.stringify(v));
  } catch {
    warn(S, "npm audit could not run (offline?)", tail(audit.output, 3));
  }
}

// 2 ── Environment
step(2, "Environment configuration");
{
  const local = checkEnvironment("local", report);
  const prod = checkEnvironment("production", report);
  for (const r of [...local.rows, ...prod.rows]) if (r.status === "FAIL" || r.status === "BLOCKED") critical.add("2. Environment");
}

// 3 ── Build
step(3, "Build");
{
  const S = "3. Build";
  const b = runCommand("npm", ["run", "build"], { quiet: true });
  b.ok ? pass(S, "Production build succeeds") : fail(S, "Build failed", tail(b.output));
}

// 4 ── Types
step(4, "Type check");
{
  const S = "4. Types";
  runCommand("npx", ["react-router", "typegen"], { quiet: true });
  const t = runCommand("npx", ["tsc", "-b"], { quiet: true });
  t.ok ? pass(S, "TypeScript strict check passes") : fail(S, "Type errors", tail(t.output));
}

// 5 ── Lint
step(5, "Lint");
{
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  if (pkg.scripts?.lint) {
    const l = runCommand("npm", ["run", "lint"], { quiet: true });
    l.ok ? pass("5. Lint", "Lint passes") : fail("5. Lint", "Lint errors", tail(l.output), false);
  } else warn("5. Lint", "No linter is configured in this project", "TypeScript strict mode is the static check; add ESLint to enable this step");
}

// 6 + 7 ── Unit, integration, migrations
step("6-7", "Unit, integration and migration tests");
{
  const backups = existsSync("D:/retreats-canna-co-backups")
    ? readdirSync("D:/retreats-canna-co-backups").filter((f) => f.endsWith(".sql")).map((f) => join("D:/retreats-canna-co-backups", f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
    : [];
  const v = runCommand("npx", ["vitest", "run"], { quiet: true, env: backups[0] ? { PROD_BACKUP_SQL: backups[0] } : {} });
  const summary = v.output.match(/Tests\s+([^\n]+)/)?.[1]?.trim() ?? "";
  v.ok ? pass("6. Unit + integration tests", "vitest", summary) : fail("6. Unit + integration tests", "vitest failures", tail(v.output, 30));
  if (!backups[0]) warn("7. Migrations", "No production backup found to test migrations against", "Expected D:/retreats-canna-co-backups/*.sql");
  else if (v.ok) pass("7. Migrations", "All schema steps apply to a copy of production", backups[0].split(/[\\/]/).pop());
  else if (/migrations on a copy of production/.test(v.output) && /FAIL/.test(v.output)) fail("7. Migrations", "Migration test failed on production data", "see vitest output");
}

// 8 + 9 ── End-to-end
if (quick) {
  report.add("8. Sign-in end-to-end", "Skipped (--quick)", "WARNING");
  report.add("9. Email end-to-end", "Skipped (--quick)", "WARNING");
  report.add("9b. Quality end-to-end", "Skipped (--quick)", "WARNING");
} else {
  step(8, "Sign-in end-to-end (real app + Mailpit)");
  const { runAuthTests } = await import("./test-auth.mjs");
  const a = await runAuthTests({ save: true });
  a.ok ? pass("8. Sign-in end-to-end", `${a.counts.PASS} checks passed`, a.file) : fail("8. Sign-in end-to-end", `${a.counts.FAIL} checks failed`, a.file);
  step(9, "Email end-to-end (real app + Mailpit)");
  const { runEmailTests } = await import("./test-email.mjs");
  const e = await runEmailTests({ save: true });
  e.ok ? pass("9. Email end-to-end", `${e.counts.PASS} checks passed`, e.file) : fail("9. Email end-to-end", `${e.counts.FAIL} checks failed`, e.file);
  step("9b", "Quality end-to-end: pages, links, forms, roles, security");
  const { runQaTests } = await import("./test-qa.mjs");
  const q = await runQaTests({ save: true });
  q.ok ? pass("9b. Quality end-to-end", `${q.counts.PASS} checks passed`, q.file) : fail("9b. Quality end-to-end", `${q.counts.FAIL} checks failed`, q.file);
}

// 10 ── Security
step(10, "Security");
{
  const S = "10. Security";
  const tracked = runCommand("git", ["ls-files"], { quiet: true }).output.split(/\r?\n/).filter(Boolean);
  const forbidden = tracked.filter((f) => /(^|\/)\.dev\.vars$|\.local-test-accounts|SETUP-KEYS|\.env($|\.)|\.pem$|\.key$/i.test(f) && !f.endsWith(".example"));
  forbidden.length ? fail(S, "Secret files are tracked by git", forbidden.join(", ")) : pass(S, "No secret files tracked by git");
  const patterns = [
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
    [/\bAKIA[0-9A-Z]{16}\b/, "AWS key"],
    [/\bsk_live_[0-9a-zA-Z]{20,}/, "Stripe live key"],
    [/\bxox[bpas]-[0-9A-Za-z-]{10,}/, "Slack token"],
    [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "GitHub token"],
    [/\b[MN][A-Za-z\d]{23}\.[\w-]{6}\.[\w-]{27,}\b/, "Discord bot token"],
    [/SMTP_PASS\s*=\s*["']?[a-z]{4}\s?[a-z]{4}\s?[a-z]{4}\s?[a-z]{4}/i, "Gmail app password"],
  ];
  const hits = [];
  for (const f of tracked) {
    if (/\.(png|jpe?g|webp|gif|ico|woff2?|ttf|zip|pdf|mp4)$/i.test(f) || f === "package-lock.json") continue;
    let text = "";
    try {
      text = readFileSync(join(ROOT, f), "utf8");
    } catch {
      continue;
    }
    for (const [re, label] of patterns) if (re.test(text)) hits.push(`${f} (${label})`);
  }
  hits.length ? fail(S, "Possible secrets in tracked files", hits.join(", ")) : pass(S, "Secret scan of tracked files: clean", `${tracked.length} files`);
  const ignore = readFileSync(join(ROOT, ".gitignore"), "utf8");
  for (const need of [".dev.vars", ".wrangler", "/.devstack", "/.tools"]) ignore.includes(need) ? pass(S, `.gitignore covers ${need}`) : fail(S, `.gitignore is missing ${need}`, "", false);
}

// 11 ── Production configuration
step(11, "Production configuration");
{
  const S = "11. Production config";
  const cfg = readFileSync(join(ROOT, "wrangler.jsonc"), "utf8");
  /"SITE_URL":\s*"https:\/\/retreatscannaco\.com"/.test(cfg) ? pass(S, "SITE_URL is the https production address") : fail(S, "SITE_URL is not https://retreatscannaco.com");
  /"custom_domain":\s*true/.test(cfg) ? pass(S, "Custom domain routes configured") : warn(S, "No custom domain routes found");
  /"observability":\s*\{\s*"enabled":\s*true/.test(cfg) ? pass(S, "Cloudflare logging (observability) on") : warn(S, "Cloudflare observability off");
  /"workers_dev":\s*true/.test(cfg) ? pass(S, "workers.dev address kept (needed for the redirect setup)") : warn(S, "workers_dev not true");
}

// 12 ── Production health
step(12, "Production health");
{
  const S = "12. Production health";
  try {
    const r = await fetch("https://retreatscannaco.com/health", { signal: AbortSignal.timeout(15000) });
    const h = await r.json();
    h.status === "red" ? fail(S, "Production /health is RED", JSON.stringify(h.checks)) : h.status === "yellow" ? warn(S, "Production /health is yellow", JSON.stringify(h.checks)) : pass(S, "Production /health green", JSON.stringify(h.checks));
  } catch (e) {
    warn(S, "Production /health not reachable from here (the current release may predate it)", e.message);
  }
  try {
    const { probeSite } = await import("./security-probe.mjs");
    for (const r of await probeSite()) {
      report.add(S, `live security: ${r.name}`, r.status, r.detail);
      if (r.status === "FAIL") critical.add(S);
    }
  } catch (e) {
    warn(S, "Live security probe could not run", e.message);
  }
  // The token comes from the shell, or from .dev.vars (git-ignored) so it need not be typed each time.
  const healthToken = process.env.HEALTH_TOKEN || devVars()?.HEALTH_TOKEN || "";
  if (healthToken) {
    try {
      const r = await fetch("https://retreatscannaco.com/health/all", { headers: { Authorization: `Bearer ${healthToken}` }, signal: AbortSignal.timeout(30000) });
      if (r.status === 403) throw new Error("HEALTH_TOKEN was refused: the value in .dev.vars does not match the Worker secret");
      const h = await r.json();
      for (const c of h.checks ?? []) report.add(S, `production ${c.name}: ${c.summary}`, c.status === "red" ? "FAIL" : c.status === "yellow" ? "WARNING" : "PASS", c.details.join("; "));
      if (h.status === "red") critical.add(S);
    } catch (e) {
      warn(S, "Detailed production health failed", e.message);
    }
  } else warn(S, "Detailed production checks skipped", "Set HEALTH_TOKEN in .dev.vars (same value as the Worker secret) to include live SMTP/database checks of production");
}

// ── Verdict
const c = report.counts();
const blocked = critical.size > 0;
const verdict = blocked ? "RELEASE BLOCKED" : c.WARNING ? "READY (with warnings)" : "READY";
const file = report.save("release-check", verdict);
console.log(`\n${bold("RESULT:")} ${blocked ? red(verdict) : c.WARNING ? yellow(verdict) : green(verdict)}`);
console.log(`PASS ${c.PASS} · FAIL ${c.FAIL} · WARNING ${c.WARNING} · BLOCKED ${c.BLOCKED}`);
if (blocked) {
  console.log(red(`Blocked by: ${[...critical].join(", ")}`));
  const f = writeIncident(
    incident({
      system: "Release",
      component: [...critical].join(", "),
      error: report.rows.filter((r) => r.status === "FAIL" || r.status === "BLOCKED").map((r) => `${r.section}: ${r.name}`).join("\n"),
      rootCause: "See the release report for each failing step.",
      action: `Open ${file}, fix the failures, run npm run release:check again.`,
    }),
  );
  console.log(`Incident report: ${f}`);
}
console.log(`Report: ${file}`);
process.exit(blocked ? 1 : 0);
