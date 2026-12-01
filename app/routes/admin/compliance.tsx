// /admin/compliance: the compliance & business-readiness tracker. It records
// obligations and who verified them; it is not legal or regulatory advice.

import { Link, useSearchParams } from "react-router";
import { Download, Plus } from "lucide-react";

import type { Route } from "./+types/compliance";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom, Pager } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash, Panel } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { can } from "~/lib/admin/labels";
import { COMPLIANCE_CATEGORY_LABELS, COMPLIANCE_STATUS_LABELS, COMPLIANCE_STATUSES, type ComplianceStatus, type EvidenceType } from "~/lib/admin/operations";
import { listCompliance } from "~/lib/admin/operations.server";
import { pageOf } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = { q: get("q"), category: get("category"), status: get("status"), attention: get("attention"), page: pageOf(url.searchParams.get("page")) };
  return { ...(await listCompliance(user, filter)), filter, canWrite: can(user, "operations.write") };
}

const statusTone = (s: ComplianceStatus) =>
  s === "verified" || s === "complete" ? "green" : s === "blocked" ? "red" : s === "not_applicable" ? "neutral" : s === "not_started" ? "neutral" : "gold";
const evidenceBadge = (e: EvidenceType) => (e === "professional" ? <Badge tone="green">Professional</Badge> : e === "personal_research" ? <Badge tone="gold">Personal research</Badge> : null);

export default function Compliance({ loaderData: d }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const done = d.byStatus.verified + d.byStatus.complete + d.byStatus.not_applicable;
  const total = Object.values(d.byStatus).reduce((a, b) => a + b, 0);
  return (
    <AdminPage
      title="Compliance & readiness"
      description="Obligations to research, document and have verified. This tracks the work; it does not replace an attorney, CPA or the regulator."
      actions={
        <>
          <a href="/admin/operations/export/compliance.csv" className="adm-btn adm-btn--quiet" download><Download aria-hidden="true" /> CSV</a>
          {d.canWrite ? <Link to="/admin/compliance/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> New requirement</Link> : null}
        </>
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Requirement deleted.</Flash> : null}
      <Panel title={`Readiness: ${done} of ${total} done`}>
        <ul className="adm-sys-list">
          {COMPLIANCE_STATUSES.filter((s) => d.byStatus[s]).map((s) => (
            <li key={s}><Link to={`/admin/compliance?status=${s}`}>{COMPLIANCE_STATUS_LABELS[s]}</Link>: {d.byStatus[s]}</li>
          ))}
          {!total ? <li>No requirements recorded yet.</li> : null}
        </ul>
      </Panel>
      <FilterBar reset="/admin/compliance">
        <FilterSearch value={d.filter.q} />
        <FilterSelect name="category" label="Category" value={d.filter.category} options={optionsFrom(COMPLIANCE_CATEGORY_LABELS, "Every category")} />
        <FilterSelect name="status" label="Status" value={d.filter.status} options={optionsFrom(COMPLIANCE_STATUS_LABELS, "Any status")} />
        <FilterSelect name="attention" label="Needs attention" value={d.filter.attention} options={[{ value: "", label: "Any" }, { value: "overdue", label: "Past deadline" }, { value: "review", label: "Review due" }]} />
      </FilterBar>
      {d.items.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Requirement</th>
                <th scope="col">Status</th>
                <th scope="col">Evidence</th>
                <th scope="col">Deadline</th>
                <th scope="col">Responsible</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((c) => (
                <tr key={c.id}>
                  <td style={{ overflowWrap: "anywhere" }}>
                    <Link to={`/admin/compliance/${c.id}`}>{c.requirement}</Link>
                    <span className="adm-sub">{COMPLIANCE_CATEGORY_LABELS[c.category]}</span>
                  </td>
                  <td><Badge tone={statusTone(c.status)}>{COMPLIANCE_STATUS_LABELS[c.status]}</Badge>{c.reviewDue ? <span className="adm-sub adm-overdue">Review due</span> : null}</td>
                  <td>{evidenceBadge(c.evidenceType) ?? <span className="adm-sub">None</span>}{c.evidenceFiles ? <span className="adm-sub">{c.evidenceFiles} file{c.evidenceFiles === 1 ? "" : "s"}</span> : null}</td>
                  <td>{c.deadline ? <span className={c.overdue ? "adm-overdue" : undefined}>{formatDay(c.deadline)}</span> : <span className="adm-sub">—</span>}</td>
                  <td>{c.responsibleName ?? <span className="adm-sub">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel"><EmptyState title={d.filter.q || d.filter.category || d.filter.status || d.filter.attention ? "Nothing matches." : "No requirements yet. Add each obligation you need to research or have verified."} /></div>
      )}
      <Pager page={d.filter.page} pages={d.pages} params={params} />
    </AdminPage>
  );
}
