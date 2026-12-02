// The publishing workflow for public content:
//
//   • Revisions: every save, publish, hide and delete of an article, product,
//     FAQ, announcement or page text keeps a full copy. Any version can be
//     viewed and restored. Restoring never publishes anything: a restored
//     article or product keeps its current published/hidden state (or comes
//     back hidden if it had been deleted), and restored page text comes back
//     as a draft to review and publish.
//   • Page-text drafts: edits to home/about/press/… text are saved as a draft,
//     can be previewed on the real page by signed-in editors, and go live only
//     when someone presses Publish.
//   • SEO & sharing: a search title, description and share image per page,
//     article or product (empty = the built-in text).
//   • Attribution: who last changed something, and when, comes from the
//     newest revision.

import { assertCan, can, getUser, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run, transaction, type Statement } from "~/lib/db.server";
import type { FormErrors } from "~/lib/admin/forms";
import { findContent } from "~/content";
import { defaultsOf } from "~/lib/content";
import type { Revision, RevisionAction, RevisionType } from "~/lib/admin/content-labels";
export { REVISION_TYPE_LABELS, type Revision, type RevisionAction, type RevisionType } from "~/lib/admin/content-labels";

// ── Revisions ────────────────────────────────────────────────────────────────

const TABLE: Partial<Record<RevisionType, { table: string; title: string; live: string; hidden: string }>> = {
  news: { table: "news_posts", title: "title", live: "status", hidden: "'draft'" },
  product: { table: "products", title: "name", live: "published", hidden: "0" },
  faq: { table: "faqs", title: "question", live: "published", hidden: "0" },
  announcement: { table: "announcements", title: "title", live: "active", hidden: "0" },
};

/** Keeps a copy of a record as it is now (or the given snapshot). Never throws. */
export async function recordRevision(actor: AdminUser, type: RevisionType, key: string, action: RevisionAction, snapshot?: Record<string, unknown>, title?: string): Promise<void> {
  try {
    let snap = snapshot;
    let label = title ?? "";
    const t = TABLE[type];
    if (!snap && t) {
      const row = await first<Record<string, unknown>>(`SELECT * FROM ${t.table} WHERE id = ?`, Number(key));
      if (!row) return;
      snap = row;
      label = String(row[t.title] ?? "");
    }
    await run(
      "INSERT INTO content_revisions (entity_type, entity_key, action, title, snapshot, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      type,
      key,
      action,
      label.slice(0, 200),
      JSON.stringify(snap ?? {}),
      actor.id,
      actor.name,
      nowIso(),
    );
  } catch (error) {
    console.error("revision not recorded", error);
  }
}


type RevisionRow = { id: number; entity_type: RevisionType; entity_key: string; action: RevisionAction; title: string; snapshot: string; user_name: string; created_at: string };
const toRevision = (r: RevisionRow): Revision => {
  let snapshot: Record<string, unknown> = {};
  try {
    snapshot = JSON.parse(r.snapshot) as Record<string, unknown>;
  } catch {
    snapshot = {};
  }
  return { id: r.id, type: r.entity_type, key: r.entity_key, action: r.action, title: r.title, snapshot, userName: r.user_name, createdAt: r.created_at };
};

export async function listRevisions(actor: AdminUser, type: RevisionType, key: string): Promise<Revision[]> {
  assertCan(actor, "content.read");
  return (await all<RevisionRow>("SELECT * FROM content_revisions WHERE entity_type = ? AND entity_key = ? ORDER BY id DESC LIMIT 100", type, key)).map(toRevision);
}

export async function getRevision(actor: AdminUser, id: number): Promise<Revision | null> {
  assertCan(actor, "content.read");
  const row = await first<RevisionRow>("SELECT * FROM content_revisions WHERE id = ?", id);
  return row ? toRevision(row) : null;
}

/** Recent changes across all public content (for the content history page). */
export async function recentRevisions(actor: AdminUser, limit = 60): Promise<Revision[]> {
  assertCan(actor, "content.read");
  return (await all<RevisionRow>("SELECT * FROM content_revisions ORDER BY id DESC LIMIT ?", limit)).map(toRevision);
}

/** Who changed this last, and when (from the newest revision). */
export async function lastChange(type: RevisionType, key: string): Promise<{ userName: string; createdAt: string; action: RevisionAction } | null> {
  const row = await first<{ user_name: string; created_at: string; action: RevisionAction }>(
    "SELECT user_name, created_at, action FROM content_revisions WHERE entity_type = ? AND entity_key = ? ORDER BY id DESC LIMIT 1",
    type,
    key,
  );
  return row ? { userName: row.user_name, createdAt: row.created_at, action: row.action } : null;
}

// Compliance state is decided only by an owner's review, never by restoring an
// old version: otherwise a version saved while a product was cleared would bring
// "cleared" and "Available" back after the owner reopened its file.
const NEVER_RESTORED = new Set(["id", "created_at", "author_id", "compliance_cleared", "availability", "published", "hidden"]);

/**
 * Restores a version. Articles, products, FAQs and announcements get the old
 * content back but keep their current published/hidden state; one that had
 * been deleted comes back hidden. Page text comes back as a draft.
 * Returns where to go next.
 */
export async function restoreRevision(request: Request, actor: AdminUser, revisionId: number): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  assertCan(actor, "content.write");
  const rev = await getRevision(actor, revisionId);
  if (!rev) return { ok: false, error: "That version no longer exists." };

  if (rev.type === "page") {
    const definition = findContent(rev.key);
    if (!definition) return { ok: false, error: "That page can no longer be edited." };
    const values = rev.snapshot as Record<string, string>;
    const defaults = defaultsOf(definition);
    const now = nowIso();
    const statements: Statement[] = [{ sql: "DELETE FROM content_drafts WHERE page = ?", args: [rev.key] }];
    // A draft is a complete picture of the page: every field, including ones the version left at the built-in text.
    for (const key of Object.keys(definition.fields)) {
      statements.push({
        sql: "INSERT INTO content_drafts (page, key, value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)",
        args: [rev.key, key, typeof values[key] === "string" ? values[key] : defaults[key], actor.id, now],
      });
    }
    await transaction(statements);
    await recordActivity(request, actor, "restored", "content", rev.key, `Restored an earlier version of the “${definition.title}” text as a draft.`);
    return { ok: true, to: `/admin/content/${rev.key}?restored=1` };
  }

  if (rev.type === "seo") return { ok: false, error: "Search & sharing text is restored by editing it." };
  const t = TABLE[rev.type];
  if (!t) return { ok: false, error: "That kind of record cannot be restored." };
  const columns = (await all<{ name: string }>(`SELECT name FROM pragma_table_info('${t.table}')`)).map((c) => c.name);
  const usable = columns.filter((c) => !NEVER_RESTORED.has(c) && c !== t.live && c !== "updated_at" && c in rev.snapshot);
  const id = Number(rev.key);
  const exists = await first<{ id: number }>(`SELECT id FROM ${t.table} WHERE id = ?`, id);
  const now = nowIso();
  if (exists) {
    if (usable.length) {
      await run(`UPDATE ${t.table} SET ${usable.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, ...usable.map((c) => rev.snapshot[c]), now, id);
    }
  } else {
    // Bring it back hidden, under its old id where possible. A clashing web address gets a suffix.
    const snap = { ...rev.snapshot };
    if ("slug" in snap && (await first(`SELECT id FROM ${t.table} WHERE slug = ?`, snap.slug))) snap.slug = `${String(snap.slug)}-restored-${Date.now().toString(36)}`;
    const insertCols = ["id", ...usable, t.live, "created_at", "updated_at", ...(columns.includes("author_id") && "author_id" in snap ? ["author_id"] : [])];
    const values = [id, ...usable.map((c) => snap[c]), null, String(snap.created_at ?? now), now, ...(columns.includes("author_id") && "author_id" in snap ? [snap.author_id ?? null] : [])];
    const placeholders = insertCols.map((c) => (c === t.live ? t.hidden : "?"));
    await run(`INSERT INTO ${t.table} (${insertCols.join(", ")}) VALUES (${placeholders.join(", ")})`, ...values.filter((_, i) => insertCols[i] !== t.live));
  }
  await recordRevision(actor, rev.type, rev.key, "restored");
  await recordActivity(request, actor, "restored", rev.type, rev.key, `Restored an earlier version of “${rev.title}”${exists ? "" : " (it had been deleted; it is back but hidden)"}.`);
  const to = rev.type === "news" ? `/admin/news/${id}` : rev.type === "product" ? `/admin/products/${id}` : rev.type === "faq" ? "/admin/faqs" : "/admin/announcements";
  return { ok: true, to: `${to}${to.includes("?") ? "&" : "?"}restored=1` };
}

// ── Page-text drafts ─────────────────────────────────────────────────────────

/** The page's draft, if any: every field's draft wording. */
export async function getDraft(page: string): Promise<{ values: Record<string, string>; updatedAt: string; updatedBy: string | null } | null> {
  const rows = await all<{ key: string; value: string; updated_at: string; name: string | null }>(
    "SELECT d.key, d.value, d.updated_at, u.name FROM content_drafts d LEFT JOIN users u ON u.id = d.updated_by WHERE d.page = ? ORDER BY d.updated_at DESC",
    page,
  );
  if (!rows.length) return null;
  return { values: Object.fromEntries(rows.map((r) => [r.key, r.value])), updatedAt: rows[0].updated_at, updatedBy: rows[0].name };
}

export async function discardDraft(request: Request, actor: AdminUser, page: string): Promise<void> {
  assertCan(actor, "content.write");
  const definition = findContent(page);
  if (!definition) return;
  await run("DELETE FROM content_drafts WHERE page = ?", page);
  await recordActivity(request, actor, "discarded", "content", page, `Discarded the unpublished changes to “${definition.title}”.`);
}

/** Puts the draft live: drafts become the published text (built-in wording stays unstored), then the draft is cleared. */
export async function publishDraft(request: Request, actor: AdminUser, page: string): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  assertCan(actor, "content.write");
  const definition = findContent(page);
  if (!definition) return { ok: false, error: "That page cannot be edited here." };
  const draft = await getDraft(page);
  if (!draft) return { ok: false, error: "There are no unpublished changes to publish." };
  const now = nowIso();
  const statements: Statement[] = [];
  for (const [key, field] of Object.entries(definition.fields)) {
    if (!(key in draft.values)) continue;
    const value = draft.values[key];
    if (!value || value === field.default) statements.push({ sql: "DELETE FROM content_overrides WHERE page = ? AND key = ?", args: [page, key] });
    else
      statements.push({
        sql: `INSERT INTO content_overrides (page, key, value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
              ON CONFLICT (page, key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        args: [page, key, value, actor.id, now],
      });
  }
  statements.push({ sql: "DELETE FROM content_drafts WHERE page = ?", args: [page] });
  await transaction(statements);
  await recordRevision(actor, "page", page, "published", await publishedValues(page), definition.title);
  await recordActivity(request, actor, "published", "content", page, `Published the text of “${definition.title}”.`);
  return { ok: true, changed: statements.length - 1 };
}

/** The live wording of every field of a page (built-in text with published edits). */
export async function publishedValues(page: string): Promise<Record<string, string>> {
  const definition = findContent(page);
  if (!definition) return {};
  const rows = await all<{ key: string; value: string }>("SELECT key, value FROM content_overrides WHERE page = ?", page);
  return { ...defaultsOf(definition), ...Object.fromEntries(rows.filter((r) => r.key in definition.fields).map((r) => [r.key, r.value])) };
}

/** Whether this request may see unpublished content (signed-in team member with content access asking for a preview). */
export async function previewAllowed(request: Request): Promise<boolean> {
  const url = new URL(request.url);
  if (url.searchParams.get("preview") !== "draft") return false;
  const user = await getUser(request);
  return Boolean(user && can(user, "content.read"));
}

// ── SEO & sharing ────────────────────────────────────────────────────────────

export type SeoType = "page" | "news" | "product";
export type Seo = { title: string; description: string; imageMediaId: number | null; imageAlt: string; imageUrl: string | null };

/** Public pages that can have their own search & sharing text. */
export const SEO_PAGES: { path: string; label: string }[] = [
  { path: "/", label: "Home" },
  { path: "/about", label: "About" },
  { path: "/products", label: "Products" },
  { path: "/cultivation", label: "Cultivation" },
  { path: "/partnerships", label: "Partnerships" },
  { path: "/investors", label: "Investors" },
  { path: "/community", label: "Community" },
  { path: "/news", label: "News" },
  { path: "/careers", label: "Careers" },
  { path: "/contact", label: "Contact" },
  { path: "/faq", label: "FAQ" },
  { path: "/press", label: "Press" },
];

export async function getSeo(type: SeoType, key: string): Promise<Seo | null> {
  const row = await first<{ title: string; description: string; image_media_id: number | null; image_alt: string; public_id: string | null; filename: string | null }>(
    `SELECT s.title, s.description, s.image_media_id, s.image_alt, m.public_id, m.filename FROM seo_overrides s LEFT JOIN media m ON m.id = s.image_media_id
     WHERE s.entity_type = ? AND s.entity_key = ?`,
    type,
    key,
  );
  if (!row || (!row.title && !row.description && !row.image_media_id)) return null;
  return { title: row.title, description: row.description, imageMediaId: row.image_media_id, imageAlt: row.image_alt, imageUrl: row.public_id ? `/media/${row.public_id}` : null };
}

export type SeoInput = { title: string; description: string; imageMediaId: string; imageAlt: string };

export async function saveSeo(request: Request, actor: AdminUser, type: SeoType, key: string, input: SeoInput): Promise<{ ok: true } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "content.write");
  const errors: FormErrors = {};
  const title = input.title.trim();
  const description = input.description.replace(/\s+/g, " ").trim();
  if (title.length > 70) errors.seoTitle = `Keep the search title to 70 characters or fewer (it is ${title.length}); search engines cut longer ones.`;
  if (description.length > 200) errors.seoDescription = `Keep the description to 200 characters or fewer (it is ${description.length}).`;
  let imageMediaId: number | null = null;
  if (/^\d+$/.test(input.imageMediaId)) {
    const media = await first<{ kind: string }>("SELECT kind FROM media WHERE id = ?", Number(input.imageMediaId));
    if (!media) errors.seoImage = "That image no longer exists.";
    else if (media.kind !== "image") errors.seoImage = "Choose an image (not a PDF).";
    else imageMediaId = Number(input.imageMediaId);
  }
  const imageAlt = input.imageAlt.trim().slice(0, 200);
  if (imageMediaId && !imageAlt) errors.seoImageAlt = "Describe the share image in a few words.";
  if (Object.keys(errors).length) return { ok: false, errors };
  if (!title && !description && !imageMediaId) {
    await run("DELETE FROM seo_overrides WHERE entity_type = ? AND entity_key = ?", type, key);
  } else {
    await run(
      `INSERT INTO seo_overrides (entity_type, entity_key, title, description, image_media_id, image_alt, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (entity_type, entity_key) DO UPDATE SET title = excluded.title, description = excluded.description, image_media_id = excluded.image_media_id,
         image_alt = excluded.image_alt, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      type,
      key,
      title,
      description,
      imageMediaId,
      imageAlt,
      actor.id,
      nowIso(),
    );
  }
  await recordRevision(actor, "seo", `${type}:${key}`, "saved", { title, description, imageMediaId, imageAlt }, `${type} ${key}`);
  await recordActivity(request, actor, "updated", "seo", `${type}:${key}`, `Updated the search & sharing text for ${type === "page" ? key : `${type} #${key}`}.`);
  return { ok: true };
}

export async function seoImageChoices(): Promise<{ id: number; label: string }[]> {
  return all<{ id: number; label: string }>("SELECT id, filename AS label FROM media WHERE kind = 'image' ORDER BY created_at DESC LIMIT 300");
}
