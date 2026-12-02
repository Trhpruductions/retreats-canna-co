// Free outside-in security probe of the live site (Specialization Phase 6).
// Only harmless requests: GETs, PUT/DELETE/PATCH on the home page, and one cross-site
// POST that must be refused. No sign-in attempts, nothing is changed.
//
//   node devstack/security-probe.mjs [https://retreatscannaco.com]
//
// The release check runs it against production (step 12).

const UA = "retreats-security-probe/1";

export async function probeSite(base = "https://retreatscannaco.com") {
  const results = [];
  const add = (status, name, detail = "") => results.push({ status, name, detail });
  const get = (path, init = {}) =>
    fetch(base + path, { redirect: "manual", ...init, headers: { "User-Agent": UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(20000) });

  // 1. Files that must never be served.
  const secretPaths = [
    "/.env",
    "/.dev.vars",
    "/.git/config",
    "/.git/HEAD",
    "/wrangler.jsonc",
    "/wrangler.toml",
    "/package.json",
    "/package-lock.json",
    "/.wrangler/state/v3/d1",
    "/tests/setup-db.ts",
    "/app/root.tsx",
    "/app/lib/crypto.server.ts",
    "/docs/DISASTER-RECOVERY.md",
    "/devstack/lib.mjs",
    "/.local-test-accounts",
    "/server/index.js",
    "/build/server/index.js",
  ];
  const leaky = [];
  for (const p of secretPaths) {
    const r = await get(p);
    const body = r.status === 200 ? await r.text() : "";
    if (r.status === 200 && /SESSION_SECRET|DATA_KEY|\[core\]|"dependencies"|compatibility_date|import \{|export (async )?function/.test(body)) leaky.push(`${p} (${r.status})`);
  }
  leaky.length ? add("FAIL", "Source, config or secret files are served", leaky.join(", ")) : add("PASS", "No source, config or secret files served", `${secretPaths.length} paths checked`);

  // 2. Security headers on the home page.
  const home = await get("/");
  const h = home.headers;
  const need = {
    "strict-transport-security": (v) => /max-age=\d{7,}/.test(v),
    "content-security-policy": (v) => /default-src/.test(v) && /frame-ancestors/.test(v) && !/unsafe-eval/.test(v),
    "x-content-type-options": (v) => v === "nosniff",
    "referrer-policy": (v) => Boolean(v),
    "permissions-policy": (v) => Boolean(v),
  };
  for (const [name, okFn] of Object.entries(need)) {
    const v = h.get(name) ?? "";
    v && okFn(v) ? add("PASS", `Header ${name}`, v.slice(0, 120)) : add("FAIL", `Header ${name} missing or weak`, v || "(absent)");
  }
  h.get("x-powered-by") ? add("WARNING", "X-Powered-By reveals the stack", h.get("x-powered-by")) : add("PASS", "No X-Powered-By header");

  // 3. Source maps for the scripts the browser loads.
  const html = await home.text();
  const scripts = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]).slice(0, 5);
  const maps = [];
  for (const s of scripts) if ((await get(`${s}.map`)).status === 200) maps.push(`${s}.map`);
  maps.length ? add("WARNING", "Source maps are public", maps.join(", ")) : add("PASS", "No public source maps", `${scripts.length} scripts checked`);

  // 4. Open redirects.
  const redirects = [
    "/admin/login?next=//evil.example/",
    "/admin/login?next=https://evil.example/",
    "/admin?next=https://evil.example/",
    "/members/login?next=//evil.example/",
    "//evil.example/",
    "/%2F%2Fevil.example/",
    "/\\evil.example/",
  ];
  const open = [];
  for (const p of redirects) {
    const r = await get(p);
    const loc = r.headers.get("location") ?? "";
    if (/^(https?:)?\/\/(?!retreatscannaco\.com)|^\/\\|evil\.example(?!%)/i.test(loc) && !loc.startsWith(`${base}/`)) open.push(`${p} → ${loc}`);
    if (r.status === 200 && /http-equiv="refresh"[^>]*evil\.example/i.test(await r.text())) open.push(`${p} (meta refresh)`);
  }
  open.length ? add("FAIL", "Open redirect", open.join("; ")) : add("PASS", "No open redirects", `${redirects.length} tricks tried`);

  // 5. Cross-site requests.
  const cors = await get("/health", { headers: { Origin: "https://evil.example" } });
  const acao = cors.headers.get("access-control-allow-origin");
  acao === "*" || acao === "https://evil.example"
    ? add(cors.headers.get("access-control-allow-credentials") === "true" ? "FAIL" : "WARNING", "CORS allows other sites", `${acao}`)
    : add("PASS", "CORS does not allow other sites");
  const csrf = await get("/admin/login", { method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/x-www-form-urlencoded" }, body: "email=&password=" });
  csrf.status === 403 ? add("PASS", "Cross-site form posts are refused", "403") : add("FAIL", "Cross-site form post was not refused", String(csrf.status));

  // 6. Methods.
  const weird = [];
  for (const m of ["PUT", "DELETE", "PATCH"]) {
    const r = await get("/", { method: m });
    if (r.status >= 200 && r.status < 300) weird.push(`${m} ${r.status}`);
  }
  weird.length ? add("WARNING", "Unusual methods accepted on /", weird.join(", ")) : add("PASS", "PUT/DELETE/PATCH refused on / (fetch cannot send TRACE; Cloudflare blocks it)");

  // 7. Admin and private areas.
  const admin = await get("/admin");
  admin.status >= 300 && admin.status < 400 && /\/admin\/login/.test(admin.headers.get("location") ?? "") ? add("PASS", "/admin sends visitors to sign in") : add("FAIL", "/admin is not behind sign-in", String(admin.status));
  const loginPage = await get("/admin/login");
  const robots = loginPage.headers.get("x-robots-tag") ?? "";
  /noindex/.test(robots) || /<meta name="robots" content="noindex/.test(await loginPage.text()) ? add("PASS", "Admin pages are noindex") : add("WARNING", "Admin pages may be indexed by search engines");
  const closed = [];
  const health = await get("/health/all");
  if (health.status === 200) closed.push("/health/all answered without a token");
  for (const p of ["/admin/backups", "/admin/ai", "/admin/company/contracts"]) {
    const r = await get(p);
    if (!(r.status >= 300 && r.status < 400 && /\/admin\/login/.test(r.headers.get("location") ?? ""))) closed.push(`${p} → ${r.status}`);
  }
  closed.length ? add("FAIL", "Private pages are open", closed.join("; ")) : add("PASS", "Private pages need sign-in or a token", `/health/all ${health.status}, admin pages redirect to sign-in`);

  // 8. Errors do not leak internals.
  const err = await get("/products/%27%22%3C%3E");
  const body = await err.text();
  /D1_ERROR|SQLITE|at [\w.]+ \(|node_modules|stack/i.test(body) ? add("FAIL", "Error page leaks internals", String(err.status)) : add("PASS", "Error pages show no internals", String(err.status));

  // 9. Cookies.
  const cookies = home.headers.getSetCookie?.() ?? [];
  const loose = cookies.filter((c) => !/;\s*secure/i.test(c) || !/;\s*httponly/i.test(c) || !/samesite=(lax|strict)/i.test(c));
  loose.length ? add("FAIL", "Cookies without Secure/HttpOnly/SameSite", loose.map((c) => c.split("=")[0]).join(", ")) : add("PASS", "Cookies are Secure, HttpOnly and SameSite", cookies.length ? `${cookies.length} set` : "none set on the home page");

  return results;
}

if (process.argv[1]?.endsWith("security-probe.mjs")) {
  const base = process.argv[2] ?? "https://retreatscannaco.com";
  const results = await probeSite(base);
  for (const r of results) console.log(`${r.status.padEnd(8)} ${r.name}${r.detail ? `  — ${r.detail}` : ""}`);
  process.exit(results.some((r) => r.status === "FAIL") ? 1 : 0);
}
