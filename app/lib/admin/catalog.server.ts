// Admin: the product catalog and its categories.
// Every function checks the signed-in user's permission before doing anything.

import { recordRevision } from "~/lib/admin/content-workflow.server";
import { complianceWarnings, required, tooLong, type FormErrors, type SaveResult } from "~/lib/admin/forms";
import { deleteAttachmentsOf } from "~/lib/admin/records.server";
import { assertCan, recordActivity, type AdminUser } from "~/lib/auth.server";
import { PRODUCT_SELECT, toProduct, type ProductRow } from "~/lib/data.server";
import { all, first, nowIso, run, type Statement } from "~/lib/db.server";
import {
  AVAILABILITIES,
  DEV_STATUSES,
  isStrainType,
  slugify,
  type Availability,
  type Category,
  type DevStatus,
  type Product,
  type StrainType,
} from "~/lib/types";

async function salesAuthorized(): Promise<boolean> {
  const row = await first<{ value: string }>("SELECT value FROM settings WHERE key = 'sales_authorized'");
  return row?.value === "true";
}

// ── Products ─────────────────────────────────────────────────────────────────

export type AdminProduct = Product & { imageMediaId: number | null; coaMediaId: number | null };

type AdminProductRow = ProductRow & { image_media_id: number | null; coa_media_id: number | null };

const ADMIN_PRODUCT_SELECT = PRODUCT_SELECT.replace("SELECT p.id,", "SELECT p.image_media_id, p.coa_media_id, p.id,");

const toAdminProduct = (row: AdminProductRow): AdminProduct => ({
  ...toProduct(row, true),
  imageMediaId: row.image_media_id,
  coaMediaId: row.coa_media_id,
});

export type ProductFilter = { q?: string; status?: string; category?: string; visibility?: string };

/** Every product, published or hidden, optionally narrowed by search and filters. */
export async function listProductsAdmin(actor: AdminUser, filter: ProductFilter = {}): Promise<AdminProduct[]> {
  assertCan(actor, "content.read");
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.q) {
    where.push("(p.name LIKE ? OR p.summary LIKE ? OR p.slug LIKE ?)");
    const like = `%${filter.q.replace(/[%_]/g, "")}%`;
    args.push(like, like, like);
  }
  if (filter.status && (DEV_STATUSES as readonly string[]).includes(filter.status)) {
    where.push("p.dev_status = ?");
    args.push(filter.status);
  }
  if (filter.category) {
    where.push("c.slug = ?");
    args.push(filter.category);
  }
  if (filter.visibility === "published") where.push("p.published = 1");
  if (filter.visibility === "hidden") where.push("p.published = 0");
  const rows = await all<AdminProductRow>(
    `${ADMIN_PRODUCT_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY p.sort_order, p.name`,
    ...args,
  );
  // The admin list shows the stored availability as it is.
  return rows.map(toAdminProduct);
}

export async function getProductAdmin(actor: AdminUser, id: number): Promise<AdminProduct | null> {
  assertCan(actor, "content.read");
  const row = await first<AdminProductRow>(`${ADMIN_PRODUCT_SELECT} WHERE p.id = ?`, id);
  return row ? toAdminProduct(row) : null;
}

export type ProductInput = {
  name: string;
  slug: string;
  categoryId: number | null;
  summary: string;
  description: string;
  additionalInfo: string;
  imageMediaId: number | null;
  imageAlt: string;
  /** Product format as the company describes it, e.g. "Pre-roll". */
  format: string;
  /** Net quantity or size as it will be labelled, e.g. "1 g". */
  netQuantity: string;
  /** One of STRAIN_TYPES, or "" for not set. */
  strainType: string;
  /** A PDF from the media library, or null. */
  coaMediaId: number | null;
  /** What the lab report covers. Required when a lab report is chosen. */
  coaLabel: string;
  devStatus: string;
  availability: string;
  sortOrder: number;
  published: boolean;
};

/** The statement that inserts (id null) or updates a product. Shared by the editor and the import. */
export function productWriteStatement(id: number | null, slug: string, input: ProductInput, now: string): Statement {
  const values = [
    slug,
    input.name,
    input.categoryId,
    input.summary,
    input.description,
    input.additionalInfo,
    input.imageMediaId,
    input.imageMediaId === null ? "" : input.imageAlt,
    input.format,
    input.netQuantity,
    input.strainType as StrainType | "",
    input.coaMediaId,
    input.coaMediaId === null ? "" : input.coaLabel,
    input.devStatus as DevStatus,
    input.availability as Availability,
    input.sortOrder,
    input.published ? 1 : 0,
  ];
  if (id === null) {
    return {
      sql: `INSERT INTO products (slug, name, category_id, summary, description, additional_info, image_media_id, image_alt,
                             product_format, net_quantity, strain_type, coa_media_id, coa_label,
                             dev_status, availability, sort_order, published, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [...values, now, now],
    };
  }
  return {
    sql: `UPDATE products SET slug = ?, name = ?, category_id = ?, summary = ?, description = ?, additional_info = ?,
                           image_media_id = ?, image_alt = ?, product_format = ?, net_quantity = ?, strain_type = ?,
                           coa_media_id = ?, coa_label = ?, dev_status = ?, availability = ?, sort_order = ?,
                           published = ?, updated_at = ?
       WHERE id = ?`,
    args: [...values, now, id],
  };
}

/**
 * The rules every product must meet that need no database: lengths, choices
 * and required text. Shared by the editor and the spreadsheet import so both
 * accept exactly the same products. The web address is checked by the caller.
 */
export function productFieldProblems(input: ProductInput): FormErrors {
  const errors: FormErrors = {};
  required(errors, "name", "Product name", input.name);
  tooLong(errors, "name", "Product name", input.name, 120);
  tooLong(errors, "summary", "Summary", input.summary, 300);
  tooLong(errors, "description", "Description", input.description, 6000);
  tooLong(errors, "additionalInfo", "Additional information", input.additionalInfo, 4000);
  tooLong(errors, "imageAlt", "Image description", input.imageAlt, 200);
  tooLong(errors, "format", "Format", input.format, 60);
  tooLong(errors, "netQuantity", "Net quantity", input.netQuantity, 40);
  tooLong(errors, "coaLabel", "Lab report label", input.coaLabel, 80);
  if (input.strainType !== "" && !isStrainType(input.strainType)) errors.strainType = "Choose a strain type from the list, or leave it not set.";
  if (input.coaMediaId !== null && !input.coaLabel) errors.coaLabel = "Add a short label for the lab report, such as a batch name.";
  if (!(DEV_STATUSES as readonly string[]).includes(input.devStatus)) errors.devStatus = "Choose a development status.";
  if (!(AVAILABILITIES as readonly string[]).includes(input.availability)) errors.availability = "Choose an availability.";
  if (!Number.isInteger(input.sortOrder) || Math.abs(input.sortOrder) > 100000) errors.sortOrder = "Order must be a whole number between -100000 and 100000.";
  return errors;
}

/** Creates a product (id null) or updates one. Returns field messages when something needs fixing. */
export async function saveProduct(
  request: Request,
  actor: AdminUser,
  id: number | null,
  input: ProductInput,
): Promise<SaveResult> {
  assertCan(actor, "content.write");
  const errors: FormErrors = productFieldProblems(input);

  const slug = slugify(input.slug || input.name);
  if (!slug) errors.slug = "The web address needs at least one letter or number.";

  // A product may be called "available" only after the owner has confirmed,
  // in Settings, that the business is authorized to offer products, AND every
  // area of this product's compliance file has been approved. Clicking
  // Publish never makes anything available.
  if (input.availability === "available" && !errors.availability && !(await salesAuthorized())) {
    errors.availability =
      "Products cannot be marked Available yet. An owner must first confirm sales authorization in Settings → Compliance.";
  }
  if (input.availability === "available" && !errors.availability) {
    const cleared = id ? await first<{ compliance_cleared: number }>("SELECT compliance_cleared FROM products WHERE id = ?", id) : null;
    if (cleared?.compliance_cleared !== 1) {
      errors.availability = "This product cannot be marked Available until every area of its compliance file is approved (Compliance file, on this product).";
    }
  }

  if (input.categoryId !== null) {
    const category = await first<{ id: number }>("SELECT id FROM categories WHERE id = ?", input.categoryId);
    if (!category) errors.categoryId = "That category no longer exists.";
  }
  if (input.imageMediaId !== null) {
    const media = await first<{ id: number }>("SELECT id FROM media WHERE id = ?", input.imageMediaId);
    if (!media) errors.imageMediaId = "That image no longer exists.";
    else if (!input.imageAlt) errors.imageAlt = "Describe the image in a few words, for people who cannot see it.";
  }
  if (input.coaMediaId !== null) {
    const media = await first<{ content_type: string }>("SELECT content_type FROM media WHERE id = ?", input.coaMediaId);
    if (!media) errors.coaMediaId = "That lab report no longer exists.";
    else if (media.content_type !== "application/pdf") errors.coaMediaId = "The lab report must be a PDF file.";
  }
  if (slug) {
    const clash = await first<{ id: number }>("SELECT id FROM products WHERE slug = ? AND id IS NOT ?", slug, id);
    if (clash) errors.slug = "Another product already uses this web address. Choose a different one.";
  }
  if (id !== null && !(await first<{ id: number }>("SELECT id FROM products WHERE id = ?", id))) {
    errors.form = "This product no longer exists.";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = nowIso();
  const statement = productWriteStatement(id, slug, input, now);
  const result = await run(statement.sql, ...(statement.args ?? []));
  const savedId = id === null ? result.id : id;

  await recordActivity(
    request,
    actor,
    id === null ? "created" : "updated",
    "product",
    String(savedId),
    `${id === null ? "Added" : "Updated"} product “${input.name}” (${input.published ? "published" : "hidden"}).`,
  );
  await recordRevision(actor, "product", String(savedId), id === null ? "created" : "saved");
  return {
    ok: true,
    id: savedId as number,
    warnings: complianceWarnings(input.name, input.summary, input.description, input.additionalInfo, input.format, input.netQuantity, input.coaLabel),
  };
}

export async function deleteProduct(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "content.write");
  const row = await first<{ name: string }>("SELECT name FROM products WHERE id = ?", id);
  if (!row) return false;
  await recordRevision(actor, "product", String(id), "deleted");
  await deleteAttachmentsOf("product", id);
  await run("DELETE FROM products WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "product", String(id), `Deleted product “${row.name}”.`);
  return true;
}

/** Publishes or hides a product without opening it. */
export async function setProductPublished(
  request: Request,
  actor: AdminUser,
  id: number,
  published: boolean,
): Promise<boolean> {
  assertCan(actor, "content.write");
  const row = await first<{ name: string }>("SELECT name FROM products WHERE id = ?", id);
  if (!row) return false;
  await run("UPDATE products SET published = ?, updated_at = ? WHERE id = ?", published ? 1 : 0, nowIso(), id);
  await recordRevision(actor, "product", String(id), published ? "published" : "hidden");
  await recordActivity(
    request,
    actor,
    published ? "published" : "hid",
    "product",
    String(id),
    `${published ? "Published" : "Hid"} product “${row.name}”.`,
  );
  return true;
}

// ── Categories ───────────────────────────────────────────────────────────────

export type AdminCategory = Category & { totalProducts: number };

export async function listCategoriesAdmin(actor: AdminUser): Promise<AdminCategory[]> {
  assertCan(actor, "content.read");
  const rows = await all<{
    id: number;
    slug: string;
    name: string;
    description: string;
    sort_order: number;
    published_count: number;
    total_count: number;
  }>(
    `SELECT c.id, c.slug, c.name, c.description, c.sort_order,
            (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.published = 1) AS published_count,
            (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS total_count
     FROM categories c ORDER BY c.sort_order, c.name`,
  );
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    sortOrder: row.sort_order,
    productCount: row.published_count,
    totalProducts: row.total_count,
  }));
}

export type CategoryInput = { name: string; slug: string; description: string; sortOrder: number };

export async function saveCategory(
  request: Request,
  actor: AdminUser,
  id: number | null,
  input: CategoryInput,
): Promise<SaveResult> {
  assertCan(actor, "content.write");
  const errors: FormErrors = {};
  required(errors, "name", "Category name", input.name);
  tooLong(errors, "name", "Category name", input.name, 80);
  tooLong(errors, "description", "Description", input.description, 500);
  const slug = slugify(input.slug || input.name);
  if (!slug) errors.slug = "The web address needs at least one letter or number.";
  else if (await first<{ id: number }>("SELECT id FROM categories WHERE slug = ? AND id IS NOT ?", slug, id)) {
    errors.slug = "Another category already uses this web address.";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = nowIso();
  let savedId = id;
  if (id === null) {
    savedId = (
      await run(
        "INSERT INTO categories (slug, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        slug,
        input.name,
        input.description,
        input.sortOrder,
        now,
        now,
      )
    ).id;
  } else {
    const result = await run(
      "UPDATE categories SET slug = ?, name = ?, description = ?, sort_order = ?, updated_at = ? WHERE id = ?",
      slug,
      input.name,
      input.description,
      input.sortOrder,
      now,
      id,
    );
    if (!result.changes) return { ok: false, errors: { form: "This category no longer exists." } };
  }
  await recordActivity(
    request,
    actor,
    id === null ? "created" : "updated",
    "category",
    String(savedId),
    `${id === null ? "Added" : "Updated"} category “${input.name}”.`,
  );
  return { ok: true, id: savedId as number, warnings: complianceWarnings(input.name, input.description) };
}

/** Deletes a category. Its products are kept and become uncategorized. */
export async function deleteCategory(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "content.write");
  const row = await first<{ name: string }>("SELECT name FROM categories WHERE id = ?", id);
  if (!row) return false;
  await run("DELETE FROM categories WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "category", String(id), `Deleted category “${row.name}”.`);
  return true;
}
