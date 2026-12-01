// POST /api/client-error: errors from visitors' browsers (JavaScript errors,
// React crashes, unhandled promise rejections, failed requests, console
// errors). Stored with the same grouping as server errors, so a problem that
// only shows in the browser still reaches the monitoring page. Limited per
// visitor; everything is sanitised before it is stored.

import type { Route } from "./+types/client-error";
import { captureError } from "~/lib/log.server";
import { rateLimit } from "~/lib/ratelimit.server";
import { ipHash } from "~/lib/security.server";

const KINDS = new Set(["error", "unhandledrejection", "react", "fetch", "console"]);

export async function action({ request }: Route.ActionArgs) {
  const limited = await rateLimit("client-error", await ipHash(request), 30, 10 * 60);
  if (!limited.allowed) return new Response(null, { status: 204 });
  let body: Record<string, unknown> = {};
  try {
    const text = (await request.text()).slice(0, 8000);
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return new Response(null, { status: 204 });
  }
  const kind = String(body.kind ?? "error");
  if (!KINDS.has(kind)) return new Response(null, { status: 204 });
  const message = String(body.message ?? "Unknown browser error").slice(0, 500);
  const err = new Error(message);
  err.name = kind === "unhandledrejection" ? "UnhandledRejection" : kind === "fetch" ? "FailedRequest" : kind === "console" ? "ConsoleError" : "BrowserError";
  err.stack = String(body.stack ?? "").slice(0, 3000);
  const status = Number(body.status) || undefined;
  await captureError(err, {
    severity: kind === "console" ? "warning" : kind === "fetch" && status && status < 500 ? "warning" : "error",
    category: kind === "fetch" ? "api" : "frontend",
    status,
    location: String(body.source ?? "").slice(0, 200),
    endpoint: String(body.page ?? "").slice(0, 200),
    method: String(body.method ?? "").slice(0, 10),
    context: {
      kind,
      url: String(body.url ?? "").slice(0, 300),
      serverRequestId: String(body.requestId ?? "").slice(0, 40),
      userAgent: (request.headers.get("User-Agent") ?? "").slice(0, 200),
    },
  });
  return new Response(null, { status: 204 });
}

export function loader() {
  return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}
