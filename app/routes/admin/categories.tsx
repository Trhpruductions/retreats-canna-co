// /admin/categories: the product categories. ?edit=<id> opens one for editing.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/categories";
import { ActionButton, AdminPage, FormMessages, Panel, SaveButton, TextArea, TextField } from "~/components/admin/ui";
import { idOrNull, int, str } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { deleteCategory, listCategoriesAdmin, saveCategory } from "~/lib/admin/catalog.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const categories = await listCategoriesAdmin(user);
  const editId = idOrNull(new URL(request.url).searchParams.get("edit"));
  return { categories, editing: categories.find((c) => c.id === editId) ?? null, canWrite: can(user, "content.write") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const id = idOrNull(form.get("id"));
  if (form.get("intent") === "delete" && id) {
    await deleteCategory(request, user, id);
    return redirect("/admin/categories?saved=1");
  }
  const result = await saveCategory(request, user, id, {
    name: str(form, "name"),
    slug: str(form, "slug"),
    description: str(form, "description"),
    sortOrder: int(form, "sortOrder"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect("/admin/categories?saved=1");
}

export default function Categories({ loaderData, actionData }: Route.ComponentProps) {
  const { categories, editing, canWrite } = loaderData;
  const [params] = useSearchParams();

  return (
    <AdminPage title="Categories" description="Group products in the public catalog. Deleting a category keeps its products; they become uncategorized.">
      <FormMessages errors={actionData?.errors} saved={params.get("saved") === "1"} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col">Products</th>
                <th scope="col">Order</th>
                {canWrite ? <th scope="col"><span className="visually-hidden">Actions</span></th> : null}
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.name}
                    <span className="adm-sub">{c.description}</span>
                  </td>
                  <td>
                    {c.totalProducts}
                    <span className="adm-sub">{c.productCount} published</span>
                  </td>
                  <td>{c.sortOrder}</td>
                  {canWrite ? (
                    <td>
                      <div className="adm-row-actions">
                        <Link to={`?edit=${c.id}`} className="adm-btn adm-btn--sm">Edit</Link>
                        <ActionButton
                          intent="delete"
                          label="Delete"
                          tone="danger"
                          fields={{ id: c.id }}
                          confirm={`Delete the category “${c.name}”? Its ${c.totalProducts} products will be kept without a category.`}
                        />
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {canWrite ? (
          <Panel title={editing ? `Edit “${editing.name}”` : "Add a category"}>
            <Form method="post" className="adm-form" key={editing?.id ?? "new"}>
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
              <TextField name="name" label="Name" defaultValue={editing?.name} errors={actionData?.errors} required maxLength={80} />
              <TextField name="slug" label="Web address" defaultValue={editing?.slug} errors={actionData?.errors} help="Used in catalog filter links. Leave empty to make one from the name." />
              <TextArea name="description" label="Description" rows={3} defaultValue={editing?.description} errors={actionData?.errors} maxLength={500} />
              <TextField name="sortOrder" label="Order" type="number" defaultValue={editing?.sortOrder ?? (categories.length + 1) * 10} errors={actionData?.errors} />
              <div className="adm-form__actions">
                <SaveButton>{editing ? "Save changes" : "Add category"}</SaveButton>
                {editing ? <Link to="/admin/categories" className="adm-btn adm-btn--quiet">Cancel</Link> : null}
              </div>
            </Form>
          </Panel>
        ) : null}
      </div>
    </AdminPage>
  );
}
