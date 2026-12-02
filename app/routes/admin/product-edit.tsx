// /admin/products/new and /admin/products/:id: add or edit one product.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/product-edit";
import { DocumentPicker, MediaPicker } from "~/components/admin/MediaPicker";
import { ActionButton, AdminPage, Checkbox, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { complianceWarnings, idOrNull, int, str, bool } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { deleteProduct, getProductAdmin, listCategoriesAdmin, saveProduct } from "~/lib/admin/catalog.server";
import { listMedia } from "~/lib/admin/media.server";
import { getSettings } from "~/lib/admin/settings.server";
import { actorFrom, assertCan } from "~/lib/auth.server";
import { SeoPanel } from "~/components/admin/SeoPanel";
import { getSeo, lastChange, saveSeo } from "~/lib/admin/content-workflow.server";
import { AVAILABILITIES, AVAILABILITY_LABELS, DEV_STATUS_LABELS, DEV_STATUS_NOTES, DEV_STATUSES, STRAIN_TYPE_LABELS, STRAIN_TYPES } from "~/lib/types";

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const isNew = params.id === undefined;
  // Only people who can publish may open an empty "new" form.
  if (isNew) assertCan(user, "content.write");
  const id = isNew ? null : idOrNull(params.id);
  const product = id ? await getProductAdmin(user, id) : null;
  if (!isNew && !product) throw data(null, { status: 404 });
  const [categories, media, settings] = await Promise.all([listCategoriesAdmin(user), listMedia(user), getSettings(user)]);
  const [seo, last] = product ? await Promise.all([getSeo("product", String(product.id)), lastChange("product", String(product.id))]) : [null, null];
  return {
    product,
    seo,
    last,
    seoImages: media.filter((m) => m.contentType.startsWith("image/")).map((m) => ({ id: m.id, label: m.filename })),
    categories: categories.map((c) => ({ value: c.id, label: c.name })),
    images: media.filter((m) => m.contentType.startsWith("image/")).map((m) => ({ id: m.id, url: m.url, filename: m.filename, alt: m.alt })),
    documents: media
      .filter((m) => m.contentType === "application/pdf")
      .map((m) => ({ id: m.id, url: m.url, filename: m.filename, size: m.size })),
    salesAuthorized: settings.sales_authorized === "true",
    canWrite: can(user, "content.write"),
    warnings: product ? complianceWarnings(product.name, product.summary, product.description, product.additionalInfo, product.format, product.netQuantity, product.coaLabel) : [],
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
  if (form.get("intent") === "seo" && id) {
    const r = await saveSeo(request, user, "product", String(id), {
      title: str(form, "seoTitle"),
      description: str(form, "seoDescription"),
      imageMediaId: str(form, "seoImage"),
      imageAlt: str(form, "seoImageAlt"),
    });
    if (!r.ok) return data({ errors: r.errors }, { status: 400 });
    return redirect(`/admin/products/${id}?saved=1`);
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
    format: str(form, "format"),
    netQuantity: str(form, "netQuantity"),
    strainType: str(form, "strainType"),
    coaMediaId: idOrNull(form.get("coaMediaId")),
    coaLabel: str(form, "coaLabel"),
    devStatus: str(form, "devStatus"),
    availability: str(form, "availability"),
    sortOrder: int(form, "sortOrder"),
    published: bool(form, "published"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/products/${result.id}?saved=1`);
}

export default function ProductEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { product, categories, images, documents, salesAuthorized, canWrite, warnings, seo, last, seoImages } = loaderData;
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
              <>
                Hidden: not shown on the website.{" "}
                <a href={`/products/${product.slug}?preview=draft`} target="_blank" rel="noopener noreferrer">Preview</a>
              </>
            )}
            {" · "}
            <Link to={`/admin/products/${product.id}/compliance`}>Compliance file</Link>
            {" · "}
            <Link to={`/admin/history?type=product&key=${product.id}`}>History</Link>
            {last ? ` · last ${last.action} by ${last.userName}, ${new Date(last.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}` : ""}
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
          <Panel title="Product details">
            <div className="adm-form">
              <div className="adm-grid adm-grid--2">
                <TextField name="format" label="Format" defaultValue={product?.format} errors={errors} maxLength={60} help="For example Pre-roll. Shown only when filled in." />
                <TextField name="netQuantity" label="Net quantity or size" defaultValue={product?.netQuantity} errors={errors} maxLength={40} help="As it will be labelled, for example 1 g. Shown only when filled in." />
              </div>
              <SelectField
                name="strainType"
                label="Strain type"
                defaultValue={product?.strainType ?? ""}
                options={STRAIN_TYPES.map((t) => ({ value: t, label: STRAIN_TYPE_LABELS[t] }))}
                emptyLabel="Not set"
                errors={errors}
                help="A classification label only. Shown only when set."
              />
            </div>
          </Panel>
          <Panel title="Lab report">
            <div className="adm-form">
              <DocumentPicker name="coaMediaId" label="Lab report (PDF)" documents={documents} selected={product?.coaMediaId ?? null} error={errors?.coaMediaId} />
              <TextField
                name="coaLabel"
                label="Lab report label"
                defaultValue={product?.coaLabel}
                errors={errors}
                maxLength={80}
                help="What the report covers, for example Batch A-001. Required when a lab report is chosen. Visitors see a link to the PDF with this label."
              />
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
                help={
                  salesAuthorized
                    ? "“Available” also needs every area of this product's compliance file approved."
                    : "“Available” stays locked until an owner confirms sales authorization in Settings and every area of this product's compliance file is approved."
                }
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

      {product ? (
        <SeoPanel
          seo={seo}
          images={seoImages}
          canWrite={canWrite}
          errors={errors}
          fallbackTitle={product.name}
          fallbackDescription={product.summary || "(the product summary)"}
        />
      ) : null}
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
