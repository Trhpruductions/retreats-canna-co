// /admin/expenses: every company expense, with filters, search and totals.

import { Link, useSearchParams } from "react-router";
import { Download, Plus } from "lucide-react";

import type { Route } from "./+types/expenses";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom, Pager } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { EXPENSE_CATEGORY_LABELS, EXPENSE_STATUS_LABELS, money } from "~/lib/admin/finance";
import { listExpenses } from "~/lib/admin/finance.server";
import { can } from "~/lib/admin/labels";
import { pageOf } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "finance.read");
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = {
    q: get("q"),
    category: get("category"),
    status: get("status"),
    from: get("from"),
    to: get("to"),
    receipt: get("receipt"),
    reimbursable: get("reimbursable"),
    vendor: get("vendor"),
    page: pageOf(url.searchParams.get("page")),
  };
  return { ...(await listExpenses(user, filter)), filter, canWrite: can(user, "finance.write") };
}

export default function Expenses({ loaderData }: Route.ComponentProps) {
  const { expenses, total, pages, sumCents, filter, canWrite } = loaderData;
  const [params] = useSearchParams();
  const filtered = Boolean(filter.q || filter.category || filter.status || filter.from || filter.to || filter.receipt || filter.reimbursable || filter.vendor);
  return (
    <AdminPage
      title="Expenses"
      description="Everything the company has spent. Attach the receipt to each one; totals come only from these records."
      actions={
        <>
          <a href="/admin/finance/export/expenses.csv" className="adm-btn adm-btn--quiet" download>
            <Download aria-hidden="true" /> CSV
          </a>
          {canWrite ? (
            <Link to="/admin/expenses/new" className="adm-btn adm-btn--primary">
              <Plus aria-hidden="true" /> New expense
            </Link>
          ) : null}
        </>
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Expense deleted.</Flash> : null}
      <FilterBar reset="/admin/expenses">
        <FilterSearch value={filter.q} />
        <FilterSelect name="category" label="Category" value={filter.category} options={optionsFrom(EXPENSE_CATEGORY_LABELS, "Every category")} />
        <FilterSelect name="status" label="Status" value={filter.status} options={optionsFrom(EXPENSE_STATUS_LABELS, "Any status")} />
        <FilterSelect name="receipt" label="Receipt" value={filter.receipt} options={[{ value: "", label: "Any" }, { value: "missing", label: "Missing receipt" }]} />
        <FilterSelect name="reimbursable" label="Reimbursable" value={filter.reimbursable} options={[{ value: "", label: "Any" }, { value: "open", label: "Still to reimburse" }]} />
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="exp-from">From</label>
          <input id="exp-from" name="from" type="date" className="adm-input" defaultValue={filter.from} />
        </div>
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="exp-to">To</label>
          <input id="exp-to" name="to" type="date" className="adm-input" defaultValue={filter.to} />
        </div>
      </FilterBar>
      <p className="adm-sub">
        {total} {total === 1 ? "expense" : "expenses"} · <strong>{money(sumCents)}</strong> {filtered ? "matching" : "in total"} (paid + owed; refunded and void not counted)
      </p>
      {expenses.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Description</th>
                <th scope="col">Category</th>
                <th scope="col">Vendor</th>
                <th scope="col" style={{ textAlign: "right" }}>Amount</th>
                <th scope="col">Status</th>
                <th scope="col">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((e) => (
                <tr key={e.id}>
                  <td>{formatDay(e.date)}</td>
                  <td style={{ overflowWrap: "anywhere" }}>
                    <Link to={`/admin/expenses/${e.id}`}>{e.description}</Link>
                    {e.reimbursable && !e.reimbursedOn ? <span className="adm-sub">Reimbursable</span> : null}
                  </td>
                  <td>{EXPENSE_CATEGORY_LABELS[e.category]}</td>
                  <td style={{ overflowWrap: "anywhere" }}>{e.vendorLabel || <span className="adm-sub">—</span>}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{money(e.amountCents)}</td>
                  <td>
                    <Badge tone={e.status === "paid" ? "green" : e.status === "pending" ? "gold" : "neutral"}>{EXPENSE_STATUS_LABELS[e.status]}</Badge>
                  </td>
                  <td>{e.receipts ? <Badge tone="green">Attached</Badge> : e.status === "paid" || e.status === "pending" ? <Badge tone="red">Missing</Badge> : <span className="adm-sub">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title={filtered ? "No expenses match." : "No expenses recorded yet."}>
            {filtered ? null : <p>Record each purchase with its receipt. The finance overview, budget and dashboard totals are calculated from these.</p>}
          </EmptyState>
        </div>
      )}
      <Pager page={filter.page} pages={pages} params={params} />
    </AdminPage>
  );
}
