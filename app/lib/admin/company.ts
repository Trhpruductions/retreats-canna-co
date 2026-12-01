// Labels and small helpers for the company-management modules that the
// admin screens need in the browser as well as on the server. Nothing secret.

/** A YYYY-MM-DD date as "Dec 1, 2026". */
export function formatDay(iso: string | null): string {
  if (!iso) return "";
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// ── Tasks ────────────────────────────────────────────────────────────────────

export const TASK_STATUSES = ["not_started", "in_progress", "waiting", "under_review", "blocked", "completed", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  waiting: "Waiting",
  under_review: "Under review",
  blocked: "Blocked",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const DONE_STATUSES: readonly TaskStatus[] = ["completed", "cancelled"];

export const TASK_PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

export const TASK_CATEGORIES = [
  "general",
  "decision",
  "formation",
  "legal",
  "compliance",
  "finance",
  "website",
  "product",
  "partnerships",
  "vendors",
  "operations",
  "marketing",
] as const;
export type TaskCategory = (typeof TASK_CATEGORIES)[number];
export const TASK_CATEGORY_LABELS: Record<TaskCategory, string> = {
  general: "General",
  decision: "Decision to make",
  formation: "Business formation",
  legal: "Legal",
  compliance: "Compliance",
  finance: "Finance",
  website: "Website",
  product: "Products",
  partnerships: "Partnerships",
  vendors: "Vendors",
  operations: "Operations",
  marketing: "Marketing",
};


// ── Journal & milestones ─────────────────────────────────────────────────────

export const JOURNAL_CATEGORIES = [
  "milestone",
  "decision",
  "achievement",
  "website",
  "formation",
  "partnership",
  "meeting",
  "announcement",
  "project",
  "lesson",
  "other",
] as const;
export type JournalCategory = (typeof JOURNAL_CATEGORIES)[number];
export const JOURNAL_CATEGORY_LABELS: Record<JournalCategory, string> = {
  milestone: "Milestone",
  decision: "Important decision",
  achievement: "Achievement",
  website: "Website progress",
  formation: "Business formation",
  partnership: "Partnership milestone",
  meeting: "Meeting",
  announcement: "Company announcement",
  project: "Completed project",
  lesson: "Lesson learned",
  other: "Other",
};
export const JOURNAL_VISIBILITY_LABELS = { team: "Whole team", owners: "Owners only" } as const;

// ── Documents ────────────────────────────────────────────────────────────────

export const DOCUMENT_CATEGORIES = [
  "formation",
  "legal",
  "compliance",
  "financial",
  "insurance",
  "contracts",
  "vendor",
  "policies",
  "sops",
  "operations",
  "property",
  "technology",
  "brand",
  "marketing",
  "tax",
  "other",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  formation: "Company formation",
  legal: "Legal",
  compliance: "Compliance",
  financial: "Financial",
  insurance: "Insurance",
  contracts: "Contracts",
  vendor: "Vendor documents",
  policies: "Policies",
  sops: "Standard operating procedures",
  operations: "Company operations",
  property: "Property & facilities",
  technology: "Technology",
  brand: "Brand assets",
  marketing: "Marketing",
  tax: "Tax documents",
  other: "Other",
};
export const DOCUMENT_STATUSES = ["draft", "current", "needs_review", "expired", "archived"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  draft: "Draft",
  current: "Current",
  needs_review: "Needs review",
  expired: "Expired",
  archived: "Archived",
};

// ── Contacts & vendors ───────────────────────────────────────────────────────

export const CONTACT_TYPES = [
  "attorney",
  "accountant",
  "professional",
  "vendor",
  "supplier",
  "partner",
  "potential_partner",
  "investor",
  "contractor",
  "government",
  "other",
] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];
export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  attorney: "Attorney",
  accountant: "Accountant",
  professional: "Professional service provider",
  vendor: "Vendor",
  supplier: "Supplier",
  partner: "Business partner",
  potential_partner: "Potential partner",
  investor: "Investor",
  contractor: "Contractor",
  government: "Government or regulator",
  other: "Other",
};
export const RELATIONSHIPS = ["new", "active", "follow_up", "inactive", "archived"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];
export const RELATIONSHIP_LABELS: Record<Relationship, string> = {
  new: "New",
  active: "Active",
  follow_up: "Follow-up needed",
  inactive: "Inactive",
  archived: "Archived",
};

export const VENDOR_STATUSES = ["prospect", "under_review", "contacted", "approved", "active", "inactive", "archived"] as const;
export type VendorStatus = (typeof VENDOR_STATUSES)[number];
export const VENDOR_STATUS_LABELS: Record<VendorStatus, string> = {
  prospect: "Prospect",
  under_review: "Under review",
  contacted: "Contacted",
  approved: "Approved",
  active: "Active",
  inactive: "Inactive",
  archived: "Archived",
};
export const VENDOR_CATEGORIES = [
  "cultivation_equipment",
  "lighting",
  "nutrients",
  "packaging",
  "lab_testing",
  "manufacturing",
  "technology",
  "professional_services",
  "insurance",
  "property",
  "office",
  "marketing",
  "other",
] as const;
export type VendorCategory = (typeof VENDOR_CATEGORIES)[number];
export const VENDOR_CATEGORY_LABELS: Record<VendorCategory, string> = {
  cultivation_equipment: "Cultivation equipment",
  lighting: "Lighting",
  nutrients: "Nutrients & growing supplies",
  packaging: "Packaging",
  lab_testing: "Lab testing",
  manufacturing: "Manufacturing",
  technology: "Technology",
  professional_services: "Professional services",
  insurance: "Insurance",
  property: "Property",
  office: "Office",
  marketing: "Marketing",
  other: "Other",
};
