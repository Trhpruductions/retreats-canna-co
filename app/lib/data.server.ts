// What the public pages read from the database. Only published, public
// information ever leaves through these functions; the admin area has its own
// (permission-checked) functions in lib/admin/.

import { all, first, nowIso } from "~/lib/db.server";
import { SITE } from "~/lib/site";
import {
  DEV_STATUSES,
  isStrainType,
  type Announcement,
  type CatalogSummary,
  type Category,
  type DevStatus,
  type Faq,
  type NewsPost,
  type Product,
  type PublicSettings,
  type SocialLink,
} from "~/lib/types";

// ── Row shapes and mappers (also used by the admin area) ─────────────────────

export type ProductRow = {
  id: number;
  slug: string;
  name: string;
  category_id: number | null;
  category_name: string | null;
  category_slug: string | null;
  summary: string;
  description: string;
  additional_info: string;
  image_public_id: string | null;
  image_alt: string;
  dev_status: DevStatus;
  availability: Product["availability"];
  sort_order: number;
  /** 1 only while every area of the product's compliance file is approved. */
  compliance_cleared?: number;
  published: number;
  updated_at: string;
  product_format: string;
  net_quantity: string;
  strain_type: string;
  coa_public_id: string | null;
  coa_label: string;
};

export const PRODUCT_SELECT = `
  SELECT p.id, p.slug, p.name, p.category_id, c.name AS category_name, c.slug AS category_slug,
         p.summary, p.description, p.additional_info, m.public_id AS image_public_id, p.image_alt,
         p.dev_status, p.availability, p.sort_order, p.published, p.updated_at, p.compliance_cleared,
         p.product_format, p.net_quantity, p.strain_type, coa.public_id AS coa_public_id, p.coa_label
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN media m ON m.id = p.image_media_id
  LEFT JOIN media coa ON coa.id = p.coa_media_id`;

/** The address an uploaded file is served from. */
export const mediaUrl = (publicId: string | null): string | null => (publicId ? `/media/${publicId}` : null);

export function toProduct(row: ProductRow, salesAuthorized: boolean): Product {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    summary: row.summary,
    description: row.description,
    additionalInfo: row.additional_info,
    imageUrl: mediaUrl(row.image_public_id),
    imageAlt: row.image_alt,
    devStatus: row.dev_status,
    // A product can only ever be shown as available once the owner has
    // confirmed the business is authorized to offer products AND the
    // product's own compliance file is fully approved.
    availability: row.availability === "available" && !(salesAuthorized && row.compliance_cleared === 1) ? "not_available" : row.availability,
    sortOrder: row.sort_order,
    published: row.published === 1,
    updatedAt: row.updated_at,
    format: row.product_format ?? "",
    netQuantity: row.net_quantity ?? "",
    strainType: isStrainType(row.strain_type) ? row.strain_type : "",
    coaUrl: mediaUrl(row.coa_public_id),
    coaLabel: row.coa_label ?? "",
  };
}

export type NewsRow = {
  id: number;
  slug: string;
  title: string;
  category: NewsPost["category"];
  excerpt: string;
  body: string;
  cover_public_id: string | null;
  cover_alt: string;
  status: NewsPost["status"];
  published_at: string | null;
  author_name: string | null;
  updated_at: string;
};

export const NEWS_SELECT = `
  SELECT n.id, n.slug, n.title, n.category, n.excerpt, n.body, m.public_id AS cover_public_id, n.cover_alt,
         n.status, n.published_at, u.name AS author_name, n.updated_at
  FROM news_posts n
  LEFT JOIN media m ON m.id = n.cover_media_id
  LEFT JOIN users u ON u.id = n.author_id`;

export function toNewsPost(row: NewsRow): NewsPost {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    excerpt: row.excerpt,
    body: row.body,
    coverUrl: mediaUrl(row.cover_public_id),
    coverAlt: row.cover_alt,
    status: row.status,
    publishedAt: row.published_at,
    authorName: row.author_name,
    updatedAt: row.updated_at,
  };
}

// ── Settings ─────────────────────────────────────────────────────────────────

export async function readSettings(): Promise<Record<string, string>> {
  const rows = await all<{ key: string; value: string }>("SELECT key, value FROM settings");
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export const SOCIAL_SETTINGS: { key: string; label: string }[] = [
  { key: "social_x", label: "X" },
  { key: "social_instagram", label: "Instagram" },
  { key: "social_facebook", label: "Facebook" },
  { key: "social_tiktok", label: "TikTok" },
  { key: "social_youtube", label: "YouTube" },
  { key: "social_kick", label: "Kick" },
];

const isHttpUrl = (value: string | undefined): value is string => !!value && /^https?:\/\/[^\s]+$/i.test(value);

export function toPublicSettings(settings: Record<string, string>): PublicSettings {
  const social: SocialLink[] = SOCIAL_SETTINGS.filter((item) => isHttpUrl(settings[item.key])).map((item) => ({
    label: item.label,
    url: settings[item.key],
  }));
  const email = (settings.contact_email ?? "").trim();
  return {
    contactEmail: (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ? email : null,
    social,
    discordUrl: isHttpUrl(settings.discord_url) ? settings.discord_url : null,
    legalReviewed: settings.legal_reviewed === "true",
  };
}

export async function getPublicSettings(): Promise<PublicSettings> {
  return toPublicSettings(await readSettings());
}

export async function salesAuthorized(): Promise<boolean> {
  const row = await first<{ value: string }>("SELECT value FROM settings WHERE key = 'sales_authorized'");
  return row?.value === "true";
}

// ── Catalog ──────────────────────────────────────────────────────────────────

/** Every category, each with the number of published products in it. */
export async function listCategories(): Promise<Category[]> {
  const rows = await all<{
    id: number;
    slug: string;
    name: string;
    description: string;
    sort_order: number;
    product_count: number;
  }>(
    `SELECT c.id, c.slug, c.name, c.description, c.sort_order,
            (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.published = 1) AS product_count
     FROM categories c ORDER BY c.sort_order, c.name`,
  );
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    sortOrder: row.sort_order,
    productCount: row.product_count,
  }));
}

/** Published products in catalog order. Hidden products never appear here. */
export async function listPublishedProducts(): Promise<Product[]> {
  const [rows, authorized] = await Promise.all([
    all<ProductRow>(`${PRODUCT_SELECT} WHERE p.published = 1 ORDER BY p.sort_order, p.name`),
    salesAuthorized(),
  ]);
  return rows.map((row) => toProduct(row, authorized));
}

/** One published product by its web address, or null. */
export async function getPublishedProduct(slug: string): Promise<Product | null> {
  const [row, authorized] = await Promise.all([
    first<ProductRow>(`${PRODUCT_SELECT} WHERE p.published = 1 AND p.slug = ?`, slug),
    salesAuthorized(),
  ]);
  return row ? toProduct(row, authorized) : null;
}

/** The numbers behind "51 planned products": how many are published and at which stage. */
export async function getCatalogSummary(): Promise<CatalogSummary> {
  const [categories, counts] = await Promise.all([
    listCategories(),
    all<{ dev_status: DevStatus; n: number }>(
      "SELECT dev_status, COUNT(*) AS n FROM products WHERE published = 1 GROUP BY dev_status",
    ),
  ]);
  const byStatus = Object.fromEntries(DEV_STATUSES.map((status) => [status, 0])) as Record<DevStatus, number>;
  let published = 0;
  for (const row of counts) {
    byStatus[row.dev_status] = row.n;
    published += row.n;
  }
  return { planned: Math.max(SITE.plannedProducts, published), published, byStatus, categories };
}

// ── News ─────────────────────────────────────────────────────────────────────

/** Published news, newest first. Pass a limit for "latest updates" lists. */
export async function listPublishedNews(limit = 100): Promise<NewsPost[]> {
  const rows = await all<NewsRow>(
    `${NEWS_SELECT} WHERE n.status = 'published' AND n.published_at IS NOT NULL AND n.published_at <= ?
     ORDER BY n.published_at DESC, n.id DESC LIMIT ?`,
    nowIso(),
    Math.max(1, Math.min(200, Math.floor(limit))),
  );
  return rows.map(toNewsPost);
}

/** One published article by its web address, or null. */
export async function getPublishedNewsPost(slug: string): Promise<NewsPost | null> {
  const row = await first<NewsRow>(
    `${NEWS_SELECT} WHERE n.status = 'published' AND n.published_at IS NOT NULL AND n.published_at <= ? AND n.slug = ?`,
    nowIso(),
    slug,
  );
  return row ? toNewsPost(row) : null;
}

// ── Announcements and FAQs ───────────────────────────────────────────────────

type AnnouncementRow = {
  id: number;
  title: string;
  message: string;
  link_url: string | null;
  link_label: string | null;
  active: number;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
};

export function toAnnouncement(row: AnnouncementRow): Announcement {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    linkUrl: row.link_url,
    linkLabel: row.link_label,
    active: row.active === 1,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    createdAt: row.created_at,
  };
}

/** Announcements that are switched on and inside their dates, newest first. */
export async function listActiveAnnouncements(): Promise<Announcement[]> {
  const now = nowIso();
  const rows = await all<AnnouncementRow>(
    `SELECT id, title, message, link_url, link_label, active, starts_at, ends_at, created_at
     FROM announcements
     WHERE active = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)
     ORDER BY created_at DESC, id DESC`,
    now,
    now,
  );
  return rows.map(toAnnouncement);
}

export async function listPublishedFaqs(): Promise<Faq[]> {
  const rows = await all<{ id: number; question: string; answer: string; sort_order: number; published: number }>(
    "SELECT id, question, answer, sort_order, published FROM faqs WHERE published = 1 ORDER BY sort_order, id",
  );
  return rows.map((row) => ({
    id: row.id,
    question: row.question,
    answer: row.answer,
    sortOrder: row.sort_order,
    published: row.published === 1,
  }));
}

// ── Previews (signed-in editors only; the callers check previewAllowed) ───────

/** An article whatever its state (draft, scheduled), for an editor's preview. */
export async function getNewsPostForPreview(slug: string): Promise<NewsPost | null> {
  const row = await first<NewsRow>(`${NEWS_SELECT} WHERE n.slug = ?`, slug);
  return row ? toNewsPost(row) : null;
}

/** A product even if it is hidden, for an editor's preview. */
export async function getProductForPreview(slug: string): Promise<Product | null> {
  const [row, authorized] = await Promise.all([first<ProductRow>(`${PRODUCT_SELECT} WHERE p.slug = ?`, slug), salesAuthorized()]);
  return row ? toProduct(row, authorized) : null;
}
