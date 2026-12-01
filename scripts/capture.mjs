// Opens pages of the site in a hidden Chrome at exact window sizes, checks
// them, and saves screenshots. Used to test every page at every supported
// width without touching the browser anyone is looking at.
//
//   node scripts/capture.mjs --paths /,/about --sizes 1440x900,390x844 --out test-results/shots
//
// Options
//   --base   site address                      (default http://127.0.0.1:4700)
//   --paths  comma-separated paths             (default /)
//   --sizes  comma-separated WIDTHxHEIGHT      (default 1440x900)
//   --out    folder for screenshots            (default test-results/shots)
//   --mode   fold | tiles | full | none        (default fold: just the first screen)
//   --wait   extra milliseconds after load     (default 1200)
//   --no-age      do not pass the age check (to capture the age panel itself)
//   --reduced     ask for reduced motion
//   --json FILE   also write the findings as JSON
//   --axe         also run the axe accessibility checker (WCAG 2.1 A and AA) on every page
//   --cookie NAME=VALUE  send an extra cookie (e.g. an admin session for admin screens)
//
// For every page and size it reports: HTTP status, sideways overflow, console
// errors, failed requests, images without a text alternative, and tap targets
// under 44px on phone widths. Exit code 1 when any page has a problem.
//
// Needs Google Chrome and Node 22 or newer. No packages.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, arg, i, all) => {
    if (!arg.startsWith("--")) return acc;
    const next = all[i + 1];
    acc.push([arg.slice(2), next && !next.startsWith("--") ? next : true]);
    return acc;
  }, []),
);

const base = String(args.base ?? "http://127.0.0.1:4700").replace(/\/+$/, "");
const paths = String(args.paths ?? "/").split(",").map((p) => p.trim()).filter(Boolean);
const sizes = String(args.sizes ?? "1440x900").split(",").map((s) => s.trim().split("x").map(Number));
const outDir = resolve(String(args.out ?? "test-results/shots"));
const mode = String(args.mode ?? "fold");
const extraWait = Number(args.wait ?? 1200);
const passAge = !args["no-age"];
const reduced = Boolean(args.reduced);

const CHROME = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((p) => p && existsSync(p));
if (!CHROME) {
  console.error("Google Chrome was not found. Set CHROME_PATH to chrome's location.");
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9400 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(join(tmpdir(), "rcc-capture-"));
mkdirSync(outDir, { recursive: true });

const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--disable-extensions",
    "--run-all-compositor-stages-before-draw",
    "about:blank",
  ],
  { stdio: "ignore" },
);

async function browserSocketUrl() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return (await res.json()).webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(150);
  }
  throw new Error("Chrome did not start its debugging port.");
}

/** Minimal DevTools-protocol client over one socket, with per-page sessions. */
function connect(url) {
  return new Promise((resolveConn, rejectConn) => {
    const ws = new WebSocket(url);
    let nextId = 1;
    const pending = new Map();
    const listeners = new Set();
    ws.addEventListener("open", () =>
      resolveConn({
        send(method, params = {}, sessionId) {
          const id = nextId++;
          ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
          return new Promise((res, rej) => pending.set(id, { res, rej, method }));
        },
        on(fn) {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
        close: () => ws.close(),
      }),
    );
    ws.addEventListener("error", (e) => rejectConn(new Error(`socket error: ${e.message ?? e.type}`)));
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej, method } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(`${method}: ${msg.error.message}`));
        else res(msg.result);
      } else if (msg.method) {
        for (const fn of listeners) fn(msg);
      }
    });
  });
}

const slug = (p) => (p === "/" ? "home" : p.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/gi, "-"));

const PAGE_CHECKS = `(() => {
  const doc = document.documentElement;
  const vw = window.innerWidth;
  const wide = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) {
      const style = getComputedStyle(el);
      if (style.position === "fixed" && style.visibility === "hidden") continue;
      // Only report elements that actually make the page scroll sideways.
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if (ps.overflowX !== "visible" || ps.overflow !== "visible") { clipped = true; break; }
      }
      if (!clipped) wide.push((el.tagName.toLowerCase() + "." + String(el.className).split(" ")[0]).slice(0, 60));
    }
  }
  const missingAlt = [...document.querySelectorAll("img:not([alt])")].map((i) => i.currentSrc || i.src);
  const brokenImages = [...document.querySelectorAll("img")].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src);
  const smallTargets = [];
  if (vw <= 480) {
    for (const el of document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") continue;
      // Hidden spam-trap fields are kept out of reach on purpose.
      if (el.closest("[aria-hidden=true], .field--trap")) continue;
      // A visually hidden radio or checkbox is operated through its (larger) label.
      if (el.matches("input[type=radio], input[type=checkbox]") && el.closest("label") && getComputedStyle(el).opacity === "0") continue;
      // A checkbox at least 24px square with a clickable label meets WCAG 2.5.8 (target size, AA).
      if (el.matches("input[type=checkbox], input[type=radio]") && el.labels?.length && r.width >= 24 && r.height >= 24) continue;
      // Links inside running text are exempt (WCAG 2.5.8 inline exception).
      if (el.tagName === "A" && style.display === "inline") continue;
      if (r.height < 44 && r.width < 44 || r.height < 40) smallTargets.push((el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 40) + " (" + Math.round(r.width) + "x" + Math.round(r.height) + ")");
    }
  }
  return {
    title: document.title,
    h1: [...document.querySelectorAll("h1")].map((h) => h.innerText.replace(/\\s+/g, " ").trim()),
    scrollWidth: doc.scrollWidth,
    clientWidth: doc.clientWidth,
    pageHeight: Math.max(doc.scrollHeight, document.body.scrollHeight),
    overflowing: doc.scrollWidth > doc.clientWidth + 1,
    wide: [...new Set(wide)].slice(0, 8),
    missingAlt, brokenImages,
    smallTargets: [...new Set(smallTargets)].slice(0, 12),
    description: document.querySelector('meta[name="description"]')?.content ?? null,
    canonical: document.querySelector('link[rel="canonical"]')?.href ?? null,
    ogImage: document.querySelector('meta[property="og:image"]')?.content ?? null,
  };
})()`;

const findings = [];
let failed = false;

try {
  const cdp = await connect(await browserSocketUrl());
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => cdp.send(method, params, sessionId);

  await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Network.enable"), send("Log.enable")]);
  if (reduced) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  }
  if (passAge) await send("Network.setCookie", { name: "rcc_age", value: "yes", url: base });
  if (typeof args.cookie === "string" && args.cookie.includes("=")) {
    const [name, ...rest] = args.cookie.split("=");
    await send("Network.setCookie", { name, value: rest.join("="), url: base });
  }

  let current = null;
  cdp.on((msg) => {
    if (!current || msg.sessionId !== sessionId) return;
    if (msg.method === "Runtime.exceptionThrown") {
      current.errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
      current.errors.push(`${msg.params.entry.text} ${msg.params.entry.url ?? ""}`.trim());
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      current.errors.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (msg.method === "Network.responseReceived") {
      const { response, type } = msg.params;
      if (type === "Document" && current.status === null) current.status = response.status;
      else if (response.status >= 400) current.badRequests.push(`${response.status} ${response.url}`);
    } else if (msg.method === "Network.loadingFailed" && !msg.params.canceled) {
      current.badRequests.push(`failed ${msg.params.errorText}`);
    }
  });

  for (const [width, height] of sizes) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width <= 480,
    });
    if (width <= 480) await send("Emulation.setTouchEmulationEnabled", { enabled: true });
    else await send("Emulation.setTouchEmulationEnabled", { enabled: false });

    for (const path of paths) {
      current = { path, width, height, status: null, errors: [], badRequests: [] };
      const loaded = new Promise((res) => {
        const off = cdp.on((msg) => {
          if (msg.sessionId === sessionId && msg.method === "Page.loadEventFired") {
            off();
            res();
          }
        });
      });
      await send("Page.navigate", { url: `${base}${path}` });
      await Promise.race([loaded, sleep(20000)]);
      await sleep(extraWait);

      // Walk down the page so scroll-triggered content is in its final state, then return to the top.
      if (mode === "tiles" || mode === "full") {
        await send("Runtime.evaluate", {
          awaitPromise: true,
          expression: `(async () => { const h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight); for (let y = 0; y < h; y += Math.round(innerHeight * 0.6)) { scrollTo(0, y); await new Promise(r => setTimeout(r, 110)); } scrollTo(0, 0); await new Promise(r => setTimeout(r, 500)); })()`,
        });
      }

      if (args.axe) {
        // Reveal everything first so axe sees the finished page, not hidden reveals.
        await send("Runtime.evaluate", { expression: "document.querySelectorAll('[data-reveal]').forEach(el => el.classList.add('is-visible'))" });
        await sleep(950);
        await send("Runtime.evaluate", { expression: readFileSync(resolve("node_modules/axe-core/axe.min.js"), "utf8") });
        const axe = await send("Runtime.evaluate", {
          awaitPromise: true,
          returnByValue: true,
          expression: `axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map(n => (n.target.join(" ") + " :: " + (n.failureSummary || "").split("\\n").slice(1, 2).join("")).slice(0, 220)), count: v.nodes.length })))`,
        });
        if (axe.exceptionDetails || !Array.isArray(axe.result?.value)) {
          // Never report a clean page when the checker itself failed.
          const why = axe.exceptionDetails?.exception?.description ?? axe.exceptionDetails?.text ?? JSON.stringify(axe.result).slice(0, 200);
          current.errors.push(`axe did not run: ${why}`);
          current.axe = [];
        } else {
          current.axe = axe.result.value;
        }
      }

      const { result } = await send("Runtime.evaluate", { expression: PAGE_CHECKS, returnByValue: true });
      const page = result.value ?? {};
      const record = { ...current, ...page };
      const problems = [];
      const expect404 = path.includes("nope") || path.includes("does-not-exist");
      if (record.status !== (expect404 ? 404 : 200)) problems.push(`status ${record.status}`);
      if (record.overflowing) problems.push(`sideways overflow ${record.scrollWidth}>${record.clientWidth}: ${record.wide.join(", ")}`);
      if (record.errors.length) problems.push(`console: ${record.errors.slice(0, 3).join(" | ")}`);
      if (record.badRequests.length) problems.push(`requests: ${record.badRequests.slice(0, 3).join(" | ")}`);
      if (record.missingAlt?.length) problems.push(`img without alt: ${record.missingAlt.length}`);
      if (record.brokenImages?.length) problems.push(`broken images: ${record.brokenImages.join(", ")}`);
      if (record.smallTargets?.length) problems.push(`small tap targets: ${record.smallTargets.join("; ")}`);
      for (const v of record.axe ?? []) problems.push(`axe ${v.impact} ${v.id} (${v.count}): ${v.help} | ${v.nodes.join(" || ")}`);
      if ((record.h1?.length ?? 0) !== 1) problems.push(`h1 count ${record.h1?.length ?? 0}`);
      record.problems = problems;
      if (problems.length) failed = true;

      const shots = [];
      const name = `${slug(path)}-${width}`;
      const snap = async (file, clip) => {
        const { data } = await send("Page.captureScreenshot", {
          format: "png",
          captureBeyondViewport: true,
          clip: { ...clip, scale: 1 },
        });
        const target = join(outDir, file);
        writeFileSync(target, Buffer.from(data, "base64"));
        shots.push(target);
      };
      if (mode === "fold") {
        await snap(`${name}.png`, { x: 0, y: 0, width, height });
      } else if (mode === "full") {
        await snap(`${name}-full.png`, { x: 0, y: 0, width, height: Math.min(record.pageHeight, 16000) });
      } else if (mode === "tiles") {
        const tile = height;
        const count = Math.min(Math.ceil(record.pageHeight / tile), 16);
        for (let i = 0; i < count; i += 1) {
          await snap(`${name}-${String(i + 1).padStart(2, "0")}.png`, {
            x: 0,
            y: i * tile,
            width,
            height: Math.min(tile, record.pageHeight - i * tile),
          });
        }
      }
      record.shots = shots;
      findings.push(record);
      console.log(
        `${problems.length ? "FAIL" : "ok  "} ${String(width).padStart(4)}  ${path.padEnd(34)} ${String(record.pageHeight ?? "?").padStart(6)}px  ${problems.join(" ; ")}`,
      );
    }
  }

  await cdp.send("Browser.close").catch(() => {});
  cdp.close();
} catch (error) {
  console.error(`capture failed: ${error.message}`);
  failed = true;
} finally {
  await sleep(300);
  if (chrome.exitCode === null) chrome.kill();
  await sleep(400);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Chrome can hold the folder briefly; it is in the temp directory either way. */
  }
}

if (args.json) writeFileSync(resolve(String(args.json)), JSON.stringify(findings, null, 2));
console.log(`${findings.length} page views checked, ${findings.filter((f) => f.problems.length).length} with problems. Screenshots: ${outDir}`);
process.exit(failed ? 1 : 0);
