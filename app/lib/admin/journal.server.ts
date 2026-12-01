// The company journal: a dated record of milestones, decisions, meetings and
// lessons, so the company's history is written down as it happens. Entries
// marked "owners only" are visible to owners alone.

import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import { JOURNAL_CATEGORIES, JOURNAL_CATEGORY_LABELS, type JournalCategory } from "~/lib/admin/company";
import { type FormErrors } from "~/lib/admin/forms";
import { deleteAttachmentsOf, likePattern, PAGE_SIZE, pagesFor, parseDate, todayInCompanyZone } from "~/lib/admin/records.server";

export type JournalEntry = {
  id: number;
  entryDate: string;
  title: string;
  category: JournalCategory;
  body: string;
  tags: string[];
  visibility: "team" | "owners";
  archived: boolean;
  authorName: string | null;
  createdAt: string;
  updatedAt: string;
};

type Row = {
  id: number;
  entry_date: string;
  title: string;
  category: JournalCategory;
  body: string;
  tags: string;
  visibility: "team" | "owners";
  archived: number;
  author_name: string | null;
  created_at: string;
  updated_at: string;
};

const SELECT = `SELECT j.id, j.entry_date, j.title, j.category, j.body, j.tags, j.visibility, j.archived, u.name AS author_name, j.created_at, j.updated_at
  FROM journal_entries j LEFT JOIN users u ON u.id = j.created_by`;

const toEntry = (r: Row): JournalEntry => ({
  id: r.id,
  entryDate: r.entry_date,
  title: r.title,
  category: r.category,
  body: r.body,
  tags: r.tags ? r.tags.split(",").filter(Boolean) : [],
  visibility: r.visibility,
  archived: r.archived === 1,
  authorName: r.author_name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** "owners only" entries are hidden from everyone without that clearance. */
const visibleTo = (actor: AdminUser) => (can(actor, "documents.restricted") ? "" : " AND j.visibility = 'team'");

export function normaliseTags(input: string): string[] {
  return [...new Set(input.split(",").map((t) => t.trim().toLowerCase().replace(/[^a-z0-9 -]/g, "").slice(0, 30)).filter(Boolean))].slice(0, 12);
}

export type JournalFilter = { q: string; category: string; year: string; tag: string; archived: boolean; page: number };

export async function listJournal(actor: AdminUser, filter: JournalFilter): Promise<{ entries: JournalEntry[]; total: number; pages: number; years: string[] }> {
  assertCan(actor, "journal.read");
  const where = [`j.archived = ?${visibleTo(actor)}`];
  const args: unknown[] = [filter.archived ? 1 : 0];
  if ((JOURNAL_CATEGORIES as readonly string[]).includes(filter.category)) {
    where.push("j.category = ?");
    args.push(filter.category);
  }
  if (/^\d{4}$/.test(filter.year)) {
    where.push("substr(j.entry_date, 1, 4) = ?");
    args.push(filter.year);
  }
  if (filter.tag) {
    where.push("(',' || j.tags || ',') LIKE ? ESCAPE '\\'");
    args.push(`%,${filter.tag.replace(/[\\%_]/g, (c) => `\\${c}`)},%`);
  }
  if (filter.q) {
    where.push("(j.title LIKE ? ESCAPE '\\' OR j.body LIKE ? ESCAPE '\\' OR j.tags LIKE ? ESCAPE '\\')");
    args.push(likePattern(filter.q), likePattern(filter.q), likePattern(filter.q));
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;
  const total = (await first<{ n: number }>(`SELECT COUNT(*) n FROM journal_entries j ${whereSql}`, ...args))?.n ?? 0;
  const rows = await all<Row>(`${SELECT} ${whereSql} ORDER BY j.entry_date DESC, j.id DESC LIMIT ? OFFSET ?`, ...args, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE);
  const years = await all<{ y: string }>(`SELECT DISTINCT substr(entry_date, 1, 4) AS y FROM journal_entries j WHERE 1 = 1${visibleTo(actor)} ORDER BY y DESC`);
  return { entries: rows.map(toEntry), total, pages: pagesFor(total), years: years.map((y) => y.y) };
}

export async function getJournalEntry(actor: AdminUser, id: number): Promise<JournalEntry | null> {
  assertCan(actor, "journal.read");
  const row = await first<Row>(`${SELECT} WHERE j.id = ?${visibleTo(actor)}`, id);
  return row ? toEntry(row) : null;
}

export type JournalInput = { entryDate: string; title: string; category: string; body: string; tags: string; visibility: string };

export async function saveJournalEntry(request: Request, actor: AdminUser, id: number | null, input: JournalInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "journal.write");
  const errors: FormErrors = {};
  const date = parseDate(input.entryDate);
  if (!date) errors.entryDate = "Choose the date this happened.";
  const title = input.title.trim();
  if (title.length < 2 || title.length > 200) errors.title = "Give the entry a title (up to 200 characters).";
  const category = (JOURNAL_CATEGORIES as readonly string[]).includes(input.category) ? (input.category as JournalCategory) : null;
  if (!category) errors.category = "Choose a category.";
  const body = input.body.trim();
  if (body.length > 20000) errors.body = "The entry can be up to 20,000 characters.";
  let visibility: "team" | "owners" = input.visibility === "owners" ? "owners" : "team";
  // Only someone who can see "owners only" entries may write one.
  if (visibility === "owners" && !can(actor, "documents.restricted")) visibility = "team";
  if (Object.keys(errors).length || !date || !category) return { ok: false, errors };
  const tags = normaliseTags(input.tags).join(",");
  const now = nowIso();

  if (id === null) {
    const created = await run(
      "INSERT INTO journal_entries (entry_date, title, category, body, tags, visibility, archived, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)",
      date,
      title,
      category,
      body,
      tags,
      visibility,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "journal", String(created.id), `Wrote the journal entry “${title}” (${JOURNAL_CATEGORY_LABELS[category]}).`);
    return { ok: true, id: created.id };
  }
  const existing = await getJournalEntry(actor, id);
  if (!existing) return { ok: false, errors: { form: "This entry no longer exists." } };
  await run(
    "UPDATE journal_entries SET entry_date = ?, title = ?, category = ?, body = ?, tags = ?, visibility = ?, updated_at = ? WHERE id = ?",
    date,
    title,
    category,
    body,
    tags,
    visibility,
    now,
    id,
  );
  await recordActivity(request, actor, "updated", "journal", String(id), `Edited the journal entry “${title}”.`);
  return { ok: true, id };
}

export async function setJournalArchived(request: Request, actor: AdminUser, id: number, archived: boolean): Promise<boolean> {
  assertCan(actor, "journal.write");
  const entry = await getJournalEntry(actor, id);
  if (!entry) return false;
  await run("UPDATE journal_entries SET archived = ?, updated_at = ? WHERE id = ?", archived ? 1 : 0, nowIso(), id);
  await recordActivity(request, actor, archived ? "archived" : "restored", "journal", String(id), `${archived ? "Archived" : "Restored"} the journal entry “${entry.title}”.`);
  return true;
}

export async function deleteJournalEntry(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "journal.write");
  const entry = await getJournalEntry(actor, id);
  if (!entry) return false;
  await deleteAttachmentsOf("journal", id);
  await run("DELETE FROM journal_entries WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "journal", String(id), `Deleted the journal entry “${entry.title}”.`);
  return true;
}

/** The latest entries and milestones, for the dashboard. */
export async function recentJournal(actor: AdminUser, limit = 5): Promise<JournalEntry[] | null> {
  if (!can(actor, "journal.read")) return null;
  const rows = await all<Row>(`${SELECT} WHERE j.archived = 0${visibleTo(actor)} ORDER BY j.entry_date DESC, j.id DESC LIMIT ?`, limit);
  return rows.map(toEntry);
}

export const journalToday = () => todayInCompanyZone();
