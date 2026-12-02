// Downloads an off-site backup copy and decrypts it into a normal backup file
// (.json.gz), for when the site itself cannot be used to bring it back.
// The file is then uploaded on the Backups page, which
// verifies it before anyone can restore it. See docs/DISASTER-RECOVERY.md.
//
//   node devstack/offsite-fetch.mjs --list
//   node devstack/offsite-fetch.mjs <copy id> --key-file D:\path\to\DATA_KEY.txt [--out file.json.gz]
//
// The key is read from --key-file or the DATA_KEY environment variable and is
// never printed.

import { spawnSync } from "node:child_process";
import { webcrypto } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WRANGLER = join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");
const DB = "retreats-canna-co-offsite";

function query(sql) {
  const r = spawnSync(process.execPath, [WRANGLER, "d1", "execute", DB, "--remote", "--json", "--command", sql], { cwd: ROOT, encoding: "utf8", maxBuffer: 1024 * 1024 * 256 });
  // On Windows wrangler can exit non-zero after printing a good result (a libuv
  // assertion at shutdown), so the printed JSON decides.
  try {
    return JSON.parse(r.stdout.slice(r.stdout.indexOf("[")))[0].results;
  } catch {
    if (/no such table: offsite_copies/.test(r.stdout + r.stderr)) {
      console.log("No off-site copies yet: the first one is made by the daily backup (09:00 UTC) or by Copy off-site on the Backups page.");
      process.exit(0);
    }
    throw new Error(`wrangler failed: ${(r.stderr || r.stdout).slice(-600)}`);
  }
}

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

if (args.includes("--list") || !args.length) {
  const rows = query("SELECT id, source_backup_id, source_created_at, kind, size, created_at FROM offsite_copies ORDER BY id DESC LIMIT 30");
  console.table(rows);
  process.exit(0);
}

const id = Number(args[0]);
if (!Number.isInteger(id) || id <= 0) throw new Error("Give the copy id (see --list).");
const keyText = (opt("--key-file") ? readFileSync(opt("--key-file"), "utf8") : process.env.DATA_KEY ?? "").trim().split(/\s+/).pop() ?? "";
const keyBytes = Buffer.from(keyText.replace(/^DATA_KEY=/, ""), "base64");
if (keyBytes.length !== 32) throw new Error("The key must be the 32-byte base64 DATA_KEY (from --key-file or DATA_KEY).");

const [copy] = query(`SELECT id, source_backup_id, source_created_at, size FROM offsite_copies WHERE id = ${id}`);
if (!copy) throw new Error(`No off-site copy #${id}.`);
const chunks = query(`SELECT seq, hex(data) AS hex FROM offsite_chunks WHERE copy_id = ${id} ORDER BY seq`);
const sealed = Buffer.concat(chunks.map((c) => Buffer.from(c.hex, "hex")));
if (sealed.length !== copy.size) throw new Error(`Copy #${id} is incomplete: ${sealed.length} of ${copy.size} bytes.`);
if (sealed.subarray(0, 4).toString("latin1") !== "RCB1") throw new Error("Not an encrypted backup copy.");

const key = await webcrypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
let plain;
try {
  plain = Buffer.from(await webcrypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.subarray(4, 16) }, key, sealed.subarray(16)));
} catch {
  throw new Error("Decryption failed: wrong DATA_KEY, or the copy was damaged.");
}
const out = opt("--out") ?? `offsite-copy-${id}-of-backup-${copy.source_backup_id}.json.gz`;
writeFileSync(out, plain);
console.log(`Saved ${out} (${plain.length} bytes, backup #${copy.source_backup_id} of ${copy.source_created_at}). Upload it on the Backups page (Backup file); it is verified there before it can be restored.`);
