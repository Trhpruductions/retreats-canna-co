// Shared by the end-to-end suites: a cookie-keeping test browser, simulated
// Authy codes, and small HTML helpers.

import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { E2E_BASE } from "./e2e-app.mjs";
import { ROOT } from "./lib.mjs";

// ── A small browser ──────────────────────────────────────────────────────────
export class Browser {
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
export function base32Decode(s) {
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
export function totp(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const o = mac[mac.length - 1] & 15;
  return String((((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3]) % 1e6).padStart(6, "0");
}
// The site refuses a code from a step already used, as Authy users would see
// after signing in twice inside 30 seconds. Use each step at most once.
const used = new Map();
export async function code(secret) {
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
export function localSetupCode() {
  try {
    const line = readFileSync(join(ROOT, ".dev.vars"), "utf8").split(/\r?\n/).find((l) => l.trim().startsWith("ADMIN_SETUP_TOKEN"));
    const m = line?.match(/=\s*"?([^"]+)"?\s*$/);
    if (m?.[1]) return m[1].trim();
  } catch {
    /* no .dev.vars */
  }
  return "e2e-setup-code-0123456789";
}

export const field = (html, name) => html.match(new RegExp(`name="${name}"[^>]*value="([^"]*)"`))?.[1] ?? "";
export const setupKey = (html) => html.match(/<code class="(?:acct__key|adm-key)">([^<]+)<\/code>/)?.[1]?.replace(/\s+/g, "") ?? "";
export const linkIn = (text, path) => {
  const m = text?.match(new RegExp(`(https?://[^\\s"<>]+${path.replace(/\//g, "\\/")}\\?token=[A-Za-z0-9_%\\-]+)`));
  return m ? new URL(m[1]) : null;
};
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
