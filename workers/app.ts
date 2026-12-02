// The server entry point. Every request to the site passes through here.

import { createRequestHandler } from "react-router";

import { crossSiteWriteRefusal, withSecurityHeaders } from "../app/lib/http.server";
import { captureError, log, newRequestId, runWithRequest } from "../app/lib/log.server";
import { ipHash } from "../app/lib/security.server";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

const PRIMARY_HOST = "retreatscannaco.com";
const REDIRECT_HOSTS = new Set([
  "www.retreatscannaco.com",
  "retreatscannaco.online",
  "www.retreatscannaco.online",
]);

export default {
  /** The daily automatic backup (wrangler.jsonc "triggers"). */
  async scheduled(controller, _env, ctx) {
    ctx.waitUntil(
      runWithRequest({ requestId: `cron-${controller.scheduledTime}`, method: "CRON", path: controller.cron }, async () => {
        try {
          const { createBackup } = await import("../app/lib/admin/backup.server");
          const b = await createBackup(null, "automatic");
          log("info", "automatic backup made", { backupId: b.id, rows: Object.values(b.counts).reduce((a, n) => a + n, 0), bytes: b.compressedBytes });
          // An encrypted copy in the separate off-site database.
          const { copyOffsite } = await import("../app/lib/admin/offsite.server");
          const copy = await copyOffsite(b.id);
          if (!copy.ok) await captureError(new Error(copy.error), { severity: "critical", category: "server", rootCause: "The daily off-site backup copy failed; the backup itself is safe in Backups." });
        } catch (error) {
          await captureError(error, { severity: "critical", category: "server", rootCause: "The daily automatic backup failed. Make a manual backup on the Backups page and check the error." });
        }
        // Re-read the official sources of the legal library and flag changed pages.
        try {
          const { monitorSources } = await import("../app/lib/admin/legal.server");
          await monitorSources(20);
        } catch (error) {
          await captureError(error, { severity: "error", category: "server", rootCause: "The daily check of legal sources failed; entries keep their last check date." });
        }
      }),
    );
  },

  async fetch(request) {
    // One address for everyone: every other name the company owns (www., the
    // .online domain) is sent permanently to retreatscannaco.com, keeping the path.
    const url = new URL(request.url);
    const insecure = url.protocol === "http:" && url.hostname === PRIMARY_HOST;
    if (REDIRECT_HOSTS.has(url.hostname) || insecure) {
      url.protocol = "https:";
      url.hostname = PRIMARY_HOST;
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }

    // Every request gets an id: in every log line, on every recorded error,
    // and in the X-Request-Id response header, so a failure seen in the
    // browser can be found in the logs and on the monitoring page.
    const requestId = newRequestId(request);
    const ctx = { requestId, method: request.method, path: url.pathname, ipHash: await ipHash(request).catch(() => "") };
    return runWithRequest(ctx, async () => {
      const started = Date.now();
      let response: Response;
      // Refuse form posts and other writes that did not start on this site.
      const refused = crossSiteWriteRefusal(request);
      const isProbe = (request.headers.get("User-Agent") ?? "").startsWith("retreats-security-probe/");
      if (refused) {
        response = refused;
        if (!isProbe) {
          // What the browser sent, so a refused real visitor can be told apart from a forged post.
          const hostOf = (v: string | null) => {
            try {
              return v ? new URL(v).host : v;
            } catch {
              return "unreadable";
            }
          };
          await captureError(new Error(`Cross-site check refused ${request.method} ${url.pathname}`), {
            severity: "warning",
            category: "http",
            status: 403,
            context: {
              origin: request.headers.get("Origin"),
              secFetchSite: request.headers.get("Sec-Fetch-Site"),
              refererHost: hostOf(request.headers.get("Referer")),
              host: request.headers.get("Host"),
              userAgent: (request.headers.get("User-Agent") ?? "").slice(0, 160),
            },
          });
        }
      } else {
        try {
          response = await requestHandler(request);
        } catch (error) {
          await captureError(error, { severity: "critical", category: "server", status: 500 });
          response = new Response(`Something went wrong. Reference: ${requestId}`, { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
      }
      const status = response.status;
      const ms = Date.now() - started;
      if (status >= 500) {
        await captureError(new Error(`HTTP ${status} on ${request.method} ${url.pathname}`), { severity: "critical", category: "http", status });
      } else if (
        !refused &&
        // The release check's own security probe expects these refusals; they are not visitor problems.
        !isProbe &&
        (status === 401 || status === 403 || status === 409 || status === 422 || status === 429)
      ) {
        await captureError(new Error(`HTTP ${status} on ${request.method} ${url.pathname}`), { severity: "warning", category: "http", status });
      }
      if (!/^\/(assets|brand|media|fonts)\//.test(url.pathname) && url.pathname !== "/favicon.ico") {
        log(status >= 500 ? "error" : status >= 400 ? "warn" : "info", "request", { status, ms });
      }
      const secured = withSecurityHeaders(request, response);
      try {
        secured.headers.set("X-Request-Id", requestId);
        return secured;
      } catch {
        // Immutable headers (rare): copy once.
        const copy = new Response(secured.body, secured);
        copy.headers.set("X-Request-Id", requestId);
        return copy;
      }
    });
  },
} satisfies ExportedHandler<Env>;
