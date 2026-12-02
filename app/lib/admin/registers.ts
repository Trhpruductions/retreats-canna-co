// Company registers (Specialization Phase 4): contracts, insurance,
// intellectual property, people, facilities, production plans, tax filings
// and ownership. One definition per register drives its list, its form, its
// validation and its deadlines (registers.server.ts). Shared with the pages;
// nothing secret lives here, and the server enforces every rule itself.

import type { Capability } from "~/lib/admin/labels";

export type FieldType = "text" | "textarea" | "date" | "select" | "money" | "percent" | "number" | "bool" | "ref";
export type RefTable = "vendors" | "users" | "products" | "facilities" | "contracts";

export type Field = {
  key: string; // the column
  label: string;
  type: FieldType;
  required?: boolean;
  max?: number;
  options?: Record<string, string>;
  ref?: RefTable;
  help?: string;
  /** Shown in the list. */
  list?: boolean;
  wide?: boolean;
  /** Encrypted at rest (crypto.server.ts); never searched. */
  sensitive?: boolean;
};

export type Evidence = {
  /** Status values that need proof. */
  statuses: string[];
  /** A file must be attached to the record. */
  file?: boolean;
  /** Fields that must be filled in. */
  fields?: string[];
  message: string;
};

export type Deadline = {
  label: string;
  /** The date column, or a computed date. */
  date: (row: Record<string, unknown>) => string | null;
  /** Only while the record is in one of these statuses (all when omitted). */
  statuses?: string[];
};

export type Register = {
  kind: string;
  table: string;
  entity: string; // attachments / notes entity type
  title: string;
  singular: string;
  description: string;
  read: Capability;
  write: Capability;
  titleField: string;
  statusField: string;
  statuses: Record<string, string>;
  fields: Field[];
  evidence: Evidence[];
  deadlines: Deadline[];
  code: string;
};

const minusDays = (date: unknown, days: unknown): string | null => {
  if (typeof date !== "string" || !date) return null;
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (Number(days) || 0));
  return d.toISOString().slice(0, 10);
};
const col = (key: string) => (row: Record<string, unknown>) => (typeof row[key] === "string" && row[key] ? (row[key] as string) : null);

export const REGISTERS: Register[] = [
  {
    kind: "contracts",
    table: "contracts",
    entity: "contract",
    title: "Contracts",
    singular: "contract",
    description: "Supply, manufacturing, lease, service and other agreements, with their renewal and notice dates.",
    read: "documents.read",
    write: "documents.write",
    titleField: "title",
    statusField: "status",
    code: "CON",
    statuses: { draft: "Draft", negotiating: "Negotiating", signed: "Signed", active: "Active", expired: "Expired", terminated: "Terminated" },
    fields: [
      { key: "title", label: "Title", type: "text", required: true, max: 200, list: true },
      {
        key: "kind",
        label: "Kind",
        type: "select",
        list: true,
        options: { supply: "Supply", manufacturing: "Manufacturing", nda: "Non-disclosure", lease: "Lease", services: "Services", licensing: "Licensing", employment: "Employment or contractor", partnership: "Partnership", other: "Other" },
      },
      { key: "counterparty", label: "Other party", type: "text", max: 200, list: true },
      { key: "vendor_id", label: "Vendor (if listed)", type: "ref", ref: "vendors" },
      { key: "status", label: "Status", type: "select", list: true },
      { key: "signed_on", label: "Signed on", type: "date" },
      { key: "starts_on", label: "Starts", type: "date" },
      { key: "ends_on", label: "Ends", type: "date", list: true },
      { key: "auto_renews", label: "Renews automatically", type: "bool" },
      { key: "notice_days", label: "Notice needed (days)", type: "number", help: "Days of notice to cancel or not renew." },
      { key: "value_cents", label: "Value", type: "money" },
      { key: "responsible_id", label: "Responsible person", type: "ref", ref: "users" },
      { key: "notes", label: "Key terms and notes", type: "textarea", max: 8000, wide: true, sensitive: true },
    ],
    evidence: [{ statuses: ["signed", "active"], file: true, fields: ["signed_on"], message: "A signed or active contract needs the signed copy attached and the date it was signed." }],
    deadlines: [
      { label: "Contract ends", date: col("ends_on"), statuses: ["signed", "active"] },
      { label: "Contract notice deadline", date: (r) => minusDays(r.ends_on, r.notice_days), statuses: ["signed", "active"] },
    ],
  },
  {
    kind: "insurance",
    table: "insurance_policies",
    entity: "insurance",
    title: "Insurance",
    singular: "policy",
    description: "Insurance policies and quotes: what is covered, by whom, until when.",
    read: "documents.read",
    write: "documents.write",
    titleField: "name",
    statusField: "status",
    code: "INSP",
    statuses: { researching: "Researching", quoted: "Quoted", active: "Active", expired: "Expired", cancelled: "Cancelled" },
    fields: [
      { key: "name", label: "Policy", type: "text", required: true, max: 200, list: true, help: "For example General liability." },
      {
        key: "kind",
        label: "Kind",
        type: "select",
        list: true,
        options: {
          general_liability: "General liability",
          product_liability: "Product liability",
          property: "Property",
          workers_comp: "Workers' compensation",
          cyber: "Cyber",
          directors_officers: "Directors and officers",
          crop: "Crop",
          auto: "Auto",
          other: "Other",
        },
      },
      { key: "insurer", label: "Insurer", type: "text", max: 200, list: true },
      { key: "policy_number", label: "Policy number", type: "text", max: 100, sensitive: true },
      { key: "status", label: "Status", type: "select", list: true },
      { key: "starts_on", label: "Starts", type: "date" },
      { key: "ends_on", label: "Ends", type: "date", list: true },
      { key: "premium_cents", label: "Premium (per year)", type: "money" },
      { key: "limits", label: "Limits", type: "text", max: 300 },
      { key: "coverage", label: "What it covers", type: "textarea", max: 8000, wide: true },
      { key: "notes", label: "Notes", type: "textarea", max: 8000, wide: true, sensitive: true },
    ],
    evidence: [{ statuses: ["active"], file: true, fields: ["policy_number", "starts_on", "ends_on"], message: "An active policy needs its policy document attached, the policy number and its dates." }],
    deadlines: [{ label: "Insurance policy ends", date: col("ends_on"), statuses: ["active"] }],
  },
  {
    kind: "ip",
    table: "ip_assets",
    entity: "ip",
    title: "Intellectual property",
    singular: "asset",
    description: "Trademarks, copyrights, domain names and trade secrets.",
    read: "documents.read",
    write: "documents.write",
    titleField: "name",
    statusField: "status",
    code: "IP",
    statuses: { idea: "Idea", in_use: "In use, not registered", filed: "Filed", registered: "Registered", abandoned: "Abandoned", expired: "Expired" },
    fields: [
      { key: "name", label: "Name", type: "text", required: true, max: 200, list: true },
      { key: "kind", label: "Kind", type: "select", list: true, options: { trademark: "Trademark", copyright: "Copyright", domain: "Domain name", trade_secret: "Trade secret", patent: "Patent", other: "Other" } },
      { key: "office", label: "Office or registrar", type: "text", max: 200, help: "For example USPTO, Texas Secretary of State, or the domain registrar." },
      { key: "registration_number", label: "Registration or serial number", type: "text", max: 100 },
      { key: "status", label: "Status", type: "select", list: true },
      { key: "filed_on", label: "Filed on", type: "date" },
      { key: "registered_on", label: "Registered on", type: "date" },
      { key: "renewal_due", label: "Renewal due", type: "date", list: true },
      { key: "notes", label: "Notes", type: "textarea", max: 8000, wide: true },
    ],
    evidence: [{ statuses: ["registered"], file: true, fields: ["registration_number", "registered_on"], message: "A registered asset needs its registration certificate attached, the number and the date." }],
    deadlines: [{ label: "IP renewal due", date: col("renewal_due"), statuses: ["registered", "filed", "in_use"] }],
  },
  {
    kind: "people",
    table: "people_records",
    entity: "person",
    title: "People",
    singular: "person",
    description: "Founders, employees, contractors and advisors (private). Sign-in accounts are under Users.",
    read: "users.manage",
    write: "users.manage",
    titleField: "name",
    statusField: "status",
    code: "PPL",
    statuses: { candidate: "Candidate", onboarding: "Onboarding", active: "Active", ended: "Ended" },
    fields: [
      { key: "name", label: "Name", type: "text", required: true, max: 200, list: true },
      { key: "kind", label: "Relationship", type: "select", list: true, options: { founder: "Founder", employee: "Employee", contractor: "Contractor", advisor: "Advisor", volunteer: "Volunteer" } },
      { key: "title", label: "Role", type: "text", max: 200, list: true },
      { key: "status", label: "Status", type: "select", list: true },
      { key: "email", label: "Email", type: "text", max: 200, sensitive: true },
      { key: "start_on", label: "Started", type: "date" },
      { key: "end_on", label: "Ended", type: "date" },
      { key: "agreement_signed", label: "Agreement signed", type: "bool", help: "Employment, contractor or confidentiality agreement." },
      { key: "notes", label: "Notes", type: "textarea", max: 8000, wide: true, sensitive: true },
    ],
    evidence: [{ statuses: ["active"], fields: ["start_on"], message: "An active person needs a start date." }],
    deadlines: [],
  },
  {
    kind: "facilities",
    table: "facilities",
    entity: "facility",
    title: "Facilities",
    singular: "facility",
    description: "Offices, warehouses, cultivation and manufacturing sites: plans and leases.",
    read: "operations.read",
    write: "operations.write",
    titleField: "name",
    statusField: "status",
    code: "FAC",
    statuses: { idea: "Idea", searching: "Searching", negotiating: "Negotiating", leased: "Leased or owned", active: "Active", closed: "Closed" },
    fields: [
      { key: "name", label: "Name", type: "text", required: true, max: 200, list: true },
      { key: "kind", label: "Kind", type: "select", list: true, options: { office: "Office", warehouse: "Warehouse", cultivation: "Cultivation", manufacturing: "Manufacturing", retail: "Retail", other: "Other" } },
      { key: "status", label: "Status", type: "select", list: true },
      { key: "address", label: "Address", type: "textarea", max: 1000, wide: true },
      { key: "contract_id", label: "Lease or purchase contract", type: "ref", ref: "contracts" },
      { key: "zoning_notes", label: "Zoning, permits and suitability", type: "textarea", max: 8000, wide: true },
      { key: "notes", label: "Notes", type: "textarea", max: 8000, wide: true },
    ],
    evidence: [{ statuses: ["leased", "active"], fields: ["address", "contract_id"], message: "A leased or active facility needs its address and its lease or purchase contract linked." }],
    deadlines: [],
  },
  {
    kind: "production",
    table: "production_plans",
    entity: "production",
    title: "Production plans",
    singular: "production plan",
    description: "Planned production runs by product and facility. Production does not make a product available for sale.",
    read: "operations.read",
    write: "operations.write",
    titleField: "batch_ref",
    statusField: "status",
    code: "PRD",
    statuses: { planned: "Planned", scheduled: "Scheduled", in_progress: "In progress", done: "Done", cancelled: "Cancelled" },
    fields: [
      { key: "product_id", label: "Product", type: "ref", ref: "products", required: true, list: true },
      { key: "facility_id", label: "Facility", type: "ref", ref: "facilities" },
      { key: "planned_on", label: "Planned for", type: "date", list: true },
      { key: "quantity", label: "Quantity", type: "text", max: 100 },
      { key: "status", label: "Status", type: "select", list: true },
      { key: "batch_ref", label: "Batch or lot", type: "text", max: 100, list: true },
      { key: "notes", label: "Notes", type: "textarea", max: 8000, wide: true },
    ],
    evidence: [{ statuses: ["done"], fields: ["batch_ref"], message: "A finished run needs its batch or lot number (it goes on the label and the lab test)." }],
    deadlines: [{ label: "Production planned", date: col("planned_on"), statuses: ["planned", "scheduled"] }],
  },
  {
    kind: "tax",
    table: "tax_filings",
    entity: "tax",
    title: "Tax filings",
    singular: "tax filing",
    description: "Federal and Texas tax filings and payments, with due dates.",
    read: "finance.read",
    write: "finance.write",
    titleField: "name",
    statusField: "status",
    code: "TAX",
    statuses: { upcoming: "Upcoming", prepared: "Prepared", filed: "Filed", paid: "Filed and paid", not_required: "Not required" },
    fields: [
      { key: "name", label: "Filing", type: "text", required: true, max: 200, list: true },
      {
        key: "kind",
        label: "Kind",
        type: "select",
        list: true,
        options: { federal_income: "Federal income tax", texas_franchise: "Texas franchise tax", sales_tax: "Sales and use tax", payroll: "Payroll tax", information_return: "Information return (1099…)", other: "Other" },
      },
      { key: "period", label: "Period", type: "text", max: 100, help: "For example 2026, or Q4 2026." },
      { key: "due_on", label: "Due", type: "date", required: true, list: true },
      { key: "status", label: "Status", type: "select", list: true },
      { key: "filed_on", label: "Filed on", type: "date" },
      { key: "amount_cents", label: "Amount", type: "money" },
      { key: "notes", label: "Notes", type: "textarea", max: 8000, wide: true, sensitive: true },
    ],
    evidence: [
      { statuses: ["filed", "paid"], file: true, fields: ["filed_on"], message: "A filed return needs the filing or confirmation attached and the date it was filed." },
      { statuses: ["not_required"], fields: ["notes"], message: "Write down why it is not required, and who said so." },
    ],
    deadlines: [{ label: "Tax filing due", date: col("due_on"), statuses: ["upcoming", "prepared"] }],
  },
  {
    kind: "ownership",
    table: "ownership",
    entity: "ownership",
    title: "Ownership",
    singular: "owner",
    description: "Who owns the company and how much. Owners only can change it.",
    read: "finance.read",
    write: "compliance.manage",
    titleField: "name",
    statusField: "",
    code: "OWN",
    statuses: {},
    fields: [
      { key: "name", label: "Name", type: "text", required: true, max: 200, list: true },
      { key: "kind", label: "Kind", type: "select", list: true, options: { individual: "Individual", entity: "Company or trust" } },
      { key: "title", label: "Title", type: "text", max: 200, list: true },
      { key: "percent_bp", label: "Ownership", type: "percent", required: true, list: true },
      { key: "units", label: "Shares or units", type: "text", max: 100, sensitive: true },
      { key: "since", label: "Owner since", type: "date" },
      { key: "notes", label: "Notes", type: "textarea", max: 8000, wide: true, sensitive: true },
    ],
    evidence: [],
    deadlines: [],
  },
];

export const FORMATION_STATUSES: Record<string, string> = { planning: "Planning", forming: "Being formed", formed: "Formed", active: "Active and in good standing", dissolved: "Dissolved" };
export const VERIFICATION_STATUSES: Record<string, string> = { unverified: "Not verified", in_review: "Being checked", verified: "Verified", rejected: "Rejected" };

export const registerFor = (kind: string): Register | null => REGISTERS.find((r) => r.kind === kind) ?? null;
export const registerCode = (r: Register, id: number) => `${r.code}-${String(id).padStart(3, "0")}`;

/** "12.5%" from basis points. */
export const percentLabel = (bp: number) => `${bp % 100 ? (bp / 100).toFixed(2).replace(/0$/, "") : String(bp / 100)}%`;
