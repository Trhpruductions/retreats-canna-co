// The private directory: contacts (people and companies the company deals
// with) and vendors (who it buys from or may buy from). Personal data, so
// only roles with "contacts.read" see it. Nothing here is ever public.

import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import {
  CONTACT_TYPES,
  CONTACT_TYPE_LABELS,
  RELATIONSHIPS,
  VENDOR_CATEGORIES,
  VENDOR_STATUSES,
  VENDOR_STATUS_LABELS,
  type ContactType,
  type Relationship,
  type VendorCategory,
  type VendorStatus,
} from "~/lib/admin/company";
import { linkProblem, type FormErrors } from "~/lib/admin/forms";
import { addDays, deleteAttachmentsOf, likePattern, PAGE_SIZE, pagesFor, parseDate, todayInCompanyZone } from "~/lib/admin/records.server";

const emailOk = (v: string) => !v || ((v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) && v.length <= 200);
const phoneOk = (v: string) => !v || /^[0-9+().\-\s ext]{5,40}$/i.test(v);

function cleanWebsite(v: string, errors: FormErrors): string {
  const value = v.trim();
  if (!value) return "";
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  if (linkProblem(withScheme)) errors.website = "Enter a web address like example.com.";
  return withScheme.slice(0, 300);
}

// ── Contacts ─────────────────────────────────────────────────────────────────

export type Contact = {
  id: number;
  name: string;
  organization: string;
  kind: "person" | "company";
  contactType: ContactType;
  email: string;
  phone: string;
  website: string;
  address: string;
  relationship: Relationship;
  followUpDate: string | null;
  followUpDue: boolean;
  notes: string;
  inquiryId: number | null;
  createdAt: string;
  updatedAt: string;
};

type ContactRow = {
  id: number;
  name: string;
  organization: string;
  kind: "person" | "company";
  contact_type: ContactType;
  email: string;
  phone: string;
  website: string;
  address: string;
  relationship: Relationship;
  follow_up_date: string | null;
  notes: string;
  inquiry_id: number | null;
  created_at: string;
  updated_at: string;
};

const CONTACT_COLUMNS = "id, name, organization, kind, contact_type, email, phone, website, address, relationship, follow_up_date, notes, inquiry_id, created_at, updated_at";

const toContact = (r: ContactRow, today: string): Contact => ({
  id: r.id,
  name: r.name,
  organization: r.organization,
  kind: r.kind,
  contactType: r.contact_type,
  email: r.email,
  phone: r.phone,
  website: r.website,
  address: r.address,
  relationship: r.relationship,
  followUpDate: r.follow_up_date,
  followUpDue: Boolean(r.follow_up_date && r.follow_up_date <= today && r.relationship !== "archived"),
  notes: r.notes,
  inquiryId: r.inquiry_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export type ContactFilter = { q: string; type: string; relationship: string; followUp: string; page: number };

export async function listContacts(actor: AdminUser, filter: ContactFilter): Promise<{ contacts: Contact[]; total: number; pages: number }> {
  assertCan(actor, "contacts.read");
  const today = todayInCompanyZone();
  const where: string[] = [];
  const args: unknown[] = [];
  if ((CONTACT_TYPES as readonly string[]).includes(filter.type)) {
    where.push("contact_type = ?");
    args.push(filter.type);
  }
  if ((RELATIONSHIPS as readonly string[]).includes(filter.relationship)) {
    where.push("relationship = ?");
    args.push(filter.relationship);
  } else where.push("relationship != 'archived'");
  if (filter.followUp === "due") {
    where.push("follow_up_date IS NOT NULL AND follow_up_date <= ?");
    args.push(addDays(today, 7));
  }
  if (filter.q) {
    where.push("(name LIKE ? ESCAPE '\\' OR organization LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')");
    args.push(likePattern(filter.q), likePattern(filter.q), likePattern(filter.q), likePattern(filter.q));
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (await first<{ n: number }>(`SELECT COUNT(*) n FROM contacts ${whereSql}`, ...args))?.n ?? 0;
  const rows = await all<ContactRow>(`SELECT ${CONTACT_COLUMNS} FROM contacts ${whereSql} ORDER BY name COLLATE NOCASE LIMIT ? OFFSET ?`, ...args, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE);
  return { contacts: rows.map((r) => toContact(r, today)), total, pages: pagesFor(total) };
}

export async function getContact(actor: AdminUser, id: number): Promise<Contact | null> {
  assertCan(actor, "contacts.read");
  const row = await first<ContactRow>(`SELECT ${CONTACT_COLUMNS} FROM contacts WHERE id = ?`, id);
  return row ? toContact(row, todayInCompanyZone()) : null;
}

export type ContactInput = {
  name: string;
  organization: string;
  kind: string;
  contactType: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  relationship: string;
  followUpDate: string;
  notes: string;
  inquiryId?: string;
};

export async function saveContact(request: Request, actor: AdminUser, id: number | null, input: ContactInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "contacts.write");
  const errors: FormErrors = {};
  const name = input.name.trim();
  if (name.length < 2 || name.length > 120) errors.name = "Enter a name (up to 120 characters).";
  const organization = input.organization.trim().slice(0, 160);
  const kind = input.kind === "company" ? "company" : "person";
  const contactType = (CONTACT_TYPES as readonly string[]).includes(input.contactType) ? (input.contactType as ContactType) : null;
  if (!contactType) errors.contactType = "Choose a type.";
  const email = input.email.trim().toLowerCase();
  if (!emailOk(email)) errors.email = "Enter a valid email address, or leave it blank.";
  const phone = input.phone.trim();
  if (!phoneOk(phone)) errors.phone = "Enter a phone number, or leave it blank.";
  const website = cleanWebsite(input.website, errors);
  const address = input.address.trim().slice(0, 400);
  const relationship = (RELATIONSHIPS as readonly string[]).includes(input.relationship) ? (input.relationship as Relationship) : null;
  if (!relationship) errors.relationship = "Choose the relationship.";
  const followUp = parseDate(input.followUpDate);
  if (followUp === undefined) errors.followUpDate = "Use a real date.";
  const notes = input.notes.trim();
  if (notes.length > 8000) errors.notes = "Notes can be up to 8,000 characters.";
  let inquiryId: number | null = null;
  if (input.inquiryId && /^\d+$/.test(input.inquiryId) && (await first("SELECT id FROM inquiries WHERE id = ?", Number(input.inquiryId)))) inquiryId = Number(input.inquiryId);
  if (Object.keys(errors).length || !contactType || !relationship) return { ok: false, errors };
  const now = nowIso();
  if (id === null) {
    const created = await run(
      `INSERT INTO contacts (name, organization, kind, contact_type, email, phone, website, address, relationship, follow_up_date, notes, inquiry_id, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      name, organization, kind, contactType, email, phone, website, address, relationship, followUp ?? null, notes, inquiryId, actor.id, now, now,
    );
    await recordActivity(request, actor, "created", "contact", String(created.id), `Added the contact ${name} (${CONTACT_TYPE_LABELS[contactType]}).`);
    return { ok: true, id: created.id };
  }
  if (!(await getContact(actor, id))) return { ok: false, errors: { form: "This contact no longer exists." } };
  await run(
    `UPDATE contacts SET name = ?, organization = ?, kind = ?, contact_type = ?, email = ?, phone = ?, website = ?, address = ?, relationship = ?, follow_up_date = ?, notes = ?, updated_at = ? WHERE id = ?`,
    name, organization, kind, contactType, email, phone, website, address, relationship, followUp ?? null, notes, now, id,
  );
  await recordActivity(request, actor, "updated", "contact", String(id), `Updated the contact ${name}.`);
  return { ok: true, id };
}

export async function deleteContact(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "contacts.write");
  const contact = await getContact(actor, id);
  if (!contact) return false;
  await deleteAttachmentsOf("contact", id);
  await run("DELETE FROM contacts WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "contact", String(id), `Deleted the contact ${contact.name}.`);
  return true;
}

/** Inquiries sent from this contact's email address. */
export async function inquiriesFrom(actor: AdminUser, email: string): Promise<{ id: number; kind: string; status: string; createdAt: string }[]> {
  if (!email || !can(actor, "inquiries.read")) return [];
  const rows = await all<{ id: number; kind: string; status: string; created_at: string }>(
    "SELECT id, kind, status, created_at FROM inquiries WHERE email = ? COLLATE NOCASE ORDER BY created_at DESC LIMIT 20",
    email,
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, status: r.status, createdAt: r.created_at }));
}

/** A contact made from an inquiry (name, email, company carried over), or the existing one with that email. */
export async function contactFromInquiry(request: Request, actor: AdminUser, inquiryId: number): Promise<number | null> {
  assertCan(actor, "contacts.write");
  assertCan(actor, "inquiries.read");
  const inquiry = await first<{ name: string; email: string; company: string; kind: string }>("SELECT name, email, company, kind FROM inquiries WHERE id = ?", inquiryId);
  if (!inquiry) return null;
  const existing = await first<{ id: number }>("SELECT id FROM contacts WHERE email = ? COLLATE NOCASE AND email != ''", inquiry.email);
  if (existing) return existing.id;
  const type: ContactType = inquiry.kind === "investor" ? "investor" : inquiry.kind === "supplier" ? "supplier" : inquiry.kind === "manufacturer" ? "potential_partner" : "other";
  const result = await saveContact(request, actor, null, {
    name: inquiry.name,
    organization: inquiry.company,
    kind: "person",
    contactType: type,
    email: inquiry.email,
    phone: "",
    website: "",
    address: "",
    relationship: "new",
    followUpDate: "",
    notes: "",
    inquiryId: String(inquiryId),
  });
  return result.ok ? result.id : null;
}

// ── Vendors ──────────────────────────────────────────────────────────────────

export type Vendor = {
  id: number;
  name: string;
  category: VendorCategory;
  status: VendorStatus;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  notes: string;
  followUpDate: string | null;
  followUpDue: boolean;
  contactId: number | null;
  contactLabel: string | null;
  createdAt: string;
  updatedAt: string;
};

type VendorRow = {
  id: number;
  name: string;
  category: VendorCategory;
  status: VendorStatus;
  contact_name: string;
  email: string;
  phone: string;
  website: string;
  notes: string;
  follow_up_date: string | null;
  contact_id: number | null;
  contact_label: string | null;
  created_at: string;
  updated_at: string;
};

const VENDOR_SELECT = `SELECT v.id, v.name, v.category, v.status, v.contact_name, v.email, v.phone, v.website, v.notes, v.follow_up_date, v.contact_id,
  c.name AS contact_label, v.created_at, v.updated_at FROM vendors v LEFT JOIN contacts c ON c.id = v.contact_id`;

const toVendor = (r: VendorRow, today: string): Vendor => ({
  id: r.id,
  name: r.name,
  category: r.category,
  status: r.status,
  contactName: r.contact_name,
  email: r.email,
  phone: r.phone,
  website: r.website,
  notes: r.notes,
  followUpDate: r.follow_up_date,
  followUpDue: Boolean(r.follow_up_date && r.follow_up_date <= today && r.status !== "archived"),
  contactId: r.contact_id,
  contactLabel: r.contact_label,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export type VendorFilter = { q: string; category: string; status: string; followUp: string; page: number };

export async function listVendors(actor: AdminUser, filter: VendorFilter): Promise<{ vendors: Vendor[]; total: number; pages: number }> {
  assertCan(actor, "contacts.read");
  const today = todayInCompanyZone();
  const where: string[] = [];
  const args: unknown[] = [];
  if ((VENDOR_CATEGORIES as readonly string[]).includes(filter.category)) {
    where.push("v.category = ?");
    args.push(filter.category);
  }
  if ((VENDOR_STATUSES as readonly string[]).includes(filter.status)) {
    where.push("v.status = ?");
    args.push(filter.status);
  } else where.push("v.status != 'archived'");
  if (filter.followUp === "due") {
    where.push("v.follow_up_date IS NOT NULL AND v.follow_up_date <= ?");
    args.push(addDays(today, 7));
  }
  if (filter.q) {
    where.push("(v.name LIKE ? ESCAPE '\\' OR v.contact_name LIKE ? ESCAPE '\\' OR v.email LIKE ? ESCAPE '\\' OR v.notes LIKE ? ESCAPE '\\')");
    args.push(likePattern(filter.q), likePattern(filter.q), likePattern(filter.q), likePattern(filter.q));
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (await first<{ n: number }>(`SELECT COUNT(*) n FROM vendors v ${whereSql}`, ...args))?.n ?? 0;
  const rows = await all<VendorRow>(`${VENDOR_SELECT} ${whereSql} ORDER BY v.name COLLATE NOCASE LIMIT ? OFFSET ?`, ...args, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE);
  return { vendors: rows.map((r) => toVendor(r, today)), total, pages: pagesFor(total) };
}

export async function getVendor(actor: AdminUser, id: number): Promise<Vendor | null> {
  assertCan(actor, "contacts.read");
  const row = await first<VendorRow>(`${VENDOR_SELECT} WHERE v.id = ?`, id);
  return row ? toVendor(row, todayInCompanyZone()) : null;
}

export type VendorInput = {
  name: string;
  category: string;
  status: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  notes: string;
  followUpDate: string;
  contactId: string;
};

export async function saveVendor(request: Request, actor: AdminUser, id: number | null, input: VendorInput): Promise<{ ok: true; id: number } | { ok: false; errors: FormErrors }> {
  assertCan(actor, "contacts.write");
  const errors: FormErrors = {};
  const name = input.name.trim();
  if (name.length < 2 || name.length > 160) errors.name = "Enter the vendor's name (up to 160 characters).";
  const category = (VENDOR_CATEGORIES as readonly string[]).includes(input.category) ? (input.category as VendorCategory) : null;
  if (!category) errors.category = "Choose a category.";
  const status = (VENDOR_STATUSES as readonly string[]).includes(input.status) ? (input.status as VendorStatus) : null;
  if (!status) errors.status = "Choose a status.";
  const contactName = input.contactName.trim().slice(0, 120);
  const email = input.email.trim().toLowerCase();
  if (!emailOk(email)) errors.email = "Enter a valid email address, or leave it blank.";
  const phone = input.phone.trim();
  if (!phoneOk(phone)) errors.phone = "Enter a phone number, or leave it blank.";
  const website = cleanWebsite(input.website, errors);
  const notes = input.notes.trim();
  if (notes.length > 8000) errors.notes = "Notes can be up to 8,000 characters.";
  const followUp = parseDate(input.followUpDate);
  if (followUp === undefined) errors.followUpDate = "Use a real date.";
  let contactId: number | null = null;
  if (input.contactId && /^\d+$/.test(input.contactId)) {
    if (await first("SELECT id FROM contacts WHERE id = ?", Number(input.contactId))) contactId = Number(input.contactId);
    else errors.contactId = "Choose a contact from the list.";
  }
  if (Object.keys(errors).length || !category || !status) return { ok: false, errors };
  const now = nowIso();
  if (id === null) {
    const created = await run(
      `INSERT INTO vendors (name, category, status, contact_name, email, phone, website, notes, follow_up_date, contact_id, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      name, category, status, contactName, email, phone, website, notes, followUp ?? null, contactId, actor.id, now, now,
    );
    await recordActivity(request, actor, "created", "vendor", String(created.id), `Added the vendor ${name} (${VENDOR_STATUS_LABELS[status]}).`);
    return { ok: true, id: created.id };
  }
  const before = await getVendor(actor, id);
  if (!before) return { ok: false, errors: { form: "This vendor no longer exists." } };
  await run(
    `UPDATE vendors SET name = ?, category = ?, status = ?, contact_name = ?, email = ?, phone = ?, website = ?, notes = ?, follow_up_date = ?, contact_id = ?, updated_at = ? WHERE id = ?`,
    name, category, status, contactName, email, phone, website, notes, followUp ?? null, contactId, now, id,
  );
  const changed = before.status !== status ? ` (status ${VENDOR_STATUS_LABELS[before.status]} → ${VENDOR_STATUS_LABELS[status]})` : "";
  await recordActivity(request, actor, "updated", "vendor", String(id), `Updated the vendor ${name}${changed}.`);
  return { ok: true, id };
}

export async function deleteVendor(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "contacts.write");
  const vendor = await getVendor(actor, id);
  if (!vendor) return false;
  await deleteAttachmentsOf("vendor", id);
  await run("DELETE FROM vendors WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "vendor", String(id), `Deleted the vendor ${vendor.name}.`);
  return true;
}

/** Contacts for the vendor form's "linked contact" list. */
export async function contactChoices(actor: AdminUser): Promise<{ id: number; label: string }[]> {
  assertCan(actor, "contacts.read");
  const rows = await all<{ id: number; name: string; organization: string }>("SELECT id, name, organization FROM contacts WHERE relationship != 'archived' ORDER BY name COLLATE NOCASE LIMIT 500");
  return rows.map((r) => ({ id: r.id, label: r.organization ? `${r.name} · ${r.organization}` : r.name }));
}

export type DirectorySummary = { contacts: number; vendors: number; followUpsDue: { type: "contact" | "vendor"; id: number; name: string; date: string }[]; vendorsByStatus: Record<string, number> };

/** For the dashboard: follow-ups due in the next week, and vendor counts. */
export async function directorySummary(actor: AdminUser): Promise<DirectorySummary | null> {
  if (!can(actor, "contacts.read")) return null;
  const week = addDays(todayInCompanyZone(), 7);
  const [contacts, vendors, due, byStatus] = await Promise.all([
    first<{ n: number }>("SELECT COUNT(*) n FROM contacts WHERE relationship != 'archived'"),
    first<{ n: number }>("SELECT COUNT(*) n FROM vendors WHERE status != 'archived'"),
    all<{ type: "contact" | "vendor"; id: number; name: string; date: string }>(
      `SELECT 'contact' AS type, id, name, follow_up_date AS date FROM contacts WHERE follow_up_date IS NOT NULL AND follow_up_date <= ? AND relationship != 'archived'
       UNION ALL SELECT 'vendor', id, name, follow_up_date FROM vendors WHERE follow_up_date IS NOT NULL AND follow_up_date <= ? AND status != 'archived'
       ORDER BY date LIMIT 6`,
      week,
      week,
    ),
    all<{ status: string; n: number }>("SELECT status, COUNT(*) n FROM vendors WHERE status != 'archived' GROUP BY status"),
  ]);
  return {
    contacts: contacts?.n ?? 0,
    vendors: vendors?.n ?? 0,
    followUpsDue: due,
    vendorsByStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])),
  };
}
