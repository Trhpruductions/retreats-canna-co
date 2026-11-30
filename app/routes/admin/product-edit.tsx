// /admin/products/new and /admin/products/:id: add or edit one product.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/product-edit";
import { MediaPicker } from "~/components/admin/MediaPicker";
import { ActionButton, AdminPage, Checkbox, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { complianceWarnings, idOrNull, int, str, bool } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { deleteProduct, getProductAdmin, listCategoriesAdmin, saveProduct } from "~/lib/admin/catalog.server";
import { listMedia } from "~/lib/admin/media.server";
import { getSettings } from "~/lib/admin/settings.server";
import { actorFrom } from "~/lib/auth.server";
import { AVAILABILITIES, AVAILABILITY_LABELS, DEV_STATUS_LABELS, DEV_STATUS_NOTES, DEV_STATUSES } from "~/lib/types";

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const isNew = params.id === undefined;
  const id = isNew ? null : idOrNull(params.id);
  const product = id ? await getProductAdmin(user, id) : null;
  if (!isNew && !product) throw data(null, { status: 404 });
  const [categories, media, settings] = await Promise.all([listCategoriesAdmin(user), listMedia(user), getSettings(user)]);
  return {
    product,
    categories: categories.map((c) => ({ value: c.id, label: c.name })),
    images: media.map((m) => ({ id: m.id, url: m.url, filename: m.filename, alt: m.alt })),
    salesAuthorized: settings.sales_authorized === "true",
    canWrite: can(user, "content.write"),
    warnings: product ? complianceWarnings(product.name, product.summary, product.description, product.additionalInfo) : [],
  };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const id = params.id === undefined ? null : idOrNull(params.id);
  const form = await request.formData();

  if (form.get("intent") === "delete" && id) {
    await deleteProduct(request, user, id);
    return redirect("/admin/products?deleted=1");
  }

  const result = await saveProduct(request, user, id, {
    name: str(form, "name"),
    slug: str(form, "slug"),
    categoryId: idOrNull(form.get("categoryId")),
    summary: str(form, "summary"),
    description: str(form, "description"),
    additionalInfo: str(form, "additionalInfo"),
    imageMediaId: idOrNull(form.get("imageMediaId")),
    imageAlt: str(form, "imageAlt"),
    devStatus: str(form, "devStatus"),
    availability: str(form, "availability"),
    sortOrder: int(form, "sortOrder"),
    published: bool(form, "published"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/products/${result.id}?saved=1`);
}

export default function ProductEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { product, categories, images, salesAuthorized, canWrite, warnings } = loaderData;
  const errors = actionData?.errors;
  const [params] = useSearchParams();

  return (
    <AdminPage
      title={product ? product.name : "Add a product"}
      description={
        product ? (
          <>
            {product.published ? (
              <a href={`/products/${product.slug}`} target="_blank" rel="noopener noreferrer">
                View on the website<span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            ) : (
              "Hidden: not shown on the website."
            )}
          </>
        ) : (
          "Use only finalized, accurate information. No health claims, potency figures or prices."
        )
      }
      actions={<Link to="/admin/products" className="adm-btn">Back to products</Link>}
    >
      <FormMessages errors={errors} warnings={warnings} saved={params.get("saved") === "1"} />

      <Form method="post" className="adm-grid adm-grid--main">
        <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <Panel title="Product">
            <div className="adm-form">
              <TextField name="name" label="Product name" defaultValue={product?.name} errors={errors} maxLength={120} required />
              <TextField
                name="slug"
                label="Web address"
                defaultValue={product?.slug}
                errors={errors}
                help="The end of the product's address, e.g. “sunrise-blend” for /products/sunrise-blend. Leave empty to make one from the name."
              />
              <TextArea name="summary" label="Summary" rows={2} defaultValue={product?.summary} errors={errors} maxLength={300} help="One or two sentences for product cards." />
              <TextArea name="description" label="Description" rows={8} defaultValue={product?.description} errors={errors} help="A blank line starts a new paragraph." />
              <TextArea name="additionalInfo" label="Additional information" rows={4} defaultValue={product?.additionalInfo} errors={errors} />
            </div>
          </Panel>
          <Panel title="Image">
            <div className="adm-form">
              <MediaPicker name="imageMediaId" label="Product image" images={images} selected={product?.imageMediaId ?? null} error={errors?.imageMediaId} />
              <TextField name="imageAlt" label="Image description" defaultValue={product?.imageAlt} errors={errors} maxLength={200} help="What the image shows, for people who cannot see it." />
            </div>
          </Panel>
        </fieldset>

        <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <Panel title="Status and visibility">
            <div className="adm-form">
              <SelectField
                name="devStatus"
                label="Development status"
                defaultValue={product?.devStatus ?? "planned"}
                options={DEV_STATUSES.map((s) => ({ value: s, label: DEV_STATUS_LABELS[s] }))}
                errors={errors}
                help={DEV_STATUSES.map((s) => `${DEV_STATUS_LABELS[s]}: ${DEV_STATUS_NOTES[s]}`).join(" ")}
              />
              <SelectField
                name="availability"
                label="Availability"
                defaultValue={product?.availability ?? "not_available"}
                options={AVAILABILITIES.filter((a) => a !== "available" || salesAuthorized || product?.availability === "available").map((a) => ({
                  value: a,
                  label: AVAILABILITY_LABELS[a],
                }))}
                errors={errors}
                help={salesAuthorized ? undefined : "“Available” stays locked until an owner confirms sales authorization in Settings."}
              />
              <SelectField name="categoryId" label="Category" defaultValue={product?.categoryId} options={categories} emptyLabel="No category" errors={errors} />
              <TextField name="sortOrder" label="Order in the catalog" type="number" defaultValue={product?.sortOrder ?? 0} errors={errors} help="Lower numbers come first." />
              <Checkbox name="published" label="Published" defaultChecked={product?.published ?? false} help="Shown on the website. Leave unticked to keep it hidden." />
              {canWrite ? (
                <div className="adm-form__actions">
                  <SaveButton>{product ? "Save changes" : "Add product"}</SaveButton>
                </div>
              ) : null}
            </div>
          </Panel>
        </fieldset>
      </Form>

      {product && canWrite ? (
        <Panel title="Delete">
          <p className="adm-sub" style={{ marginBottom: "0.75rem" }}>
            Deleting removes the product permanently. To take it off the website but keep it, untick Published instead.
          </p>
          <ActionButton intent="delete" label="Delete this product" tone="danger" confirm={`Delete “${product.name}” permanently? This cannot be undone.`} />
        </Panel>
      ) : null}
    </AdminPage>
  );
}
