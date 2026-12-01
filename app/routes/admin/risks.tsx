// /admin/risks: the private risk register, highest score first, with the
// incident log below. Owners and admins only.

import { Link, useSearchParams } from "react-router";
import { Download, Plus } from "lucide-react";

import type { Route } from "./+types/risks";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash, Panel } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { can } from "~/lib/admin/labels";
import { INCIDENT_STATUS_LABELS, LIKELIHOOD_LABELS, RISK_CATEGORY_LABELS, RISK_STATUS_LABELS, SEVERITY_LABELS, type Severity } from "~/lib/admin/operations";
import { listIncidents, listRisks } from "~/lib/admin/operations.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = { q: get("q"), category: get("category"), status: get("status") };
  const [risks, incidents] = await Promise.all([listRisks(user, filter), listIncidents(user, { status: "" })]);
  return { risks, incidents: incidents.slice(0, 25), filter, canWrite: can(user, "operations.write") };
}

const sevTone = (s: Severity) => (s === "critical" || s === "high" ? "red" : s === "medium" ? "gold" : "neutral");

export default function Risks({ loaderData: d }: Route.ComponentProps) {
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Risks & incidents"
      description="Private. What could go wrong, how likely and how serious, what is being done about it, and what has happened."
      actions={
        <>
          <a href="/admin/operations/export/risks.csv" className="adm-btn adm-btn--quiet" download><Download aria-hidden="true" /> Risks CSV</a>
          <a href="/admin/operations/export/incidents.csv" className="adm-btn adm-btn--quiet" download><Download aria-hidden="true" /> Incidents CSV</a>
          {d.canWrite ? (
            <>
              <Link to="/admin/incidents/new" className="adm-btn">Record incident</Link>
              <Link to="/admin/risks/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> New risk</Link>
            </>
          ) : null}
        </>
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Deleted.</Flash> : null}
      <FilterBar reset="/admin/risks">
        <FilterSearch value={d.filter.q} />
        <FilterSelect name="category" label="Category" value={d.filter.category} options={optionsFrom(RISK_CATEGORY_LABELS, "Every category")} />
        <FilterSelect name="status" label="Status" value={d.filter.status} options={optionsFrom(RISK_STATUS_LABELS, "Not closed")} />
      </FilterBar>
      {d.risks.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Risk</th>
                <th scope="col">Severity × likelihood</th>
                <th scope="col">Status</th>
                <th scope="col">Owner</th>
                <th scope="col">Review</th>
              </tr>
            </thead>
            <tbody>
              {d.risks.map((r) => (
                <tr key={r.id}>
                  <td style={{ overflowWrap: "anywhere" }}>
                    <Link to={`/admin/risks/${r.id}`}>{r.code} {r.title}</Link>
                    <span className="adm-sub">{RISK_CATEGORY_LABELS[r.category]}{r.incidents ? ` · ${r.incidents} incident${r.incidents === 1 ? "" : "s"}` : ""}</span>
                  </td>
                  <td><Badge tone={sevTone(r.severity)}>{SEVERITY_LABELS[r.severity]}</Badge> × {LIKELIHOOD_LABELS[r.likelihood]} <span className="adm-sub">score {r.score}/20</span></td>
                  <td>{RISK_STATUS_LABELS[r.status]}</td>
                  <td>{r.ownerName ?? <span className="adm-sub">—</span>}</td>
                  <td>{r.reviewDate ? <span className={r.reviewDue ? "adm-overdue" : undefined}>{formatDay(r.reviewDate)}</span> : <span className="adm-sub">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel"><EmptyState title={d.filter.q || d.filter.category || d.filter.status ? "No risks match." : "No risks recorded yet."} /></div>
      )}

      <Panel title="Incidents" aside={d.canWrite ? <Link to="/admin/incidents/new">Record incident</Link> : null}>
        {d.incidents.length ? (
          <ul className="adm-sys-list">
            {d.incidents.map((i) => (
              <li key={i.id}>
                <Link to={`/admin/incidents/${i.id}`}>{i.code} {i.title}</Link> · {formatDay(i.occurredOn)} · <Badge tone={sevTone(i.severity)}>{SEVERITY_LABELS[i.severity]}</Badge>{" "}
                {INCIDENT_STATUS_LABELS[i.status]}
                {i.followUpDue ? <span className="adm-overdue"> · follow-up due</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="adm-sub">No incidents recorded.</p>
        )}
      </Panel>
    </AdminPage>
  );
}
