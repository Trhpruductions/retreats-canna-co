// Admin: the inbox of everything sent through the website's forms.
// Inquiries contain people's contact details, so reading them needs the
// "inquiries.read" permission and every change is written to the activity log.

import { tooLong, type FormErrors, type SaveResult } from "~/lib/admin/forms";
import { assertCan, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import { deleteAttachmentsOf } from "~/lib/admin/records.server";
import { INQUIRY_FORMS, INQUIRY_KINDS, type InquiryKind } from "~/lib/inquiries";

import { INQUIRY_STATUS_LABELS, INQUIRY_STATUSES, type InquiryStatus } from "~/lib/admin/labels";

export { INQUIRY_STATUS_LABELS, INQUIRY_STATUSES };
export type { InquiryStatus };

export type Inquiry = {
  id: number;
  kind: InquiryKind;
  name: string;
  email: string;
  company: string;
  /** Every answer from the form, by field name. */
  details: Record<string, string>;
  status: InquiryStatus;
  notes: string;
  assignedTo: number | null;
  assigneeName: string | null;
  createdAt: string;
  updatedAt: string;
};

type InquiryRow = {
  id: number;
  kind: InquiryKind;
  name: string;
  email: string;
  company: string;
  details: string;
  status: InquiryStatus;
  notes: string;
  assigned_to?: number | null;
  assignee_name?: string | null;
  created_at: string;
  updated_at: string;
};

const COLUMNS = `i.id, i.kind, i.name, i.email, i.company, i.details, i.status, i.notes, i.assigned_to, u.name AS assignee_name, i.created_at, i.updated_at`;
const FROM = "FROM inquiries i LEFT JOIN users u ON u.id = i.assigned_to";

function toInquiry(row: InquiryRow): Inquiry {
  let details: Record<string, string> = {};
  try {
    const parsed: unknown = JSON.parse(row.details);
    if (parsed && typeof parsed === "object") {
      details = Object.fromEntries(
        Object.entries(parsed as Record<string, unknown>).map(([key, value]) => [key, String(value ?? "")]),
      );
    }
  } catch {
    details = {};
  }
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    email: row.email,
    company: row.company,
    details,
    status: row.status,
    notes: row.notes,
    assignedTo: row.assigned_to ?? null,
    assigneeName: row.assignee_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export type InboxFilter = { kind?: string; status?: string; q?: string; page?: number; mine?: boolean; userId?: number };

export type Inbox = {
  inquiries: Inquiry[];
  total: number;
  page: number;
  pageCount: number;
  /** How many inquiries there are in each status and of each kind, ignoring the current filter. */
  byStatus: Record<InquiryStatus, number>;
  byKind: Record<InquiryKind, number>;
};

const PAGE_SIZE = 25;

export async function listInquiries(actor: AdminUser, filter: InboxFilter = {}): Promise<Inbox> {
  assertCan(actor, "inquiries.read");
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.kind && (INQUIRY_KINDS as readonly string[]).includes(filter.kind)) {
    where.push("i.kind = ?");
    args.push(filter.kind);
  }
  if (filter.status && (INQUIRY_STATUSES as readonly string[]).includes(filter.status)) {
    where.push("i.status = ?");
    args.push(filter.status);
  } else if (filter.status !== "all") {
    // By default spam and archived inquiries are kept out of sight.
    where.push("i.status NOT IN ('spam','archived')");
  }
  if (filter.mine && filter.userId) {
    where.push("i.assigned_to = ?");
    args.push(filter.userId);
  }
  if (filter.q) {
    const like = `%${filter.q.replace(/[%_]/g, "")}%`;
    where.push("(i.name LIKE ? OR i.email LIKE ? OR i.company LIKE ? OR i.details LIKE ?)");
    args.push(like, like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const totalRow = await first<{ n: number }>(`SELECT COUNT(*) AS n FROM inquiries i ${clause}`, ...args);
  const total = totalRow?.n ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pageCount, Math.max(1, Math.floor(filter.page ?? 1)));

  const [rows, statusRows, kindRows] = await Promise.all([
    all<InquiryRow>(
      `SELECT ${COLUMNS} ${FROM} ${clause} ORDER BY i.created_at DESC, i.id DESC LIMIT ? OFFSET ?`,
      ...args,
      PAGE_SIZE,
      (page - 1) * PAGE_SIZE,
    ),
    all<{ status: InquiryStatus; n: number }>("SELECT status, COUNT(*) AS n FROM inquiries GROUP BY status"),
    all<{ kind: InquiryKind; n: number }>("SELECT kind, COUNT(*) AS n FROM inquiries WHERE status NOT IN ('spam','archived') GROUP BY kind"),
  ]);

  const byStatus = Object.fromEntries(INQUIRY_STATUSES.map((status) => [status, 0])) as Record<InquiryStatus, number>;
  for (const row of statusRows) byStatus[row.status] = row.n;
  const byKind = Object.fromEntries(INQUIRY_KINDS.map((kind) => [kind, 0])) as Record<InquiryKind, number>;
  for (const row of kindRows) byKind[row.kind] = row.n;

  return { inquiries: rows.map(toInquiry), total, page, pageCount, byStatus, byKind };
}

export async function getInquiry(actor: AdminUser, id: number): Promise<Inquiry | null> {
  assertCan(actor, "inquiries.read");
  const row = await first<InquiryRow>(`SELECT ${COLUMNS} ${FROM} WHERE i.id = ?`, id);
  return row ? toInquiry(row) : null;
}

/** Opening a new inquiry marks it as read. */
/** Opening a new inquiry marks it read. The first time is recorded, so it is clear who saw it. */
export async function markInquiryRead(request: Request, actor: AdminUser, id: number): Promise<void> {
  assertCan(actor, "inquiries.read");
  const result = await run("UPDATE inquiries SET status = 'reviewed', updated_at = ? WHERE id = ? AND status = 'new'", nowIso(), id);
  if (result.changes) await recordActivity(request, actor, "read", "inquiry", String(id), `${actor.name} opened a new inquiry.`);
}

export async function updateInquiry(
  request: Request,
  actor: AdminUser,
  id: number,
  input: { status: string; notes: string; assignedTo?: string },
): Promise<SaveResult> {
  assertCan(actor, "inquiries.write");
  const errors: FormErrors = {};
  if (!(INQUIRY_STATUSES as readonly string[]).includes(input.status)) errors.status = "Choose a status.";
  tooLong(errors, "notes", "Summary", input.notes, 4000);
  let assignedTo: number | null = null;
  if (input.assignedTo) {
    const person = await first<{ id: number }>("SELECT id FROM users WHERE id = ? AND disabled = 0", Number(input.assignedTo));
    if (!person) errors.assignedTo = "Choose someone on the team.";
    else assignedTo = person.id;
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const before = await first<{ status: InquiryStatus; assigned_to: number | null }>("SELECT status, assigned_to FROM inquiries WHERE id = ?", id);
  if (!before) return { ok: false, errors: { form: "This inquiry no longer exists." } };
  await run(
    "UPDATE inquiries SET status = ?, notes = ?, assigned_to = ?, updated_at = ? WHERE id = ?",
    input.status,
    input.notes,
    assignedTo,
    nowIso(),
    id,
  );
  const changes = [
    before.status !== input.status ? `status “${INQUIRY_STATUS_LABELS[input.status as InquiryStatus]}”` : null,
    before.assigned_to !== assignedTo ? (assignedTo ? "assigned" : "unassigned") : null,
  ].filter(Boolean);
  await recordActivity(request, actor, "updated", "inquiry", String(id), `Updated inquiry #${id}${changes.length ? `: ${changes.join(", ")}` : ""}.`);
  return { ok: true, id };
}

/** Puts an inquiry back to "New" so it shows as unread again. */
export async function markInquiryUnread(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "inquiries.write");
  const result = await run("UPDATE inquiries SET status = 'new', updated_at = ? WHERE id = ?", nowIso(), id);
  if (result.changes) await recordActivity(request, actor, "updated", "inquiry", String(id), `Marked inquiry #${id} unread.`);
  return Boolean(result.changes);
}

/** Permanently removes an inquiry and the contact details in it. */
export async function deleteInquiry(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "inquiries.write");
  const result = await run("DELETE FROM inquiries WHERE id = ?", id);
  if (!result.changes) return false;
  // Its files and notes go with it; tasks stay but lose the link.
  await deleteAttachmentsOf("inquiry", id);
  await run("UPDATE tasks SET related_type = NULL, related_id = NULL WHERE related_type = 'inquiry' AND related_id = ?", id);
  await recordActivity(request, actor, "deleted", "inquiry", String(id), `Permanently deleted inquiry #${id}.`);
  return true;
}

export async function countNewInquiries(actor: AdminUser): Promise<number> {
  if (!actor || actor.disabled) return 0;
  const row = await first<{ n: number }>("SELECT COUNT(*) AS n FROM inquiries WHERE status = 'new'");
  return row?.n ?? 0;
}

/** Label/value pairs for one inquiry, in the order the form asked them. */
export function inquiryAnswers(inquiry: Inquiry): { label: string; value: string; multiline: boolean; type: string }[] {
  const spec = INQUIRY_FORMS[inquiry.kind];
  return spec.fields
    .map((field) => {
      let value = inquiry.details[field.name] ?? "";
      if (field.type === "select") value = field.options?.find((o) => o.value === value)?.label ?? value;
      return { label: field.label, value, multiline: field.type === "textarea", type: field.type };
    })
    .filter((answer) => answer.value !== "");
}

// ── Export ───────────────────────────────────────────────────────────────────

/** Prevents spreadsheet programs from running a cell that starts like a formula. */
function csvCell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${guarded.replace(/"/g, '""')}"`;
}

/** Every inquiry (except spam) as a spreadsheet file. */
export async function inquiriesCsv(request: Request, actor: AdminUser): Promise<string> {
  assertCan(actor, "inquiries.read");
  assertCan(actor, "export");
  const rows = await all<InquiryRow>(
    "SELECT id, kind, name, email, company, details, status, notes, created_at, updated_at FROM inquiries WHERE status != 'spam' ORDER BY created_at DESC",
  );
  const header = ["Received (UTC)", "Type", "Status", "Name", "Email", "Company", "Answers", "Internal notes"];
  const lines = [header.map(csvCell).join(",")];
  for (const row of rows) {
    const inquiry = toInquiry(row);
    const answers = inquiryAnswers(inquiry)
      .filter((a) => !["Name", "Email", "Contact name", "Business email", "Company name"].includes(a.label))
      .map((a) => `${a.label}: ${a.value}`)
      .join("\n");
    lines.push(
      [
        inquiry.createdAt,
        INQUIRY_FORMS[inquiry.kind].label,
        INQUIRY_STATUS_LABELS[inquiry.status],
        inquiry.name,
        inquiry.email,
        inquiry.company,
        answers,
        inquiry.notes,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  await recordActivity(request, actor, "exported", "inquiry", null, `Downloaded ${rows.length} inquiries as a spreadsheet.`);
  return `﻿${lines.join("\r\n")}\r\n`;
}
