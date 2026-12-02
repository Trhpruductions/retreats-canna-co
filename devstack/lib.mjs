// Shared helpers for the local dev stack (see devstack/README.md).
// Plain Node, no extra packages. Works in PowerShell, cmd and Git Bash.

import { DatabaseSync } from "node:sqlite";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = join(ROOT, ".devstack");
export const LOGS = join(DATA, "logs");
export const REPORTS = join(DATA, "reports");
export const PIDS = join(DATA, "pids.json");
export const MAILPIT_EXE = join(ROOT, ".tools", "mailpit", process.platform === "win32" ? "mailpit.exe" : "mailpit");
export const MAILPIT_UI = "http://127.0.0.1:8025";
export const MAILPIT_SMTP_PORT = 1025;
export const DEV_PORT = 4700;
export const E2E_PORT = 4791;

for (const dir of [DATA, LOGS, REPORTS]) mkdirSync(dir, { recursive: true });

// ── Output ───────────────────────────────────────────────────────────────────
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
export const green = (s) => paint("32", s);
export const yellow = (s) => paint("33", s);
export const red = (s) => paint("31", s);
export const bold = (s) => paint("1", s);
export const dim = (s) => paint("2", s);
export const light = (status) =>
  status === "green" || status === "PASS" ? green(`● ${status === "PASS" ? "PASS" : "GREEN"}`) : status === "yellow" || status === "WARNING" ? yellow(`▲ ${status === "WARNING" ? "WARNING" : "YELLOW"}`) : red(`✖ ${status === "red" ? "RED" : status}`);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const stamp = () => new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

// ── Processes ────────────────────────────────────────────────────────────────
export function readPids() {
  try {
    return JSON.parse(readFileSync(PIDS, "utf8"));
  } catch {
    return {};
  }
}
export function writePids(p) {
  writeFileSync(PIDS, JSON.stringify(p, null, 2));
}
export function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
export function killTree(pid) {
  if (!pid) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  else {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        /* gone */
      }
    }
  }
}

/** Today's log file for a service, rotated by day and at 20 MB; keeps 14 days. */
export function logFile(service) {
  const day = new Date().toISOString().slice(0, 10);
  let part = 0;
  let file;
  do {
    file = join(LOGS, `${service}-${day}${part ? `.${part}` : ""}.log`);
    part += 1;
  } while (existsSync(file) && statSync(file).size > 20 * 1024 * 1024);
  const cutoff = Date.now() - 14 * 864e5;
  for (const f of readdirSync(LOGS)) {
    const p = join(LOGS, f);
    if (statSync(p).mtimeMs < cutoff) rmSync(p, { force: true });
  }
  return file;
}

/** The React Router CLI, run with this Node directly (no shell, no npx shim). */
export const reactRouterCli = (args) => [process.execPath, [join(ROOT, "node_modules", "@react-router", "dev", "bin.cjs"), ...args]];

/**
 * Starts a long-running process that keeps running after this command exits,
 * its output written straight to a log file. Returns the pid.
 */
export function startDetached(name, command, args, extraEnv = {}) {
  const file = logFile(name);
  appendFileSync(file, `\n=== ${new Date().toISOString()} starting ${name}: ${[command, ...args].join(" ")}\n`);
  const fd = openSync(file, "a");
  const child = spawn(command, args, {
    cwd: ROOT,
    env: { ...process.env, ...extraEnv, FORCE_COLOR: "0", NO_COLOR: "1" },
    detached: true,
    windowsHide: true,
    stdio: ["ignore", fd, fd],
  });
  closeSync(fd);
  child.unref();
  return { pid: child.pid, file, child };
}

export async function waitForHttp(url, timeoutMs = 90_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "manual" });
      if (r.status > 0) return true;
    } catch {
      /* not up yet */
    }
    await sleep(700);
  }
  return false;
}

// ── Mailpit ──────────────────────────────────────────────────────────────────
export async function mailpitInfo() {
  try {
    const r = await fetch(`${MAILPIT_UI}/api/v1/info`, { signal: AbortSignal.timeout(2000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

export async function startMailpit() {
  if (await mailpitInfo()) return { already: true };
  if (!existsSync(MAILPIT_EXE)) {
    throw new Error(`Mailpit is not installed at ${MAILPIT_EXE}. Run: npm run dev:install`);
  }
  const { pid, file } = startDetached("mailpit", MAILPIT_EXE, [
    "--listen", "127.0.0.1:8025",
    "--smtp", `127.0.0.1:${MAILPIT_SMTP_PORT}`,
    "--database", join(DATA, "mailpit.db"),
    "--max", "2000",
    "--smtp-auth-accept-any",
    "--smtp-auth-allow-insecure",
  ]);
  const pids = readPids();
  pids.mailpit = pid;
  writePids(pids);
  for (let i = 0; i < 40; i++) {
    if (await mailpitInfo()) return { pid, file };
    await sleep(250);
  }
  throw new Error(`Mailpit did not start. See ${file}`);
}

export const mailpit = {
  async search(query) {
    const r = await fetch(`${MAILPIT_UI}/api/v1/search?query=${encodeURIComponent(query)}&limit=50`);
    if (!r.ok) throw new Error(`Mailpit search failed: ${r.status}`);
    return (await r.json()).messages ?? [];
  },
  async message(id) {
    const r = await fetch(`${MAILPIT_UI}/api/v1/message/${id}`);
    if (!r.ok) throw new Error(`Mailpit message failed: ${r.status}`);
    return r.json();
  },
  async headers(id) {
    const r = await fetch(`${MAILPIT_UI}/api/v1/message/${id}/headers`);
    return r.ok ? r.json() : {};
  },
  /** Waits for the newest message to an address (optionally matching a subject), returning the full message. */
  async waitFor(to, { subject, after = 0, timeoutMs = 20_000 } = {}) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const list = await this.search(`to:"${to}"${subject ? ` subject:"${subject}"` : ""}`);
      const hit = list.find((m) => Date.parse(m.Created) >= after);
      if (hit) return this.message(hit.ID);
      await sleep(400);
    }
    return null;
  },
  async clear() {
    await fetch(`${MAILPIT_UI}/api/v1/messages`, { method: "DELETE" }).catch(() => {});
  },
};

// ── Reports ──────────────────────────────────────────────────────────────────
export class Report {
  constructor(title) {
    this.title = title;
    this.rows = [];
    this.started = new Date();
  }
  add(section, name, status, detail = "") {
    this.rows.push({ section, name, status, detail: String(detail ?? "").slice(0, 500) });
    const tag = status === "PASS" ? green("PASS   ") : status === "WARNING" ? yellow("WARNING") : status === "BLOCKED" ? red("BLOCKED") : status === "SKIPPED" ? dim("SKIPPED") : red("FAIL   ");
    console.log(`  ${tag}  ${name}${detail ? dim(`  — ${String(detail).slice(0, 200)}`) : ""}`);
    return status === "PASS";
  }
  check(section, name, ok, detail = "", { warnOnly = false } = {}) {
    return this.add(section, name, ok ? "PASS" : warnOnly ? "WARNING" : "FAIL", detail);
  }
  counts() {
    const c = { PASS: 0, FAIL: 0, WARNING: 0, BLOCKED: 0, SKIPPED: 0 };
    for (const r of this.rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }
  /** Writes Markdown + JSON reports and returns their paths. */
  save(slug, verdict) {
    const c = this.counts();
    const lines = [
      `# ${this.title}`,
      "",
      `- Started: ${this.started.toISOString()}`,
      `- Finished: ${new Date().toISOString()}`,
      `- Result: **${verdict}**`,
      `- PASS ${c.PASS} · FAIL ${c.FAIL} · WARNING ${c.WARNING} · BLOCKED ${c.BLOCKED} · SKIPPED ${c.SKIPPED}`,
      "",
    ];
    let section = "";
    for (const r of this.rows) {
      if (r.section !== section) {
        section = r.section;
        lines.push("", `## ${section}`, "", "| Result | Check | Detail |", "| --- | --- | --- |");
      }
      lines.push(`| ${r.status} | ${r.name.replace(/\|/g, "/")} | ${r.detail.replace(/\|/g, "/").replace(/\n/g, " ")} |`);
    }
    const base = join(REPORTS, `${slug}-${stamp()}`);
    writeFileSync(`${base}.md`, lines.join("\n") + "\n");
    writeFileSync(`${base}.json`, JSON.stringify({ title: this.title, verdict, counts: c, rows: this.rows, started: this.started }, null, 2));
    writeFileSync(join(REPORTS, `${slug}-latest.md`), lines.join("\n") + "\n");
    return `${base}.md`;
  }
}

/** The same incident format as the System page (app/lib/incident.ts). */
export function incident({ system, component, status = "FAILED", error, rootCause, action, requestId = "n/a", release = "BLOCKED" }) {
  const line = "========================================";
  return [
    line,
    status === "FAILED" ? "CRITICAL INCIDENT" : "WARNING",
    line,
    "",
    `SYSTEM: ${system}`,
    `COMPONENT: ${component}`,
    `STATUS: ${status}`,
    "",
    `TIME: ${new Date().toISOString()}`,
    `REQUEST ID: ${requestId}`,
    "",
    "ERROR:",
    error,
    "",
    "ROOT CAUSE:",
    rootCause || "Not identified automatically.",
    "",
    "RECOMMENDED ACTION:",
    action || "See the log files in .devstack/logs (npm run dev:logs).",
    "",
    `RELEASE STATUS: ${release}`,
    line,
  ].join("\n");
}

export function writeIncident(text) {
  const dir = join(REPORTS, "incidents");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `incident-${stamp()}.txt`);
  writeFileSync(file, text + "\n");
  return file;
}

/** Runs a command, streaming its output, and returns { ok, code, output }. */
export function runCommand(command, args, { quiet = false, env = {}, timeoutMs = 15 * 60_000 } = {}) {
  const r = spawnSync(command, args, {
    cwd: ROOT,
    env: { ...process.env, ...env, FORCE_COLOR: "0" },
    shell: process.platform === "win32",
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
  });
  const output = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  if (!quiet) process.stdout.write(output);
  return { ok: r.status === 0, code: r.status, output };
}

/** The local D1 SQLite file of a given persisted state folder (for tests that inspect or age rows). */
export function findSqlite(stateDir) {
  const walk = (dir) => {
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : d.name.endsWith(".sqlite") && !d.name.includes("metadata") ? [join(dir, d.name)] : []));
  };
  const files = walk(join(stateDir, "v3", "d1")).sort((a, b) => statSync(b).size - statSync(a).size);
  // Two databases exist (main and off-site copies): the main one has the users table.
  for (const f of files) {
    try {
      const db = new DatabaseSync(f, { readOnly: true });
      const hit = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
      db.close();
      if (hit) return f;
    } catch {
      /* not readable yet */
    }
  }
  return files[0] ?? null;
}
