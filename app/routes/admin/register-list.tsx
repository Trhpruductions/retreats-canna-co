// /admin/company/<register>: one company register (contracts, insurance, …).

import { Link, useSearchParams } from "react-router";
import { Plus } from "lucide-react";

import type { Route } from "./+types/register-list";
import { FilterBar, FilterSearch, FilterSelect } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { money } from "~/lib/admin/finance";
import { can } from "~/lib/admin/labels";
import { percentLabel, registerFor } from "~/lib/admin/registers";
import { listRegister } from "~/lib/admin/registers.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const url = new URL(request.url);
  const filter = { q: (url.searchParams.get("q") ?? "").trim().slice(0, 100), status: url.searchParams.get("status") ?? "" };
  const { register, rows } = await listRegister(user, params.kind, filter);
  return { kind: register.kind, rows, filter, canWrite: can(user, register.write) };
}

export default function RegisterList({ loaderData: d }: Route.ComponentProps) {
  const r = registerFor(d.kind)!;
  const [params] = useSearchParams();
  const cols = r.fields.filter((f) => f.list);
  const cell = (row: Record<string, unknown> & { refLabels: Record<string, string | null> }, key: string) => {
    const f = r.fields.find((x) => x.key === key)!;
    const v = row[key];
    if (v === null || v === undefined || v === "") return "—";
    if (key === r.statusField) return <Badge tone={["active", "registered", "paid", "filed", "done", "signed", "leased"].includes(String(v)) ? "green" : ["expired", "terminated", "cancelled", "abandoned"].includes(String(v)) ? "neutral" : "gold"}>{r.statuses[String(v)] ?? String(v)}</Badge>;
    if (f.type === "select") return f.options?.[String(v)] ?? String(v);
    if (f.type === "date") return formatDay(String(v));
    if (f.type === "money") return money(Number(v));
    if (f.type === "percent") return percentLabel(Number(v));
    if (f.type === "ref") return row.refLabels[key] ?? "—";
    if (f.type === "bool") return v ? "Yes" : "No";
    return String(v);
  };
  return (
    <AdminPage
      title={r.title}
      description={r.description}
      actions={
        <>
          <Link to="/admin/company" className="adm-btn adm-btn--quiet">Company</Link>
          {d.canWrite ? <Link to={`/admin/company/${r.kind}/new`} className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> New {r.singular}</Link> : null}
        </>
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Deleted.</Flash> : null}
      <FilterBar reset={`/admin/company/${r.kind}`}>
        <FilterSearch value={d.filter.q} />
        {r.statusField ? <FilterSelect name="status" label="Status" value={d.filter.status} options={[{ value: "", label: "Any status" }, ...Object.entries(r.statuses).map(([value, label]) => ({ value, label }))]} /> : null}
      </FilterBar>
      {d.rows.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                {cols.map((c, i) => <th key={c.key} scope="col">{i === 0 ? r.singular[0].toUpperCase() + r.singular.slice(1) : c.label}</th>)}
                <th scope="col">Files</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((row) => (
                <tr key={row.id}>
                  {cols.map((c, i) => (
                    <td key={c.key}>
                      {i === 0 ? <Link to={`/admin/company/${r.kind}/${row.id}`}>{row.code} {cell(row, c.key)}</Link> : cell(row, c.key)}
                    </td>
                  ))}
                  <td>{row.files || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title={`No ${r.title.toLowerCase()} recorded yet.`}>Add only real records, with their documents attached.</EmptyState>
      )}
    </AdminPage>
  );
}
