// Server-only access to the site's settings and bindings (database, secrets).
// Files ending in .server.ts never reach the browser.

import { env } from "cloudflare:workers";

export { env };

/**
 * The public address of the site, without a trailing slash. Uses the SITE_URL
 * setting when it holds a real address, otherwise the address the visitor used
 * (so local previews and temporary addresses still produce working links).
 */
export function publicSiteUrl(request: Request): string {
  const configured = (env.SITE_URL ?? "").trim().replace(/\/+$/, "");
  const requested = new URL(request.url);
  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(requested.hostname);
  if (!configured || isLocal) return requested.origin;
  return configured;
}

export function isHttps(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}
