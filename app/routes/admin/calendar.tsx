// /admin/calendar: month, week and list views of every dated item the person
// may see (own events, repeating ones, and dates from tasks, documents,
// follow-ups, compliance, assets, risks and incidents).

import { Link, useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";

import type { Route } from "./+types/calendar";
import { AdminPage, Badge, EmptyState, Panel } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { calendarItems, type CalendarItem } from "~/lib/admin/calendar.server";
import { SOURCE_LABELS, type CalendarSource } from "~/lib/admin/operations";
import { can } from "~/lib/admin/labels";
import { parseDate, todayInCompanyZone } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

type View = "month" | "week" | "list";

/** Pure date arithmetic, safe in the browser (the page's display code uses it too). */
function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay(); // 0 = Sunday
const startOfWeek = (iso: string) => addDays(iso, -dow(iso));
const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;
function monthEnd(iso: string) {
  const [y, m] = iso.split("-").map(Number);
  return `${iso.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}
function shiftMonth(iso: string, n: number) {
  const [y, m] = iso.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-01`;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "tasks.read");
  const url = new URL(request.url);
  const today = todayInCompanyZone();
  const view: View = (["month", "week", "list"] as const).find((v) => v === url.searchParams.get("view")) ?? "month";
  const anchor = parseDate(url.searchParams.get("date") ?? "") || today;
  let from: string;
  let to: string;
  if (view === "month") {
    from = startOfWeek(monthStart(anchor));
    to = addDays(startOfWeek(monthEnd(anchor)), 6);
  } else if (view === "week") {
    from = startOfWeek(anchor);
    to = addDays(from, 6);
  } else {
    from = addDays(today, -60);
    to = addDays(today, 90);
  }
  const items = await calendarItems(user, from, to);
  return { view, anchor, today, from, to, items, canWrite: can(user, "tasks.write") };
}

const TONE: Record<CalendarSource, "neutral" | "green" | "gold" | "red" | "blue"> = {
  event: "blue",
  task: "neutral",
  document: "gold",
  follow_up: "neutral",
  compliance: "gold",
  asset: "neutral",
  risk: "red",
  incident: "red",
  regulatory: "gold",
  company: "blue",
};

function Item({ i, compact }: { i: CalendarItem; compact?: boolean }) {
  return (
    <Link to={i.href} className={`adm-cal-item adm-cal-item--${i.source}${i.overdue ? " adm-cal-item--overdue" : ""}`} title={`${i.label}: ${i.title}`}>
      {i.time ? <span className="adm-cal-time">{i.time}</span> : null}
      {compact ? null : <Badge tone={TONE[i.source]}>{SOURCE_LABELS[i.source]}</Badge>} {i.title}
      {i.repeats ? " ↻" : ""}
    </Link>
  );
}

export default function Calendar({ loaderData: d }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const href = (patch: Record<string, string>) => `/admin/calendar?${new URLSearchParams({ view: d.view, date: d.anchor, ...patch })}`;
  const byDay = new Map<string, CalendarItem[]>();
  for (const i of d.items) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]);
  const days: string[] = [];
  for (let x = d.from; x <= d.to; x = addDays(x, 1)) days.push(x);
  const title =
    d.view === "month"
      ? new Date(`${d.anchor.slice(0, 7)}-15T12:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
      : d.view === "week"
        ? `Week of ${formatDay(d.from)}`
        : "Overdue and next 90 days";
  const prev = d.view === "month" ? shiftMonth(d.anchor, -1) : addDays(d.anchor, -7);
  const next = d.view === "month" ? shiftMonth(d.anchor, 1) : addDays(d.anchor, 7);
  const overdue = d.items.filter((i) => i.overdue);
  void params;

  return (
    <AdminPage
      title="Calendar"
      description="Your events plus every deadline, review, follow-up and renewal from the other modules you can see."
      actions={d.canWrite ? <Link to="/admin/calendar/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> New event</Link> : null}
    >
      <div className="adm-cal-bar">
        <nav className="adm-cal-views" aria-label="Calendar view">
          {(["month", "week", "list"] as const).map((v) => (
            <Link key={v} to={href({ view: v })} className={`adm-btn adm-btn--sm${d.view === v ? " adm-btn--primary" : " adm-btn--quiet"}`} aria-current={d.view === v ? "page" : undefined}>
              {v === "month" ? "Month" : v === "week" ? "Week" : "List"}
            </Link>
          ))}
        </nav>
        {d.view !== "list" ? (
          <div className="adm-cal-nav">
            <Link to={href({ date: prev })} className="adm-btn adm-btn--sm adm-btn--quiet" aria-label="Previous"><ChevronLeft aria-hidden="true" /></Link>
            <strong>{title}</strong>
            <Link to={href({ date: next })} className="adm-btn adm-btn--sm adm-btn--quiet" aria-label="Next"><ChevronRight aria-hidden="true" /></Link>
            <Link to={href({ date: d.today })} className="adm-btn adm-btn--sm adm-btn--quiet">Today</Link>
          </div>
        ) : (
          <strong>{title}</strong>
        )}
      </div>

      {d.view === "month" ? (
        <div className="adm-cal-month" role="grid" aria-label={title}>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((n) => (
            <div key={n} className="adm-cal-head" role="columnheader">{n}</div>
          ))}
          {days.map((day) => {
            const list = byDay.get(day) ?? [];
            const other = day.slice(0, 7) !== d.anchor.slice(0, 7);
            return (
              <div key={day} role="gridcell" className={`adm-cal-day${other ? " adm-cal-day--other" : ""}${day === d.today ? " adm-cal-day--today" : ""}`}>
                <Link to={href({ view: "week", date: day })} className="adm-cal-num">{Number(day.slice(8))}</Link>
                {list.slice(0, 4).map((i) => <Item key={i.key} i={i} compact />)}
                {list.length > 4 ? <Link to={href({ view: "week", date: day })} className="adm-sub">+{list.length - 4} more</Link> : null}
              </div>
            );
          })}
        </div>
      ) : d.view === "week" ? (
        <div className="adm-cal-week">
          {days.map((day) => (
            <Panel key={day} title={`${new Date(`${day}T12:00:00Z`).toLocaleString("en-US", { weekday: "long", timeZone: "UTC" })} · ${formatDay(day)}${day === d.today ? " (today)" : ""}`}>
              {(byDay.get(day) ?? []).length ? (
                <div className="adm-cal-list">{(byDay.get(day) ?? []).map((i) => <Item key={i.key} i={i} />)}</div>
              ) : (
                <p className="adm-sub">Nothing scheduled.</p>
              )}
            </Panel>
          ))}
        </div>
      ) : (
        <>
          <Panel title={`Overdue (${overdue.length})`}>
            {overdue.length ? <div className="adm-cal-list">{overdue.map((i) => <div key={i.key}><span className="adm-overdue">{formatDay(i.date)}</span> <Item i={i} /></div>)}</div> : <p className="adm-sub">Nothing overdue.</p>}
          </Panel>
          <Panel title="Upcoming">
            {d.items.filter((i) => i.date >= d.today).length ? (
              <div className="adm-cal-list">
                {d.items.filter((i) => i.date >= d.today).map((i) => (
                  <div key={i.key}>
                    <strong>{formatDay(i.date)}</strong> <Item i={i} />
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="Nothing in the next 90 days." />
            )}
          </Panel>
        </>
      )}
    </AdminPage>
  );
}
