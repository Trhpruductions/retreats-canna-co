// /admin/documents: the Document Center.

import { Link, useSearchParams } from "react-router";
import { FileText, Lock, Plus } from "lucide-react";

import type { Route } from "./+types/documents";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom, Pager } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash } from "~/components/admin/ui";
import { DOCUMENT_CATEGORY_LABELS, DOCUMENT_STATUS_LABELS, formatDay } from "~/lib/admin/company";
import { listDocuments } from "~/lib/admin/documents.server";
import { can } from "~/lib/admin/labels";
import { pageOf } from "~/lib/admin/records.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = { q: get("q"), category: get("category"), status: get("status"), attention: get("attention"), page: pageOf(url.searchParams.get("page")) };
  const result = await listDocuments(user, filter);
  return { ...result, filter, canWrite: can(user, "documents.write"), seesRestricted: can(user, "documents.restricted") };
}

export default function DocumentsPage({ loaderData }: Route.ComponentProps) {
  const { documents, total, pages, filter, canWrite, seesRestricted } = loaderData;
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Document Center"
      description={`The company's papers in one private place. Nothing here is public.${seesRestricted ? " Restricted documents are visible to owners only." : ""}`}
      actions={canWrite ? <Link to="/admin/documents/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> Upload document</Link> : null}
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Document deleted.</Flash> : null}
      <FilterBar reset="/admin/documents">
        <FilterSearch value={filter.q} />
        <FilterSelect name="category" label="Category" value={filter.category} options={optionsFrom(DOCUMENT_CATEGORY_LABELS, "Every category")} />
        <FilterSelect name="status" label="Status" value={filter.status} options={[{ value: "", label: "Not archived" }, { value: "all", label: "All" }, ...optionsFrom(DOCUMENT_STATUS_LABELS)]} />
        <FilterSelect name="attention" label="Needs attention" value={filter.attention} options={[{ value: "", label: "Everything" }, { value: "review", label: "Review due (30 days)" }, { value: "expiring", label: "Expiring (60 days)" }]} />
      </FilterBar>
      <p className="adm-sub">{total} {total === 1 ? "document" : "documents"}</p>

      {documents.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Document</th>
                <th scope="col">Category</th>
                <th scope="col">Status</th>
                <th scope="col">Review</th>
                <th scope="col">Expires</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.id}>
                  <td style={{ overflowWrap: "anywhere" }}>
                    <Link to={`/admin/documents/${d.id}`}>{d.title}</Link>
                    {d.restricted ? <> <Lock aria-label="Restricted" className="adm-inline-icon" /></> : null}
                    <span className="adm-sub">
                      {d.file ? <><FileText aria-hidden="true" className="adm-inline-icon" /> {d.file.filename}</> : "No file"}
                      {d.version ? ` · v${d.version}` : ""}
                    </span>
                  </td>
                  <td>{DOCUMENT_CATEGORY_LABELS[d.category]}</td>
                  <td>
                    {d.expired ? <Badge tone="red">Expired</Badge> : d.status === "needs_review" ? <Badge tone="gold">Needs review</Badge> : d.status === "current" ? <Badge tone="green">Current</Badge> : <Badge>{DOCUMENT_STATUS_LABELS[d.status]}</Badge>}
                  </td>
                  <td>{d.reviewDate ? <span className={d.reviewDue ? "adm-overdue" : undefined}>{formatDay(d.reviewDate)}</span> : <span className="adm-sub">—</span>}</td>
                  <td>{d.expiryDate ? <span className={d.expired ? "adm-overdue" : undefined}>{formatDay(d.expiryDate)}</span> : <span className="adm-sub">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title={filter.q || filter.category || filter.status || filter.attention ? "No documents match." : "No documents yet. Upload formation papers, contracts, insurance and policies here."} />
        </div>
      )}
      <Pager page={filter.page} pages={pages} params={params} />
    </AdminPage>
  );
}
