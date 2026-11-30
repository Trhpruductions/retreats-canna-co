// Renders brand/share-card/share-card.html to public/brand/share-card.png
// (1200x630) with headless Chrome. Run: node scripts/build-share-card.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const chrome = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
if (!chrome) throw new Error("Google Chrome was not found. Set CHROME_PATH.");
const source = pathToFileURL(resolve("brand/share-card/share-card.html")).href;
const out = resolve("public/brand/share-card.png");
const profile = mkdtempSync(join(tmpdir(), "rcc-card-"));
execFileSync(chrome, ["--headless=new", "--hide-scrollbars", "--allow-file-access-from-files", `--user-data-dir=${profile}`, "--window-size=1200,630", "--virtual-time-budget=4000", `--screenshot=${out}`, source], { stdio: "ignore" });
try { rmSync(profile, { recursive: true, force: true }); } catch {}
console.log(`share card written: ${out}`);
