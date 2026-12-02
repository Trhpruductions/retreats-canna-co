// /admin/compliance-center: the Compliance Command Center. Licenses and
// permits, inspections, corrective actions, regulatory alerts, upcoming
// deadlines and every product's compliance file, on one page.

import { Link, useSearchParams } from "react-router";
import { Plus } from "lucide-react";

import type { Route } from "./+types/compliance-center";
import { AdminPage, Badge, EmptyState, Flash, Panel } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import {
  ACTION_SOURCE_LABELS,
  ACTION_STATUS_LABELS,
  ALERT_STATUS_LABELS,
  INSPECTION_KIND_LABELS,
  INSPECTION_RESULT_LABELS,
  JURISDICTION_LABELS,
  LICENSE_STATUS_LABELS,
  type LicenseStatus,
} from "~/lib/admin/compliance-center";
import { commandCenter } from "~/lib/admin/compliance-center.server";
import { can } from "~/lib/admin/labels";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  return { c: await commandCenter(user), canWrite: can(user, "operations.write") };
}

const licenseTone = (s: LicenseStatus) => (s === "active" ? "green" : s === "expired" || s === "suspended" || s === "revoked" || s === "denied" ? "red" : s === "not_required" ? "neutral" : "gold");

function Stat({ value, label, tone }: { value: number; label: string; tone?: "red" | "gold" }) {
  return (
    <div className="adm-sys-stat">
      <p className={`adm-count${tone === "red" && value ? " adm-count--red" : tone === "gold" && value ? " adm-count--gold" : ""}`}>{value}</p>
      <p className="adm-sub">{label}</p>
    </div>
  );
}

export default function ComplianceCenter({ loaderData }: Route.ComponentProps) {
  const { c, canWrite } = loaderData;
  const [params] = useSearchParams();
  const showAll = params.get("all") === "1";
  const openActions = showAll ? c.actions : c.actions.filter((a) => a.status === "open" || a.status === "in_progress" || a.status === "completed");
  const openAlerts = showAll ? c.alerts : c.alerts.filter((a) => a.status === "new" || a.status === "reviewing" || a.status === "action_needed");
  const products = showAll ? c.products : c.products.filter((p) => p.approved > 0 || p.licenses > 0 || p.alerts > 0);

  return (
    <AdminPage
      title="Compliance Command Center"
      description="Licenses and permits, inspections, corrective actions, regulatory changes and every product's compliance file. Internal records: nothing here is a regulator's approval."
      actions={
        <>
          <Link to={showAll ? "/admin/compliance-center" : "/admin/compliance-center?all=1"} className="adm-btn adm-btn--quiet">{showAll ? "Open items only" : "Show everything"}</Link>
          {canWrite ? <Link to="/admin/licenses/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> License or permit</Link> : null}
        </>
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Deleted.</Flash> : null}
      <div className="adm-sys-stats">
        <Stat value={c.counts.licensesActive} label="licenses active" />
        <Stat value={c.counts.licensesAttention} label="licenses to renew or fix" tone="red" />
        <Stat value={c.counts.inspectionsUpcoming} label="inspections coming up" tone="gold" />
        <Stat value={c.counts.actionsOpen} label={`corrective actions open (${c.counts.actionsOverdue} overdue)`} tone={c.counts.actionsOverdue ? "red" : "gold"} />
        <Stat value={c.counts.alertsOpen} label="regulatory changes to review" tone="gold" />
        <Stat value={c.counts.productsCleared} label={`of ${c.products.length} products cleared (${c.counts.productsInReview} in review)`} />
        <Stat value={c.counts.trackerOpen} label={`requirements open in the tracker (${c.counts.trackerOverdue} overdue)`} tone={c.counts.trackerOverdue ? "red" : undefined} />
      </div>

      <Panel title="Deadlines: overdue and the next 90 days">
        {c.deadlines.length ? (
          <table className="adm-table">
            <thead><tr><th>Date</th><th>What</th><th>Item</th></tr></thead>
            <tbody>
              {c.deadlines.map((d) => (
                <tr key={`${d.href}-${d.kind}-${d.date}`}>
                  <td>{formatDay(d.date)} {d.overdue ? <Badge tone="red">Overdue</Badge> : null}</td>
                  <td>{d.kind}</td>
                  <td><Link to={d.href}>{d.title}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState title="No license, inspection, corrective-action or regulatory deadlines in the next 90 days." />
        )}
        <p className="adm-sub" style={{ marginTop: "0.5rem" }}>Compliance tracker deadlines are on <Link to="/admin/compliance">Compliance</Link> and the <Link to="/admin/calendar">Calendar</Link>, which shows all of these together.</p>
      </Panel>

      <Panel title="Licenses and permits" aside={canWrite ? <Link to="/admin/licenses/new" className="adm-btn adm-btn--sm">Add</Link> : null}>
        {c.licenses.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>License or permit</th><th>Jurisdiction</th><th>Status</th><th>Number</th><th>Expires</th></tr></thead>
              <tbody>
                {c.licenses.map((l) => (
                  <tr key={l.id}>
                    <td><Link to={`/admin/licenses/${l.id}`}>{l.code} {l.name}</Link>{l.agency ? <span className="adm-sub">{l.agency}</span> : null}</td>
                    <td>{JURISDICTION_LABELS[l.jurisdiction]}</td>
                    <td><Badge tone={licenseTone(l.effectiveStatus)}>{LICENSE_STATUS_LABELS[l.effectiveStatus]}</Badge>{l.renewalDue ? <span className="adm-sub">Renewal due</span> : null}</td>
                    <td>{l.licenseNumber || "—"}</td>
                    <td>{l.expiresOn ? formatDay(l.expiresOn) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No licenses or permits recorded yet.">Add each license or permit the company holds, has applied for, or is researching, with its source.</EmptyState>
        )}
      </Panel>

      <div className="adm-grid adm-grid--2">
        <Panel title="Inspections and audits" aside={canWrite ? <Link to="/admin/inspections/new" className="adm-btn adm-btn--sm">Add</Link> : null}>
          {c.inspections.length ? (
            <table className="adm-table">
              <thead><tr><th>Inspection</th><th>Date</th><th>Result</th></tr></thead>
              <tbody>
                {(showAll ? c.inspections : c.inspections.slice(0, 10)).map((i) => (
                  <tr key={i.id}>
                    <td><Link to={`/admin/inspections/${i.id}`}>{i.code} {i.agency}</Link><span className="adm-sub">{INSPECTION_KIND_LABELS[i.kind]}</span></td>
                    <td>{formatDay(i.completedOn ?? i.scheduledOn ?? "")}</td>
                    <td><Badge tone={i.result === "passed" ? "green" : i.result === "failed" ? "red" : i.result === "cancelled" ? "neutral" : "gold"}>{INSPECTION_RESULT_LABELS[i.result]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState title="No inspections or audits recorded yet." />
          )}
        </Panel>

        <Panel title="Corrective actions" aside={canWrite ? <Link to="/admin/corrective-actions/new" className="adm-btn adm-btn--sm">Add</Link> : null}>
          {openActions.length ? (
            <table className="adm-table">
              <thead><tr><th>Action</th><th>Due</th><th>Status</th></tr></thead>
              <tbody>
                {openActions.map((a) => (
                  <tr key={a.id}>
                    <td><Link to={`/admin/corrective-actions/${a.id}`}>{a.code} {a.title}</Link><span className="adm-sub">{ACTION_SOURCE_LABELS[a.sourceType]}{a.ownerName ? ` · ${a.ownerName}` : ""}</span></td>
                    <td>{a.dueOn ? formatDay(a.dueOn) : "—"} {a.overdue ? <Badge tone="red">Overdue</Badge> : null}</td>
                    <td><Badge tone={a.status === "verified" ? "green" : a.status === "cancelled" ? "neutral" : "gold"}>{ACTION_STATUS_LABELS[a.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState title={showAll ? "No corrective actions yet." : "No open corrective actions."} />
          )}
        </Panel>
      </div>

      <Panel title="Regulatory changes" aside={canWrite ? <Link to="/admin/alerts/new" className="adm-btn adm-btn--sm">Log a change</Link> : null}>
        {openAlerts.length ? (
          <table className="adm-table">
            <thead><tr><th>Change</th><th>Jurisdiction</th><th>Takes effect</th><th>Products</th><th>Status</th></tr></thead>
            <tbody>
              {openAlerts.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/admin/alerts/${a.id}`}>{a.code} {a.title}</Link></td>
                  <td>{JURISDICTION_LABELS[a.jurisdiction]}</td>
                  <td>{a.effectiveOn ? formatDay(a.effectiveOn) : "—"}</td>
                  <td>{a.productIds.length || "—"}</td>
                  <td><Badge tone={a.status === "action_needed" ? "red" : a.status === "actioned" || a.status === "no_impact" ? "green" : "gold"}>{ALERT_STATUS_LABELS[a.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState title={showAll ? "No regulatory changes logged yet." : "No regulatory changes waiting for review."}>Log a change to a law, rule or agency guidance with its official source, and mark the products it affects.</EmptyState>
        )}
      </Panel>

      <Panel title="Product compliance files">
        {products.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Product</th><th>Review areas approved</th><th>Licenses linked</th><th>Open regulatory changes</th></tr></thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td><Link to={`/admin/products/${p.id}/compliance`}>{p.name}</Link></td>
                    <td><Badge tone={p.cleared ? "green" : p.approved ? "gold" : "neutral"}>{p.approved}/6{p.cleared ? " cleared" : ""}</Badge></td>
                    <td>{p.licenses || "—"}</td>
                    <td>{p.alerts ? <Badge tone="red">{p.alerts}</Badge> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No product has started its compliance review yet.">
            All {c.products.length} products are at 0 of 6. <Link to="/admin/compliance-center?all=1">Show every product</Link>.
          </EmptyState>
        )}
      </Panel>
    </AdminPage>
  );
}
