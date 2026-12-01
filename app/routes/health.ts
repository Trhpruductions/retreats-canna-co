// /health and /health/<check>: real health checks (see lib/health.server.ts).
//
//   /health                → public: overall status and one light per part
//                            (no details, no live mail-server login)
//   /health/<check>, /health/all → details. Open on the local dev stack; in
//                            production only for a signed-in owner/admin, or with
//                            "Authorization: Bearer <HEALTH_TOKEN>" when that
//                            secret is set (for uptime monitors and the release check).
// HTTP status: 200 green/yellow, 503 red.

import type { Route } from "./+types/health";
import { getUser } from "~/lib/auth.server";
import { can } from "~/lib/admin/labels";
import { env } from "~/lib/env.server";
import { buildInfo, CHECKS, runChecks, type CheckName } from "~/lib/health.server";
import { environment } from "~/lib/log.server";
import { timingSafeEqual } from "~/lib/security.server";

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

async function mayReadDetails(request: Request): Promise<boolean> {
  if (environment() === "development") return true;
  const token = (env as unknown as Record<string, unknown>).HEALTH_TOKEN;
  const auth = request.headers.get("Authorization") ?? "";
  if (typeof token === "string" && token.length >= 24 && auth.startsWith("Bearer ") && timingSafeEqual(auth.slice(7), token)) return true;
  const user = await getUser(request);
  return Boolean(user && can(user, "settings.manage"));
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const which = params.check;
  if (!which) {
    const { status, checks } = await runChecks(["database", "email", "auth", "config"], false);
    return json({ status, checks: Object.fromEntries(checks.map((c) => [c.name, c.status])), time: new Date().toISOString() }, status === "red" ? 503 : 200);
  }
  if (!(await mayReadDetails(request))) return json({ error: "Not allowed" }, 403);
  const names: readonly CheckName[] = which === "all" ? CHECKS : (CHECKS as readonly string[]).includes(which) ? [which as CheckName] : [];
  if (!names.length) return json({ error: `Unknown check. Use one of: all, ${CHECKS.join(", ")}` }, 404);
  const result = await runChecks(names, true);
  return json({ ...result, build: buildInfo(), environment: environment(), time: new Date().toISOString() }, result.status === "red" ? 503 : 200);
}
