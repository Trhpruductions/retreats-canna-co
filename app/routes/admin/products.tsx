// /admin/products: every product, published or hidden, with search, filters
// and quick publish / hide / delete.

import { data, Form, Link, useSearchParams } from "react-router";
import { FileSpreadsheet, Plus } from "lucide-react";

import type { Route } from "./+types/products";
import { ActionButton, AdminPage, Badge, EmptyState, Flash } from "~/components/admin/ui";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { deleteProduct, listCategoriesAdmin, listProductsAdmin, setProductPublished } from "~/lib/admin/catalog.server";
import { complianceProgress } from "~/lib/admin/product-compliance.server";
import { actorFrom } from "~/lib/auth.server";
import { SITE } from "~/lib/site";
import { AVAILABILITY_LABELS, DEV_STATUS_LABELS, DEV_STATUSES } from "~/lib/types";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const url = new URL(request.url);
  const filter = {
    q: url.searchParams.get("q")?.trim() ?? "",
    status: url.searchParams.get("status") ?? "",
    category: url.searchParams.get("category") ?? "",
    visibility: url.searchParams.get("visibility") ?? "",
  };
  const [products, categories, everything, progress] = await Promise.all([
    listProductsAdmin(user, filter),
    listCategoriesAdmin(user),
    listProductsAdmin(user),
    complianceProgress(user),
  ]);
  return { products, categories, total: everything.length, filter, progress, canWrite: can(user, "content.write") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const id = idOrNull(form.get("id"));
  if (!id) return data({ message: "That product could not be found." }, { status: 400 });
  const intent = form.get("intent");
  let ok = false;
  if (intent === "publish") ok = await setProductPublished(request, user, id, true);
  else if (intent === "hide") ok = await setProductPublished(request, user, id, false);
  else if (intent === "delete") ok = await deleteProduct(request, user, id);
  return ok ? { message: null } : data({ message: "That product could not be found." }, { status: 404 });
}

export default function AdminProducts({ loaderData, actionData }: Route.ComponentProps) {
  const { products, categories, total, filter, progress, canWrite } = loaderData;
  const [params] = useSearchParams();
  const saved = params.get("deleted") === "1";
  const imported = Number.parseInt(params.get("imported") ?? "", 10);

  return (
    <AdminPage
      title="Products"
      description={`${total} of ${SITE.plannedProducts} planned products added. Hidden products never appear on the website. A product can only be marked Available after an owner confirms sales authorization in Settings.`}
      actions={
        canWrite ? (
          <>
            <Link to="/admin/products/import" className="adm-btn">
              <FileSpreadsheet aria-hidden="true" /> Import from spreadsheet
            </Link>
            <Link to="/admin/products/new" className="adm-btn adm-btn--primary">
              <Plus aria-hidden="true" /> Add product
            </Link>
          </>
        ) : null
      }
    >
      {saved ? <Flash kind="ok">Product deleted.</Flash> : null}
      {Number.isInteger(imported) && imported > 0 ? (
        <Flash kind="ok">Imported {imported} product{imported === 1 ? "" : "s"} from a spreadsheet.</Flash>
      ) : null}
      {actionData?.message ? <Flash kind="error">{actionData.message}</Flash> : null}

      <Form method="get" className="adm-filters" role="search">
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="pq">Search</label>
          <input id="pq" name="q" type="search" className="adm-input" defaultValue={filter.q} placeholder="Name or summary" />
        </div>
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="ps">Status</label>
          <select id="ps" name="status" className="adm-input" defaultValue={filter.status}>
            <option value="">All statuses</option>
            {DEV_STATUSES.map((s) => (
              <option key={s} value={s}>{DEV_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="pc">Category</label>
          <select id="pc" name="category" className="adm-input" defaultValue={filter.category}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="pv">Visibility</label>
          <select id="pv" name="visibility" className="adm-input" defaultValue={filter.visibility}>
            <option value="">Published and hidden</option>
            <option value="published">Published only</option>
            <option value="hidden">Hidden only</option>
          </select>
        </div>
        <button type="submit" className="adm-btn">Apply</button>
      </Form>

      {products.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Category</th>
                <th scope="col">Development</th>
                <th scope="col">Visibility</th>
                <th scope="col">Compliance file</th>
                {canWrite ? <th scope="col"><span className="visually-hidden">Actions</span></th> : null}
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link to={`/admin/products/${p.id}`}>{p.name}</Link>
                    <span className="adm-sub">/products/{p.slug} · order {p.sortOrder}</span>
                  </td>
                  <td>{p.categoryName ?? <span className="adm-sub">None</span>}</td>
                  <td>
                    <Badge tone={p.devStatus === "approved_for_publication" ? "green" : "neutral"}>{DEV_STATUS_LABELS[p.devStatus]}</Badge>
                    <span className="adm-sub">{AVAILABILITY_LABELS[p.availability]}</span>
                  </td>
                  <td>{p.published ? <Badge tone="green">Published</Badge> : <Badge>Hidden</Badge>}</td>
                  <td>
                    <Link to={`/admin/products/${p.id}/compliance`}>
                      <Badge tone={(progress[p.id] ?? 0) === 6 ? "green" : (progress[p.id] ?? 0) > 0 ? "gold" : "neutral"}>{progress[p.id] ?? 0}/6 approved</Badge>
                    </Link>
                  </td>
                  {canWrite ? (
                    <td>
                      <div className="adm-row-actions">
                        <Link to={`/admin/products/${p.id}`} className="adm-btn adm-btn--sm">Edit</Link>
                        {p.published ? (
                          <ActionButton intent="hide" label="Hide" fields={{ id: p.id }} />
                        ) : (
                          <ActionButton intent="publish" label="Publish" fields={{ id: p.id }} />
                        )}
                        <ActionButton
                          intent="delete"
                          label="Delete"
                          tone="danger"
                          fields={{ id: p.id }}
                          confirm={`Delete “${p.name}” permanently? This cannot be undone. Hiding it keeps it off the website without deleting it.`}
                        />
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title={total ? "No products match these filters." : "No products yet."}>
            {total ? (
              <Link to="/admin/products">Clear the filters</Link>
            ) : (
              <p>
                Add the finalized products one at a time. Each starts hidden and Planned until you publish it.
              </p>
            )}
          </EmptyState>
        </div>
      )}
    </AdminPage>
  );
}
