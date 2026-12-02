// Admin: site settings, the compliance switches, what the dashboard shows,
// the overview numbers, and the content backup.

import { urlProblem, type FormErrors, type SaveResult } from "~/lib/admin/forms";
import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { readSettings, SOCIAL_SETTINGS } from "~/lib/data.server";
import { all, first, nowIso, transaction, type Statement } from "~/lib/db.server";
import { SITE } from "~/lib/site";
import { DASHBOARD_PANELS, enabledPanels, INQUIRY_OPEN_STATUSES, type DashboardPanel } from "~/lib/admin/labels";
import { DEV_STATUSES, type DevStatus } from "~/lib/types";

const upsert = (key: string, value: string, now: string): Statement => ({
  sql: "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
  args: [key, value, now],
});

export async function getSettings(actor: AdminUser): Promise<Record<string, string>> {
  assertCan(actor, "content.read");
  return readSettings();
}

// ── Contact details and social links ─────────────────────────────────────────

export const SOCIAL_FIELDS = SOCIAL_SETTINGS;

export async function saveContactSettings(
  request: Request,
  actor: AdminUser,
  input: Record<string, string>,
): Promise<SaveResult<{ changed: number }>> {
  assertCan(actor, "settings.manage");
  const errors: FormErrors = {};
  const email = (input.contact_email ?? "").trim();
  if (email && !(email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))) errors.contact_email = "Enter a valid email address, or leave it empty.";
  const now = nowIso();
  const statements: Statement[] = [upsert("contact_email", email, now)];
  for (const key of [...SOCIAL_FIELDS.map((f) => f.key), "discord_url"]) {
    const value = (input[key] ?? "").trim();
    const problem = urlProblem(value);
    if (problem) errors[key] = problem;
    else if (value.length > 300) errors[key] = "That address is too long.";
    statements.push(upsert(key, value, now));
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  await transaction(statements);
  await recordActivity(request, actor, "updated", "settings", "contact", "Updated the contact details and social links.");
  return { ok: true, changed: statements.length };
}

// ── Compliance switches (owners only) ────────────────────────────────────────

/**
 * Two switches change what the public is told:
 *   legal_reviewed   removes the "working draft" banner from the legal pages.
 *   sales_authorized allows products to be marked "Available".
 * Each can only be turned ON together with a ticked confirmation, and every
 * change is written to the activity log with who made it.
 */
export async function saveComplianceSettings(
  request: Request,
  actor: AdminUser,
  input: { legalReviewed: boolean; legalConfirmed: boolean; salesAuthorized: boolean; salesConfirmed: boolean },
): Promise<SaveResult<{ changed: number }>> {
  assertCan(actor, "compliance.manage");
  const current = await readSettings();
  const errors: FormErrors = {};
  const turningOnLegal = input.legalReviewed && current.legal_reviewed !== "true";
  const turningOnSales = input.salesAuthorized && current.sales_authorized !== "true";
  if (turningOnLegal && !input.legalConfirmed) {
    errors.legalConfirmed = "Tick the confirmation to record that a qualified attorney has reviewed the legal pages.";
  }
  if (turningOnSales && !input.salesConfirmed) {
    errors.salesConfirmed = "Tick the confirmation to record that the business holds every authorization required to offer products.";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = nowIso();
  const statements: Statement[] = [];
  const notes: string[] = [];
  if ((current.legal_reviewed === "true") !== input.legalReviewed) {
    statements.push(upsert("legal_reviewed", String(input.legalReviewed), now));
    notes.push(`legal pages marked ${input.legalReviewed ? "REVIEWED" : "not reviewed"}`);
  }
  if ((current.sales_authorized === "true") !== input.salesAuthorized) {
    statements.push(upsert("sales_authorized", String(input.salesAuthorized), now));
    notes.push(`sales authorization turned ${input.salesAuthorized ? "ON" : "off"}`);
    if (!input.salesAuthorized) {
      // Nothing may stay marked available once authorization is withdrawn.
      statements.push({
        sql: "UPDATE products SET availability = 'not_available', updated_at = ? WHERE availability = 'available'",
        args: [now],
      });
    }
  }
  if (!statements.length) return { ok: true, changed: 0 };
  await transaction(statements);
  await recordActivity(request, actor, "updated", "settings", "compliance", `Compliance: ${notes.join("; ")}.`);
  return { ok: true, changed: statements.length };
}

// ── Dashboard configuration ──────────────────────────────────────────────────

export { DASHBOARD_PANELS, enabledPanels };
export type { DashboardPanel };

export async function saveDashboardPanels(request: Request, actor: AdminUser, chosen: string[]): Promise<SaveResult<{ changed: number }>> {
  assertCan(actor, "settings.manage");
  const valid = DASHBOARD_PANELS.map((p) => p.key).filter((key) => chosen.includes(key));
  await transaction([upsert("dashboard_panels", valid.join(","), nowIso())]);
  await recordActivity(request, actor, "updated", "settings", "dashboard", "Changed which panels the dashboard shows.");
  return { ok: true, changed: 1 };
}

// ── Overview numbers ─────────────────────────────────────────────────────────

export type Overview = {
  products: { total: number; published: number; planned: number; byStatus: Record<DevStatus, number> };
  news: { published: number; drafts: number };
  inquiries: { new: number; open: number; total: number } | null;
  categories: number;
  media: number;
  faqs: number;
  /** Things still to do before the site goes public, each either done or not. */
  checklist: { label: string; done: boolean; to: string }[];
};

export async function getOverview(actor: AdminUser): Promise<Overview> {
  assertCan(actor, "content.read");
  const [productRows, newsRows, counts, inquiryRows, settings, userCount] = await Promise.all([
    all<{ dev_status: DevStatus; published: number; n: number }>(
      "SELECT dev_status, published, COUNT(*) AS n FROM products GROUP BY dev_status, published",
    ),
    all<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM news_posts GROUP BY status"),
    first<{ categories: number; media: number; faqs: number }>(
      "SELECT (SELECT COUNT(*) FROM categories) AS categories, (SELECT COUNT(*) FROM media) AS media, (SELECT COUNT(*) FROM faqs WHERE published = 1) AS faqs",
    ),
    can(actor, "inquiries.read")
      ? all<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM inquiries GROUP BY status")
      : Promise.resolve(null),
    readSettings(),
    first<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE disabled = 0"),
  ]);

  const byStatus = Object.fromEntries(DEV_STATUSES.map((s) => [s, 0])) as Record<DevStatus, number>;
  let total = 0;
  let published = 0;
  for (const row of productRows) {
    byStatus[row.dev_status] += row.n;
    total += row.n;
    if (row.published === 1) published += row.n;
  }
  const news = { published: 0, drafts: 0 };
  for (const row of newsRows) {
    if (row.status === "published") news.published = row.n;
    else news.drafts += row.n;
  }
  let inquiries: Overview["inquiries"] = null;
  if (inquiryRows) {
    inquiries = { new: 0, open: 0, total: 0 };
    for (const row of inquiryRows) {
      if (row.status === "spam") continue;
      inquiries.total += row.n;
      if (row.status === "new") inquiries.new = row.n;
      if ((INQUIRY_OPEN_STATUSES as readonly string[]).includes(row.status)) inquiries.open += row.n;
    }
  }

  const hasSocial = SOCIAL_FIELDS.some((f) => (settings[f.key] ?? "").trim() !== "");
  const checklist = [
    { label: `Add the ${SITE.plannedProducts} planned products to the catalog (${total} added so far)`, done: total >= SITE.plannedProducts, to: "/admin/products" },
    { label: "Publish at least one news update", done: news.published > 0, to: "/admin/news" },
    { label: "Set a public contact email address", done: (settings.contact_email ?? "").trim() !== "", to: "/admin/settings" },
    { label: "Add the company's social media links", done: hasSocial, to: "/admin/settings" },
    { label: "Add the community Discord invite", done: (settings.discord_url ?? "").trim() !== "", to: "/admin/settings" },
    { label: "Have a qualified attorney review the legal pages, then record it", done: settings.legal_reviewed === "true", to: "/admin/settings" },
    { label: "Give a second person access, so the site never depends on one login", done: (userCount?.n ?? 0) > 1, to: "/admin/users" },
  ];

  return {
    products: { total, published, planned: SITE.plannedProducts, byStatus },
    news,
    inquiries,
    categories: counts?.categories ?? 0,
    media: counts?.media ?? 0,
    faqs: counts?.faqs ?? 0,
    checklist,
  };
}

// ── Content backup ───────────────────────────────────────────────────────────

/**
 * Everything editorial as one JSON document: categories, products, news,
 * announcements, FAQs, edited page text and public settings. Accounts,
 * sessions, inquiries and image files are deliberately left out.
 */
export async function exportContent(request: Request, actor: AdminUser): Promise<string> {
  assertCan(actor, "export");
  const [categories, products, news, announcements, faqs, content, settings, media] = await Promise.all([
    all("SELECT slug, name, description, sort_order FROM categories ORDER BY sort_order, id"),
    all(
      `SELECT p.slug, p.name, c.slug AS category, p.summary, p.description, p.additional_info, p.image_alt,
              p.dev_status, p.availability, p.sort_order, p.published,
              p.product_format AS format, p.net_quantity, p.strain_type, p.coa_label, coa.public_id AS coa_file
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN media coa ON coa.id = p.coa_media_id ORDER BY p.sort_order, p.id`,
    ),
    all("SELECT slug, title, category, excerpt, body, cover_alt, status, published_at FROM news_posts ORDER BY id"),
    all("SELECT title, message, link_url, link_label, active, starts_at, ends_at FROM announcements ORDER BY id"),
    all("SELECT question, answer, sort_order, published FROM faqs ORDER BY sort_order, id"),
    all("SELECT page, key, value FROM content_overrides ORDER BY page, key"),
    all("SELECT key, value FROM settings ORDER BY key"),
    all("SELECT public_id, filename, content_type, size, kind, alt FROM media ORDER BY id"),
  ]);
  await recordActivity(request, actor, "exported", "content", null, "Downloaded a content backup.");
  return JSON.stringify(
    {
      site: SITE.name,
      exportedAt: nowIso(),
      note: "Content backup. Accounts, inquiries and image files are not included; the media list names the images only.",
      categories,
      products,
      news,
      announcements,
      faqs,
      content,
      settings,
      media,
    },
    null,
    2,
  );
}
