// The company calendar: its own events (one-off or repeating) plus every dated
// item from the other modules the person may see (task due dates, document
// reviews and expiries, contact and vendor follow-ups, compliance deadlines and
// reviews, asset warranties and maintenance, risk reviews, incident
// follow-ups). Nothing is copied: each item is read from its own record, so
// the calendar can never disagree with the module it came from.

import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import type { FormErrors } from "~/lib/admin/forms";
import { EVENT_CATEGORIES, EVENT_CATEGORY_LABELS, RECURRENCES, type EventCategory, type Recurrence } from "~/lib/admin/operations";
import { addDays, deleteAttachmentsOf, parseDate, todayInCompanyZone } from "~/lib/admin/records.server";

import type { CalendarSource } from "~/lib/admin/operations";
export { SOURCE_LABELS, type CalendarSource } from "~/lib/admin/operations";

export type CalendarItem = {
  key: string;
  date: string;
  time: string | null;
  title: string;
  source: CalendarSource;
  label: string;
  href: string;
  overdue: boolean;
  repeats: boolean;
};

export type CalendarEvent = {
  id: number;
  title: string;
  category: EventCategory;
  date: string;
  time: string | null;
  endDate: string | null;
  recurrence: Recurrence;
  repeatUntil: string | null;
  location: string;
  notes: string;
  updatedAt: string;
};

type EventRow = {
  id: number;
  title: string;
  category: EventCategory;
  event_date: string;
  event_time: string | null;
  end_date: string | null;
  recurrence: Recurrence;
  repeat_until: string | null;
  location: string;
  notes: string;
  updated_at: string;
};

const toEvent = (r: EventRow): CalendarEvent => ({
  id: r.id,
  title: r.title,
  category: r.category,
  date: r.event_date,
  time: r.event_time,
  endDate: r.end_date,
  recurrence: r.recurrence,
  repeatUntil: r.repeat_until,
  location: r.location,
  notes: r.notes,
  updatedAt: r.updated_at,
});

function addMonths(iso: string, months: number, anchorDay: number): string {
  const [y, m] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(anchorDay, last)).padStart(2, "0")}`;
}

/** The dates an event falls on between from and to (inclusive). Monthly on the 31st falls on the last day of shorter months. */
export function occurrences(e: { date: string; recurrence: Recurrence; repeatUntil: string | null }, from: string, to: string): string[] {
  if (e.recurrence === "none") return e.date >= from && e.date <= to ? [e.date] : [];
  const out: string[] = [];
  const stop = e.repeatUntil && e.repeatUntil < to ? e.repeatUntil : to;
  const anchorDay = Number(e.date.slice(8, 10));
  let d = e.date;
  for (let i = 0; i < 2000 && d <= stop; i++) {
    if (d >= from) out.push(d);
    d = e.recurrence === "weekly" ? addDays(e.date, 7 * (i + 1)) : e.recurrence === "monthly" ? addMonths(e.date, i + 1, anchorDay) : addMonths(e.date, 12 * (i + 1), anchorDay);
  }
  return out;
}

/** Everything on the calendar between two dates that this person may see. */
export async function calendarItems(actor: AdminUser, from: string, to: string): Promise<CalendarItem[]> {
  assertCan(actor, "tasks.read");
  const today = todayInCompanyZone();
  const items: CalendarItem[] = [];
  const push = (i: Omit<CalendarItem, "key" | "overdue"> & { done?: boolean }) =>
    items.push({ ...i, key: `${i.source}-${i.href}-${i.date}-${i.title}`, overdue: !i.done && i.date < today });

  const events = await all<EventRow>("SELECT * FROM calendar_events WHERE event_date <= ? AND (recurrence != 'none' OR event_date >= ?)", to, from);
  for (const e of events.map(toEvent)) {
    for (const date of occurrences(e, from, to)) {
      push({ date, time: e.time, title: e.title, source: "event", label: EVENT_CATEGORY_LABELS[e.category], href: `/admin/calendar/${e.id}`, repeats: e.recurrence !== "none", done: true });
    }
  }

  const tasks = await all<{ id: number; title: string; due_date: string; status: string }>(
    "SELECT id, title, due_date, status FROM tasks WHERE due_date BETWEEN ? AND ? AND status NOT IN ('cancelled')",
    from,
    to,
  );
  for (const t of tasks) push({ date: t.due_date, time: null, title: t.title, source: "task", label: t.status === "completed" ? "Task (done)" : "Task due", href: `/admin/tasks/${t.id}`, repeats: false, done: t.status === "completed" });

  if (can(actor, "documents.read")) {
    const restricted = can(actor, "documents.restricted") ? "" : "AND restricted = 0";
    const docs = await all<{ id: number; title: string; review_date: string | null; expiry_date: string | null }>(
      `SELECT id, title, review_date, expiry_date FROM documents WHERE status != 'archived' ${restricted} AND ((review_date BETWEEN ? AND ?) OR (expiry_date BETWEEN ? AND ?))`,
      from,
      to,
      from,
      to,
    );
    for (const d of docs) {
      if (d.review_date && d.review_date >= from && d.review_date <= to) push({ date: d.review_date, time: null, title: d.title, source: "document", label: "Document review", href: `/admin/documents/${d.id}`, repeats: false });
      if (d.expiry_date && d.expiry_date >= from && d.expiry_date <= to) push({ date: d.expiry_date, time: null, title: d.title, source: "document", label: "Document expires", href: `/admin/documents/${d.id}`, repeats: false });
    }
  }

  if (can(actor, "contacts.read")) {
    const f = await all<{ kind: string; id: number; name: string; date: string }>(
      `SELECT 'contact' AS kind, id, name, follow_up_date AS date FROM contacts WHERE follow_up_date BETWEEN ? AND ? AND relationship != 'archived'
       UNION ALL SELECT 'vendor', id, name, follow_up_date FROM vendors WHERE follow_up_date BETWEEN ? AND ? AND status != 'archived'`,
      from,
      to,
      from,
      to,
    );
    for (const x of f) push({ date: x.date, time: null, title: x.name, source: "follow_up", label: x.kind === "vendor" ? "Vendor follow-up" : "Contact follow-up", href: `/admin/${x.kind}s/${x.id}`, repeats: false });
  }

  if (can(actor, "operations.read")) {
    const comp = await all<{ id: number; requirement: string; deadline: string | null; review_date: string | null; status: string }>(
      "SELECT id, requirement, deadline, review_date, status FROM compliance_items WHERE (deadline BETWEEN ? AND ?) OR (review_date BETWEEN ? AND ?)",
      from,
      to,
      from,
      to,
    );
    for (const c of comp) {
      const done = ["verified", "complete", "not_applicable"].includes(c.status);
      if (c.deadline && c.deadline >= from && c.deadline <= to) push({ date: c.deadline, time: null, title: c.requirement, source: "compliance", label: "Compliance deadline", href: `/admin/compliance/${c.id}`, repeats: false, done });
      if (c.review_date && c.review_date >= from && c.review_date <= to) push({ date: c.review_date, time: null, title: c.requirement, source: "compliance", label: "Compliance review", href: `/admin/compliance/${c.id}`, repeats: false });
    }
    const warranties = await all<{ id: number; name: string; warranty_until: string }>(
      "SELECT id, name, warranty_until FROM assets WHERE warranty_until BETWEEN ? AND ? AND status NOT IN ('retired','disposed')",
      from,
      to,
    );
    for (const a of warranties) push({ date: a.warranty_until, time: null, title: a.name, source: "asset", label: "Warranty ends", href: `/admin/assets/${a.id}`, repeats: false, done: true });
    const maint = await all<{ id: number; name: string; next_due: string }>(
      `SELECT a.id, a.name, m.next_due FROM asset_maintenance m JOIN assets a ON a.id = m.asset_id
       WHERE m.next_due BETWEEN ? AND ? AND a.status NOT IN ('retired','disposed')
       AND m.id = (SELECT m2.id FROM asset_maintenance m2 WHERE m2.asset_id = a.id ORDER BY m2.done_on DESC, m2.id DESC LIMIT 1)`,
      from,
      to,
    );
    for (const m of maint) push({ date: m.next_due, time: null, title: m.name, source: "asset", label: "Maintenance due", href: `/admin/assets/${m.id}`, repeats: false });
    const risks = await all<{ id: number; title: string; review_date: string }>("SELECT id, title, review_date FROM risks WHERE review_date BETWEEN ? AND ? AND status != 'closed'", from, to);
    for (const r of risks) push({ date: r.review_date, time: null, title: r.title, source: "risk", label: "Risk review", href: `/admin/risks/${r.id}`, repeats: false });
    const inc = await all<{ id: number; title: string; follow_up_date: string; status: string }>(
      "SELECT id, title, follow_up_date, status FROM incidents WHERE follow_up_date BETWEEN ? AND ?",
      from,
      to,
    );
    for (const i of inc) push({ date: i.follow_up_date, time: null, title: i.title, source: "incident", label: "Incident follow-up", href: `/admin/incidents/${i.id}`, repeats: false, done: i.status === "resolved" || i.status === "closed" });
    // Licenses, inspections, corrective actions and regulatory changes (Compliance Command Center).
    const { complianceDeadlines } = await import("~/lib/admin/compliance-center.server");
    for (const d of await complianceDeadlines(actor, from, to)) push({ date: d.date, time: null, title: d.title, source: "regulatory", label: d.kind, href: d.href, repeats: false, done: !d.overdue && d.date < today });
  }

  // Contracts, insurance, IP, production, tax (Company registers): each register checks its own permission.
  const { registerDeadlines } = await import("~/lib/admin/registers.server");
  for (const d of await registerDeadlines(actor, from, to)) push({ date: d.date, time: null, title: d.title, source: "company", label: d.kind, href: d.href, repeats: false });

  return items.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99") || a.title.localeCompare(b.title));
}

/** For the dashboard and the list view: overdue (last 60 days) and the next two weeks. */
export async function upcomingReminders(actor: AdminUser): Promise<{ overdue: CalendarItem[]; upcoming: CalendarItem[] } | null> {
  if (!can(actor, "tasks.read")) return null;
  const today = todayInCompanyZone();
  const items = await calendarItems(actor, addDays(today, -60), addDays(today, 14));
  return { overdue: items.filter((i) => i.overdue), upcoming: items.filter((i) => i.date >= today) };
}

// ── Events ───────────────────────────────────────────────────────────────────

export async function getEvent(actor: AdminUser, id: number): Promise<CalendarEvent | null> {
  assertCan(actor, "tasks.read");
  const row = await first<EventRow>("SELECT * FROM calendar_events WHERE id = ?", id);
  return row ? toEvent(row) : null;
}

export type EventInput = { title: string; category: string; date: string; time: string; endDate: string; recurrence: string; repeatUntil: string; location: string; notes: string };

export async function saveEvent(request: Request, actor: AdminUser, id: number | null, input: EventInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "tasks.write");
  const errors: FormErrors = {};
  const title = input.title.trim();
  if (title.length < 2 || title.length > 200) errors.title = "Give the event a title (up to 200 characters).";
  const category = (EVENT_CATEGORIES as readonly string[]).includes(input.category) ? (input.category as EventCategory) : null;
  if (!category) errors.category = "Choose a category.";
  const date = parseDate(input.date);
  if (!date) errors.date = "Enter the date.";
  const time = input.time.trim();
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) errors.time = "Use a time like 14:30, or leave it blank for all day.";
  const endDate = parseDate(input.endDate);
  if (endDate === undefined) errors.endDate = "Use a real date.";
  if (endDate && date && endDate < date) errors.endDate = "The end cannot be before the start.";
  const recurrence = (RECURRENCES as readonly string[]).includes(input.recurrence) ? (input.recurrence as Recurrence) : null;
  if (!recurrence) errors.recurrence = "Choose how often it repeats.";
  const repeatUntil = parseDate(input.repeatUntil);
  if (repeatUntil === undefined) errors.repeatUntil = "Use a real date.";
  if (repeatUntil && date && repeatUntil < date) errors.repeatUntil = "Must be after the first date.";
  const location = input.location.trim().slice(0, 200);
  const notes = input.notes.trim();
  if (notes.length > 8000) errors.notes = "Notes can be up to 8,000 characters.";
  if (Object.keys(errors).length || !category || !date || !recurrence) return { ok: false, errors };
  const now = nowIso();
  const values = [title, category, date, time || null, endDate ?? null, recurrence, recurrence === "none" ? null : repeatUntil ?? null, location, notes];
  if (id === null) {
    const made = await run(
      `INSERT INTO calendar_events (title, category, event_date, event_time, end_date, recurrence, repeat_until, location, notes, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "event", String(made.id), `Added "${title}" to the calendar on ${date}${recurrence !== "none" ? ` (repeats ${recurrence})` : ""}.`);
    return { ok: true, id: made.id };
  }
  if (!(await getEvent(actor, id))) return { ok: false, errors: { form: "This event no longer exists." } };
  await run(
    `UPDATE calendar_events SET title = ?, category = ?, event_date = ?, event_time = ?, end_date = ?, recurrence = ?, repeat_until = ?, location = ?, notes = ?, updated_at = ? WHERE id = ?`,
    ...values,
    now,
    id,
  );
  await recordActivity(request, actor, "updated", "event", String(id), `Updated the calendar event "${title}".`);
  return { ok: true, id };
}

export async function deleteEvent(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "tasks.write");
  const e = await getEvent(actor, id);
  if (!e) return false;
  await deleteAttachmentsOf("event", id);
  await run("DELETE FROM calendar_events WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "event", String(id), `Removed "${e.title}" from the calendar.`);
  return true;
}
