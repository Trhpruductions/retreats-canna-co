// /admin: the overview. Which panels appear is chosen in Settings, and each
// panel only appears for roles allowed to see what it shows.

import { Link } from "react-router";
import { CheckCircle2, Circle, Plus } from "lucide-react";

import type { Route } from "./+types/dashboard";
import { AdminPage, Badge, formatDateTime, Panel } from "~/components/admin/ui";
import { can, enabledPanels } from "~/lib/admin/labels";
import { listInquiries } from "~/lib/admin/inbox.server";
import { listNewsAdmin } from "~/lib/admin/publishing.server";
import { getOverview, getSettings } from "~/lib/admin/settings.server";
import { actorFrom, listActivity } from "~/lib/auth.server";
import { INQUIRY_FORMS } from "~/lib/inquiries";
import { DEV_STATUS_LABELS, DEV_STATUSES } from "~/lib/types";

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const [overview, settings, news] = await Promise.all([getOverview(user), getSettings(user), listNewsAdmin(user)]);
  const panels = enabledPanels(settings);
  const inbox = can(user, "inquiries.read") && panels.includes("inquiries") ? await listInquiries(user, { status: "new" }) : null;
  const activity = can(user, "activity.read") && panels.includes("activity") ? await listActivity(user, 8) : null;
  return {
    name: user.name.split(" ")[0],
    canWrite: can(user, "content.write"),
    overview,
    panels,
    news: news.slice(0, 5),
    inbox: inbox ? inbox.inquiries.slice(0, 6) : null,
    activity,
  };
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const { overview, panels, news, inbox, activity, canWrite } = loaderData;
  const pct = Math.min(100, Math.round((overview.products.total / overview.products.planned) * 100));

  return (
    <AdminPage
      title={`Welcome back, ${loaderData.name}.`}
      description="Manage the website's products, news, page text and business inquiries from here."
      actions={
        canWrite ? (
          <>
            <Link to="/admin/products/new" className="adm-btn">
              <Plus aria-hidden="true" /> Add product
            </Link>
            <Link to="/admin/news/new" className="adm-btn">
              <Plus aria-hidden="true" /> Write news
            </Link>
          </>
        ) : null
      }
    >
      <div className="adm-stats">
        <Link to="/admin/products" className="adm-stat">
          <span className="adm-stat__value adm-stat__value--neon">
            {overview.products.total} / {overview.products.planned}
          </span>
          <span className="adm-stat__label">Products added ({overview.products.published} published)</span>
        </Link>
        <Link to="/admin/news" className="adm-stat">
          <span className="adm-stat__value">{overview.news.published}</span>
          <span className="adm-stat__label">News published ({overview.news.drafts} drafts)</span>
        </Link>
        {overview.inquiries ? (
          <Link to="/admin/inbox?status=new" className="adm-stat">
            <span className={`adm-stat__value${overview.inquiries.new ? " adm-stat__value--neon" : ""}`}>{overview.inquiries.new}</span>
            <span className="adm-stat__label">New inquiries ({overview.inquiries.open} open)</span>
          </Link>
        ) : null}
        <Link to="/admin/media" className="adm-stat">
          <span className="adm-stat__value">{overview.media}</span>
          <span className="adm-stat__label">Images in the media library</span>
        </Link>
      </div>

      <div className="adm-grid adm-grid--main">
        <div>
          {panels.includes("catalog") ? (
            <Panel title="Catalog progress" aside={<Link to="/admin/products">Open catalog</Link>}>
              <p>
                {overview.products.total} of {overview.products.planned} planned products have an entry.
              </p>
              <div className="adm-progress" aria-hidden="true">
                <span style={{ width: `${pct}%` }} />
              </div>
              <ul className="adm-row-actions" style={{ marginTop: "1rem", listStyle: "none", padding: 0 }}>
                {DEV_STATUSES.map((status) => (
                  <li key={status}>
                    <Badge tone={status === "approved_for_publication" ? "green" : "neutral"}>
                      {DEV_STATUS_LABELS[status]}: {overview.products.byStatus[status]}
                    </Badge>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {inbox ? (
            <Panel title="New inquiries" aside={<Link to="/admin/inbox">Open inbox</Link>}>
              {inbox.length ? (
                <ul className="adm-dl" style={{ listStyle: "none", padding: 0 }}>
                  {inbox.map((item) => (
                    <li key={item.id}>
                      <Link to={`/admin/inbox/${item.id}`}>{item.company || item.name}</Link>{" "}
                      <Badge tone="gold">{INQUIRY_FORMS[item.kind].label}</Badge>
                      <span className="adm-sub">{formatDateTime(item.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="adm-sub">No new inquiries. Everything has been read.</p>
              )}
            </Panel>
          ) : null}

          {panels.includes("news") ? (
            <Panel title="Recent news" aside={<Link to="/admin/news">All news</Link>}>
              <ul className="adm-dl" style={{ listStyle: "none", padding: 0 }}>
                {news.map((post) => (
                  <li key={post.id}>
                    <Link to={`/admin/news/${post.id}`}>{post.title}</Link>{" "}
                    <Badge tone={post.status === "published" ? "green" : "neutral"}>{post.status === "published" ? "Published" : "Draft"}</Badge>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>

        <div>
          {panels.includes("checklist") ? (
            <Panel title="Before going public">
              <ul className="adm-checklist">
                {overview.checklist.map((item) => (
                  <li key={item.label} data-done={item.done ? "true" : "false"}>
                    {item.done ? <CheckCircle2 aria-hidden="true" /> : <Circle aria-hidden="true" />}
                    <span>
                      <Link to={item.to}>{item.label}</Link>
                      <span className="visually-hidden">{item.done ? " (done)" : " (to do)"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {activity ? (
            <Panel title="Recent activity" aside={<Link to="/admin/activity">Full log</Link>}>
              <ul className="adm-dl" style={{ listStyle: "none", padding: 0 }}>
                {activity.map((entry) => (
                  <li key={entry.id}>
                    {entry.summary}
                    <span className="adm-sub">
                      {entry.userEmail} · {formatDateTime(entry.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </AdminPage>
  );
}
