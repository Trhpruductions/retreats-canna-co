// /admin/journal: the company's history, newest first.

import { Link, useSearchParams } from "react-router";
import { Lock, Plus } from "lucide-react";

import type { Route } from "./+types/journal";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom, Pager } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash } from "~/components/admin/ui";
import { formatDay, JOURNAL_CATEGORY_LABELS } from "~/lib/admin/company";
import { can } from "~/lib/admin/labels";
import { listJournal } from "~/lib/admin/journal.server";
import { pageOf } from "~/lib/admin/records.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = { q: get("q"), category: get("category"), year: get("year"), tag: get("tag").toLowerCase(), archived: get("view") === "archived", page: pageOf(url.searchParams.get("page")) };
  const result = await listJournal(user, filter);
  return { ...result, filter, canWrite: can(user, "journal.write") };
}

export default function JournalPage({ loaderData }: Route.ComponentProps) {
  const { entries, total, pages, years, filter, canWrite } = loaderData;
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Journal & milestones"
      description="The company's history as it happens: milestones, decisions, meetings, achievements and lessons learned."
      actions={canWrite ? <Link to="/admin/journal/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> New entry</Link> : null}
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Entry deleted.</Flash> : null}
      <FilterBar reset="/admin/journal">
        <FilterSearch value={filter.q} />
        <FilterSelect name="category" label="Category" value={filter.category} options={optionsFrom(JOURNAL_CATEGORY_LABELS, "Every category")} />
        <FilterSelect name="year" label="Year" value={filter.year} options={[{ value: "", label: "All years" }, ...years.map((y) => ({ value: y, label: y }))]} />
        <FilterSelect name="view" label="Show" value={filter.archived ? "archived" : ""} options={[{ value: "", label: "Current" }, { value: "archived", label: "Archived" }]} />
        {filter.tag ? <input type="hidden" name="tag" value={filter.tag} /> : null}
      </FilterBar>
      {filter.tag ? <p className="adm-sub">Tagged “{filter.tag}” · <Link to="/admin/journal">show all</Link></p> : null}
      <p className="adm-sub">{total} {total === 1 ? "entry" : "entries"}</p>

      {entries.length ? (
        <ol className="adm-timeline">
          {entries.map((e) => (
            <li key={e.id} className="adm-timeline__item">
              <time className="adm-timeline__date" dateTime={e.entryDate}>{formatDay(e.entryDate)}</time>
              <div className="adm-panel adm-timeline__card">
                <p className="adm-sub">
                  {JOURNAL_CATEGORY_LABELS[e.category]}
                  {e.visibility === "owners" ? <> · <Lock aria-hidden="true" className="adm-inline-icon" /> Owners only</> : null}
                </p>
                <h2 className="adm-timeline__title"><Link to={`/admin/journal/${e.id}`}>{e.title}</Link></h2>
                {e.body ? <p className="adm-timeline__body">{e.body.length > 280 ? `${e.body.slice(0, 280)}…` : e.body}</p> : null}
                {e.tags.length ? (
                  <p style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem", margin: 0 }}>
                    {e.tags.map((t) => (
                      <Link key={t} to={`/admin/journal?tag=${encodeURIComponent(t)}`}><Badge>{t}</Badge></Link>
                    ))}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="adm-panel">
          <EmptyState title={filter.q || filter.category || filter.year || filter.tag ? "No entries match." : filter.archived ? "Nothing archived." : "The journal is empty. Record the first milestone with “New entry”."} />
        </div>
      )}
      <Pager page={filter.page} pages={pages} params={params} />
    </AdminPage>
  );
}
