// /admin/operations/export/<assets|compliance|risks|incidents>.csv

import type { Route } from "./+types/operations-export";
import { exportOperationsCsv } from "~/lib/admin/operations.server";
import { todayInCompanyZone } from "~/lib/admin/records.server";
import { actorFrom } from "~/lib/auth.server";

const KINDS = { "assets.csv": "assets", "compliance.csv": "compliance", "risks.csv": "risks", "incidents.csv": "incidents" } as const;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const kind = KINDS[params.file as keyof typeof KINDS];
  if (!kind) throw new Response("Not found", { status: 404 });
  const body = await exportOperationsCsv(request, user, kind);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="retreats-${kind}-${todayInCompanyZone()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
