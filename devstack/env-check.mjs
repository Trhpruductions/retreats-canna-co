// Configuration checker. Reports which settings exist and whether they look
// right. NEVER prints a secret value: only names, lengths and shapes.
//
//   npm run env:check          local development (.dev.vars, wrangler.jsonc, tools)
//   npm run env:check:prod     production (Cloudflare secrets list + wrangler.jsonc)

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { MAILPIT_EXE, Report, ROOT, runCommand } from "./lib.mjs";

function readJsonc(file) {
  const text = readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(text);
}

export function devVars() {
  const file = join(ROOT, ".dev.vars");
  if (!existsSync(file)) return null;
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

export function checkEnvironment(target = "local", report = new Report(`Environment check (${target})`)) {
  const section = `Environment: ${target}`;
  const missing = (name, why) => report.add(section, `MISSING CONFIGURATION: ${name}`, "FAIL", why);
  const invalid = (name, why) => report.add(section, `INVALID CONFIGURATION: ${name}`, "FAIL", why);
  const ok = (name, detail) => report.add(section, name, "PASS", detail);
  const warn = (name, detail) => report.add(section, name, "WARNING", detail);

  let cfg;
  try {
    cfg = readJsonc(join(ROOT, "wrangler.jsonc"));
    ok("wrangler.jsonc readable", `worker "${cfg.name}"`);
  } catch (e) {
    invalid("wrangler.jsonc", e.message);
    return report;
  }
  const db = cfg.d1_databases?.find((d) => d.binding === "DB");
  db ? ok("D1 database binding DB", `database "${db.database_name}"`) : missing("DB (d1_databases binding)", "The site cannot store anything without it");
  const site = cfg.vars?.SITE_URL ?? "";
  if (!site) warn("SITE_URL", "Empty: links in emails use whatever address the request came on");
  else if (!/^https:\/\//.test(site)) invalid("SITE_URL", "must start with https://");
  else ok("SITE_URL", site);
  cfg.observability?.enabled ? ok("Cloudflare observability (logs) on") : warn("Cloudflare observability", "Off: production logs are not kept");

  if (target === "local") {
    const vars = devVars();
    if (!vars) missing(".dev.vars", "Copy .dev.vars.example to .dev.vars and fill it in");
    else {
      const s = vars.SESSION_SECRET ?? "";
      if (!s) missing("SESSION_SECRET", "in .dev.vars");
      else if (s.length < 32) invalid("SESSION_SECRET", `${s.length} characters; needs at least 32`);
      else ok("SESSION_SECRET", `set (${s.length} characters)`);
      vars.ADMIN_SETUP_TOKEN ? ok("ADMIN_SETUP_TOKEN", "set (needed only before the first owner exists)") : warn("ADMIN_SETUP_TOKEN", "not set: /admin/setup cannot be used on a fresh local database");
      vars.DATA_KEY ? ok("DATA_KEY", "set (local key only; never the production one)") : warn("DATA_KEY", "not set: sensitive fields are stored as they are locally and off-site copies are refused");
      if (vars.SMTP_USER || vars.SMTP_PASS) warn("SMTP_USER/SMTP_PASS in .dev.vars", "Local email would go to a REAL mailbox. Remove them to use Mailpit.");
      else ok("Local email goes to Mailpit", "no SMTP settings in .dev.vars, so development uses 127.0.0.1:1025");
    }
    existsSync(MAILPIT_EXE) ? ok("Mailpit installed", MAILPIT_EXE.replace(ROOT, ".")) : missing("Mailpit", "Run npm run dev:install");
    existsSync(join(ROOT, "node_modules")) ? ok("node_modules installed") : missing("node_modules", "Run npm install");
    const major = Number(process.versions.node.split(".")[0]);
    major >= 22 ? ok("Node.js version", process.versions.node) : invalid("Node.js", `${process.versions.node}; need 22 or newer (node:sqlite)`);
  } else {
    const r = runCommand("npx", ["wrangler", "secret", "list", "--format", "json"], { quiet: true, timeoutMs: 90_000 });
    let names = [];
    try {
      names = JSON.parse(r.output.slice(r.output.indexOf("["))).map((x) => x.name);
    } catch {
      report.add(section, "Read Cloudflare secrets", "BLOCKED", "Could not list secrets (not logged in to Cloudflare? run npx wrangler login)");
      return report;
    }
    ok("Read Cloudflare secret names", `${names.length} secrets (values are never shown)`);
    for (const name of ["SESSION_SECRET", "SMTP_USER", "SMTP_PASS"]) names.includes(name) ? ok(name, "set") : missing(name, name.startsWith("SMTP") ? "Emails cannot be sent" : "Sign-in cannot work");
    names.includes("DATA_KEY") ? ok("DATA_KEY", "set (encrypts sensitive fields and off-site backup copies; keep the saved copy safe)") : missing("DATA_KEY", "Sensitive fields are stored unencrypted and off-site copies cannot be made");
    names.includes("HEALTH_TOKEN") ? ok("HEALTH_TOKEN", "set (detailed /health checks for monitors and the release gate)") : warn("HEALTH_TOKEN", "not set: the release gate can only run the public /health check against production");
    names.includes("ADMIN_SETUP_TOKEN") ? warn("ADMIN_SETUP_TOKEN", "still set; delete it now that the owner exists: npx wrangler secret delete ADMIN_SETUP_TOKEN") : ok("ADMIN_SETUP_TOKEN removed");
    for (const name of names.filter((n) => /^(DISCORD|GOOGLE|TWILIO)_/.test(n))) warn(name, "left over from a removed feature; safe to delete");
  }
  return report;
}

if (process.argv[1]?.endsWith("env-check.mjs")) {
  const target = process.argv.includes("--prod") ? "production" : "local";
  const report = checkEnvironment(target);
  const c = report.counts();
  const file = report.save(`env-${target}`, c.FAIL || c.BLOCKED ? "FAIL" : "PASS");
  console.log(`\n${c.PASS} ok, ${c.FAIL} problems, ${c.WARNING} warnings → ${file}`);
  process.exit(c.FAIL || c.BLOCKED ? 1 : 0);
}
