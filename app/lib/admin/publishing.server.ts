// Admin: news, announcements, FAQs and editable page text.
// Every function checks the signed-in user's permission before doing anything.

import { EDITABLE_CONTENT, findContent } from "~/content";
import {
  complianceWarnings,
  linkProblem,
  required,
  tooLong,
  type FormErrors,
  type SaveResult,
} from "~/lib/admin/forms";
import { assertCan, recordActivity, type AdminUser } from "~/lib/auth.server";
import { defaultsOf, type ContentDefinition } from "~/lib/content";
import { getDraft, recordRevision } from "~/lib/admin/content-workflow.server";
import { NEWS_SELECT, toAnnouncement, toNewsPost, type NewsRow } from "~/lib/data.server";
import { all, first, nowIso, run, transaction, type Statement } from "~/lib/db.server";
import { NEWS_CATEGORIES, slugify, type Announcement, type Faq, type NewsCategory, type NewsPost } from "~/lib/types";

// ── News ─────────────────────────────────────────────────────────────────────

export type AdminNewsPost = NewsPost & { coverMediaId: number | null };
type AdminNewsRow = NewsRow & { cover_media_id: number | null };

const ADMIN_NEWS_SELECT = NEWS_SELECT.replace("SELECT n.id,", "SELECT n.cover_media_id, n.id,");

export async function listNewsAdmin(actor: AdminUser, filter: { q?: string; status?: string } = {}): Promise<AdminNewsPost[]> {
  assertCan(actor, "content.read");
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.q) {
    const like = `%${filter.q.replace(/[%_]/g, "")}%`;
    where.push("(n.title LIKE ? OR n.excerpt LIKE ? OR n.body LIKE ?)");
    args.push(like, like, like);
  }
  if (filter.status === "draft" || filter.status === "published") {
    where.push("n.status = ?");
    args.push(filter.status);
  }
  const rows = await all<AdminNewsRow>(
    `${ADMIN_NEWS_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY CASE n.status WHEN 'draft' THEN 0 ELSE 1 END, COALESCE(n.published_at, n.updated_at) DESC, n.id DESC`,
    ...args,
  );
  return rows.map((row) => ({ ...toNewsPost(row), coverMediaId: row.cover_media_id }));
}

export async function getNewsAdmin(actor: AdminUser, id: number): Promise<AdminNewsPost | null> {
  assertCan(actor, "content.read");
  const row = await first<AdminNewsRow>(`${ADMIN_NEWS_SELECT} WHERE n.id = ?`, id);
  return row ? { ...toNewsPost(row), coverMediaId: row.cover_media_id } : null;
}

export type NewsInput = {
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  body: string;
  coverMediaId: number | null;
  coverAlt: string;
  status: string;
  /** Optional publication date and time (ISO). Empty means "now" when publishing. */
  publishedAt: string;
};

export async function saveNewsPost(
  request: Request,
  actor: AdminUser,
  id: number | null,
  input: NewsInput,
): Promise<SaveResult> {
  assertCan(actor, "content.write");
  const errors: FormErrors = {};
  required(errors, "title", "Title", input.title);
  tooLong(errors, "title", "Title", input.title, 160);
  tooLong(errors, "excerpt", "Summary", input.excerpt, 320);
  tooLong(errors, "body", "Article text", input.body, 30000);
  tooLong(errors, "coverAlt", "Image description", input.coverAlt, 200);
  if (!(NEWS_CATEGORIES as readonly string[]).includes(input.category)) errors.category = "Choose a category.";
  if (input.status !== "draft" && input.status !== "published") errors.status = "Choose draft or published.";
  if (input.status === "published") {
    if (!input.excerpt) errors.excerpt = "A published article needs a short summary.";
    if (input.body.length < 40) errors.body = "A published article needs its text (at least a couple of sentences).";
  }

  const slug = slugify(input.slug || input.title);
  if (!slug) errors.slug = "The web address needs at least one letter or number.";
  else if (await first<{ id: number }>("SELECT id FROM news_posts WHERE slug = ? AND id IS NOT ?", slug, id)) {
    errors.slug = "Another article already uses this web address.";
  }
  if (input.coverMediaId !== null) {
    if (!(await first<{ id: number }>("SELECT id FROM media WHERE id = ?", input.coverMediaId))) {
      errors.coverMediaId = "That image no longer exists.";
    } else if (!input.coverAlt) {
      errors.coverAlt = "Describe the image in a few words, for people who cannot see it.";
    }
  }

  let publishedAt: string | null = null;
  if (input.publishedAt) {
    const parsed = new Date(input.publishedAt);
    if (Number.isNaN(parsed.getTime())) errors.publishedAt = "Enter a valid date and time.";
    else publishedAt = parsed.toISOString();
  }

  const existing = id === null ? null : await first<{ status: string; published_at: string | null }>(
    "SELECT status, published_at FROM news_posts WHERE id = ?",
    id,
  );
  if (id !== null && !existing) errors.form = "This article no longer exists.";
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = nowIso();
  if (input.status === "published") publishedAt ??= existing?.published_at ?? now;
  else publishedAt ??= existing?.published_at ?? null;

  const values = [
    slug,
    input.title,
    input.category as NewsCategory,
    input.excerpt,
    input.body,
    input.coverMediaId,
    input.coverMediaId === null ? "" : input.coverAlt,
    input.status,
    publishedAt,
  ];
  let savedId = id;
  if (id === null) {
    savedId = (
      await run(
        `INSERT INTO news_posts (slug, title, category, excerpt, body, cover_media_id, cover_alt, status, published_at,
                                 author_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ...values,
        actor.id,
        now,
        now,
      )
    ).id;
  } else {
    await run(
      `UPDATE news_posts SET slug = ?, title = ?, category = ?, excerpt = ?, body = ?, cover_media_id = ?, cover_alt = ?,
                             status = ?, published_at = ?, updated_at = ?
       WHERE id = ?`,
      ...values,
      now,
      id,
    );
  }
  await recordActivity(
    request,
    actor,
    id === null ? "created" : "updated",
    "news",
    String(savedId),
    `${id === null ? "Wrote" : "Updated"} article “${input.title}” (${input.status}).`,
  );
  const wasLive = existing?.status === "published";
  await recordRevision(actor, "news", String(savedId), id === null ? "created" : input.status === "published" && !wasLive ? "published" : input.status !== "published" && wasLive ? "hidden" : "saved");
  return { ok: true, id: savedId as number, warnings: complianceWarnings(input.title, input.excerpt, input.body) };
}

export async function deleteNewsPost(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "content.write");
  const row = await first<{ title: string }>("SELECT title FROM news_posts WHERE id = ?", id);
  if (!row) return false;
  await recordRevision(actor, "news", String(id), "deleted");
  await run("DELETE FROM news_posts WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "news", String(id), `Deleted article “${row.title}”.`);
  return true;
}

// ── Announcements ────────────────────────────────────────────────────────────

export async function listAnnouncementsAdmin(actor: AdminUser): Promise<Announcement[]> {
  assertCan(actor, "content.read");
  const rows = await all<Parameters<typeof toAnnouncement>[0]>(
    "SELECT id, title, message, link_url, link_label, active, starts_at, ends_at, created_at FROM announcements ORDER BY active DESC, created_at DESC, id DESC",
  );
  return rows.map(toAnnouncement);
}

export type AnnouncementInput = {
  title: string;
  message: string;
  linkUrl: string;
  linkLabel: string;
  active: boolean;
  startsAt: string;
  endsAt: string;
};

function optionalIso(value: string, key: string, errors: FormErrors): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    errors[key] = "Enter a valid date and time.";
    return null;
  }
  return date.toISOString();
}

export async function saveAnnouncement(
  request: Request,
  actor: AdminUser,
  id: number | null,
  input: AnnouncementInput,
): Promise<SaveResult> {
  assertCan(actor, "content.write");
  const errors: FormErrors = {};
  required(errors, "title", "Title", input.title);
  tooLong(errors, "title", "Title", input.title, 80);
  tooLong(errors, "message", "Message", input.message, 240);
  tooLong(errors, "linkLabel", "Link text", input.linkLabel, 40);
  const link = linkProblem(input.linkUrl);
  if (link) errors.linkUrl = link;
  if (input.linkUrl && !input.linkLabel) errors.linkLabel = "Give the link some text, like “Read the update”.";
  const startsAt = optionalIso(input.startsAt, "startsAt", errors);
  const endsAt = optionalIso(input.endsAt, "endsAt", errors);
  if (startsAt && endsAt && endsAt <= startsAt) errors.endsAt = "The end must be after the start.";
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = nowIso();
  const values = [input.title, input.message, input.linkUrl || null, input.linkLabel || null, input.active ? 1 : 0, startsAt, endsAt];
  let savedId = id;
  if (id === null) {
    savedId = (
      await run(
        "INSERT INTO announcements (title, message, link_url, link_label, active, starts_at, ends_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ...values,
        now,
        now,
      )
    ).id;
  } else {
    const result = await run(
      "UPDATE announcements SET title = ?, message = ?, link_url = ?, link_label = ?, active = ?, starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?",
      ...values,
      now,
      id,
    );
    if (!result.changes) return { ok: false, errors: { form: "This announcement no longer exists." } };
  }
  await recordActivity(
    request,
    actor,
    id === null ? "created" : "updated",
    "announcement",
    String(savedId),
    `${id === null ? "Added" : "Updated"} announcement “${input.title}” (${input.active ? "on" : "off"}).`,
  );
  await recordRevision(actor, "announcement", String(savedId), id === null ? "created" : "saved");
  return { ok: true, id: savedId as number, warnings: complianceWarnings(input.title, input.message) };
}

export async function deleteAnnouncement(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "content.write");
  const row = await first<{ title: string }>("SELECT title FROM announcements WHERE id = ?", id);
  if (!row) return false;
  await recordRevision(actor, "announcement", String(id), "deleted");
  await run("DELETE FROM announcements WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "announcement", String(id), `Deleted announcement “${row.title}”.`);
  return true;
}

// ── FAQs ─────────────────────────────────────────────────────────────────────

export async function listFaqsAdmin(actor: AdminUser): Promise<Faq[]> {
  assertCan(actor, "content.read");
  const rows = await all<{ id: number; question: string; answer: string; sort_order: number; published: number }>(
    "SELECT id, question, answer, sort_order, published FROM faqs ORDER BY sort_order, id",
  );
  return rows.map((row) => ({
    id: row.id,
    question: row.question,
    answer: row.answer,
    sortOrder: row.sort_order,
    published: row.published === 1,
  }));
}

export type FaqInput = { question: string; answer: string; sortOrder: number; published: boolean };

export async function saveFaq(request: Request, actor: AdminUser, id: number | null, input: FaqInput): Promise<SaveResult> {
  assertCan(actor, "content.write");
  const errors: FormErrors = {};
  required(errors, "question", "Question", input.question);
  required(errors, "answer", "Answer", input.answer);
  tooLong(errors, "question", "Question", input.question, 200);
  tooLong(errors, "answer", "Answer", input.answer, 2000);
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = nowIso();
  let savedId = id;
  if (id === null) {
    savedId = (
      await run(
        "INSERT INTO faqs (question, answer, sort_order, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        input.question,
        input.answer,
        input.sortOrder,
        input.published ? 1 : 0,
        now,
        now,
      )
    ).id;
  } else {
    const result = await run(
      "UPDATE faqs SET question = ?, answer = ?, sort_order = ?, published = ?, updated_at = ? WHERE id = ?",
      input.question,
      input.answer,
      input.sortOrder,
      input.published ? 1 : 0,
      now,
      id,
    );
    if (!result.changes) return { ok: false, errors: { form: "This question no longer exists." } };
  }
  await recordActivity(
    request,
    actor,
    id === null ? "created" : "updated",
    "faq",
    String(savedId),
    `${id === null ? "Added" : "Updated"} FAQ “${input.question}”.`,
  );
  await recordRevision(actor, "faq", String(savedId), id === null ? "created" : "saved");
  return { ok: true, id: savedId as number, warnings: complianceWarnings(input.question, input.answer) };
}

export async function deleteFaq(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "content.write");
  const row = await first<{ question: string }>("SELECT question FROM faqs WHERE id = ?", id);
  if (!row) return false;
  await recordRevision(actor, "faq", String(id), "deleted");
  await run("DELETE FROM faqs WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "faq", String(id), `Deleted FAQ “${row.question}”.`);
  return true;
}

// ── Page text ────────────────────────────────────────────────────────────────

export type ContentPageSummary = { page: string; title: string; fieldCount: number; editedCount: number };

/** The pages whose text can be edited, with how many pieces have been changed from the built-in wording. */
export async function listContentPages(actor: AdminUser): Promise<ContentPageSummary[]> {
  assertCan(actor, "content.read");
  const rows = await all<{ page: string; n: number }>("SELECT page, COUNT(*) AS n FROM content_overrides GROUP BY page");
  const edited = Object.fromEntries(rows.map((row) => [row.page, row.n]));
  return EDITABLE_CONTENT.map((definition) => ({
    page: definition.page,
    title: definition.title,
    fieldCount: Object.keys(definition.fields).length,
    editedCount: edited[definition.page] ?? 0,
  }));
}

export type ContentForEdit = {
  definition: ContentDefinition;
  /** Wording to edit: the draft if there is one, otherwise the live text. */
  values: Record<string, string>;
  /** The live (published) wording of every field. */
  live: Record<string, string>;
  /** Keys whose live wording differs from the built-in. */
  edited: string[];
  /** Unpublished changes, if any: which fields differ from the live text, and when/who. */
  draft: { changed: string[]; updatedAt: string; updatedBy: string | null } | null;
};

export async function getContentForEdit(actor: AdminUser, page: string): Promise<ContentForEdit | null> {
  assertCan(actor, "content.read");
  const definition = findContent(page);
  if (!definition) return null;
  const rows = await all<{ key: string; value: string }>("SELECT key, value FROM content_overrides WHERE page = ?", page);
  const live: Record<string, string> = defaultsOf(definition);
  const edited: string[] = [];
  for (const row of rows) {
    if (row.key in definition.fields) {
      live[row.key] = row.value;
      edited.push(row.key);
    }
  }
  const draft = await getDraft(page);
  const values = draft ? { ...live, ...Object.fromEntries(Object.entries(draft.values).filter(([k]) => k in definition.fields)) } : { ...live };
  const changed = draft ? Object.keys(definition.fields).filter((k) => (values[k] || definition.fields[k].default) !== live[k]) : [];
  return { definition, values, live, edited, draft: draft && changed.length ? { changed, updatedAt: draft.updatedAt, updatedBy: draft.updatedBy } : null };
}

const CONTENT_LIMIT = { line: 300, block: 4000 };

/** Single-line fields lose their line breaks; long text keeps them. */
const oneLine = (multiline: boolean | undefined, value: string) => (multiline ? value : value.replace(/\s*\n\s*/g, " "));

/**
 * Saves a page's text AS A DRAFT. Nothing changes on the website until the
 * draft is published (content-workflow.server.ts publishDraft). An emptied
 * field means "use the built-in wording". All changes are saved together.
 */
export async function saveContent(
  request: Request,
  actor: AdminUser,
  page: string,
  submitted: Record<string, string>,
): Promise<SaveResult<{ changed: number }>> {
  assertCan(actor, "content.write");
  const definition = findContent(page);
  if (!definition) return { ok: false, errors: { form: "That page cannot be edited here." } };

  const errors: FormErrors = {};
  const statements: Statement[] = [];
  const texts: string[] = [];
  const now = nowIso();

  const current = await getContentForEdit(actor, page);
  for (const [key, field] of Object.entries(definition.fields)) {
    if (!(key in submitted)) continue;
    const value = oneLine(field.multiline, submitted[key]);
    const max = field.multiline ? CONTENT_LIMIT.block : CONTENT_LIMIT.line;
    if (value.length > max) {
      errors[key] = `${field.label} must be ${max} characters or fewer (it is ${value.length}).`;
      continue;
    }
    if (value) texts.push(value);
  }
  if (Object.keys(errors).length || !current) return { ok: false, errors };

  // The draft holds every field, so a preview shows the whole page as it will be.
  statements.push({ sql: "DELETE FROM content_drafts WHERE page = ?", args: [page] });
  for (const [key, field] of Object.entries(definition.fields)) {
    const raw = key in submitted ? oneLine(field.multiline, submitted[key]) : current.values[key];
    statements.push({
      sql: "INSERT INTO content_drafts (page, key, value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)",
      args: [page, key, raw || field.default, actor.id, now],
    });
  }
  await transaction(statements);
  const after = await getContentForEdit(actor, page);
  if (after && !after.draft) {
    // Nothing differs from the live text: no draft to keep.
    await run("DELETE FROM content_drafts WHERE page = ?", page);
  } else {
    await recordRevision(actor, "page", page, "draft", after?.values ?? {}, definition.title);
  }
  await recordActivity(request, actor, "updated", "content", page, `Saved a draft of the “${definition.title}” text (not published yet).`);
  return { ok: true, changed: after?.draft?.changed.length ?? 0, warnings: complianceWarnings(...texts) };
}
