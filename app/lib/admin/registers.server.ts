// The engine behind the company registers (registers.ts): reading, saving
// with field validation and evidence rules, deleting, and their deadlines.
// Every function checks the register's permission first.

import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { decryptField, encryptField } from "~/lib/crypto.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import { parseMoney } from "~/lib/admin/finance";
import type { FormErrors } from "~/lib/admin/forms";
import { deleteAttachmentsOf, parseDate, todayInCompanyZone, type EntityType } from "~/lib/admin/records.server";
import { FORMATION_STATUSES, percentLabel, registerCode, registerFor, REGISTERS, VERIFICATION_STATUSES, type Field, type Register } from "~/lib/admin/registers";

export { FORMATION_STATUSES, VERIFICATION_STATUSES };

export type RegisterRow = Record<string, unknown> & { id: number; code: string; files: number; refLabels: Record<string, string | null>; updated_at: string };

const REF_SQL: Record<string, string> = {
  vendors: "SELECT id, name AS label FROM vendors ORDER BY name COLLATE NOCASE",
  users: "SELECT id, name AS label FROM users WHERE disabled = 0 ORDER BY name COLLATE NOCASE",
  products: "SELECT id, name AS label FROM products ORDER BY name COLLATE NOCASE",
  facilities: "SELECT id, name AS label FROM facilities ORDER BY name COLLATE NOCASE",
  contracts: "SELECT id, title AS label FROM contracts ORDER BY title COLLATE NOCASE",
};

/** When the proof behind a status is removed, the record falls back to this status. */
const FALLBACK: Record<string, string> = { contracts: "negotiating", insurance: "quoted", ip: "filed", tax: "prepared" };

function registerOr404(kind: string): Register {
  const r = registerFor(kind);
  if (!r) throw new Response("Not found", { status: 404 });
  return r;
}

export const canReadRegister = (actor: AdminUser, r: Register) => can(actor, r.read);

export async function refChoices(fields: Field[]): Promise<Record<string, { value: number; label: string }[]>> {
  const out: Record<string, { value: number; label: string }[]> = {};
  for (const f of fields) {
    if (f.type !== "ref" || !f.ref || out[f.ref]) continue;
    const rows = await all<{ id: number; label: string }>(REF_SQL[f.ref]);
    out[f.ref] = rows.map((r) => ({ value: r.id, label: r.label }));
  }
  return out;
}

async function decorate(r: Register, rows: Record<string, unknown>[]): Promise<RegisterRow[]> {
  const refs = await refChoices(r.fields);
  const label = (table: string, id: unknown) => (typeof id === "number" ? (refs[table]?.find((o) => o.value === id)?.label ?? null) : null);
  const files = await all<{ entity_id: number; n: number }>("SELECT entity_id, COUNT(*) AS n FROM attachments WHERE entity_type = ? GROUP BY entity_id", r.entity);
  const fileMap = new Map(files.map((f) => [f.entity_id, f.n]));
  const sensitive = r.fields.filter((f) => f.sensitive).map((f) => f.key);
  for (const row of rows) for (const k of sensitive) if (typeof row[k] === "string") row[k] = await decryptField(row[k] as string);
  return rows.map((row) => {
    const id = row.id as number;
    const refLabels: Record<string, string | null> = {};
    for (const f of r.fields) if (f.type === "ref" && f.ref) refLabels[f.key] = label(f.ref, row[f.key]);
    return { ...row, id, code: registerCode(r, id), files: fileMap.get(id) ?? 0, refLabels, updated_at: row.updated_at as string };
  });
}

export async function listRegister(actor: AdminUser, kind: string, filter: { q?: string; status?: string } = {}): Promise<{ register: Register; rows: RegisterRow[] }> {
  const r = registerOr404(kind);
  assertCan(actor, r.read);
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.status && r.statusField && filter.status in r.statuses) {
    where.push(`${r.statusField} = ?`);
    args.push(filter.status);
  }
  if (filter.q) {
    const textCols = r.fields.filter((f) => (f.type === "text" || f.type === "textarea") && !f.sensitive).map((f) => f.key);
    if (textCols.length) {
      where.push(`(${textCols.map((c) => `${c} LIKE ?`).join(" OR ")})`);
      for (const _ of textCols) args.push(`%${filter.q.replace(/[%_]/g, "")}%`);
    }
  }
  const rows = await all<Record<string, unknown>>(`SELECT * FROM ${r.table} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY updated_at DESC, id DESC LIMIT 1000`, ...args);
  return { register: r, rows: await decorate(r, rows) };
}

export async function getRegisterRow(actor: AdminUser, kind: string, id: number): Promise<RegisterRow | null> {
  const r = registerOr404(kind);
  assertCan(actor, r.read);
  const row = await first<Record<string, unknown>>(`SELECT * FROM ${r.table} WHERE id = ?`, id);
  return row ? (await decorate(r, [row]))[0] : null;
}

/** Turns one form value into the stored value, or records why it cannot be. */
async function parseField(f: Field, raw: string, errors: FormErrors): Promise<unknown> {
  const v = raw.trim();
  switch (f.type) {
    case "text":
    case "textarea": {
      const max = f.max ?? (f.type === "text" ? 200 : 8000);
      if (v.length > max) errors[f.key] = `${f.label} can be up to ${max.toLocaleString()} characters.`;
      if (f.required && !v) errors[f.key] = `${f.label} is required.`;
      return v.slice(0, max);
    }
    case "date": {
      const d = parseDate(v);
      if (d === undefined) errors[f.key] = "Use a real date.";
      if (f.required && !d) errors[f.key] = `${f.label} is required.`;
      return d ?? null;
    }
    case "select": {
      if (!v || !f.options || !(v in f.options)) {
        if (f.required || v) errors[f.key] = `Choose ${f.label.toLowerCase()}.`;
        return f.options ? Object.keys(f.options)[0] : "";
      }
      return v;
    }
    case "money": {
      if (!v) {
        if (f.required) errors[f.key] = `${f.label} is required.`;
        return null;
      }
      const cents = parseMoney(v);
      if (cents === null || cents < 0) errors[f.key] = "Enter an amount like 1250.00";
      return cents;
    }
    case "percent": {
      const n = Number(v.replace("%", ""));
      if (!v || !Number.isFinite(n) || n < 0 || n > 100) {
        errors[f.key] = "Enter a percentage from 0 to 100.";
        return 0;
      }
      return Math.round(n * 100);
    }
    case "number": {
      if (!v) return 0;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 100000) errors[f.key] = "Enter a whole number.";
      return Number.isInteger(n) ? n : 0;
    }
    case "bool":
      return v === "on" || v === "true" || v === "1" ? 1 : 0;
    case "ref": {
      if (!/^\d+$/.test(v)) {
        if (f.required) errors[f.key] = `Choose ${f.label.toLowerCase()}.`;
        return null;
      }
      const table = f.ref === "users" ? "users" : f.ref!;
      if (!(await first(`SELECT id FROM ${table} WHERE id = ?`, Number(v)))) errors[f.key] = "That choice no longer exists.";
      return Number(v);
    }
  }
}

async function fileCount(entity: string, id: number): Promise<number> {
  return (await first<{ n: number }>("SELECT COUNT(*) AS n FROM attachments WHERE entity_type = ? AND entity_id = ?", entity, id))?.n ?? 0;
}

export async function saveRegisterRow(
  request: Request,
  actor: AdminUser,
  kind: string,
  id: number | null,
  input: Record<string, string>,
): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  const r = registerOr404(kind);
  assertCan(actor, r.write);
  const errors: FormErrors = {};
  const values: Record<string, unknown> = {};
  for (const f of r.fields) {
    if (f.key === r.statusField) continue;
    values[f.key] = await parseField(f, input[f.key] ?? "", errors);
  }
  if (r.statusField) {
    const status = input[r.statusField] ?? "";
    if (!(status in r.statuses)) errors[r.statusField] = "Choose a status.";
    values[r.statusField] = status in r.statuses ? status : Object.keys(r.statuses)[0];
  }
  if (id !== null && !(await first(`SELECT id FROM ${r.table} WHERE id = ?`, id))) return { ok: false, errors: { form: "This record no longer exists." } };

  // Evidence: the proof a status rests on.
  const status = r.statusField ? String(values[r.statusField]) : "";
  for (const e of r.evidence) {
    if (!e.statuses.includes(status)) continue;
    const missing = (e.fields ?? []).filter((k) => values[k] === null || values[k] === "" || values[k] === undefined);
    for (const k of missing) errors[k] ??= `Needed for “${r.statuses[status]}”.`;
    if (e.file && !(id && (await fileCount(r.entity, id)))) errors[r.statusField] = id ? `${e.message} Attach it under Files, then save again.` : `${e.message} Save it first, attach the file, then set this status.`;
    else if (missing.length) errors[r.statusField] ??= e.message;
  }
  // Ownership can never add up to more than 100%.
  if (kind === "ownership" && typeof values.percent_bp === "number") {
    const others = (await first<{ n: number }>("SELECT COALESCE(SUM(percent_bp), 0) AS n FROM ownership WHERE id IS NOT ?", id))?.n ?? 0;
    if (others + (values.percent_bp as number) > 10000) errors.percent_bp = `That would make ownership ${percentLabel(others + (values.percent_bp as number))}. The total cannot exceed 100%.`;
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  // Sensitive fields are stored encrypted (checks above ran on the plain values).
  for (const f of r.fields) if (f.sensitive && typeof values[f.key] === "string") values[f.key] = await encryptField(values[f.key] as string);
  const cols = Object.keys(values);
  const now = nowIso();
  const title = String(values[r.titleField] ?? "") || r.singular;
  if (id === null) {
    const made = await run(
      `INSERT INTO ${r.table} (${cols.join(", ")}, created_by, created_at, updated_at) VALUES (${cols.map(() => "?").join(", ")}, ?, ?, ?)`,
      ...cols.map((c) => values[c]),
      actor.id,
      now,
      now,
    );
    await recordActivity(request, actor, "created", r.entity, String(made.id), `Added ${r.singular} ${registerCode(r, made.id)} “${title}”.`);
    return { ok: true, id: made.id };
  }
  const before = await first<Record<string, unknown>>(`SELECT ${r.statusField || "id"} AS s FROM ${r.table} WHERE id = ?`, id);
  await run(`UPDATE ${r.table} SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, ...cols.map((c) => values[c]), now, id);
  const changed = r.statusField && before && before.s !== status ? ` (${r.statuses[String(before.s)] ?? before.s} → ${r.statuses[status]})` : "";
  await recordActivity(request, actor, "updated", r.entity, String(id), `Updated ${r.singular} ${registerCode(r, id)} “${title}”${changed}.`);
  return { ok: true, id };
}

/** Removing the last proof file takes the record back from the status that needed it. */
export async function recheckRegisterEvidence(request: Request, actor: AdminUser, kind: string, id: number): Promise<void> {
  const r = registerOr404(kind);
  if (!r.statusField) return;
  const row = await first<Record<string, unknown>>(`SELECT ${r.statusField} AS s FROM ${r.table} WHERE id = ?`, id);
  if (!row) return;
  const needsFile = r.evidence.some((e) => e.file && e.statuses.includes(String(row.s)));
  if (needsFile && !(await fileCount(r.entity, id)) && FALLBACK[kind]) {
    await run(`UPDATE ${r.table} SET ${r.statusField} = ?, updated_at = ? WHERE id = ?`, FALLBACK[kind], nowIso(), id);
    await recordActivity(request, actor, "updated", r.entity, String(id), `${registerCode(r, id)} is no longer “${r.statuses[String(row.s)]}”: its proof was removed.`);
  }
}

export async function deleteRegisterRow(request: Request, actor: AdminUser, kind: string, id: number): Promise<boolean> {
  const r = registerOr404(kind);
  assertCan(actor, r.write);
  const row = await first<Record<string, unknown>>(`SELECT * FROM ${r.table} WHERE id = ?`, id);
  if (!row) return false;
  await deleteAttachmentsOf(r.entity as EntityType, id);
  await run(`DELETE FROM ${r.table} WHERE id = ?`, id);
  await recordActivity(request, actor, "deleted", r.entity, String(id), `Deleted ${r.singular} ${registerCode(r, id)} “${String(row[r.titleField] ?? "")}”.`);
  return true;
}

export type RegisterDeadline = { date: string; title: string; kind: string; href: string; overdue: boolean };

/** Every register deadline between two dates that this person may see. */
export async function registerDeadlines(actor: AdminUser, from: string, to: string): Promise<RegisterDeadline[]> {
  const today = todayInCompanyZone();
  const out: RegisterDeadline[] = [];
  for (const r of REGISTERS) {
    if (!r.deadlines.length || !can(actor, r.read)) continue;
    const rows = await all<Record<string, unknown>>(`SELECT * FROM ${r.table}`);
    for (const row of rows) {
      for (const d of r.deadlines) {
        if (d.statuses && !d.statuses.includes(String(row[r.statusField]))) continue;
        const date = d.date(row);
        if (!date || date < from || date > to) continue;
        const id = row.id as number;
        out.push({ date, title: `${registerCode(r, id)} ${String(row[r.titleField] ?? "") || r.singular}`, kind: d.label, href: `/admin/company/${r.kind}/${id}`, overdue: date < today });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ── Company profile ──────────────────────────────────────────────────────────

export type CompanyProfile = {
  legalName: string;
  entityType: string;
  stateOfFormation: string;
  formationDate: string | null;
  formationStatus: string;
  registeredAgent: string;
  principalAddress: string;
  fiscalYearEnd: string;
  notes: string;
  updatedAt: string | null;
};


export async function getCompanyProfile(actor: AdminUser): Promise<CompanyProfile> {
  assertCan(actor, "content.read");
  const r = await first<Record<string, string | null>>("SELECT * FROM company_profile WHERE id = 1");
  return {
    legalName: r?.legal_name ?? "",
    entityType: r?.entity_type ?? "",
    stateOfFormation: r?.state_of_formation ?? "",
    formationDate: r?.formation_date ?? null,
    formationStatus: r?.formation_status ?? "planning",
    registeredAgent: r?.registered_agent ?? "",
    principalAddress: r?.principal_address ?? "",
    fiscalYearEnd: r?.fiscal_year_end ?? "",
    notes: r?.notes ?? "",
    updatedAt: r?.updated_at ?? null,
  };
}

export async function saveCompanyProfile(request: Request, actor: AdminUser, input: Record<string, string>): Promise<{ ok: true } | { ok: false; errors: FormErrors }> {
  if (!can(actor, "compliance.manage")) return { ok: false, errors: { form: "Only an owner can change the company's legal details." } };
  const errors: FormErrors = {};
  const t = (k: string, max: number) => {
    const v = (input[k] ?? "").trim();
    if (v.length > max) errors[k] = `Up to ${max} characters.`;
    return v.slice(0, max);
  };
  const values = {
    legal_name: t("legalName", 200),
    entity_type: t("entityType", 100),
    state_of_formation: t("stateOfFormation", 100),
    registered_agent: t("registeredAgent", 300),
    principal_address: t("principalAddress", 500),
    fiscal_year_end: t("fiscalYearEnd", 20),
    notes: t("notes", 8000),
  };
  const formationDate = parseDate(input.formationDate ?? "");
  if (formationDate === undefined) errors.formationDate = "Use a real date.";
  const status = input.formationStatus ?? "planning";
  if (!(status in FORMATION_STATUSES)) errors.formationStatus = "Choose a status.";
  if ((status === "formed" || status === "active") && (!values.legal_name || !values.entity_type || !values.state_of_formation || !formationDate))
    errors.formationStatus = "A formed company needs its legal name, entity type, state of formation and formation date.";
  if (Object.keys(errors).length) return { ok: false, errors };
  await run(
    `INSERT INTO company_profile (id, legal_name, entity_type, state_of_formation, formation_date, formation_status, registered_agent, principal_address, fiscal_year_end, notes, updated_at, updated_by)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET legal_name = excluded.legal_name, entity_type = excluded.entity_type, state_of_formation = excluded.state_of_formation,
       formation_date = excluded.formation_date, formation_status = excluded.formation_status, registered_agent = excluded.registered_agent,
       principal_address = excluded.principal_address, fiscal_year_end = excluded.fiscal_year_end, notes = excluded.notes, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    values.legal_name,
    values.entity_type,
    values.state_of_formation,
    formationDate ?? null,
    status,
    values.registered_agent,
    values.principal_address,
    values.fiscal_year_end,
    values.notes,
    nowIso(),
    actor.id,
  );
  await recordActivity(request, actor, "updated", "company", "1", "Updated the company's legal details.");
  return { ok: true };
}

// ── Vendor verification ──────────────────────────────────────────────────────


export type VendorVerification = { status: string; licenseType: string; licenseNumber: string; checkedOn: string | null; coaOnFile: boolean; checkedByName: string; notes: string };

export async function getVendorVerification(actor: AdminUser, vendorId: number): Promise<VendorVerification> {
  assertCan(actor, "contacts.read");
  const r = await first<Record<string, string | number | null>>("SELECT * FROM vendor_verifications WHERE vendor_id = ?", vendorId);
  return {
    status: (r?.status as string) ?? "unverified",
    licenseType: (r?.license_type as string) ?? "",
    licenseNumber: await decryptField((r?.license_number as string) ?? ""),
    checkedOn: (r?.checked_on as string | null) ?? null,
    coaOnFile: r?.coa_on_file === 1,
    checkedByName: (r?.checked_by_name as string) ?? "",
    notes: await decryptField((r?.notes as string) ?? ""),
  };
}

export async function saveVendorVerification(request: Request, actor: AdminUser, vendorId: number, input: Record<string, string>): Promise<{ ok: true } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "contacts.write");
  const errors: FormErrors = {};
  const status = input.verificationStatus ?? "unverified";
  if (!(status in VERIFICATION_STATUSES)) errors.verificationStatus = "Choose a status.";
  const licenseType = (input.licenseType ?? "").trim().slice(0, 200);
  const licenseNumber = (input.licenseNumber ?? "").trim().slice(0, 100);
  const notes = (input.verificationNotes ?? "").trim();
  if (notes.length > 8000) errors.verificationNotes = "Up to 8,000 characters.";
  const checkedOn = parseDate(input.checkedOn ?? "");
  if (checkedOn === undefined) errors.checkedOn = "Use a real date.";
  if (status === "verified") {
    if (!checkedOn) errors.checkedOn = "Give the date you checked.";
    if (!notes) errors.verificationNotes = "Say what you checked (license, registrations, certificates, references) and where.";
    if (!(await fileCount("vendor", vendorId))) errors.verificationStatus = "Attach the proof you checked (license, certificate, COA) under Files before marking the vendor Verified.";
  }
  if (status === "rejected" && !notes) errors.verificationNotes = "Say why the vendor was rejected.";
  if (Object.keys(errors).length) return { ok: false, errors };
  const vendor = await first<{ name: string }>("SELECT name FROM vendors WHERE id = ?", vendorId);
  if (!vendor) return { ok: false, errors: { form: "This vendor no longer exists." } };
  await run(
    `INSERT INTO vendor_verifications (vendor_id, status, license_type, license_number, checked_on, coa_on_file, checked_by_name, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(vendor_id) DO UPDATE SET status = excluded.status, license_type = excluded.license_type, license_number = excluded.license_number,
       checked_on = excluded.checked_on, coa_on_file = excluded.coa_on_file, checked_by_name = excluded.checked_by_name, notes = excluded.notes, updated_at = excluded.updated_at`,
    vendorId,
    status,
    licenseType,
    await encryptField(licenseNumber),
    checkedOn ?? null,
    input.coaOnFile === "on" ? 1 : 0,
    status === "verified" || status === "rejected" ? actor.name : "",
    await encryptField(notes),
    nowIso(),
  );
  await recordActivity(request, actor, "verification", "vendor", String(vendorId), `Vendor “${vendor.name}”: ${VERIFICATION_STATUSES[status]}.`);
  return { ok: true };
}

/** After a vendor file is removed: a verified vendor without proof goes back to "being checked". */
export async function recheckVendorVerification(request: Request, actor: AdminUser, vendorId: number): Promise<void> {
  const v = await first<{ status: string }>("SELECT status FROM vendor_verifications WHERE vendor_id = ?", vendorId);
  if (v?.status === "verified" && !(await fileCount("vendor", vendorId))) {
    await run("UPDATE vendor_verifications SET status = 'in_review', updated_at = ? WHERE vendor_id = ?", nowIso(), vendorId);
    await recordActivity(request, actor, "verification", "vendor", String(vendorId), "Vendor no longer Verified: its proof was removed.");
  }
}
