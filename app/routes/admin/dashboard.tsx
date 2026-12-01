// /admin: the overview. Which panels appear is chosen in Settings, and each
// panel only appears for roles allowed to see what it shows.

import { Link } from "react-router";
import { AlertTriangle, CheckCircle2, Circle, Plus } from "lucide-react";

import type { Route } from "./+types/dashboard";
import { AdminPage, Badge, EmptyState, formatDateTime, Panel } from "~/components/admin/ui";
import { formatDay, JOURNAL_CATEGORY_LABELS, TASK_PRIORITY_LABELS } from "~/lib/admin/company";
import { directorySummary } from "~/lib/admin/directory.server";
import { money } from "~/lib/admin/finance";
import { financeSummary } from "~/lib/admin/finance.server";
import { operationsSummary } from "~/lib/admin/operations.server";
import { upcomingReminders } from "~/lib/admin/calendar.server";

import { documentSummary } from "~/lib/admin/documents.server";
import { recentJournal } from "~/lib/admin/journal.server";
import { taskSummary } from "~/lib/admin/tasks.server";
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
  const [tasks, journal, documents, directory, finance, operations, reminders] = await Promise.all([taskSummary(user), recentJournal(user, 4), documentSummary(user), directorySummary(user), financeSummary(user), operationsSummary(user), upcomingReminders(user)]);
  return {
    tasks,
    journal,
    documents,
    directory,
    finance,
    operations,
    reminders: reminders ? { overdue: reminders.overdue.slice(0, 6), upcoming: reminders.upcoming.slice(0, 8), overdueCount: reminders.overdue.length } : null,
    canTask: can(user, "tasks.write"),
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
  const { overview, panels, news, inbox, activity, canWrite, tasks, journal, documents, directory, finance, operations, reminders, canTask } = loaderData;
  const pct = Math.min(100, Math.round((overview.products.total / overview.products.planned) * 100));

  return (
    <AdminPage
      title={`Welcome back, ${loaderData.name}.`}
      description={`Retreats Canna Co. is a brand in development: ${overview.products.published} of ${overview.products.planned} planned products published. Here is where the company stands today.`}
      actions={
        canWrite || canTask ? (
          <>
            {canTask ? (
              <Link to="/admin/tasks/new" className="adm-btn adm-btn--primary">
                <Plus aria-hidden="true" /> New task
              </Link>
            ) : null}
            {canWrite ? (
              <Link to="/admin/products/new" className="adm-btn">
                <Plus aria-hidden="true" /> Add product
              </Link>
            ) : null}
            {canWrite ? (
              <Link to="/admin/news/new" className="adm-btn">
                <Plus aria-hidden="true" /> Write news
              </Link>
            ) : null}
          </>
        ) : null
      }
    >
      {tasks || documents || directory || finance ? (
        <>
          <h2 className="adm-section-title">Company</h2>
          <div className="adm-stats">
            {tasks ? (
              <>
                <Link to="/admin/tasks" className="adm-stat">
                  <span className="adm-stat__value">{tasks.open}</span>
                  <span className="adm-stat__label">Open tasks ({tasks.dueThisWeek} due this week)</span>
                </Link>
                <Link to="/admin/tasks?due=overdue" className="adm-stat">
                  <span className={tasks.overdue ? "adm-stat__value adm-stat__value--alert" : "adm-stat__value"}>{tasks.overdue}</span>
                  <span className="adm-stat__label">Overdue tasks{tasks.blocked ? " (" + tasks.blocked + " blocked)" : ""}</span>
                </Link>
                <Link to="/admin/tasks?category=decision" className="adm-stat">
                  <span className="adm-stat__value">{tasks.decisions}</span>
                  <span className="adm-stat__label">Decisions pending</span>
                </Link>
              </>
            ) : null}
            {documents ? (
              <Link to="/admin/documents?attention=review" className="adm-stat">
                <span className={documents.reviewDue || documents.expired ? "adm-stat__value adm-stat__value--alert" : "adm-stat__value"}>{documents.reviewDue + documents.expired}</span>
                <span className="adm-stat__label">Documents needing attention ({documents.total} total)</span>
              </Link>
            ) : null}
            {directory ? (
              <Link to="/admin/contacts?followUp=due" className="adm-stat">
                <span className="adm-stat__value">{directory.followUpsDue.length}</span>
                <span className="adm-stat__label">Follow-ups due ({directory.contacts} contacts, {directory.vendors} vendors)</span>
              </Link>
            ) : null}
          </div>
          {finance ? (
            <div className="adm-stats">
              <Link to="/admin/expenses" className="adm-stat">
                <span className="adm-stat__value">{money(finance.spentCents)}</span>
                <span className="adm-stat__label">Startup expenses paid{finance.pendingCents ? ` (+${money(finance.pendingCents)} owed)` : ""}</span>
              </Link>
              <Link to="/admin/contributions" className="adm-stat">
                <span className="adm-stat__value">{money(finance.contributedCents)}</span>
                <span className="adm-stat__label">Capital contributed</span>
              </Link>
              <Link to="/admin/budget" className="adm-stat">
                <span className="adm-stat__value">{money(finance.actualCents)}</span>
                <span className="adm-stat__label">
                  Spent of {money(finance.plannedCents)} budget{finance.unverifiedCents ? ` (${money(finance.unverifiedCents)} unverified estimates)` : ""}
                </span>
              </Link>
              {finance.missingReceipts ? (
                <Link to="/admin/expenses?receipt=missing" className="adm-stat">
                  <span className="adm-stat__value adm-stat__value--alert">{finance.missingReceipts}</span>
                  <span className="adm-stat__label">Expenses missing a receipt</span>
                </Link>
              ) : null}
            </div>
          ) : null}
          {operations ? (
            <div className="adm-stats">
              <Link to="/admin/compliance" className="adm-stat">
                <span className={operations.compliance.overdue ? "adm-stat__value adm-stat__value--alert" : "adm-stat__value"}>
                  {operations.compliance.done}/{operations.compliance.total}
                </span>
                <span className="adm-stat__label">
                  Compliance items done{operations.compliance.overdue ? ` (${operations.compliance.overdue} past deadline)` : ""}
                  {operations.compliance.awaitingProfessional ? `, ${operations.compliance.awaitingProfessional} awaiting professional review` : ""}
                </span>
              </Link>
              <Link to="/admin/risks" className="adm-stat">
                <span className={operations.risks.high ? "adm-stat__value adm-stat__value--alert" : "adm-stat__value"}>{operations.risks.open}</span>
                <span className="adm-stat__label">Open risks ({operations.risks.high} high or critical){operations.incidents.open ? `, ${operations.incidents.open} open incidents` : ""}</span>
              </Link>
              <Link to="/admin/assets" className="adm-stat">
                <span className={operations.warrantiesEnding || operations.maintenanceDue ? "adm-stat__value adm-stat__value--alert" : "adm-stat__value"}>{operations.assets}</span>
                <span className="adm-stat__label">
                  Assets{operations.warrantiesEnding ? ` · ${operations.warrantiesEnding} warranties ending` : ""}
                  {operations.maintenanceDue ? ` · ${operations.maintenanceDue} maintenance due` : ""}
                </span>
              </Link>
            </div>
          ) : null}
          {reminders && (reminders.overdueCount || reminders.upcoming.length) ? (
            <Panel title="Reminders" aside={<Link to="/admin/calendar?view=list">Calendar</Link>}>
              <ul className="adm-sys-list">
                {reminders.overdue.map((i) => (
                  <li key={i.key}>
                    <span className="adm-overdue">{formatDay(i.date)}</span> · {i.label}: <Link to={i.href}>{i.title}</Link>
                  </li>
                ))}
                {reminders.upcoming.map((i) => (
                  <li key={i.key}>
                    {formatDay(i.date)}
                    {i.time ? ` ${i.time}` : ""} · {i.label}: <Link to={i.href}>{i.title}</Link>
                  </li>
                ))}
              </ul>
              {reminders.overdueCount > reminders.overdue.length ? <p className="adm-sub">{reminders.overdueCount - reminders.overdue.length} more overdue in the calendar.</p> : null}
            </Panel>
          ) : null}

          <div className="adm-grid adm-grid--2">
            {tasks ? (
              <Panel title={tasks.overdueList.length ? "Overdue and upcoming" : "Coming up"} aside={<Link to="/admin/tasks">All tasks</Link>}>
                {tasks.overdueList.length || tasks.upcoming.length ? (
                  <ul className="adm-files">
                    {[...tasks.overdueList, ...tasks.upcoming.filter((u) => !tasks.overdueList.some((o) => o.id === u.id))].slice(0, 8).map((t) => (
                      <li key={t.id} className="adm-files__item">
                        {t.overdue ? <AlertTriangle aria-label="Overdue" className="adm-inline-icon adm-overdue" /> : null}
                        <Link to={"/admin/tasks/" + t.id}>{t.title}</Link>
                        {t.priority === "urgent" || t.priority === "high" ? <Badge tone={t.priority === "urgent" ? "red" : "gold"}>{TASK_PRIORITY_LABELS[t.priority]}</Badge> : null}
                        <span className={t.overdue ? "adm-overdue" : "adm-sub"}>{t.dueDate ? "due " + formatDay(t.dueDate) : "no due date"}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No open tasks." />
                )}
              </Panel>
            ) : null}
            {journal ? (
              <Panel title="Recent milestones" aside={<Link to="/admin/journal">Journal</Link>}>
                {journal.length ? (
                  <ul className="adm-files">
                    {journal.map((e) => (
                      <li key={e.id} className="adm-files__item">
                        <Link to={"/admin/journal/" + e.id}>{e.title}</Link>
                        <span className="adm-sub">{JOURNAL_CATEGORY_LABELS[e.category]} · {formatDay(e.entryDate)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="Nothing recorded yet. Write down the first milestone." />
                )}
              </Panel>
            ) : null}
            {documents ? (
              <Panel title="Documents needing attention" aside={<Link to="/admin/documents">Documents</Link>}>
                {documents.attention.length ? (
                  <ul className="adm-files">
                    {documents.attention.map((d) => (
                      <li key={d.id} className="adm-files__item">
                        <Link to={"/admin/documents/" + d.id}>{d.title}</Link>
                        <span className={d.expired || d.reviewDue ? "adm-overdue" : "adm-sub"}>
                          {d.expired ? "expired " + formatDay(d.expiryDate) : d.expiryDate ? "expires " + formatDay(d.expiryDate) : d.reviewDate ? "review by " + formatDay(d.reviewDate) : "needs review"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="Nothing due for review or about to expire." />
                )}
              </Panel>
            ) : null}
            {directory ? (
              <Panel title="Follow-ups due this week" aside={<Link to="/admin/contacts">Contacts</Link>}>
                {directory.followUpsDue.length ? (
                  <ul className="adm-files">
                    {directory.followUpsDue.map((f) => (
                      <li key={f.type + "-" + f.id} className="adm-files__item">
                        <Link to={"/admin/" + (f.type === "contact" ? "contacts" : "vendors") + "/" + f.id}>{f.name}</Link>
                        <span className="adm-sub">{f.type === "contact" ? "Contact" : "Vendor"} · {formatDay(f.date)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No follow-ups due." />
                )}
              </Panel>
            ) : null}
          </div>
          <h2 className="adm-section-title">Website</h2>
        </>
      ) : null}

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
