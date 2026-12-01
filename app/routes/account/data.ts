// /account/data: a signed-in member downloads everything stored about them.

import type { Route } from "./+types/data";
import { exportOwnData, requireMember } from "~/lib/members.server";

export async function loader({ request }: Route.LoaderArgs) {
  const member = await requireMember(request);
  const body = JSON.stringify(await exportOwnData(member), null, 2);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="retreats-canna-co-my-data.json"',
      "Cache-Control": "no-store",
    },
  });
}
