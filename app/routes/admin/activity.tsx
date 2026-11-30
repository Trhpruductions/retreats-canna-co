// /admin/activity: who changed what, newest first.

import { Link } from "react-router";

import type { Route } from "./+types/activity";
import { AdminPage, Badge, EmptyState, formatDateTime } from "~/components/admin/ui";
import { actorFrom, listActivity } from "~/lib/auth.server";

const PAGE = 100;

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const page = Math.max(1, Number(new URL(request.url).searchParams.get("page") ?? "1") || 1);
  const entries = await listActivity(user, PAGE + 1, (page - 1) * PAGE);
  return { entries: entries.slice(0, PAGE), page, hasMore: entries.length > PAGE };
}

export default function ActivityLog({ loaderData }: Route.ComponentProps) {
  const { entries, page, hasMore } = loaderData;
  return (
    <AdminPage title="Activity log" description="Every sign-in and change made in the admin area. Entries cannot be edited or deleted from here.">
      {entries.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">When (UTC)</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td>{formatDateTime(e.createdAt)}</td>
                  <td>{e.userEmail}</td>
                  <td>
                    <Badge>{e.action}</Badge> {e.summary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title="Nothing recorded yet." />
        </div>
      )}
      <nav className="adm-tabs" aria-label="Pages" style={{ marginTop: "1rem" }}>
        {page > 1 ? <Link to={`?page=${page - 1}`} className="adm-tab">Newer</Link> : null}
        {hasMore ? <Link to={`?page=${page + 1}`} className="adm-tab">Older</Link> : null}
      </nav>
    </AdminPage>
  );
}
