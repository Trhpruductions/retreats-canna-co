// Records a restore point of the live database before a deploy.
//
// Uses Cloudflare D1 Time Travel (point-in-time history, kept 30 days on the
// Workers Paid plan). Unlike `wrangler d1 export`, it does not lock the
// database: an export blocks queries while it runs, which showed visitors an
// error page on 2026-12-02. The bookmark is appended to
// D:\retreats-canna-co-backups\restore-points.log (outside the repository) with
// the exact command that rewinds the database to it.

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

import { ROOT, runCommand } from "./lib.mjs";

const LOG = join(dirname(ROOT), "retreats-canna-co-backups", "restore-points.log");

const r = runCommand("npx", ["wrangler", "d1", "time-travel", "info", "retreats-canna-co"], { quiet: true, timeoutMs: 120_000 });
const bookmark = r.output.match(/bookmark is '([0-9a-f-]+)'/i)?.[1];
if (!bookmark) {
  console.error("Could not read a Time Travel bookmark; deploy stopped so there is always a way back.\n" + r.output.slice(-800));
  process.exit(1);
}
let commit = "";
try {
  commit = runCommand("git", ["rev-parse", "--short", "HEAD"], { quiet: true }).output.trim();
} catch {
  /* not a repository */
}
mkdirSync(dirname(LOG), { recursive: true });
appendFileSync(
  LOG,
  `${new Date().toISOString()}  before deploying ${commit || "(no commit)"}  bookmark ${bookmark}\n` +
    `    restore: npx wrangler d1 time-travel restore retreats-canna-co --bookmark=${bookmark}\n`,
);
console.log(`Restore point recorded (${bookmark}) in ${LOG}`);
