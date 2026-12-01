// The local dev stack in one command. See devstack/README.md.
//
//   node devstack/cli.mjs up        Mailpit + the app (http://localhost:4700), in the background
//   node devstack/cli.mjs down      stop both
//   node devstack/cli.mjs status    what is running
//   node devstack/cli.mjs health    real health checks (database, email login, auth, config…)
//   node devstack/cli.mjs logs [--grep text] [--request ID] [--level error] [--lines 200] [--service app|mailpit|e2e-app]
//   node devstack/cli.mjs reset     stop, clear Mailpit, test data, logs and reports (your local dev database is kept)
//   node devstack/cli.mjs reset --all   …and also the local dev database (a backup copy is kept first)
//   node devstack/cli.mjs install   download Mailpit (pinned version, checksum verified)

import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  bold,
  DATA,
  DEV_PORT,
  dim,
  green,
  incident,
  killTree,
  light,
  LOGS,
  MAILPIT_EXE,
  MAILPIT_UI,
  mailpitInfo,
  reactRouterCli,
  readPids,
  red,
  REPORTS,
  ROOT,
  runCommand,
  stamp,
  startDetached,
  startMailpit,
  waitForHttp,
  writeIncident,
  writePids,
  yellow,
} from "./lib.mjs";

const APP = `http://localhost:${DEV_PORT}`;
const MAILPIT_VERSION = "v1.33.1";
const MAILPIT_SHA256 = "0bcf8f1e7c21005b30c206064ff2f37dac602ef66774e558379d326f5673d652"; // mailpit-windows-amd64.zip, from GitHub's published digest

const [command = "status", ...rest] = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : fallback;
};

async function up() {
  console.log(bold("Starting the local stack…"));
  const mp = await startMailpit();
  console.log(`  ${green("●")} Mailpit ${mp.already ? "(already running)" : ""}  inbox: ${MAILPIT_UI}   SMTP: 127.0.0.1:1025`);
  const pids = readPids();
  const running = await fetch(`${APP}/health`).then(() => true).catch(() => false);
  if (running) {
    console.log(`  ${green("●")} App already running at ${APP}`);
  } else {
    const { pid, file } = startDetached("app", ...reactRouterCli(["dev", "--port", String(DEV_PORT), "--strictPort"]));
    pids.app = pid;
    writePids(pids);
    process.stdout.write(`  … starting the app (log: ${file.replace(ROOT, ".")})`);
    const ok = await waitForHttp(`${APP}/health`, 150_000);
    console.log(ok ? `\r  ${green("●")} App: ${APP}                                   ` : `\r  ${red("✖")} App did not start — see ${file}`);
    if (!ok) {
      const f = writeIncident(incident({ system: "Dev stack", component: "App server", error: "The app did not answer within 150 seconds.", rootCause: "See the app log for the startup error.", action: `Open ${file}` }));
      console.log(`  Incident report: ${f}`);
      process.exitCode = 1;
      return;
    }
  }
  console.log(`\n  Admin:        ${APP}/admin`);
  console.log(`  System page:  ${APP}/admin/system   (live health, errors, email and sign-in monitors)`);
  console.log(`  Health JSON:  ${APP}/health/all`);
  console.log(`  Emails:       ${MAILPIT_UI}`);
  console.log(dim("\n  Every email the app sends in development lands in Mailpit; nothing reaches a real inbox."));
}

function down() {
  const pids = readPids();
  for (const [name, pid] of Object.entries(pids)) {
    killTree(pid);
    console.log(`  stopped ${name} (${pid})`);
  }
  writePids({});
}

async function status() {
  const mp = await mailpitInfo();
  const app = await fetch(`${APP}/health`).then((r) => r.json()).catch(() => null);
  console.log(`  Mailpit  ${mp ? green(`● running ${mp.Version}, ${mp.Messages} message(s)`) : red("✖ not running")}  ${MAILPIT_UI}`);
  console.log(`  App      ${app ? `${light(app.status)}` : red("✖ not running")}  ${APP}`);
  return Boolean(mp && app);
}

async function health() {
  const res = await fetch(`${APP}/health/all`).catch(() => null);
  if (!res) {
    console.log(red(`The app is not running at ${APP}. Start it with: npm run dev:stack`));
    process.exitCode = 1;
    return;
  }
  const h = await res.json();
  console.log(bold(`\nOverall: `) + light(h.status) + dim(`   build ${h.build?.commit} · ${h.environment}`));
  for (const c of h.checks) {
    console.log(`\n${light(c.status)}  ${bold(c.name)} — ${c.summary} ${dim(`(${c.ms} ms)`)}`);
    for (const d of c.details) console.log(`     ${d}`);
  }
  if (h.status === "red") {
    const bad = h.checks.filter((c) => c.status === "red");
    const f = writeIncident(
      incident({
        system: bad.map((c) => c.name).join(", "),
        component: "Health check",
        error: bad.map((c) => `${c.name}: ${c.summary}`).join("\n"),
        rootCause: bad.flatMap((c) => c.details.filter((d) => /MISSING|FAILED|NOT RUNNING|missing/i.test(d))).join("\n"),
        action: "Fix the red items above, then run npm run dev:health again.",
      }),
    );
    console.log(`\nIncident report: ${f}`);
    process.exitCode = 1;
  }
}

function logs() {
  const service = arg("service", "app");
  const grep = arg("grep", "");
  const reqId = arg("request", "");
  const level = arg("level", "");
  const lines = Number(arg("lines", "200"));
  const files = readdirSync(LOGS).filter((f) => f.startsWith(`${service}-`)).sort();
  if (!files.length) {
    console.log(`No ${service} logs yet in ${LOGS}`);
    return;
  }
  const all = files.flatMap((f) => readFileSync(join(LOGS, f), "utf8").split(/\r?\n/));
  const out = [];
  for (const raw of all) {
    if (!raw.trim()) continue;
    let entry = null;
    const start = raw.indexOf("{\"ts\"");
    if (start >= 0) {
      try {
        entry = JSON.parse(raw.slice(start));
      } catch {
        entry = null;
      }
    }
    if (reqId && !(entry?.requestId === reqId || raw.includes(reqId))) continue;
    if (grep && !raw.toLowerCase().includes(grep.toLowerCase())) continue;
    if (level && entry?.level !== level && !(level === "error" && entry?.level === "critical")) continue;
    if (entry) {
      const lv = entry.level === "error" || entry.level === "critical" ? red(entry.level.toUpperCase()) : entry.level === "warn" ? yellow("WARN") : dim(entry.level);
      const { ts, level: _l, msg, requestId, method, path, env: _e, ...restFields } = entry;
      out.push(`${dim(ts)} ${lv} ${msg} ${dim(`${method ?? ""} ${path ?? ""} [${requestId ?? "-"}]`)} ${Object.keys(restFields).length ? dim(JSON.stringify(restFields)) : ""}`);
    } else out.push(raw);
  }
  console.log(out.slice(-lines).join("\n"));
  console.log(dim(`\n(${out.length} matching lines; showing the last ${Math.min(lines, out.length)}. Files: ${LOGS})`));
}

async function reset() {
  down();
  for (const p of ["e2e-state", "mailpit.db", "mailpit.db-shm", "mailpit.db-wal"]) rmSync(join(DATA, p), { recursive: true, force: true });
  for (const d of [LOGS, REPORTS]) {
    rmSync(d, { recursive: true, force: true });
    mkdirSync(d, { recursive: true });
  }
  console.log("  cleared Mailpit messages, test database, logs and reports");
  if (rest.includes("--all")) {
    const state = join(ROOT, ".wrangler", "state");
    if (existsSync(state)) {
      const backup = join(DATA, `dev-db-backup-${stamp()}`);
      cpSync(state, backup, { recursive: true });
      rmSync(state, { recursive: true, force: true });
      console.log(`  local dev database removed (backup: ${backup})`);
    }
  } else {
    console.log(dim("  your local dev database was kept (use --all to wipe it too)"));
  }
}

async function install() {
  if (existsSync(MAILPIT_EXE)) {
    console.log(`Mailpit already installed: ${MAILPIT_EXE}`);
    return;
  }
  if (process.platform !== "win32") {
    console.log("On macOS/Linux install Mailpit with your package manager (brew install mailpit) or https://mailpit.axllent.org/docs/install/");
    return;
  }
  const dl = join(ROOT, ".tools", "download");
  mkdirSync(dl, { recursive: true });
  const zip = join(dl, "mailpit-windows-amd64.zip");
  const url = `https://github.com/axllent/mailpit/releases/download/${MAILPIT_VERSION}/mailpit-windows-amd64.zip`;
  console.log(`Downloading Mailpit ${MAILPIT_VERSION} from GitHub…`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const sum = createHash("sha256").update(buf).digest("hex");
  if (sum !== MAILPIT_SHA256) throw new Error(`Checksum mismatch (${sum}); refusing to install.`);
  writeFileSync(zip, buf);
  mkdirSync(join(ROOT, ".tools", "mailpit"), { recursive: true });
  const r = runCommand("powershell", ["-NoProfile", "-Command", `Expand-Archive -Force -Path '${zip}' -DestinationPath '${join(ROOT, ".tools", "mailpit")}'`], { quiet: true });
  if (!r.ok) throw new Error(`Could not unzip: ${r.output}`);
  console.log(`Installed (checksum verified): ${MAILPIT_EXE}`);
}

const commands = { up, down, stop: down, status, health, logs, reset, install };
if (!commands[command]) {
  console.log("Commands: up, down, status, health, logs, reset, install");
  process.exit(1);
}
await commands[command]();
