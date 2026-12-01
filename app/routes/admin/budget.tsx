// /admin/budget: the master startup budget. Planned amounts by how firm they
// are (estimated → quoted → approved → purchased → paid), against what has
// actually been recorded as spent. Unverified figures are always marked.

import { Link, useSearchParams } from "react-router";
import { Download, Plus } from "lucide-react";

import type { Route } from "./+types/budget";
import { AdminPage, Badge, EmptyState, Flash, Panel } from "~/components/admin/ui";
import { BUDGET_CATEGORY_LABELS, BUDGET_STAGE_LABELS, BUDGET_STAGES, money, PRIORITY_LABELS } from "~/lib/admin/finance";
import { budgetSummary } from "~/lib/admin/finance.server";
import { can } from "~/lib/admin/labels";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "finance.read");
  return { ...(await budgetSummary(user)), canWrite: can(user, "finance.write") };
}

const stageTone = (s: string) => (s === "paid" ? "green" : s === "estimated" ? "gold" : s === "cancelled" ? "neutral" : "blue");

export default function Budget({ loaderData }: Route.ComponentProps) {
  const d = loaderData;
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Startup budget"
      description="What the company expects to spend, how firm each figure is, and what has actually been spent against it."
      actions={
        <>
          <a href="/admin/finance/export/budget.csv" className="adm-btn adm-btn--quiet" download>
            <Download aria-hidden="true" /> CSV
          </a>
          {d.canWrite ? (
            <Link to="/admin/budget/new" className="adm-btn adm-btn--primary">
              <Plus aria-hidden="true" /> New budget line
            </Link>
          ) : null}
        </>
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Budget line deleted.</Flash> : null}
      {d.unverifiedCents > 0 ? (
        <Flash kind="warn">
          {money(d.unverifiedCents)} of the planned total is not yet verified against quotes or receipts. These are estimates, not money spent.
        </Flash>
      ) : null}

      <div className="adm-sys-stats">
        <div className="adm-sys-stat"><p className="adm-count">{money(d.plannedCents)}</p><p className="adm-sub">planned (all live lines)</p></div>
        <div className="adm-sys-stat"><p className="adm-count adm-count--gold">{money(d.unverifiedCents)}</p><p className="adm-sub">not verified</p></div>
        <div className="adm-sys-stat"><p className="adm-count">{money(d.actualCents)}</p><p className="adm-sub">recorded actual</p></div>
        <div className="adm-sys-stat"><p className="adm-count">{money(d.paidCents)}</p><p className="adm-sub">paid</p></div>
        <div className="adm-sys-stat"><p className="adm-count">{money(d.outstandingCents)}</p><p className="adm-sub">owed / committed</p></div>
        <div className="adm-sys-stat"><p className={`adm-count${d.remainingCents < 0 ? " adm-count--red" : ""}`}>{money(d.remainingCents)}</p><p className="adm-sub">remaining (planned − actual)</p></div>
      </div>

      <Panel title="Planned amounts by stage">
        <ul className="adm-sys-list">
          {BUDGET_STAGES.map((s) => (
            <li key={s}>
              {BUDGET_STAGE_LABELS[s]}: <strong>{money(d.byStage[s])}</strong>
            </li>
          ))}
        </ul>
      </Panel>

      {d.items.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Budget line</th>
                <th scope="col">Stage</th>
                <th scope="col" style={{ textAlign: "right" }}>Planned</th>
                <th scope="col" style={{ textAlign: "right" }}>Actual</th>
                <th scope="col" style={{ textAlign: "right" }}>Remaining</th>
                <th scope="col">Priority</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((i) => (
                <tr key={i.id} style={i.stage === "cancelled" ? { opacity: 0.6 } : undefined}>
                  <td style={{ overflowWrap: "anywhere" }}>
                    <Link to={`/admin/budget/${i.id}`}>{i.name}</Link>
                    <span className="adm-sub">
                      {BUDGET_CATEGORY_LABELS[i.category]}
                      {i.vendorLabel ? ` · ${i.vendorLabel}` : ""}
                    </span>
                  </td>
                  <td>
                    <Badge tone={stageTone(i.stage)}>{BUDGET_STAGE_LABELS[i.stage]}</Badge>
                    {!i.verified && i.stage !== "cancelled" ? <span className="adm-sub">Not verified</span> : null}
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{money(i.plannedCents)}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    {money(i.actualCents)}
                    {i.expenseCount ? <span className="adm-sub">{i.expenseCount} expense{i.expenseCount === 1 ? "" : "s"}</span> : null}
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }} className={i.remainingCents < 0 ? "adm-overdue" : undefined}>
                    {money(i.remainingCents)}
                  </td>
                  <td>{PRIORITY_LABELS[i.priority]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title="No budget lines yet." />
        </div>
      )}
    </AdminPage>
  );
}
