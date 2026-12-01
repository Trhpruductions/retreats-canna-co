// /admin/finance: the finance overview and reports. Monthly and yearly
// spending, category and vendor breakdowns, the budget position, contributions,
// missing receipts and money still owed back. All calculated from the records.

import { Form, Link } from "react-router";
import { Download } from "lucide-react";

import type { Route } from "./+types/finance";
import { AdminPage, Badge, Flash, Panel } from "~/components/admin/ui";
import { money } from "~/lib/admin/finance";
import { financeReport } from "~/lib/admin/finance.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "finance.read");
  return financeReport(user, new URL(request.url).searchParams.get("year") ?? "");
}

const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleString("en-US", { month: "short", timeZone: "UTC" });

function Bar({ cents, max }: { cents: number; max: number }) {
  const pct = max ? Math.round((cents / max) * 100) : 0;
  return (
    <span className="adm-fin-bar" aria-hidden="true">
      <span style={{ width: `${pct}%` }} />
    </span>
  );
}

export default function Finance({ loaderData: r }: Route.ComponentProps) {
  const monthMax = Math.max(0, ...r.months.map((m) => m.cents));
  const catMax = Math.max(0, ...r.byCategory.map((c) => c.cents));
  const yearSum = r.months.reduce((a, m) => a + m.cents, 0);
  const nothing = !r.spentAllTimeCents && !r.pendingCents && !r.contributions.totalCents;
  return (
    <AdminPage
      title="Finance"
      description="Every number here is calculated from recorded expenses, budget lines and contributions."
      actions={
        <>
          <Link to="/admin/expenses/new" className="adm-btn adm-btn--primary">Record an expense</Link>
        </>
      }
    >
      {nothing ? <Flash kind="info">No expenses or contributions are recorded yet, so totals are zero. The startup budget holds the owner's estimates.</Flash> : null}
      {r.missingReceipts ? (
        <Flash kind="warn">
          {r.missingReceipts} {r.missingReceipts === 1 ? "expense has" : "expenses have"} no receipt. <Link to="/admin/expenses?receipt=missing">Show them</Link>
        </Flash>
      ) : null}

      <div className="adm-sys-stats">
        <div className="adm-sys-stat"><p className="adm-count">{money(r.spentAllTimeCents)}</p><p className="adm-sub">paid, all time</p></div>
        <div className="adm-sys-stat"><p className="adm-count adm-count--gold">{money(r.pendingCents)}</p><p className="adm-sub">recorded, still owed</p></div>
        <div className="adm-sys-stat"><p className="adm-count">{money(r.contributions.totalCents)}</p><p className="adm-sub">put in personally</p></div>
        <div className="adm-sys-stat"><p className="adm-count">{money(r.budget.plannedCents)}</p><p className="adm-sub">startup budget planned</p></div>
        <div className="adm-sys-stat"><p className="adm-count adm-count--gold">{money(r.budget.unverifiedCents)}</p><p className="adm-sub">of it not verified</p></div>
        <div className="adm-sys-stat"><p className="adm-count">{money(r.reimbursableOpenCents)}</p><p className="adm-sub">to reimburse ({r.reimbursableOpenCount})</p></div>
      </div>

      <div className="adm-grid adm-grid--2">
        <Panel
          title={`Spending by month, ${r.year}`}
          aside={
            <Form method="get" className="adm-inline-form">
              <label className="visually-hidden" htmlFor="fin-year">Year</label>
              <select id="fin-year" name="year" className="adm-input" defaultValue={r.year} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
                {r.years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <noscript><button type="submit" className="adm-btn adm-btn--sm">Show</button></noscript>
            </Form>
          }
        >
          <table className="adm-table adm-fin-table">
            <tbody>
              {r.months.map((m) => (
                <tr key={m.month}>
                  <th scope="row">{monthName(m.month)}</th>
                  <td><Bar cents={m.cents} max={monthMax} /></td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{money(m.cents)}</td>
                </tr>
              ))}
              <tr>
                <th scope="row">Total</th>
                <td />
                <td style={{ textAlign: "right" }}><strong>{money(yearSum)}</strong></td>
              </tr>
            </tbody>
          </table>
        </Panel>
        <Panel title="By year">
          {r.yearTotals.length ? (
            <ul className="adm-sys-list">
              {r.yearTotals.map((y) => <li key={y.year}>{y.year}: <strong>{money(y.cents)}</strong> ({y.count} {y.count === 1 ? "expense" : "expenses"})</li>)}
            </ul>
          ) : <p className="adm-sub">No spending recorded yet.</p>}
          <h3 className="adm-method__title" style={{ marginTop: "1rem" }}>Startup budget</h3>
          <ul className="adm-sys-list">
            <li>Planned: {money(r.budget.plannedCents)} ({money(r.budget.unverifiedCents)} not verified)</li>
            <li>Recorded actual: {money(r.budget.actualCents)} · paid {money(r.budget.paidCents)}</li>
            <li>Owed / committed: {money(r.budget.outstandingCents)}</li>
            <li className={r.budget.remainingCents < 0 ? "adm-overdue" : undefined}>Remaining: {money(r.budget.remainingCents)}</li>
            <li><Link to="/admin/budget">Open the budget</Link></li>
          </ul>
        </Panel>
      </div>

      <div className="adm-grid adm-grid--2">
        <Panel title="By category (all time)">
          {r.byCategory.length ? (
            <table className="adm-table adm-fin-table">
              <tbody>
                {r.byCategory.map((c) => (
                  <tr key={c.category}>
                    <th scope="row"><Link to={`/admin/expenses?category=${c.category}`}>{c.label}</Link></th>
                    <td><Bar cents={c.cents} max={catMax} /></td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{money(c.cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="adm-sub">No spending recorded yet.</p>}
        </Panel>
        <Panel title="By vendor (all time)">
          {r.byVendor.length ? (
            <ul className="adm-sys-list">
              {r.byVendor.map((v) => <li key={v.vendor}>{v.vendor}: <strong>{money(v.cents)}</strong> ({v.count})</li>)}
            </ul>
          ) : <p className="adm-sub">No spending recorded yet.</p>}
        </Panel>
      </div>

      <div className="adm-grid adm-grid--2">
        <Panel title="Contributions">
          {r.contributions.byClass.length ? (
            <ul className="adm-sys-list">
              {r.contributions.byClass.map((c) => <li key={c.classification}>{c.label}: <strong>{money(c.cents)}</strong></li>)}
            </ul>
          ) : <p className="adm-sub">Nothing recorded yet.</p>}
          {r.contributions.reviewCount ? <p><Badge tone="gold">{r.contributions.reviewCount} flagged for accountant review</Badge></p> : null}
          <p><Link to="/admin/contributions">Open contributions</Link></p>
        </Panel>
        <Panel title="Downloads (CSV)">
          <p className="adm-sub">Open in Excel or Google Sheets, or send to your accountant.</p>
          <p style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <a href="/admin/finance/export/expenses.csv" className="adm-btn" download><Download aria-hidden="true" /> Expenses</a>
            <a href="/admin/finance/export/budget.csv" className="adm-btn" download><Download aria-hidden="true" /> Budget</a>
            <a href="/admin/finance/export/contributions.csv" className="adm-btn" download><Download aria-hidden="true" /> Contributions</a>
          </p>
        </Panel>
      </div>
    </AdminPage>
  );
}
