// /admin/export?type=content|inquiries: downloads a backup file.

import type { Route } from "./+types/export";
import { inquiriesCsv } from "~/lib/admin/inbox.server";
import { exportContent } from "~/lib/admin/settings.server";
import { launchSignupsCsv } from "~/lib/launch.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const type = new URL(request.url).searchParams.get("type");
  const day = new Date().toISOString().slice(0, 10);
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

  if (type === "inquiries") {
    return new Response(await inquiriesCsv(request, user), {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="retreats-canna-inquiries-${day}.csv"`,
      },
    });
  }
  if (type === "launch") {
    return new Response(await launchSignupsCsv(request, user), {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="retreats-canna-launch-list-${day}.csv"`,
      },
    });
  }
  if (type === "content") {
    return new Response(await exportContent(request, user), {
      headers: {
        ...headers,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="retreats-canna-content-${day}.json"`,
      },
    });
  }
  return new Response("Unknown export type.", { status: 400 });
}
