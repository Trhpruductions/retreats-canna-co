// Small HTTP helpers shared by the server code: cookies, safe redirects,
// same-site checks and the security headers every response carries.

import { isHttps } from "~/lib/env.server";

// ── Cookies ──────────────────────────────────────────────────────────────────

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

type CookieOptions = {
  maxAgeSeconds?: number;
  httpOnly?: boolean;
  sameSite?: "Lax" | "Strict";
  path?: string;
};

/** A Set-Cookie value. `Secure` is added whenever the site is served over HTTPS. */
export function writeCookie(request: Request, name: string, value: string, options: CookieOptions = {}): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path ?? "/"}`,
    `SameSite=${options.sameSite ?? "Lax"}`,
  ];
  if (options.maxAgeSeconds !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAgeSeconds)}`);
  if (options.httpOnly !== false) parts.push("HttpOnly");
  if (isHttps(request)) parts.push("Secure");
  return parts.join("; ");
}

export function clearCookie(request: Request, name: string, path = "/"): string {
  return writeCookie(request, name, "", { maxAgeSeconds: 0, path });
}

// ── Age check cookie ─────────────────────────────────────────────────────────

export const AGE_COOKIE = "rcc_age";
const AGE_COOKIE_DAYS = 30;

export function isAgeVerified(request: Request): boolean {
  return readCookie(request, AGE_COOKIE) === "yes";
}

export function ageCookie(request: Request): string {
  return writeCookie(request, AGE_COOKIE, "yes", { maxAgeSeconds: AGE_COOKIE_DAYS * 24 * 60 * 60 });
}

// ── Redirect safety ──────────────────────────────────────────────────────────

/**
 * A "return to" value from a form is only followed when it is a plain path on
 * this site. Anything else (another site, "//host", a scheme) becomes "/".
 */
export function safeReturnPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback;
  return value;
}

// ── Cross-site request check ─────────────────────────────────────────────────

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Every request that changes something must come from a page on this site.
 * Browsers send an Origin header with such requests; when it names another
 * site (or is missing), the request is refused. This is the main protection
 * against forged form posts, alongside SameSite cookies.
 */
export function crossSiteWriteRefusal(request: Request): Response | null {
  if (!WRITE_METHODS.has(request.method.toUpperCase())) return null;
  const origin = request.headers.get("Origin");
  const host = request.headers.get("Host") ?? new URL(request.url).host;
  const hostOf = (value: string | null) => {
    try {
      return value ? new URL(value).host : "";
    } catch {
      return "";
    }
  };
  if (origin && origin !== "null") {
    // A real Origin header decides it.
    if (hostOf(origin) === host) return null;
  } else {
    // Some in-app browsers (Gmail and others on iPhone) send no Origin, or
    // "null", for a form posted from a page they opened from an email link.
    // The browser's own Sec-Fetch-Site, or a Referer on this site, still
    // proves the form came from here; a forged post from another site has neither.
    const fetchSite = request.headers.get("Sec-Fetch-Site");
    if (fetchSite === "same-origin") return null;
    if (fetchSite !== "cross-site" && fetchSite !== "same-site" && hostOf(request.headers.get("Referer")) === host) return null;
  }
  // A small page, not plain text: phones offered the old text answer as a file download.
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Please try again</title></head><body style="margin:0;font:16px/1.5 system-ui,sans-serif;background:#0b0f0c;color:#e8efe9;display:grid;place-items:center;min-height:100vh;padding:1.5rem;box-sizing:border-box"><main style="max-width:28rem"><h1 style="font-size:1.4rem">Please try again</h1><p>This form could not be checked as coming from retreatscannaco.com, so nothing was changed.</p><p>Open <a style="color:#7dff9a" href="/">retreatscannaco.com</a> in your browser and try once more. If you came from an email link, opening it in Safari or Chrome instead of inside the mail app helps.</p></main></body></html>`;
  return new Response(page, {
    status: 403,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// ── Security headers ─────────────────────────────────────────────────────────

/**
 * Adds the standard protective headers to a response. Scripts, styles, fonts
 * and images are only ever loaded from this site.
 */
export function withSecurityHeaders(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  const set = (name: string, value: string) => {
    if (!headers.has(name)) headers.set(name, value);
  };

  set("X-Content-Type-Options", "nosniff");
  set("X-Frame-Options", "DENY");
  set("Referrer-Policy", "strict-origin-when-cross-origin");
  set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()");
  set("Cross-Origin-Opener-Policy", "same-origin");
  if (isHttps(request)) set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");

  // The admin area and member accounts are private: never indexed,
  // and never kept by the browser's back-button cache or any shared cache.
  const path = new URL(request.url).pathname;
  // Previews of unpublished content are private too.
  const preview = new URL(request.url).searchParams.get("preview") === "draft";
  if (preview || path === "/admin" || path.startsWith("/admin/") || path === "/account" || path.startsWith("/account/")) {
    headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("Cache-Control", "no-store");
  }

  const type = headers.get("Content-Type") ?? "";
  if (type.includes("text/html")) {
    // In development the tooling injects inline scripts and opens a websocket for live reload.
    const dev = import.meta.env.DEV;
    set(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        // Pages rendered by the app carry their own stricter, nonce-based policy
        // (entry.server.tsx). This fallback covers any other HTML and allows
        // no inline script in production.
        dev ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        `connect-src 'self'${dev ? " ws: wss:" : ""}`,
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join("; "),
    );
  }

  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
