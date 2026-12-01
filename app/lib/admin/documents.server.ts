// The Document Center: the company's papers in one private place. Each
// document is a record (category, status, version, review and expiry dates)
// with its current file; replacing the file keeps the previous one attached,
// so no version is lost. Restricted documents are visible to owners only.
// Nothing here is ever public: files are served by /admin/files/<id> after a
// permission check.

import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_STATUSES,
  type DocumentCategory,
  type DocumentStatus,
} from "~/lib/admin/company";
import { type FormErrors } from "~/lib/admin/forms";
import {
  addDays,
  deleteAttachmentsOf,
  likePattern,
  PAGE_SIZE,
  pagesFor,
  parseDate,
  storePrivateFile,
  todayInCompanyZone,
} from "~/lib/admin/records.server";

export type CompanyDocument = {
  id: number;
  title: string;
  description: string;
  category: DocumentCategory;
  status: DocumentStatus;
  version: string;
  reviewDate: string | null;
  expiryDate: string | null;
  restricted: boolean;
  file: { id: number; filename: string; contentType: string; size: number } | null;
  updatedAt: string;
  createdAt: string;
  /** Past its expiry date (whatever the status says). */
  expired: boolean;
  /** Review date reached, or marked "needs review". */
  reviewDue: boolean;
};

type Row = {
  id: number;
  title: string;
  description: string;
  category: DocumentCategory;
  status: DocumentStatus;
  version: string;
  review_date: string | null;
  expiry_date: string | null;
  restricted: number;
  file_id: number | null;
  filename: string | null;
  content_type: string | null;
  size: number | null;
  created_at: string;
  updated_at: string;
};

const SELECT = `SELECT d.id, d.title, d.description, d.category, d.status, d.version, d.review_date, d.expiry_date, d.restricted,
  d.file_id, f.filename, f.content_type, f.size, d.created_at, d.updated_at
  FROM documents d LEFT JOIN private_files f ON f.id = d.file_id`;

const toDocument = (r: Row, today: string): CompanyDocument => ({
  id: r.id,
  title: r.title,
  description: r.description,
  category: r.category,
  status: r.status,
  version: r.version,
  reviewDate: r.review_date,
  expiryDate: r.expiry_date,
  restricted: r.restricted === 1,
  file: r.file_id && r.filename ? { id: r.file_id, filename: r.filename, contentType: r.content_type ?? "", size: r.size ?? 0 } : null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  expired: Boolean(r.expiry_date && r.expiry_date < today && r.status !== "archived"),
  reviewDue: r.status === "needs_review" || Boolean(r.review_date && r.review_date <= today && r.status !== "archived"),
});

const visibleTo = (actor: AdminUser) => (can(actor, "documents.restricted") ? "" : " AND d.restricted = 0");

export type DocumentFilter = { q: string; category: string; status: string; attention: string; page: number };

export async function listDocuments(actor: AdminUser, filter: DocumentFilter): Promise<{ documents: CompanyDocument[]; total: number; pages: number }> {
  assertCan(actor, "documents.read");
  const today = todayInCompanyZone();
  const where = [`1 = 1${visibleTo(actor)}`];
  const args: unknown[] = [];
  if ((DOCUMENT_CATEGORIES as readonly string[]).includes(filter.category)) {
    where.push("d.category = ?");
    args.push(filter.category);
  }
  if ((DOCUMENT_STATUSES as readonly string[]).includes(filter.status)) {
    where.push("d.status = ?");
    args.push(filter.status);
  } else if (filter.status !== "all") where.push("d.status != 'archived'");
  if (filter.attention === "review") {
    where.push("(d.status = 'needs_review' OR (d.review_date IS NOT NULL AND d.review_date <= ? AND d.status != 'archived'))");
    args.push(addDays(today, 30));
  } else if (filter.attention === "expiring") {
    where.push("d.expiry_date IS NOT NULL AND d.expiry_date <= ? AND d.status != 'archived'");
    args.push(addDays(today, 60));
  }
  if (filter.q) {
    where.push("(d.title LIKE ? ESCAPE '\\' OR d.description LIKE ? ESCAPE '\\' OR f.filename LIKE ? ESCAPE '\\')");
    args.push(likePattern(filter.q), likePattern(filter.q), likePattern(filter.q));
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;
  const total = (await first<{ n: number }>(`SELECT COUNT(*) n FROM documents d LEFT JOIN private_files f ON f.id = d.file_id ${whereSql}`, ...args))?.n ?? 0;
  const rows = await all<Row>(`${SELECT} ${whereSql} ORDER BY d.category, d.title LIMIT ? OFFSET ?`, ...args, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE);
  return { documents: rows.map((r) => toDocument(r, today)), total, pages: pagesFor(total) };
}

export async function getDocument(actor: AdminUser, id: number): Promise<CompanyDocument | null> {
  assertCan(actor, "documents.read");
  const row = await first<Row>(`${SELECT} WHERE d.id = ?${visibleTo(actor)}`, id);
  return row ? toDocument(row, todayInCompanyZone()) : null;
}

export type DocumentInput = {
  title: string;
  description: string;
  category: string;
  status: string;
  version: string;
  reviewDate: string;
  expiryDate: string;
  restricted: boolean;
  file: unknown;
};

export async function saveDocument(request: Request, actor: AdminUser, id: number | null, input: DocumentInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "documents.write");
  const errors: FormErrors = {};
  const title = input.title.trim();
  if (title.length < 2 || title.length > 200) errors.title = "Give the document a title (up to 200 characters).";
  const description = input.description.trim();
  if (description.length > 4000) errors.description = "The description can be up to 4,000 characters.";
  const category = (DOCUMENT_CATEGORIES as readonly string[]).includes(input.category) ? (input.category as DocumentCategory) : null;
  if (!category) errors.category = "Choose a category.";
  const status = (DOCUMENT_STATUSES as readonly string[]).includes(input.status) ? (input.status as DocumentStatus) : null;
  if (!status) errors.status = "Choose a status.";
  const version = input.version.trim().slice(0, 40);
  const reviewDate = parseDate(input.reviewDate);
  if (reviewDate === undefined) errors.reviewDate = "Use a real date.";
  const expiryDate = parseDate(input.expiryDate);
  if (expiryDate === undefined) errors.expiryDate = "Use a real date.";
  // Only someone who can see restricted documents may mark one restricted (or lift it).
  const restricted = can(actor, "documents.restricted") ? input.restricted : false;
  const hasFile = input.file instanceof File && input.file.size > 0;
  if (id === null && !hasFile) errors.file = "Choose the file to upload.";
  if (Object.keys(errors).length || !category || !status) return { ok: false, errors };

  let fileId: number | null = null;
  if (hasFile) {
    const stored = await storePrivateFile(actor, input.file);
    if (!stored.ok) return { ok: false, errors: { file: stored.error } };
    fileId = stored.file.id;
  }
  const now = nowIso();

  if (id === null) {
    const created = await run(
      `INSERT INTO documents (title, description, category, status, version, review_date, expiry_date, restricted, file_id, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      title,
      description,
      category,
      status,
      version,
      reviewDate ?? null,
      expiryDate ?? null,
      restricted ? 1 : 0,
      fileId,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "uploaded", "document", String(created.id), `Added the document “${title}” (${DOCUMENT_CATEGORY_LABELS[category]}${restricted ? ", restricted" : ""}).`);
    return { ok: true, id: created.id };
  }

  const before = await getDocument(actor, id);
  if (!before) return { ok: false, errors: { form: "This document no longer exists." } };
  // A restricted document stays restricted unless someone cleared for it changes that.
  const keepRestricted = can(actor, "documents.restricted") ? restricted : before.restricted;
  await run(
    `UPDATE documents SET title = ?, description = ?, category = ?, status = ?, version = ?, review_date = ?, expiry_date = ?, restricted = ?, updated_at = ?${fileId ? ", file_id = ?" : ""} WHERE id = ?`,
    title,
    description,
    category,
    status,
    version,
    reviewDate ?? null,
    expiryDate ?? null,
    keepRestricted ? 1 : 0,
    now,
    ...(fileId ? [fileId] : []),
    id,
  );
  // The replaced file is kept as an attachment: the version history.
  if (fileId && before.file) {
    await run("INSERT INTO attachments (entity_type, entity_id, file_id, created_by, created_at) VALUES ('document', ?, ?, ?, ?)", id, before.file.id, actor.id, now);
  }
  await recordActivity(request, actor, "updated", "document", String(id), `Updated the document “${title}”${fileId ? " with a new file (previous version kept)" : ""}.`);
  return { ok: true, id };
}

export async function deleteDocument(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "documents.write");
  const doc = await getDocument(actor, id);
  if (!doc) return false;
  await deleteAttachmentsOf("document", id);
  await run("DELETE FROM documents WHERE id = ?", id);
  if (doc.file) {
    const stillUsed = await first("SELECT 1 FROM attachments WHERE file_id = ? UNION ALL SELECT 1 FROM documents WHERE file_id = ?", doc.file.id, doc.file.id);
    if (!stillUsed) await run("DELETE FROM private_files WHERE id = ?", doc.file.id);
  }
  await recordActivity(request, actor, "deleted", "document", String(id), `Deleted the document “${doc.title}” and its files.`);
  return true;
}

export type DocumentSummary = { total: number; reviewDue: number; expiringSoon: number; expired: number; attention: CompanyDocument[] };

/** For the dashboard: what needs review or is about to expire, counted from real documents. */
export async function documentSummary(actor: AdminUser): Promise<DocumentSummary | null> {
  if (!can(actor, "documents.read")) return null;
  const today = todayInCompanyZone();
  const counts = await first<{ total: number; review: number; soon: number; expired: number }>(
    `SELECT COUNT(*) AS total,
       SUM(d.status = 'needs_review' OR (d.review_date IS NOT NULL AND d.review_date <= ? AND d.status != 'archived')) AS review,
       SUM(d.expiry_date IS NOT NULL AND d.expiry_date >= ? AND d.expiry_date <= ? AND d.status != 'archived') AS soon,
       SUM(d.expiry_date IS NOT NULL AND d.expiry_date < ? AND d.status != 'archived') AS expired
     FROM documents d WHERE d.status != 'archived'${visibleTo(actor)}`,
    today,
    today,
    addDays(today, 60),
    today,
  );
  const rows = await all<Row>(
    `${SELECT} WHERE d.status != 'archived'${visibleTo(actor)}
       AND (d.status = 'needs_review' OR (d.review_date IS NOT NULL AND d.review_date <= ?) OR (d.expiry_date IS NOT NULL AND d.expiry_date <= ?))
     ORDER BY COALESCE(d.expiry_date, d.review_date) LIMIT 5`,
    addDays(today, 30),
    addDays(today, 60),
  );
  return {
    total: counts?.total ?? 0,
    reviewDue: counts?.review ?? 0,
    expiringSoon: counts?.soon ?? 0,
    expired: counts?.expired ?? 0,
    attention: rows.map((r) => toDocument(r, today)),
  };
}
