// /admin/finance/export/<expenses|budget|contributions>.csv — downloads.
// Inside the admin layout, so only signed-in team members get here; the
// finance permission is checked again in exportCsv.

import type { Route } from "./+types/finance-export";
import { exportCsv } from "~/lib/admin/finance.server";
import { actorFrom } from "~/lib/auth.server";
import { todayInCompanyZone } from "~/lib/admin/records.server";

const KINDS = { "expenses.csv": "expenses", "budget.csv": "budget", "contributions.csv": "contributions" } as const;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const kind = KINDS[params.file as keyof typeof KINDS];
  if (!kind) throw new Response("Not found", { status: 404 });
  const body = await exportCsv(request, user, kind);
  return new Response(`﻿${body}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="retreats-${kind}-${todayInCompanyZone()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
