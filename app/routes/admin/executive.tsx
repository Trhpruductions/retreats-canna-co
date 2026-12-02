// /admin/executive: the Executive Command Center. The state of the whole
// company on one page, from the real records. Each section shows only for
// people whose role may see it.

import { Link } from "react-router";

import type { Route } from "./+types/executive";
import { AdminPage, Badge, EmptyState, Flash, Panel } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { money } from "~/lib/admin/finance";
import { SOURCE_LABELS } from "~/lib/admin/operations";
import { percentLabel } from "~/lib/admin/registers";
import { executiveView } from "~/lib/admin/executive.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "content.read");
  return { x: await executiveView(user) };
}

function Stat({ value, label, href, tone }: { value: string | number; label: string; href?: string; tone?: "red" | "gold" | "green" }) {
  const body = (
    <div className="adm-sys-stat">
      <p className={`adm-count${tone ? ` adm-count--${tone}` : ""}`}>{value}</p>
      <p className="adm-sub">{label}</p>
    </div>
  );
  return href ? <Link to={href} className="adm-card-link">{body}</Link> : body;
}

const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

export default function Executive({ loaderData: { x } }: Route.ComponentProps) {
  return (
    <AdminPage
      title="Executive Command Center"
      description={`${x.company.legalName || "Retreats Canna Co."} · ${x.company.status} · ${formatDay(x.today)}. Every number comes from the company's own records.`}
    >
      <Flash kind="info">
        Internal overview. Product approvals and legal research here are the company's own records: not a regulator's approval and not legal advice. The company is not
        authorized to sell until real licenses and approvals are recorded.
      </Flash>

      {x.deadlines ? (
        <Panel title="Needs attention now">
          <div className="adm-sys-stats">
            <Stat value={x.deadlines.overdue.length} label="overdue items" tone={x.deadlines.overdue.length ? "red" : undefined} href="/admin/calendar?view=list" />
            {x.work ? <Stat value={x.work.tasksOverdue} label={`overdue tasks (${x.work.tasksOpen} open)`} tone={x.work.tasksOverdue ? "red" : undefined} href="/admin/tasks" /> : null}
            {x.compliance ? <Stat value={x.compliance.actionsOverdue} label="corrective actions overdue" tone={x.compliance.actionsOverdue ? "red" : undefined} href="/admin/compliance-center" /> : null}
            {x.compliance ? <Stat value={x.compliance.alertsOpen} label="regulatory changes to review" tone={x.compliance.alertsOpen ? "gold" : undefined} href="/admin/compliance-center" /> : null}
            {x.risksHigh !== null ? <Stat value={x.risksHigh} label="high or critical risks open" tone={x.risksHigh ? "red" : undefined} href="/admin/risks" /> : null}
            {x.inquiriesNew !== null ? <Stat value={x.inquiriesNew} label="new inquiries" tone={x.inquiriesNew ? "gold" : undefined} href="/admin/inbox" /> : null}
          </div>
          {x.deadlines.overdue.length ? (
            <ul className="adm-sys-list">
              {x.deadlines.overdue.slice(0, 12).map((i) => (
                <li key={i.key}><Badge tone="red">{formatDay(i.date)}</Badge> <Link to={i.href}>{i.title}</Link> <span className="adm-sub">{i.label}</span></li>
              ))}
            </ul>
          ) : (
            <p className="adm-sub">Nothing overdue.</p>
          )}
        </Panel>
      ) : null}

      {x.cash ? (
        <Panel title="Money" aside={<Link to="/admin/finance" className="adm-btn adm-btn--sm">Finance</Link>}>
          <div className="adm-sys-stats">
            <Stat value={money(x.cash.contributedCents)} label="put in by founders and others (all recorded contributions)" />
            <Stat value={money(x.cash.paidCents)} label="paid out (paid expenses)" />
            <Stat value={money(x.cash.positionCents)} label="difference: put in minus paid out (not a bank balance)" tone={x.cash.positionCents < 0 ? "red" : undefined} />
            <Stat value={money(x.cash.pendingCents)} label="expenses recorded, not yet paid" tone={x.cash.pendingCents ? "gold" : undefined} />
            <Stat value={money(x.cash.last90OutCents)} label="paid out in the last 90 days" />
          </div>
          {x.cash.months.length ? (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <caption className="visually-hidden">Cash flow by month</caption>
                <thead><tr><th scope="col">Month</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Net</th><th scope="col">Running total</th></tr></thead>
                <tbody>
                  {x.cash.months.map((m) => (
                    <tr key={m.month}>
                      <td>{monthName(m.month)}</td>
                      <td>{money(m.inCents)}</td>
                      <td>{money(m.outCents)}</td>
                      <td>{m.netCents < 0 ? `−${money(-m.netCents)}` : money(m.netCents)}</td>
                      <td>{m.runningCents < 0 ? `−${money(-m.runningCents)}` : money(m.runningCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No money recorded yet.">Record expenses and contributions in Finance and the cash flow appears here.</EmptyState>
          )}
        </Panel>
      ) : null}

      {x.compliance ? (
        <Panel title="Compliance and legal" aside={<Link to="/admin/compliance-center" className="adm-btn adm-btn--sm">Command Center</Link>}>
          <div className="adm-sys-stats">
            <Stat value={`${x.compliance.productsCleared} of ${x.compliance.productsTotal}`} label="products with all six compliance reviews approved" href="/admin/compliance-center?all=1" />
            <Stat value={x.compliance.licensesActive} label={`licenses active (${x.compliance.licensesAttention} need attention)`} tone={x.compliance.licensesAttention ? "red" : undefined} href="/admin/compliance-center" />
            <Stat value={`${x.compliance.legalReviewed} of ${x.compliance.legalTotal}`} label="legal sources reviewed by an attorney" tone={x.compliance.legalReviewed < x.compliance.legalTotal ? "gold" : undefined} href="/admin/legal" />
            <Stat value={x.compliance.legalReverify} label="legal sources to check again" tone={x.compliance.legalReverify ? "gold" : undefined} href="/admin/legal?flag=reverify" />
          </div>
        </Panel>
      ) : null}

      <Panel title="Company" aside={<Link to="/admin/company" className="adm-btn adm-btn--sm">Company records</Link>}>
        <div className="adm-sys-stats">
          <Stat value={x.company.status} label={x.company.legalName ? x.company.legalName : "legal name not recorded yet"} href="/admin/company" />
          {x.company.ownershipBp !== null ? <Stat value={percentLabel(x.company.ownershipBp)} label="of ownership recorded" tone={x.company.ownershipBp !== 10000 ? "gold" : undefined} href="/admin/company/ownership" /> : null}
          {x.records ? <Stat value={x.records.contractsActive} label="contracts signed or active" href="/admin/company/contracts" /> : null}
          {x.records ? <Stat value={x.records.insuranceActive} label="insurance policies active" tone={x.records.insuranceActive ? undefined : "gold"} href="/admin/company/insurance" /> : null}
          {x.records ? <Stat value={x.records.taxUpcoming} label="tax filings coming up" href="/admin/company/tax" /> : null}
        </div>
      </Panel>

      {x.deadlines ? (
        <Panel title="Next 30 days" aside={<Link to="/admin/calendar" className="adm-btn adm-btn--sm">Calendar</Link>}>
          {x.deadlines.next30.length ? (
            <table className="adm-table">
              <thead><tr><th scope="col">Date</th><th scope="col">What</th><th scope="col">Area</th></tr></thead>
              <tbody>
                {x.deadlines.next30.slice(0, 40).map((i) => (
                  <tr key={i.key}>
                    <td>{formatDay(i.date)}</td>
                    <td><Link to={i.href}>{i.title}</Link> <span className="adm-sub">{i.label}</span></td>
                    <td>{SOURCE_LABELS[i.source]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState title="No deadlines in the next 30 days." />
          )}
        </Panel>
      ) : null}
    </AdminPage>
  );
}
