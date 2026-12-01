// /admin/contributions: money put into the business personally. The owner
// decides what each one is (capital, loan, reimbursement…); the site never guesses.

import { Link, useSearchParams } from "react-router";
import { Download, Plus } from "lucide-react";

import type { Route } from "./+types/contributions";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom, Pager } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash, Panel } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { CONTRIBUTION_CLASS_LABELS, CONTRIBUTION_CLASSES, money } from "~/lib/admin/finance";
import { listContributions } from "~/lib/admin/finance.server";
import { can } from "~/lib/admin/labels";
import { pageOf } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "finance.read");
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = { q: get("q"), classification: get("classification"), review: get("review"), page: pageOf(url.searchParams.get("page")) };
  return { ...(await listContributions(user, filter)), filter, canWrite: can(user, "finance.write") };
}

export default function Contributions({ loaderData }: Route.ComponentProps) {
  const d = loaderData;
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Contributions"
      description="Money put into the business personally. Choose what each one is; flag anything your accountant should look at."
      actions={
        <>
          <a href="/admin/finance/export/contributions.csv" className="adm-btn adm-btn--quiet" download>
            <Download aria-hidden="true" /> CSV
          </a>
          {d.canWrite ? (
            <Link to="/admin/contributions/new" className="adm-btn adm-btn--primary">
              <Plus aria-hidden="true" /> New contribution
            </Link>
          ) : null}
        </>
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Record deleted.</Flash> : null}
      {d.reviewCount ? <Flash kind="warn">{d.reviewCount} {d.reviewCount === 1 ? "record is" : "records are"} flagged for accountant review.</Flash> : null}
      <Panel title="Totals by classification">
        {d.totalCents ? (
          <ul className="adm-sys-list">
            {CONTRIBUTION_CLASSES.filter((c) => d.byClass[c]).map((c) => (
              <li key={c}>
                {CONTRIBUTION_CLASS_LABELS[c]}: <strong>{money(d.byClass[c])}</strong>
              </li>
            ))}
            <li>
              All records: <strong>{money(d.totalCents)}</strong>
            </li>
          </ul>
        ) : (
          <p className="adm-sub">Nothing recorded yet.</p>
        )}
      </Panel>
      <FilterBar reset="/admin/contributions">
        <FilterSearch value={d.filter.q} />
        <FilterSelect name="classification" label="Classification" value={d.filter.classification} options={optionsFrom(CONTRIBUTION_CLASS_LABELS, "Any")} />
        <FilterSelect name="review" label="Review" value={d.filter.review} options={[{ value: "", label: "Any" }, { value: "yes", label: "Flagged for review" }]} />
      </FilterBar>
      {d.contributions.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Contributor</th>
                <th scope="col" style={{ textAlign: "right" }}>Amount</th>
                <th scope="col">Classification</th>
                <th scope="col">Documents</th>
              </tr>
            </thead>
            <tbody>
              {d.contributions.map((c) => (
                <tr key={c.id}>
                  <td>{formatDay(c.date)}</td>
                  <td style={{ overflowWrap: "anywhere" }}>
                    <Link to={`/admin/contributions/${c.id}`}>{c.contributor}</Link>
                    {c.description ? <span className="adm-sub">{c.description}</span> : null}
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{money(c.amountCents)}</td>
                  <td>
                    <Badge tone={c.classification === "unclassified" ? "gold" : "blue"}>{CONTRIBUTION_CLASS_LABELS[c.classification]}</Badge>
                    {c.needsReview ? <span className="adm-sub">Accountant review</span> : null}
                  </td>
                  <td>{c.documents ? <Badge tone="green">{c.documents}</Badge> : <span className="adm-sub">None</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title={d.filter.q || d.filter.classification || d.filter.review ? "Nothing matches." : "No contributions recorded yet."} />
        </div>
      )}
      <Pager page={d.filter.page} pages={d.pages} params={params} />
    </AdminPage>
  );
}
