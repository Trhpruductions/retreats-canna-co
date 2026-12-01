// /admin/history: revision history of public content. With ?type=&key= it
// lists one item's versions; ?rev=<id> shows one version beside the current
// record and offers Restore (which never publishes anything by itself).

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/history";
import { AdminPage, Badge, EmptyState, Flash, formatDateTime, Panel } from "~/components/admin/ui";
import { getRevision, listRevisions, publishedValues, recentRevisions, restoreRevision } from "~/lib/admin/content-workflow.server";
import { REVISION_TYPE_LABELS, type Revision, type RevisionType } from "~/lib/admin/content-labels";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { first } from "~/lib/db.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const TYPES = Object.keys(REVISION_TYPE_LABELS) as RevisionType[];
const TABLES: Partial<Record<RevisionType, string>> = { news: "news_posts", product: "products", faq: "faqs", announcement: "announcements" };
/** Fields that are bookkeeping, not content. */
const HIDDEN = new Set(["id", "created_at", "updated_at", "author_id", "created_by", "updated_by"]);

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "content.read");
  const url = new URL(request.url);
  const revId = idOrNull(url.searchParams.get("rev"));
  const type = url.searchParams.get("type") as RevisionType | null;
  const key = (url.searchParams.get("key") ?? "").slice(0, 100);
  const canWrite = can(user, "content.write");

  if (revId) {
    const rev = await getRevision(user, revId);
    if (!rev) throw data(null, { status: 404 });
    let current: Record<string, unknown> | null = null;
    if (rev.type === "page") current = await publishedValues(rev.key);
    else if (TABLES[rev.type]) current = await first<Record<string, unknown>>(`SELECT * FROM ${TABLES[rev.type]} WHERE id = ?`, Number(rev.key));
    const fields = [...new Set([...Object.keys(rev.snapshot), ...Object.keys(current ?? {})])].filter((f) => !HIDDEN.has(f));
    const diff = fields.map((f) => ({ field: f, then: fmt(rev.snapshot[f]), now: current ? fmt(current[f]) : "(deleted)", changed: !current || fmt(rev.snapshot[f]) !== fmt(current[f]) }));
    return { mode: "one" as const, rev, diff, exists: Boolean(current), canWrite };
  }
  if (type && TYPES.includes(type) && key) {
    return { mode: "item" as const, type, key, revisions: await listRevisions(user, type, key), canWrite };
  }
  return { mode: "recent" as const, revisions: await recentRevisions(user), canWrite };
}

function fmt(v: unknown): string {
  if (v === null || v === undefined) return "";
  return typeof v === "string" ? v : JSON.stringify(v);
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const id = idOrNull(form.get("rev"));
  if (!id) return data({ error: "Choose a version." }, { status: 400 });
  const r = await restoreRevision(request, user, id);
  if (!r.ok) return data({ error: r.error }, { status: 400 });
  return redirect(r.to);
}

const ACTION_TONE: Record<string, "green" | "gold" | "red" | "blue" | "neutral"> = {
  published: "green",
  created: "blue",
  saved: "neutral",
  draft: "gold",
  hidden: "gold",
  deleted: "red",
  restored: "blue",
};

function RevisionList({ revisions, showItem }: { revisions: Revision[]; showItem: boolean }) {
  if (!revisions.length) return <EmptyState title="No changes recorded yet. History starts with the next save." />;
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead>
          <tr>
            <th scope="col">When</th>
            {showItem ? <th scope="col">Item</th> : null}
            <th scope="col">What happened</th>
            <th scope="col">Who</th>
            <th scope="col"><span className="visually-hidden">View</span></th>
          </tr>
        </thead>
        <tbody>
          {revisions.map((r) => (
            <tr key={r.id}>
              <td>{formatDateTime(r.createdAt)}</td>
              {showItem ? (
                <td style={{ overflowWrap: "anywhere" }}>
                  <Link to={`/admin/history?type=${r.type}&key=${encodeURIComponent(r.key)}`}>{r.title || r.key}</Link>
                  <span className="adm-sub">{REVISION_TYPE_LABELS[r.type]}</span>
                </td>
              ) : null}
              <td><Badge tone={ACTION_TONE[r.action] ?? "neutral"}>{r.action === "draft" ? "draft saved" : r.action}</Badge></td>
              <td>{r.userName || "—"}</td>
              <td>{r.type !== "seo" ? <Link to={`/admin/history?rev=${r.id}`}>View</Link> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function History({ loaderData: d, actionData }: Route.ComponentProps) {
  const [params] = useSearchParams();
  void params;
  if (d.mode === "one") {
    const { rev } = d;
    return (
      <AdminPage
        title={`Version of “${rev.title || rev.key}”`}
        description={`${REVISION_TYPE_LABELS[rev.type]} · ${rev.action} by ${rev.userName || "someone"} on ${formatDateTime(rev.createdAt)}`}
        actions={<Link to={`/admin/history?type=${rev.type}&key=${encodeURIComponent(rev.key)}`} className="adm-btn adm-btn--quiet">All versions</Link>}
      >
        {actionData && "error" in actionData ? <Flash kind="error">{actionData.error}</Flash> : null}
        <Panel title="Compared with now">
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">Field</th>
                  <th scope="col">This version</th>
                  <th scope="col">Now</th>
                </tr>
              </thead>
              <tbody>
                {d.diff.map((f) => (
                  <tr key={f.field} style={f.changed ? { background: "rgba(255, 215, 0, 0.06)" } : undefined}>
                    <th scope="row" style={{ whiteSpace: "nowrap" }}>{f.field}{f.changed ? " •" : ""}</th>
                    <td style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{f.then.slice(0, 1500)}</td>
                    <td style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{f.now.slice(0, 1500)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        {d.canWrite ? (
          <Panel title="Restore">
            <p className="adm-sub">
              {rev.type === "page"
                ? "Restoring loads this text as a draft. Nothing changes on the website until you preview and publish it."
                : d.exists
                  ? "Restoring puts this content back but keeps the current published or hidden state."
                  : "This item was deleted. Restoring brings it back hidden, so you can check it before publishing."}
            </p>
            <Form method="post">
              <input type="hidden" name="rev" value={rev.id} />
              <button type="submit" className="adm-btn adm-btn--primary">Restore this version</button>
            </Form>
          </Panel>
        ) : null}
      </AdminPage>
    );
  }
  return (
    <AdminPage
      title="Content history"
      description={d.mode === "item" ? `${REVISION_TYPE_LABELS[d.type]} · every saved version, newest first.` : "Every change to articles, products, FAQs, announcements and page text, newest first."}
      actions={d.mode === "item" ? <Link to="/admin/history" className="adm-btn adm-btn--quiet">All changes</Link> : null}
    >
      <RevisionList revisions={d.revisions} showItem={d.mode === "recent"} />
    </AdminPage>
  );
}
