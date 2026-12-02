// /admin/legal: the Legal Research Center. The library of legal authorities
// (each from its official source, with its attorney-review status) and the
// research history. Research, never legal advice.

import { Link, useSearchParams } from "react-router";
import { Plus } from "lucide-react";

import type { Route } from "./+types/legal";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash, Panel } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { JURISDICTION_LABELS } from "~/lib/admin/compliance-center";
import { ATTORNEY_STATUS_LABELS, AUTHORITY_STATUS_LABELS, QUESTION_STATUS_LABELS, TOPIC_LABELS, type AttorneyStatus } from "~/lib/admin/legal";
import { legalOverview, listAuthorities, listQuestions } from "~/lib/admin/legal.server";
import { can } from "~/lib/admin/labels";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = { q: get("q"), jurisdiction: get("jurisdiction"), topic: get("topic"), status: get("status"), flag: get("flag") };
  const [authorities, questions, overview] = await Promise.all([listAuthorities(user, filter), listQuestions(user), legalOverview(user)]);
  return { authorities, questions, overview, filter, canWrite: can(user, "operations.write") };
}

const attorneyTone = (s: AttorneyStatus) => (s === "reviewed" ? "green" : s === "needs_update" ? "red" : s === "in_review" ? "blue" : "gold");

export default function Legal({ loaderData: d }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const o = d.overview;
  return (
    <AdminPage
      title="Legal Research Center"
      description="Federal and Texas law that affects the company, each entry from its official source, with when it was last checked and whether an attorney has reviewed it."
      actions={
        d.canWrite ? (
          <>
            <Link to="/admin/legal/research/new" className="adm-btn">Ask a research question</Link>
            <Link to="/admin/legal/authorities/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> Add an authority</Link>
          </>
        ) : null
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Deleted.</Flash> : null}
      <Flash kind="warn">
        Research, not legal advice. Nobody here is a licensed attorney, and nothing here says the company may operate or sell. Entries marked “Not reviewed by an attorney” have not
        been checked by one.
      </Flash>
      <div className="adm-sys-stats">
        <div className="adm-sys-stat"><p className="adm-count">{o.total}</p><p className="adm-sub">authorities ({o.federal} federal, {o.texas} Texas)</p></div>
        <div className="adm-sys-stat"><p className={`adm-count${o.reviewed < o.total ? " adm-count--gold" : ""}`}>{o.reviewed}</p><p className="adm-sub">reviewed by an attorney</p></div>
        <div className="adm-sys-stat"><p className={`adm-count${o.reverifyDue ? " adm-count--red" : ""}`}>{o.reverifyDue}</p><p className="adm-sub">to check against the source again ({o.sourceChanged} source pages changed)</p></div>
        <div className="adm-sys-stat"><p className="adm-count">{o.pending}</p><p className="adm-sub">enacted or proposed, not yet in effect</p></div>
        <div className="adm-sys-stat"><p className="adm-count">{o.questionsOpen}</p><p className="adm-sub">research questions open</p></div>
      </div>

      <Panel title="Library">
        <FilterBar reset="/admin/legal">
          <FilterSearch value={d.filter.q} />
          <FilterSelect name="jurisdiction" label="Jurisdiction" value={d.filter.jurisdiction} options={optionsFrom(JURISDICTION_LABELS, "Every jurisdiction")} />
          <FilterSelect name="topic" label="Topic" value={d.filter.topic} options={optionsFrom(TOPIC_LABELS, "Every topic")} />
          <FilterSelect name="status" label="Status" value={d.filter.status} options={optionsFrom(AUTHORITY_STATUS_LABELS, "Any status")} />
          <FilterSelect name="flag" label="Needs attention" value={d.filter.flag} options={[{ value: "", label: "Everything" }, { value: "reverify", label: "Check against the source again" }, { value: "unreviewed", label: "Not attorney-reviewed" }]} />
        </FilterBar>
        {d.authorities.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th scope="col">Authority</th><th scope="col">Jurisdiction</th><th scope="col">Status</th><th scope="col">Last checked</th><th scope="col">Attorney</th></tr>
              </thead>
              <tbody>
                {d.authorities.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link to={`/admin/legal/authorities/${a.id}`}>{a.citation}</Link>
                      <span className="adm-sub">{a.code} · {a.title}</span>
                    </td>
                    <td>{JURISDICTION_LABELS[a.jurisdiction]}</td>
                    <td>
                      <Badge tone={a.status === "current" ? "green" : a.status === "pending" || a.status === "proposed" ? "gold" : "neutral"}>{AUTHORITY_STATUS_LABELS[a.status]}</Badge>
                      {a.effectiveOn ? <span className="adm-sub">Effective {formatDay(a.effectiveOn)}</span> : null}
                    </td>
                    <td>
                      {a.lastVerifiedOn ? formatDay(a.lastVerifiedOn) : "Never"}
                      {a.sourceChangedAt ? <span className="adm-sub"><Badge tone="red">Source changed</Badge></span> : a.reverifyDue ? <span className="adm-sub"><Badge tone="gold">Check again</Badge></span> : null}
                    </td>
                    <td><Badge tone={attorneyTone(a.attorneyStatus)}>{ATTORNEY_STATUS_LABELS[a.attorneyStatus]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No authorities match.">Add statutes, rules and agency guidance from their official sources.</EmptyState>
        )}
      </Panel>

      <Panel title="Research history" aside={d.canWrite ? <Link to="/admin/legal/research/new" className="adm-btn adm-btn--sm">Ask</Link> : null}>
        {d.questions.length ? (
          <table className="adm-table">
            <thead><tr><th>Question</th><th>Status</th><th>Cites</th><th>Updated</th></tr></thead>
            <tbody>
              {d.questions.map((q) => (
                <tr key={q.id}>
                  <td><Link to={`/admin/legal/research/${q.id}`}>{q.code} {q.question.length > 120 ? `${q.question.slice(0, 120)}…` : q.question}</Link></td>
                  <td><Badge tone={q.status === "answered" ? "green" : q.status === "needs_attorney" ? "red" : q.status === "closed" ? "neutral" : "gold"}>{QUESTION_STATUS_LABELS[q.status]}</Badge></td>
                  <td>{q.authorityIds.length}{q.unreviewedCitations ? <span className="adm-sub">{q.unreviewedCitations} not attorney-reviewed</span> : null}</td>
                  <td>{formatDay(q.updatedAt.slice(0, 10))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState title="No research questions yet.">Write down each legal question as it comes up, and answer it from the library.</EmptyState>
        )}
      </Panel>
    </AdminPage>
  );
}
