// /admin/assets: the asset register.

import { Link, useSearchParams } from "react-router";
import { Download, Plus } from "lucide-react";

import type { Route } from "./+types/assets";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom, Pager } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { money } from "~/lib/admin/finance";
import { can } from "~/lib/admin/labels";
import { ASSET_CATEGORY_LABELS, ASSET_CONDITION_LABELS, ASSET_STATUS_LABELS } from "~/lib/admin/operations";
import { listAssets } from "~/lib/admin/operations.server";
import { pageOf } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = { q: get("q"), category: get("category"), status: get("status"), attention: get("attention"), page: pageOf(url.searchParams.get("page")) };
  return { ...(await listAssets(user, filter)), filter, canWrite: can(user, "operations.write") };
}

export default function Assets({ loaderData: d }: Route.ComponentProps) {
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Assets"
      description="Equipment and property the company owns or has ordered, with warranties, maintenance and who has it."
      actions={
        <>
          <a href="/admin/operations/export/assets.csv" className="adm-btn adm-btn--quiet" download><Download aria-hidden="true" /> CSV</a>
          {d.canWrite ? <Link to="/admin/assets/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> New asset</Link> : null}
        </>
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Asset deleted.</Flash> : null}
      <FilterBar reset="/admin/assets">
        <FilterSearch value={d.filter.q} />
        <FilterSelect name="category" label="Category" value={d.filter.category} options={optionsFrom(ASSET_CATEGORY_LABELS, "Every category")} />
        <FilterSelect name="status" label="Status" value={d.filter.status} options={optionsFrom(ASSET_STATUS_LABELS, "Not disposed")} />
        <FilterSelect name="attention" label="Needs attention" value={d.filter.attention} options={[{ value: "", label: "Any" }, { value: "warranty", label: "Warranty ending (60 days)" }, { value: "maintenance", label: "Maintenance due (14 days)" }]} />
      </FilterBar>
      <p className="adm-sub">{d.total} {d.total === 1 ? "asset" : "assets"}{d.valueCents ? ` · recorded cost ${money(d.valueCents)}` : ""}</p>
      {d.assets.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col">Status</th>
                <th scope="col">Location / assigned</th>
                <th scope="col">Warranty</th>
                <th scope="col">Next maintenance</th>
              </tr>
            </thead>
            <tbody>
              {d.assets.map((a) => (
                <tr key={a.id}>
                  <td style={{ overflowWrap: "anywhere" }}>
                    <Link to={`/admin/assets/${a.id}`}>{a.name}</Link>
                    <span className="adm-sub">{a.code} · {ASSET_CATEGORY_LABELS[a.category]} · {ASSET_CONDITION_LABELS[a.condition]}</span>
                  </td>
                  <td><Badge tone={a.status === "active" ? "green" : a.status === "maintenance" ? "gold" : a.status === "planned" || a.status === "ordered" ? "blue" : "neutral"}>{ASSET_STATUS_LABELS[a.status]}</Badge></td>
                  <td style={{ overflowWrap: "anywhere" }}>{a.location || <span className="adm-sub">—</span>}{a.assignedName ? <span className="adm-sub">{a.assignedName}</span> : null}</td>
                  <td>{a.warrantyUntil ? <span className={a.warrantyExpired || a.warrantyEndingSoon ? "adm-overdue" : undefined}>{formatDay(a.warrantyUntil)}{a.warrantyExpired ? " (ended)" : ""}</span> : <span className="adm-sub">—</span>}</td>
                  <td>{a.nextMaintenance ? formatDay(a.nextMaintenance) : <span className="adm-sub">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel"><EmptyState title={d.filter.q || d.filter.category || d.filter.status || d.filter.attention ? "No assets match." : "No assets recorded yet."} /></div>
      )}
      <Pager page={d.filter.page} pages={d.pages} params={params} />
    </AdminPage>
  );
}
