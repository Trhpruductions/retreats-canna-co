// Company tasks: what needs doing, by when, by whom, and what happened to it.
// Built for one founder first (everything assigned to "me" by default), and
// ready for a team (assign to anyone active).

export * from "~/lib/admin/company";

import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import { type FormErrors } from "~/lib/admin/forms";
import {
  DONE_STATUSES,
  TASK_CATEGORIES,
  TASK_CATEGORY_LABELS,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  formatDay,
  type TaskCategory,
  type TaskPriority,
  type TaskStatus,
} from "~/lib/admin/company";
import {
  addDays,
  deleteAttachmentsOf,
  likePattern,
  PAGE_SIZE,
  pagesFor,
  parseDate,
  todayInCompanyZone,
} from "~/lib/admin/records.server";

export type Task = {
  id: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: TaskCategory;
  dueDate: string | null;
  assigneeId: number | null;
  assigneeName: string | null;
  relatedType: string | null;
  relatedId: number | null;
  relatedLabel: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  overdue: boolean;
};

type TaskRow = {
  id: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: TaskCategory;
  due_date: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  related_type: string | null;
  related_id: number | null;
  related_label: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

const SELECT = `SELECT t.id, t.title, t.description, t.status, t.priority, t.category, t.due_date, t.assignee_id, u.name AS assignee_name,
  t.related_type, t.related_id,
  CASE t.related_type
    WHEN 'inquiry' THEN (SELECT name || COALESCE(' · ' || NULLIF(company, ''), '') FROM inquiries WHERE id = t.related_id)
    WHEN 'contact' THEN (SELECT name FROM contacts WHERE id = t.related_id)
    WHEN 'vendor' THEN (SELECT name FROM vendors WHERE id = t.related_id)
  END AS related_label,
  t.created_at, t.updated_at, t.completed_at
  FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id`;

const toTask = (r: TaskRow, today: string): Task => ({
  id: r.id,
  title: r.title,
  description: r.description,
  status: r.status,
  priority: r.priority,
  category: r.category,
  dueDate: r.due_date,
  assigneeId: r.assignee_id,
  assigneeName: r.assignee_name,
  relatedType: r.related_type,
  relatedId: r.related_id,
  relatedLabel: r.related_label,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  completedAt: r.completed_at,
  overdue: Boolean(r.due_date && r.due_date < today && !DONE_STATUSES.includes(r.status)),
});

const DONE_SQL = `('completed','cancelled')`;
const PRIORITY_ORDER = `CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END`;

export type TaskFilter = {
  q: string;
  status: string; // "open" (default), "done", "all", or one status
  priority: string;
  category: string;
  assignee: string; // "", "me", "none" or a user id
  due: string; // "", "overdue", "week"
  sort: string; // "due", "priority", "updated", "created"
  page: number;
};

export async function listTasks(actor: AdminUser, filter: TaskFilter): Promise<{ tasks: Task[]; total: number; pages: number }> {
  assertCan(actor, "tasks.read");
  const today = todayInCompanyZone();
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.status === "done") where.push(`t.status IN ${DONE_SQL}`);
  else if ((TASK_STATUSES as readonly string[]).includes(filter.status)) {
    where.push("t.status = ?");
    args.push(filter.status);
  } else if (filter.status !== "all") where.push(`t.status NOT IN ${DONE_SQL}`);
  if ((TASK_PRIORITIES as readonly string[]).includes(filter.priority)) {
    where.push("t.priority = ?");
    args.push(filter.priority);
  }
  if ((TASK_CATEGORIES as readonly string[]).includes(filter.category)) {
    where.push("t.category = ?");
    args.push(filter.category);
  }
  if (filter.assignee === "me") {
    where.push("t.assignee_id = ?");
    args.push(actor.id);
  } else if (filter.assignee === "none") where.push("t.assignee_id IS NULL");
  else if (/^\d+$/.test(filter.assignee)) {
    where.push("t.assignee_id = ?");
    args.push(Number(filter.assignee));
  }
  if (filter.due === "overdue") {
    where.push(`t.due_date < ? AND t.status NOT IN ${DONE_SQL}`);
    args.push(today);
  } else if (filter.due === "week") {
    where.push("t.due_date >= ? AND t.due_date <= ?");
    args.push(today, addDays(today, 7));
  }
  if (filter.q) {
    where.push("(t.title LIKE ? ESCAPE '\\' OR t.description LIKE ? ESCAPE '\\')");
    args.push(likePattern(filter.q), likePattern(filter.q));
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const order =
    filter.sort === "priority"
      ? `${PRIORITY_ORDER}, t.due_date IS NULL, t.due_date`
      : filter.sort === "updated"
        ? "t.updated_at DESC"
        : filter.sort === "created"
          ? "t.created_at DESC"
          : `t.due_date IS NULL, t.due_date, ${PRIORITY_ORDER}`;
  const total = (await first<{ n: number }>(`SELECT COUNT(*) n FROM tasks t ${whereSql}`, ...args))?.n ?? 0;
  const rows = await all<TaskRow>(`${SELECT} ${whereSql} ORDER BY ${order}, t.id DESC LIMIT ? OFFSET ?`, ...args, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE);
  return { tasks: rows.map((r) => toTask(r, today)), total, pages: pagesFor(total) };
}

export async function getTask(actor: AdminUser, id: number): Promise<Task | null> {
  assertCan(actor, "tasks.read");
  const row = await first<TaskRow>(`${SELECT} WHERE t.id = ?`, id);
  return row ? toTask(row, todayInCompanyZone()) : null;
}

export type TaskEvent = { id: number; userName: string; summary: string; createdAt: string };

export async function taskHistory(actor: AdminUser, id: number): Promise<TaskEvent[]> {
  assertCan(actor, "tasks.read");
  const rows = await all<{ id: number; user_name: string; summary: string; created_at: string }>(
    "SELECT id, user_name, summary, created_at FROM task_events WHERE task_id = ? ORDER BY created_at DESC, id DESC",
    id,
  );
  return rows.map((r) => ({ id: r.id, userName: r.user_name, summary: r.summary, createdAt: r.created_at }));
}

export type TaskInput = {
  title: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  dueDate: string;
  assigneeId: string;
  relatedType?: string;
  relatedId?: string;
};

const RELATED_TYPES = ["inquiry", "contact", "vendor"] as const;

export async function saveTask(request: Request, actor: AdminUser, id: number | null, input: TaskInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "tasks.write");
  const errors: FormErrors = {};
  const title = input.title.trim();
  if (title.length < 2 || title.length > 200) errors.title = "Give the task a title (up to 200 characters).";
  const description = input.description.trim();
  if (description.length > 8000) errors.description = "The description can be up to 8,000 characters.";
  const status = (TASK_STATUSES as readonly string[]).includes(input.status) ? (input.status as TaskStatus) : null;
  if (!status) errors.status = "Choose a status.";
  const priority = (TASK_PRIORITIES as readonly string[]).includes(input.priority) ? (input.priority as TaskPriority) : null;
  if (!priority) errors.priority = "Choose a priority.";
  const category = (TASK_CATEGORIES as readonly string[]).includes(input.category) ? (input.category as TaskCategory) : null;
  if (!category) errors.category = "Choose a category.";
  const due = parseDate(input.dueDate);
  if (due === undefined) errors.dueDate = "Use a real date.";
  let assigneeId: number | null = null;
  if (input.assigneeId) {
    const person = await first<{ id: number }>("SELECT id FROM users WHERE id = ? AND disabled = 0", Number(input.assigneeId));
    if (!person) errors.assigneeId = "Choose someone on the team.";
    else assigneeId = person.id;
  }
  let relatedType: string | null = null;
  let relatedId: number | null = null;
  if (input.relatedType && input.relatedId && (RELATED_TYPES as readonly string[]).includes(input.relatedType)) {
    const table = input.relatedType === "inquiry" ? "inquiries" : input.relatedType === "contact" ? "contacts" : "vendors";
    if (await first(`SELECT id FROM ${table} WHERE id = ?`, Number(input.relatedId))) {
      relatedType = input.relatedType;
      relatedId = Number(input.relatedId);
    }
  }
  if (Object.keys(errors).length || !status || !priority || !category) return { ok: false, errors };

  const now = nowIso();
  if (id === null) {
    const created = await run(
      `INSERT INTO tasks (title, description, status, priority, category, due_date, assignee_id, related_type, related_id, created_by, created_at, updated_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      title,
      description,
      status,
      priority,
      category,
      due ?? null,
      assigneeId,
      relatedType,
      relatedId,
      actor.id,
      now,
      now,
      status === "completed" ? now : null,
    );
    await run("INSERT INTO task_events (task_id, user_name, summary, created_at) VALUES (?, ?, ?, ?)", created.id, actor.name, `Created the task (${TASK_STATUS_LABELS[status]}).`, now);
    await recordActivity(request, actor, "created", "task", String(created.id), `Created the task “${title}”.`);
    return { ok: true, id: created.id };
  }

  const before = await getTask(actor, id);
  if (!before) return { ok: false, errors: { form: "This task no longer exists." } };
  await run(
    `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, category = ?, due_date = ?, assignee_id = ?, updated_at = ?,
       completed_at = CASE WHEN ? = 'completed' THEN COALESCE(completed_at, ?) ELSE NULL END
     WHERE id = ?`,
    title,
    description,
    status,
    priority,
    category,
    due ?? null,
    assigneeId,
    now,
    status,
    now,
    id,
  );
  const changes: string[] = [];
  if (before.status !== status) changes.push(`status ${TASK_STATUS_LABELS[before.status]} → ${TASK_STATUS_LABELS[status]}`);
  if (before.priority !== priority) changes.push(`priority → ${TASK_PRIORITY_LABELS[priority]}`);
  if ((before.dueDate ?? null) !== (due ?? null)) changes.push(due ? `due ${formatDay(due)}` : "due date removed");
  if (before.assigneeId !== assigneeId) changes.push(assigneeId ? "reassigned" : "unassigned");
  if (before.title !== title) changes.push("title");
  if (before.description !== description) changes.push("description");
  if (before.category !== category) changes.push(`category → ${TASK_CATEGORY_LABELS[category]}`);
  if (changes.length) {
    await run("INSERT INTO task_events (task_id, user_name, summary, created_at) VALUES (?, ?, ?, ?)", id, actor.name, `Changed ${changes.join(", ")}.`, now);
    await recordActivity(request, actor, "updated", "task", String(id), `Updated the task “${title}”: ${changes.join(", ")}.`);
  }
  return { ok: true, id };
}

/** One-click status change from the list. */
export async function setTaskStatus(request: Request, actor: AdminUser, id: number, statusInput: string): Promise<boolean> {
  assertCan(actor, "tasks.write");
  const task = await getTask(actor, id);
  if (!task || !(TASK_STATUSES as readonly string[]).includes(statusInput) || task.status === statusInput) return false;
  const status = statusInput as TaskStatus;
  const now = nowIso();
  await run(
    "UPDATE tasks SET status = ?, updated_at = ?, completed_at = CASE WHEN ? = 'completed' THEN ? ELSE NULL END WHERE id = ?",
    status,
    now,
    status,
    now,
    id,
  );
  await run("INSERT INTO task_events (task_id, user_name, summary, created_at) VALUES (?, ?, ?, ?)", id, actor.name, `Changed status ${TASK_STATUS_LABELS[task.status]} → ${TASK_STATUS_LABELS[status]}.`, now);
  await recordActivity(request, actor, "updated", "task", String(id), `Marked “${task.title}” ${TASK_STATUS_LABELS[status].toLowerCase()}.`);
  return true;
}

export async function deleteTask(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "tasks.write");
  const task = await getTask(actor, id);
  if (!task) return false;
  await deleteAttachmentsOf("task", id);
  await run("DELETE FROM tasks WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "task", String(id), `Deleted the task “${task.title}”.`);
  return true;
}

/** Open tasks linked to a record (an inquiry, contact or vendor). */
export async function tasksFor(actor: AdminUser, relatedType: string, relatedId: number): Promise<Task[]> {
  if (!can(actor, "tasks.read")) return [];
  const today = todayInCompanyZone();
  const rows = await all<TaskRow>(`${SELECT} WHERE t.related_type = ? AND t.related_id = ? ORDER BY t.status IN ${DONE_SQL}, t.due_date IS NULL, t.due_date`, relatedType, relatedId);
  return rows.map((r) => toTask(r, today));
}

export type TaskSummary = { open: number; overdue: number; dueThisWeek: number; blocked: number; decisions: number; upcoming: Task[]; overdueList: Task[] };

/** The numbers and lists the dashboard shows, all counted from real tasks. */
export async function taskSummary(actor: AdminUser): Promise<TaskSummary | null> {
  if (!can(actor, "tasks.read")) return null;
  const today = todayInCompanyZone();
  const week = addDays(today, 7);
  const counts = await first<{ open: number; overdue: number; week: number; blocked: number; decisions: number }>(
    `SELECT
       SUM(status NOT IN ${DONE_SQL}) AS open,
       SUM(status NOT IN ${DONE_SQL} AND due_date < ?) AS overdue,
       SUM(status NOT IN ${DONE_SQL} AND due_date >= ? AND due_date <= ?) AS week,
       SUM(status = 'blocked') AS blocked,
       SUM(status NOT IN ${DONE_SQL} AND category = 'decision') AS decisions
     FROM tasks`,
    today,
    today,
    week,
  );
  const overdueRows = await all<TaskRow>(`${SELECT} WHERE t.status NOT IN ${DONE_SQL} AND t.due_date < ? ORDER BY t.due_date, ${PRIORITY_ORDER} LIMIT 5`, today);
  const upcomingRows = await all<TaskRow>(
    `${SELECT} WHERE t.status NOT IN ${DONE_SQL} AND (t.due_date IS NULL OR t.due_date >= ?) ORDER BY t.due_date IS NULL, t.due_date, ${PRIORITY_ORDER} LIMIT 6`,
    today,
  );
  return {
    open: counts?.open ?? 0,
    overdue: counts?.overdue ?? 0,
    dueThisWeek: counts?.week ?? 0,
    blocked: counts?.blocked ?? 0,
    decisions: counts?.decisions ?? 0,
    overdueList: overdueRows.map((r) => toTask(r, today)),
    upcoming: upcomingRows.map((r) => toTask(r, today)),
  };
}
