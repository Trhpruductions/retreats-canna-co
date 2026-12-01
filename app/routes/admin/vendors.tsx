// /admin/vendors: who the company buys from, or may buy from.

import { Link, useSearchParams } from "react-router";
import { Plus } from "lucide-react";

import type { Route } from "./+types/vendors";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom, Pager } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash } from "~/components/admin/ui";
import { formatDay, VENDOR_CATEGORY_LABELS, VENDOR_STATUS_LABELS, type VendorStatus } from "~/lib/admin/company";
import { listVendors } from "~/lib/admin/directory.server";
import { can } from "~/lib/admin/labels";
import { pageOf } from "~/lib/admin/records.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = { q: get("q"), category: get("category"), status: get("status"), followUp: get("followUp"), page: pageOf(url.searchParams.get("page")) };
  const result = await listVendors(user, filter);
  return { ...result, filter, canWrite: can(user, "contacts.write") };
}

const tone = (s: VendorStatus) => (s === "active" || s === "approved" ? "green" : s === "under_review" || s === "contacted" ? "gold" : "neutral");

export default function VendorsPage({ loaderData }: Route.ComponentProps) {
  const { vendors, total, pages, filter, canWrite } = loaderData;
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Vendors"
      description="Suppliers and service providers, from first look to active. Quotes and agreements go in each vendor's files."
      actions={canWrite ? <Link to="/admin/vendors/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> New vendor</Link> : null}
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Vendor deleted.</Flash> : null}
      <FilterBar reset="/admin/vendors">
        <FilterSearch value={filter.q} />
        <FilterSelect name="category" label="Category" value={filter.category} options={optionsFrom(VENDOR_CATEGORY_LABELS, "Every category")} />
        <FilterSelect name="status" label="Status" value={filter.status} options={optionsFrom(VENDOR_STATUS_LABELS, "Not archived")} />
        <FilterSelect name="followUp" label="Follow-up" value={filter.followUp} options={[{ value: "", label: "Any" }, { value: "due", label: "Due within 7 days" }]} />
      </FilterBar>
      <p className="adm-sub">{total} {total === 1 ? "vendor" : "vendors"}</p>
      {vendors.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Vendor</th>
                <th scope="col">Category</th>
                <th scope="col">Status</th>
                <th scope="col">Contact</th>
                <th scope="col">Follow up</th>
              </tr>
            </thead>
            <tbody>
              {vendors.map((v) => (
                <tr key={v.id}>
                  <td style={{ overflowWrap: "anywhere" }}><Link to={`/admin/vendors/${v.id}`}>{v.name}</Link></td>
                  <td>{VENDOR_CATEGORY_LABELS[v.category]}</td>
                  <td><Badge tone={tone(v.status)}>{VENDOR_STATUS_LABELS[v.status]}</Badge></td>
                  <td style={{ overflowWrap: "anywhere" }}>{v.contactLabel ?? v.contactName ?? ""}{v.email ? <span className="adm-sub">{v.email}</span> : null}</td>
                  <td>{v.followUpDate ? <span className={v.followUpDue ? "adm-overdue" : undefined}>{formatDay(v.followUpDate)}</span> : <span className="adm-sub">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title={filter.q || filter.category || filter.status || filter.followUp ? "No vendors match." : "No vendors yet. Add the suppliers you are looking at, with their quotes."} />
        </div>
      )}
      <Pager page={filter.page} pages={pages} params={params} />
    </AdminPage>
  );
}
