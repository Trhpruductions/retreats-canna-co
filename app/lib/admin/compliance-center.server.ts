// Compliance Command Center (Specialization Phase 2): licenses and permits,
// inspections, corrective actions, regulatory alerts, and the overview that
// brings them together with the product compliance files.
//
// Rules (same spirit as the compliance tracker: nothing is "done" without
// evidence):
//   • A license is "Active" only with its number, issue date and the license
//     document attached; "Not required" needs the reason written down.
//   • An inspection with findings, or failed, needs the findings written and
//     opens a corrective action automatically.
//   • A corrective action is "Completed" only with its action plan and the
//     date; "Verified" only after that, with verification notes and an
//     attached file showing it worked.
//   • A regulatory alert needs an official source link; "Actioned" or
//     "No impact" needs the impact assessment written.
// Owners and admins ("operations.read/write").

import {
  ACTION_SOURCE_LABELS,
  ACTION_SOURCES,
  ACTION_STATUS_LABELS,
  ACTION_STATUSES,
  actionCode,
  ALERT_STATUS_LABELS,
  ALERT_STATUSES,
  alertCode,
  INSPECTION_KINDS,
  INSPECTION_RESULT_LABELS,
  INSPECTION_RESULTS,
  inspectionCode,
  JURISDICTIONS,
  LICENSE_KINDS,
  LICENSE_STATUS_LABELS,
  LICENSE_STATUSES,
  licenseCode,
  type ActionSource,
  type ActionStatus,
  type AlertStatus,
  type InspectionKind,
  type InspectionResult,
  type Jurisdiction,
  type LicenseKind,
  type LicenseStatus,
} from "~/lib/admin/compliance-center";
import { urlProblem, type FormErrors } from "~/lib/admin/forms";
import { addDays, deleteAttachmentsOf, parseDate, todayInCompanyZone } from "~/lib/admin/records.server";
import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";

const oneOf = <T extends string>(list: readonly T[], value: string): T | null => ((list as readonly string[]).includes(value) ? (value as T) : null);
const text = (value: string, max: number, field: string, errors: FormErrors, label = "This") => {
  const v = value.trim();
  if (v.length > max) errors[field] = `${label} can be up to ${max.toLocaleString()} characters.`;
  return v.slice(0, max);
};
const dateField = (value: string, field: string, errors: FormErrors): string | null => {
  const d = parseDate(value);
  if (d === undefined) {
    errors[field] = "Use a real date.";
    return null;
  }
  return d;
};
async function userOrNull(value: string, field: string, errors: FormErrors): Promise<number | null> {
  if (!/^\d+$/.test(value)) return null;
  if (await first("SELECT id FROM users WHERE id = ?", Number(value))) return Number(value);
  errors[field] = "Choose someone from the list.";
  return null;
}
async function fileCount(type: string, id: number): Promise<number> {
  return (await first<{ n: number }>("SELECT COUNT(*) AS n FROM attachments WHERE entity_type = ? AND entity_id = ?", type, id))?.n ?? 0;
}
async function validProductIds(ids: number[]): Promise<number[]> {
  const unique = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
  if (!unique.length) return [];
  const rows = await all<{ id: number }>(`SELECT id FROM products WHERE id IN (${unique.map(() => "?").join(",")})`, ...unique);
  return rows.map((r) => r.id);
}

export async function productChoices(): Promise<{ id: number; label: string }[]> {
  return all<{ id: number; label: string }>("SELECT id, name AS label FROM products ORDER BY name COLLATE NOCASE");
}

// ═════════════════════════════════════════════════════════════════════════════
// Licenses and permits
// ═════════════════════════════════════════════════════════════════════════════

export type License = {
  id: number;
  code: string;
  name: string;
  kind: LicenseKind;
  jurisdiction: Jurisdiction;
  agency: string;
  licenseNumber: string;
  holder: string;
  status: LicenseStatus;
  /** "Active" past its expiry date shows as expired. */
  effectiveStatus: LicenseStatus;
  appliedOn: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  renewalLeadDays: number;
  /** The date to start renewing (expiry minus the lead time). */
  renewBy: string | null;
  renewalDue: boolean;
  responsibleId: number | null;
  responsibleName: string | null;
  scope: string;
  sourceUrl: string;
  notes: string;
  productIds: number[];
  files: number;
  updatedAt: string;
};

type LicenseRow = {
  id: number;
  name: string;
  kind: LicenseKind;
  jurisdiction: Jurisdiction;
  agency: string;
  license_number: string;
  holder: string;
  status: LicenseStatus;
  applied_on: string | null;
  issued_on: string | null;
  expires_on: string | null;
  renewal_lead_days: number;
  responsible_id: number | null;
  responsible_name: string | null;
  scope: string;
  source_url: string;
  notes: string;
  product_ids: string | null;
  files: number;
  updated_at: string;
};

const LICENSE_SELECT = `SELECT l.*, u.name AS responsible_name,
  (SELECT group_concat(product_id) FROM license_products lp WHERE lp.license_id = l.id) AS product_ids,
  (SELECT COUNT(*) FROM attachments f WHERE f.entity_type = 'license' AND f.entity_id = l.id) AS files
  FROM licenses l LEFT JOIN users u ON u.id = l.responsible_id`;

const toLicense = (r: LicenseRow, today: string): License => {
  const expired = r.status === "active" && Boolean(r.expires_on && r.expires_on < today);
  const renewBy = r.expires_on ? addDays(r.expires_on, -r.renewal_lead_days) : null;
  return {
    id: r.id,
    code: licenseCode(r.id),
    name: r.name,
    kind: r.kind,
    jurisdiction: r.jurisdiction,
    agency: r.agency,
    licenseNumber: r.license_number,
    holder: r.holder,
    status: r.status,
    effectiveStatus: expired ? "expired" : r.status,
    appliedOn: r.applied_on,
    issuedOn: r.issued_on,
    expiresOn: r.expires_on,
    renewalLeadDays: r.renewal_lead_days,
    renewBy,
    renewalDue: r.status === "active" && !expired && Boolean(renewBy && renewBy <= today),
    responsibleId: r.responsible_id,
    responsibleName: r.responsible_name,
    scope: r.scope,
    sourceUrl: r.source_url,
    notes: r.notes,
    productIds: (r.product_ids ?? "").split(",").filter(Boolean).map(Number),
    files: r.files,
    updatedAt: r.updated_at,
  };
};

export async function listLicenses(actor: AdminUser): Promise<License[]> {
  assertCan(actor, "operations.read");
  const today = todayInCompanyZone();
  const rows = await all<LicenseRow>(`${LICENSE_SELECT} ORDER BY CASE WHEN l.expires_on IS NULL THEN 1 ELSE 0 END, l.expires_on, l.name COLLATE NOCASE`);
  return rows.map((r) => toLicense(r, today));
}

export async function getLicense(actor: AdminUser, id: number): Promise<License | null> {
  assertCan(actor, "operations.read");
  const r = await first<LicenseRow>(`${LICENSE_SELECT} WHERE l.id = ?`, id);
  return r ? toLicense(r, todayInCompanyZone()) : null;
}

export type LicenseInput = {
  name: string;
  kind: string;
  jurisdiction: string;
  agency: string;
  licenseNumber: string;
  holder: string;
  status: string;
  appliedOn: string;
  issuedOn: string;
  expiresOn: string;
  renewalLeadDays: string;
  responsibleId: string;
  scope: string;
  sourceUrl: string;
  notes: string;
  productIds: number[];
};

type Saved = { ok: true; id: number } | { ok: false; errors: FormErrors };

export async function saveLicense(request: Request, actor: AdminUser, id: number | null, input: LicenseInput): Promise<Saved> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const name = text(input.name, 200, "name", errors, "The name");
  if (name.length < 3) errors.name = "Name the license or permit.";
  const kind = oneOf(LICENSE_KINDS, input.kind);
  if (!kind) errors.kind = "Choose a kind.";
  const jurisdiction = oneOf(JURISDICTIONS, input.jurisdiction);
  if (!jurisdiction) errors.jurisdiction = "Choose a jurisdiction.";
  const status = oneOf(LICENSE_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const agency = text(input.agency, 200, "agency", errors, "The agency");
  const licenseNumber = text(input.licenseNumber, 100, "licenseNumber", errors, "The number");
  const holder = text(input.holder, 200, "holder", errors, "The holder");
  const scope = text(input.scope, 4000, "scope", errors, "The scope");
  const notes = text(input.notes, 8000, "notes", errors, "Notes");
  const sourceUrl = text(input.sourceUrl, 500, "sourceUrl", errors, "The link");
  const urlError = urlProblem(sourceUrl);
  if (urlError) errors.sourceUrl = urlError;
  const appliedOn = dateField(input.appliedOn, "appliedOn", errors);
  const issuedOn = dateField(input.issuedOn, "issuedOn", errors);
  const expiresOn = dateField(input.expiresOn, "expiresOn", errors);
  const lead = Number(input.renewalLeadDays || "60");
  if (!Number.isInteger(lead) || lead < 0 || lead > 730) errors.renewalLeadDays = "Use a whole number of days between 0 and 730.";
  if (issuedOn && expiresOn && expiresOn < issuedOn) errors.expiresOn = "The expiry date is before the issue date.";
  const responsibleId = await userOrNull(input.responsibleId, "responsibleId", errors);
  const productIds = await validProductIds(input.productIds);

  if (status === "active") {
    if (!licenseNumber) errors.licenseNumber = "An active license needs its number.";
    if (!issuedOn) errors.issuedOn = "An active license needs the date it was issued.";
    const files = id ? await fileCount("license", id) : 0;
    if (!files) errors.status = id ? "Attach the license document (Files, on the right) before marking it Active." : "Save the license first, attach the license document, then mark it Active.";
  }
  if (status === "not_required" && !notes) errors.notes = "Write down why it is not required, and the source you relied on.";
  if (Object.keys(errors).length || !kind || !jurisdiction || !status) return { ok: false, errors };

  const now = nowIso();
  const values = [name, kind, jurisdiction, agency, licenseNumber, holder, status, appliedOn, issuedOn, expiresOn, lead, responsibleId, scope, sourceUrl, notes];
  let licenseId = id;
  if (id === null) {
    const made = await run(
      `INSERT INTO licenses (name, kind, jurisdiction, agency, license_number, holder, status, applied_on, issued_on, expires_on, renewal_lead_days, responsible_id, scope, source_url, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    licenseId = made.id;
    await recordActivity(request, actor, "created", "license", String(made.id), `Added ${licenseCode(made.id)} "${name}" (${LICENSE_STATUS_LABELS[status]}).`);
  } else {
    const before = await getLicense(actor, id);
    if (!before) return { ok: false, errors: { form: "This license no longer exists." } };
    await run(
      `UPDATE licenses SET name = ?, kind = ?, jurisdiction = ?, agency = ?, license_number = ?, holder = ?, status = ?, applied_on = ?, issued_on = ?, expires_on = ?,
         renewal_lead_days = ?, responsible_id = ?, scope = ?, source_url = ?, notes = ?, updated_at = ? WHERE id = ?`,
      ...values,
      now,
      id,
    );
    await recordActivity(
      request,
      actor,
      "updated",
      "license",
      String(id),
      `Updated ${licenseCode(id)} "${name}"${before.status !== status ? ` (${LICENSE_STATUS_LABELS[before.status]} → ${LICENSE_STATUS_LABELS[status]})` : ""}.`,
    );
  }
  await run("DELETE FROM license_products WHERE license_id = ?", licenseId);
  for (const p of productIds) await run("INSERT INTO license_products (license_id, product_id) VALUES (?, ?)", licenseId, p);
  return { ok: true, id: licenseId! };
}

/** Removing the last document of an active license takes it back to "Submitted". */
export async function recheckLicenseEvidence(request: Request, actor: AdminUser, id: number): Promise<void> {
  const l = await getLicense(actor, id);
  if (l && l.status === "active" && !(await fileCount("license", id))) {
    await run("UPDATE licenses SET status = 'submitted', updated_at = ? WHERE id = ?", nowIso(), id);
    await recordActivity(request, actor, "updated", "license", String(id), `${l.code} is no longer Active: its license document was removed.`);
  }
}

export async function deleteLicense(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const l = await getLicense(actor, id);
  if (!l) return false;
  await deleteAttachmentsOf("license", id);
  await run("DELETE FROM licenses WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "license", String(id), `Deleted ${l.code} "${l.name}".`);
  return true;
}

export async function licenseChoices(): Promise<{ id: number; label: string }[]> {
  const rows = await all<{ id: number; name: string }>("SELECT id, name FROM licenses ORDER BY name COLLATE NOCASE");
  return rows.map((r) => ({ id: r.id, label: `${licenseCode(r.id)} ${r.name}` }));
}

// ═════════════════════════════════════════════════════════════════════════════
// Inspections
// ═════════════════════════════════════════════════════════════════════════════

export type Inspection = {
  id: number;
  code: string;
  licenseId: number | null;
  licenseLabel: string | null;
  agency: string;
  kind: InspectionKind;
  scheduledOn: string | null;
  completedOn: string | null;
  inspector: string;
  result: InspectionResult;
  findings: string;
  notes: string;
  actions: number;
  files: number;
  updatedAt: string;
};

type InspectionRow = {
  id: number;
  license_id: number | null;
  license_name: string | null;
  agency: string;
  kind: InspectionKind;
  scheduled_on: string | null;
  completed_on: string | null;
  inspector: string;
  result: InspectionResult;
  findings: string;
  notes: string;
  actions: number;
  files: number;
  updated_at: string;
};

const INSPECTION_SELECT = `SELECT i.*, l.name AS license_name,
  (SELECT COUNT(*) FROM corrective_actions c WHERE c.source_type = 'inspection' AND c.source_id = i.id) AS actions,
  (SELECT COUNT(*) FROM attachments f WHERE f.entity_type = 'inspection' AND f.entity_id = i.id) AS files
  FROM inspections i LEFT JOIN licenses l ON l.id = i.license_id`;

const toInspection = (r: InspectionRow): Inspection => ({
  id: r.id,
  code: inspectionCode(r.id),
  licenseId: r.license_id,
  licenseLabel: r.license_id ? `${licenseCode(r.license_id)} ${r.license_name ?? ""}` : null,
  agency: r.agency,
  kind: r.kind,
  scheduledOn: r.scheduled_on,
  completedOn: r.completed_on,
  inspector: r.inspector,
  result: r.result,
  findings: r.findings,
  notes: r.notes,
  actions: r.actions,
  files: r.files,
  updatedAt: r.updated_at,
});

export async function listInspections(actor: AdminUser): Promise<Inspection[]> {
  assertCan(actor, "operations.read");
  const rows = await all<InspectionRow>(`${INSPECTION_SELECT} ORDER BY COALESCE(i.completed_on, i.scheduled_on) DESC, i.id DESC LIMIT 500`);
  return rows.map(toInspection);
}

export async function getInspection(actor: AdminUser, id: number): Promise<Inspection | null> {
  assertCan(actor, "operations.read");
  const r = await first<InspectionRow>(`${INSPECTION_SELECT} WHERE i.id = ?`, id);
  return r ? toInspection(r) : null;
}

export type InspectionInput = { licenseId: string; agency: string; kind: string; scheduledOn: string; completedOn: string; inspector: string; result: string; findings: string; notes: string };

export async function saveInspection(request: Request, actor: AdminUser, id: number | null, input: InspectionInput): Promise<Saved> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const agency = text(input.agency, 200, "agency", errors, "The agency");
  if (agency.length < 2) errors.agency = "Name the agency or who is inspecting.";
  const kind = oneOf(INSPECTION_KINDS, input.kind);
  if (!kind) errors.kind = "Choose a kind.";
  const result = oneOf(INSPECTION_RESULTS, input.result);
  if (!result) errors.result = "Choose a result.";
  const scheduledOn = dateField(input.scheduledOn, "scheduledOn", errors);
  const completedOn = dateField(input.completedOn, "completedOn", errors);
  const inspector = text(input.inspector, 200, "inspector", errors, "The inspector");
  const findings = text(input.findings, 8000, "findings", errors, "Findings");
  const notes = text(input.notes, 8000, "notes", errors, "Notes");
  let licenseId: number | null = null;
  if (/^\d+$/.test(input.licenseId)) {
    if (await first("SELECT id FROM licenses WHERE id = ?", Number(input.licenseId))) licenseId = Number(input.licenseId);
    else errors.licenseId = "Choose a license from the list.";
  }
  if (result === "scheduled" && !scheduledOn) errors.scheduledOn = "Give the scheduled date.";
  if (result && result !== "scheduled" && result !== "cancelled" && !completedOn) errors.completedOn = "Give the date it took place.";
  if ((result === "failed" || result === "passed_with_findings") && !findings) errors.findings = "Write down the findings.";
  if (Object.keys(errors).length || !kind || !result) return { ok: false, errors };

  const now = nowIso();
  const values = [licenseId, agency, kind, scheduledOn, completedOn, inspector, result, findings, notes];
  let inspectionId = id;
  if (id === null) {
    const made = await run(
      `INSERT INTO inspections (license_id, agency, kind, scheduled_on, completed_on, inspector, result, findings, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    inspectionId = made.id;
    await recordActivity(request, actor, "created", "inspection", String(made.id), `Recorded ${inspectionCode(made.id)} by ${agency} (${INSPECTION_RESULT_LABELS[result]}).`);
  } else {
    const before = await getInspection(actor, id);
    if (!before) return { ok: false, errors: { form: "This inspection no longer exists." } };
    await run(
      `UPDATE inspections SET license_id = ?, agency = ?, kind = ?, scheduled_on = ?, completed_on = ?, inspector = ?, result = ?, findings = ?, notes = ?, updated_at = ? WHERE id = ?`,
      ...values,
      now,
      id,
    );
    await recordActivity(request, actor, "updated", "inspection", String(id), `Updated ${inspectionCode(id)}${before.result !== result ? ` (${INSPECTION_RESULT_LABELS[before.result]} → ${INSPECTION_RESULT_LABELS[result]})` : ""}.`);
  }
  // Findings always lead somewhere: open a corrective action if none exists yet.
  if ((result === "failed" || result === "passed_with_findings") && inspectionId) {
    const existing = await first("SELECT id FROM corrective_actions WHERE source_type = 'inspection' AND source_id = ?", inspectionId);
    if (!existing) {
      const due = addDays(completedOn ?? todayInCompanyZone(), 30);
      const made = await run(
        `INSERT INTO corrective_actions (title, source_type, source_id, description, due_on, status, created_by, created_at, updated_at)
         VALUES (?, 'inspection', ?, ?, ?, 'open', ?, ?, ?)`,
        `Address findings from ${inspectionCode(inspectionId)} (${agency})`,
        inspectionId,
        findings,
        due,
        actor.id,
        now,
        now,
      );
      await recordActivity(request, actor, "created", "corrective_action", String(made.id), `Opened ${actionCode(made.id)} automatically for the findings of ${inspectionCode(inspectionId)}.`);
    }
  }
  return { ok: true, id: inspectionId! };
}

export async function deleteInspection(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const i = await getInspection(actor, id);
  if (!i) return false;
  await deleteAttachmentsOf("inspection", id);
  await run("DELETE FROM inspections WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "inspection", String(id), `Deleted ${i.code}.`);
  return true;
}

// ═════════════════════════════════════════════════════════════════════════════
// Corrective actions
// ═════════════════════════════════════════════════════════════════════════════

export type CorrectiveAction = {
  id: number;
  code: string;
  title: string;
  sourceType: ActionSource;
  sourceId: number | null;
  sourceHref: string | null;
  description: string;
  rootCause: string;
  actionPlan: string;
  ownerId: number | null;
  ownerName: string | null;
  dueOn: string | null;
  overdue: boolean;
  status: ActionStatus;
  completedOn: string | null;
  verifiedByName: string | null;
  verifiedOn: string | null;
  verificationNotes: string;
  files: number;
  updatedAt: string;
};

type ActionRow = {
  id: number;
  title: string;
  source_type: ActionSource;
  source_id: number | null;
  description: string;
  root_cause: string;
  action_plan: string;
  owner_id: number | null;
  owner_name: string | null;
  due_on: string | null;
  status: ActionStatus;
  completed_on: string | null;
  verified_by_name: string | null;
  verified_on: string | null;
  verification_notes: string;
  files: number;
  updated_at: string;
};

const ACTION_SELECT = `SELECT c.*, o.name AS owner_name, v.name AS verified_by_name,
  (SELECT COUNT(*) FROM attachments f WHERE f.entity_type = 'corrective_action' AND f.entity_id = c.id) AS files
  FROM corrective_actions c LEFT JOIN users o ON o.id = c.owner_id LEFT JOIN users v ON v.id = c.verified_by`;

const SOURCE_PATHS: Partial<Record<ActionSource, string>> = { inspection: "/admin/inspections", incident: "/admin/incidents", compliance: "/admin/compliance", product: "/admin/products" };
const OPEN_ACTION: readonly ActionStatus[] = ["open", "in_progress"];

const toAction = (r: ActionRow, today: string): CorrectiveAction => ({
  id: r.id,
  code: actionCode(r.id),
  title: r.title,
  sourceType: r.source_type,
  sourceId: r.source_id,
  sourceHref: r.source_id && SOURCE_PATHS[r.source_type] ? `${SOURCE_PATHS[r.source_type]}/${r.source_id}${r.source_type === "product" ? "/compliance" : ""}` : null,
  description: r.description,
  rootCause: r.root_cause,
  actionPlan: r.action_plan,
  ownerId: r.owner_id,
  ownerName: r.owner_name,
  dueOn: r.due_on,
  overdue: Boolean(r.due_on && r.due_on < today && OPEN_ACTION.includes(r.status)),
  status: r.status,
  completedOn: r.completed_on,
  verifiedByName: r.verified_by_name,
  verifiedOn: r.verified_on,
  verificationNotes: r.verification_notes,
  files: r.files,
  updatedAt: r.updated_at,
});

export async function listCorrectiveActions(actor: AdminUser): Promise<CorrectiveAction[]> {
  assertCan(actor, "operations.read");
  const today = todayInCompanyZone();
  const rows = await all<ActionRow>(
    `${ACTION_SELECT} ORDER BY CASE c.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, COALESCE(c.due_on, '9999'), c.id DESC LIMIT 500`,
  );
  return rows.map((r) => toAction(r, today));
}

export async function getCorrectiveAction(actor: AdminUser, id: number): Promise<CorrectiveAction | null> {
  assertCan(actor, "operations.read");
  const r = await first<ActionRow>(`${ACTION_SELECT} WHERE c.id = ?`, id);
  return r ? toAction(r, todayInCompanyZone()) : null;
}

export type ActionInput = {
  title: string;
  sourceType: string;
  sourceId: string;
  description: string;
  rootCause: string;
  actionPlan: string;
  ownerId: string;
  dueOn: string;
  status: string;
  completedOn: string;
  verificationNotes: string;
};

export async function saveCorrectiveAction(request: Request, actor: AdminUser, id: number | null, input: ActionInput): Promise<Saved> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const title = text(input.title, 200, "title", errors, "The title");
  if (title.length < 3) errors.title = "Give the action a short title.";
  const sourceType = oneOf(ACTION_SOURCES, input.sourceType);
  if (!sourceType) errors.sourceType = "Choose where it came from.";
  const sourceId = /^\d+$/.test(input.sourceId) ? Number(input.sourceId) : null;
  const status = oneOf(ACTION_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const description = text(input.description, 8000, "description", errors, "The description");
  const rootCause = text(input.rootCause, 8000, "rootCause", errors, "The root cause");
  const actionPlan = text(input.actionPlan, 8000, "actionPlan", errors, "The action plan");
  const verificationNotes = text(input.verificationNotes, 8000, "verificationNotes", errors, "Verification notes");
  const dueOn = dateField(input.dueOn, "dueOn", errors);
  const completedOn = dateField(input.completedOn, "completedOn", errors);
  const ownerId = await userOrNull(input.ownerId, "ownerId", errors);
  const before = id ? await getCorrectiveAction(actor, id) : null;
  if (id && !before) return { ok: false, errors: { form: "This corrective action no longer exists." } };

  if (status === "completed" || status === "verified") {
    if (!actionPlan) errors.actionPlan = "Write down what was done before marking it completed.";
    if (!completedOn) errors.completedOn = "Give the date it was completed.";
  }
  if (status === "verified") {
    if (before?.status !== "completed" && before?.status !== "verified") errors.status = "Mark it Completed first; verification is a separate, later step.";
    if (!verificationNotes) errors.verificationNotes = "Say how you confirmed it worked.";
    if (!id || !(await fileCount("corrective_action", id))) errors.status = "Attach the evidence that it worked (Files, on the right) before marking it Verified.";
  }
  if (status === "cancelled" && !verificationNotes && !actionPlan) errors.verificationNotes = "Say why it was cancelled.";
  if (Object.keys(errors).length || !sourceType || !status) return { ok: false, errors };

  const now = nowIso();
  const verifiedBy = status === "verified" ? (before?.status === "verified" ? undefined : actor.id) : null;
  const verifiedOn = status === "verified" ? (before?.status === "verified" ? before.verifiedOn : todayInCompanyZone()) : null;
  if (id === null) {
    const made = await run(
      `INSERT INTO corrective_actions (title, source_type, source_id, description, root_cause, action_plan, owner_id, due_on, status, completed_on, verification_notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      title,
      sourceType,
      sourceId,
      description,
      rootCause,
      actionPlan,
      ownerId,
      dueOn,
      status,
      completedOn,
      verificationNotes,
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", "corrective_action", String(made.id), `Opened ${actionCode(made.id)} "${title}" (${ACTION_SOURCE_LABELS[sourceType]}).`);
    return { ok: true, id: made.id };
  }
  await run(
    `UPDATE corrective_actions SET title = ?, source_type = ?, source_id = ?, description = ?, root_cause = ?, action_plan = ?, owner_id = ?, due_on = ?, status = ?,
       completed_on = ?, verification_notes = ?, verified_by = ${verifiedBy === undefined ? "verified_by" : "?"}, verified_on = ?, updated_at = ? WHERE id = ?`,
    ...[title, sourceType, sourceId, description, rootCause, actionPlan, ownerId, dueOn, status, completedOn, verificationNotes],
    ...(verifiedBy === undefined ? [] : [verifiedBy]),
    verifiedOn,
    now,
    id,
  );
  await recordActivity(
    request,
    actor,
    status === "verified" && before!.status !== "verified" ? "verified" : "updated",
    "corrective_action",
    String(id),
    `Updated ${actionCode(id!)} "${title}"${before!.status !== status ? ` (${ACTION_STATUS_LABELS[before!.status]} → ${ACTION_STATUS_LABELS[status]})` : ""}.`,
  );
  return { ok: true, id: id! };
}

/** Removing the last evidence file of a verified action sends it back to "Completed". */
export async function recheckActionEvidence(request: Request, actor: AdminUser, id: number): Promise<void> {
  const a = await getCorrectiveAction(actor, id);
  if (a && a.status === "verified" && !(await fileCount("corrective_action", id))) {
    await run("UPDATE corrective_actions SET status = 'completed', verified_by = NULL, verified_on = NULL, updated_at = ? WHERE id = ?", nowIso(), id);
    await recordActivity(request, actor, "updated", "corrective_action", String(id), `${a.code} is no longer Verified: its evidence was removed.`);
  }
}

export async function deleteCorrectiveAction(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const a = await getCorrectiveAction(actor, id);
  if (!a) return false;
  await deleteAttachmentsOf("corrective_action", id);
  await run("DELETE FROM corrective_actions WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "corrective_action", String(id), `Deleted ${a.code} "${a.title}".`);
  return true;
}

// ═════════════════════════════════════════════════════════════════════════════
// Regulatory alerts
// ═════════════════════════════════════════════════════════════════════════════

export type RegulatoryAlert = {
  id: number;
  code: string;
  title: string;
  jurisdiction: Jurisdiction;
  sourceUrl: string;
  publishedOn: string | null;
  effectiveOn: string | null;
  summary: string;
  impactAssessment: string;
  status: AlertStatus;
  productIds: number[];
  updatedAt: string;
};

type AlertRow = {
  id: number;
  title: string;
  jurisdiction: Jurisdiction;
  source_url: string;
  published_on: string | null;
  effective_on: string | null;
  summary: string;
  impact_assessment: string;
  status: AlertStatus;
  product_ids: string | null;
  updated_at: string;
};

const ALERT_SELECT = `SELECT a.*, (SELECT group_concat(product_id) FROM alert_products ap WHERE ap.alert_id = a.id) AS product_ids FROM regulatory_alerts a`;

const toAlert = (r: AlertRow): RegulatoryAlert => ({
  id: r.id,
  code: alertCode(r.id),
  title: r.title,
  jurisdiction: r.jurisdiction,
  sourceUrl: r.source_url,
  publishedOn: r.published_on,
  effectiveOn: r.effective_on,
  summary: r.summary,
  impactAssessment: r.impact_assessment,
  status: r.status,
  productIds: (r.product_ids ?? "").split(",").filter(Boolean).map(Number),
  updatedAt: r.updated_at,
});

export async function listAlerts(actor: AdminUser): Promise<RegulatoryAlert[]> {
  assertCan(actor, "operations.read");
  const rows = await all<AlertRow>(
    `${ALERT_SELECT} ORDER BY CASE a.status WHEN 'new' THEN 0 WHEN 'action_needed' THEN 1 WHEN 'reviewing' THEN 2 ELSE 3 END, COALESCE(a.effective_on, a.published_on, '0000') DESC, a.id DESC LIMIT 500`,
  );
  return rows.map(toAlert);
}

export async function getAlert(actor: AdminUser, id: number): Promise<RegulatoryAlert | null> {
  assertCan(actor, "operations.read");
  const r = await first<AlertRow>(`${ALERT_SELECT} WHERE a.id = ?`, id);
  return r ? toAlert(r) : null;
}

export type AlertInput = { title: string; jurisdiction: string; sourceUrl: string; publishedOn: string; effectiveOn: string; summary: string; impactAssessment: string; status: string; productIds: number[] };

export async function saveAlert(request: Request, actor: AdminUser, id: number | null, input: AlertInput): Promise<Saved> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const title = text(input.title, 300, "title", errors, "The title");
  if (title.length < 3) errors.title = "Give the change a short title.";
  const jurisdiction = oneOf(JURISDICTIONS, input.jurisdiction);
  if (!jurisdiction) errors.jurisdiction = "Choose a jurisdiction.";
  const status = oneOf(ALERT_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const sourceUrl = text(input.sourceUrl, 500, "sourceUrl", errors, "The link");
  if (!sourceUrl) errors.sourceUrl = "Link the official source (the statute, rule, register notice or agency page).";
  else {
    const problem = urlProblem(sourceUrl);
    if (problem) errors.sourceUrl = problem;
  }
  const publishedOn = dateField(input.publishedOn, "publishedOn", errors);
  const effectiveOn = dateField(input.effectiveOn, "effectiveOn", errors);
  const summary = text(input.summary, 8000, "summary", errors, "The summary");
  const impactAssessment = text(input.impactAssessment, 8000, "impactAssessment", errors, "The impact assessment");
  if ((status === "actioned" || status === "no_impact") && !impactAssessment) errors.impactAssessment = "Write the impact assessment before closing the alert.";
  const productIds = await validProductIds(input.productIds);
  if (Object.keys(errors).length || !jurisdiction || !status) return { ok: false, errors };

  const now = nowIso();
  const values = [title, jurisdiction, sourceUrl, publishedOn, effectiveOn, summary, impactAssessment, status];
  let alertId = id;
  if (id === null) {
    const made = await run(
      `INSERT INTO regulatory_alerts (title, jurisdiction, source_url, published_on, effective_on, summary, impact_assessment, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      actor.id,
      now,
      now,
    );
    alertId = made.id;
    await recordActivity(request, actor, "created", "alert", String(made.id), `Logged regulatory alert ${alertCode(made.id)} "${title}".`);
  } else {
    const before = await getAlert(actor, id);
    if (!before) return { ok: false, errors: { form: "This alert no longer exists." } };
    await run(
      `UPDATE regulatory_alerts SET title = ?, jurisdiction = ?, source_url = ?, published_on = ?, effective_on = ?, summary = ?, impact_assessment = ?, status = ?, updated_at = ? WHERE id = ?`,
      ...values,
      now,
      id,
    );
    await recordActivity(request, actor, "updated", "alert", String(id), `Updated ${alertCode(id)}${before.status !== status ? ` (${ALERT_STATUS_LABELS[before.status]} → ${ALERT_STATUS_LABELS[status]})` : ""}.`);
  }
  await run("DELETE FROM alert_products WHERE alert_id = ?", alertId);
  for (const p of productIds) await run("INSERT INTO alert_products (alert_id, product_id) VALUES (?, ?)", alertId, p);
  return { ok: true, id: alertId! };
}

export async function deleteAlert(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const a = await getAlert(actor, id);
  if (!a) return false;
  await deleteAttachmentsOf("alert", id);
  await run("DELETE FROM regulatory_alerts WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "alert", String(id), `Deleted ${a.code} "${a.title}".`);
  return true;
}

// ═════════════════════════════════════════════════════════════════════════════
// The Command Center overview
// ═════════════════════════════════════════════════════════════════════════════

export type Deadline = { date: string; title: string; kind: string; href: string; overdue: boolean };

/** Every dated obligation between two dates, for the calendar and the overview. */
export async function complianceDeadlines(actor: AdminUser, from: string, to: string): Promise<Deadline[]> {
  if (!can(actor, "operations.read")) return [];
  const today = todayInCompanyZone();
  const out: Deadline[] = [];
  const push = (date: string | null, title: string, kind: string, href: string, done = false) => {
    if (date && date >= from && date <= to) out.push({ date, title, kind, href, overdue: !done && date < today });
  };
  for (const l of await listLicenses(actor)) {
    if (!["active", "submitted", "applying"].includes(l.status) || !l.expiresOn) continue;
    push(l.expiresOn, `${l.code} ${l.name}`, "License expires", `/admin/licenses/${l.id}`);
    if (l.renewBy && l.renewBy !== l.expiresOn) push(l.renewBy, `${l.code} ${l.name}`, "Start license renewal", `/admin/licenses/${l.id}`);
  }
  const inspections = await all<{ id: number; agency: string; scheduled_on: string }>(
    "SELECT id, agency, scheduled_on FROM inspections WHERE result = 'scheduled' AND scheduled_on BETWEEN ? AND ?",
    from,
    to,
  );
  for (const i of inspections) push(i.scheduled_on, `${inspectionCode(i.id)} ${i.agency}`, "Inspection", `/admin/inspections/${i.id}`);
  const actions = await all<{ id: number; title: string; due_on: string; status: string }>(
    "SELECT id, title, due_on, status FROM corrective_actions WHERE due_on BETWEEN ? AND ? AND status IN ('open','in_progress')",
    from,
    to,
  );
  for (const a of actions) push(a.due_on, `${actionCode(a.id)} ${a.title}`, "Corrective action due", `/admin/corrective-actions/${a.id}`);
  const alerts = await all<{ id: number; title: string; effective_on: string; status: string }>(
    "SELECT id, title, effective_on, status FROM regulatory_alerts WHERE effective_on BETWEEN ? AND ?",
    from,
    to,
  );
  for (const a of alerts) push(a.effective_on, `${alertCode(a.id)} ${a.title}`, "Rule takes effect", `/admin/alerts/${a.id}`, a.status === "actioned" || a.status === "no_impact");
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

export type CommandCenter = {
  licenses: License[];
  inspections: Inspection[];
  actions: CorrectiveAction[];
  alerts: RegulatoryAlert[];
  deadlines: Deadline[];
  products: { id: number; name: string; approved: number; cleared: boolean; licenses: number; alerts: number }[];
  counts: {
    licensesActive: number;
    licensesAttention: number;
    actionsOpen: number;
    actionsOverdue: number;
    inspectionsUpcoming: number;
    alertsOpen: number;
    productsCleared: number;
    productsInReview: number;
    trackerOpen: number;
    trackerOverdue: number;
  };
};

export async function commandCenter(actor: AdminUser): Promise<CommandCenter> {
  assertCan(actor, "operations.read");
  const today = todayInCompanyZone();
  const [licenses, inspections, actions, alerts, products, approved, licenseLinks, alertLinks, tracker] = await Promise.all([
    listLicenses(actor),
    listInspections(actor),
    listCorrectiveActions(actor),
    listAlerts(actor),
    all<{ id: number; name: string; compliance_cleared: number }>("SELECT id, name, compliance_cleared FROM products ORDER BY sort_order, name"),
    all<{ product_id: number; n: number }>(
      `SELECT r.product_id, COUNT(*) AS n FROM product_reviews r WHERE r.decision = 'approved'
       AND r.id = (SELECT MAX(id) FROM product_reviews WHERE product_id = r.product_id AND area = r.area) GROUP BY r.product_id`,
    ),
    all<{ product_id: number; n: number }>("SELECT product_id, COUNT(*) AS n FROM license_products GROUP BY product_id"),
    all<{ product_id: number; n: number }>(
      "SELECT ap.product_id, COUNT(*) AS n FROM alert_products ap JOIN regulatory_alerts a ON a.id = ap.alert_id WHERE a.status IN ('new','reviewing','action_needed') GROUP BY ap.product_id",
    ),
    all<{ status: string; deadline: string | null }>("SELECT status, deadline FROM compliance_items"),
  ]);
  const byId = (rows: { product_id: number; n: number }[]) => new Map(rows.map((r) => [r.product_id, r.n]));
  const approvedMap = byId(approved);
  const licenseMap = byId(licenseLinks);
  const alertMap = byId(alertLinks);
  const trackerOpen = tracker.filter((t) => !["verified", "complete", "not_applicable"].includes(t.status));
  const productRows = products.map((p) => ({
    id: p.id,
    name: p.name,
    approved: approvedMap.get(p.id) ?? 0,
    cleared: p.compliance_cleared === 1,
    licenses: licenseMap.get(p.id) ?? 0,
    alerts: alertMap.get(p.id) ?? 0,
  }));
  const deadlines = await complianceDeadlines(actor, addDays(today, -365), addDays(today, 90));
  return {
    licenses,
    inspections,
    actions,
    alerts,
    deadlines: deadlines.filter((d) => d.date >= today || d.overdue),
    products: productRows,
    counts: {
      licensesActive: licenses.filter((l) => l.effectiveStatus === "active").length,
      licensesAttention: licenses.filter((l) => l.renewalDue || l.effectiveStatus === "expired" || l.status === "suspended" || l.status === "revoked").length,
      actionsOpen: actions.filter((a) => OPEN_ACTION.includes(a.status)).length,
      actionsOverdue: actions.filter((a) => a.overdue).length,
      inspectionsUpcoming: inspections.filter((i) => i.result === "scheduled" && i.scheduledOn && i.scheduledOn >= today).length,
      alertsOpen: alerts.filter((a) => a.status === "new" || a.status === "reviewing" || a.status === "action_needed").length,
      productsCleared: productRows.filter((p) => p.cleared).length,
      productsInReview: productRows.filter((p) => !p.cleared && p.approved > 0).length,
      trackerOpen: trackerOpen.length,
      trackerOverdue: trackerOpen.filter((t) => t.deadline && t.deadline < today).length,
    },
  };
}
