// Compliance Command Center (Specialization Phase 2): names and rules shared
// by the server and the pages. The server enforces every rule itself.

const labels = <T extends string>(entries: Record<T, string>) => entries;

// ── Licenses and permits ─────────────────────────────────────────────────────
export const LICENSE_KINDS = [
  "business_registration",
  "hemp_license",
  "consumable_hemp_registration",
  "manufacturing_license",
  "retail_registration",
  "sales_tax_permit",
  "facility_permit",
  "certificate_of_occupancy",
  "food_permit",
  "other",
] as const;
export type LicenseKind = (typeof LICENSE_KINDS)[number];
export const LICENSE_KIND_LABELS = labels<LicenseKind>({
  business_registration: "Business registration",
  hemp_license: "Hemp grower or handler license",
  consumable_hemp_registration: "Consumable hemp product license or registration",
  manufacturing_license: "Manufacturing license",
  retail_registration: "Retail registration",
  sales_tax_permit: "Sales tax permit",
  facility_permit: "Facility or building permit",
  certificate_of_occupancy: "Certificate of occupancy",
  food_permit: "Food or health permit",
  other: "Other",
});

export const JURISDICTIONS = ["federal", "texas", "county", "city", "other_state"] as const;
export type Jurisdiction = (typeof JURISDICTIONS)[number];
export const JURISDICTION_LABELS = labels<Jurisdiction>({ federal: "Federal", texas: "Texas", county: "County", city: "City", other_state: "Another state" });

export const LICENSE_STATUSES = ["researching", "not_required", "planned", "applying", "submitted", "active", "expired", "suspended", "revoked", "denied"] as const;
export type LicenseStatus = (typeof LICENSE_STATUSES)[number];
export const LICENSE_STATUS_LABELS = labels<LicenseStatus>({
  researching: "Researching whether it is needed",
  not_required: "Not required (with reason)",
  planned: "Needed, not applied for",
  applying: "Preparing the application",
  submitted: "Submitted, waiting",
  active: "Active",
  expired: "Expired",
  suspended: "Suspended",
  revoked: "Revoked",
  denied: "Denied",
});
export const licenseCode = (id: number) => `LIC-${String(id).padStart(3, "0")}`;

// ── Inspections ──────────────────────────────────────────────────────────────
export const INSPECTION_KINDS = ["routine", "pre_license", "complaint", "follow_up", "self_audit", "other"] as const;
export type InspectionKind = (typeof INSPECTION_KINDS)[number];
export const INSPECTION_KIND_LABELS = labels<InspectionKind>({
  routine: "Routine inspection",
  pre_license: "Pre-license inspection",
  complaint: "Complaint inspection",
  follow_up: "Follow-up inspection",
  self_audit: "Internal self-audit",
  other: "Other",
});
export const INSPECTION_RESULTS = ["scheduled", "passed", "passed_with_findings", "failed", "cancelled"] as const;
export type InspectionResult = (typeof INSPECTION_RESULTS)[number];
export const INSPECTION_RESULT_LABELS = labels<InspectionResult>({
  scheduled: "Scheduled",
  passed: "Passed",
  passed_with_findings: "Passed with findings",
  failed: "Failed",
  cancelled: "Cancelled",
});
export const inspectionCode = (id: number) => `INS-${String(id).padStart(3, "0")}`;

// ── Corrective actions ───────────────────────────────────────────────────────
export const ACTION_SOURCES = ["inspection", "incident", "compliance", "product", "audit", "other"] as const;
export type ActionSource = (typeof ACTION_SOURCES)[number];
export const ACTION_SOURCE_LABELS = labels<ActionSource>({
  inspection: "Inspection",
  incident: "Incident",
  compliance: "Compliance requirement",
  product: "Product compliance file",
  audit: "Internal audit",
  other: "Other",
});
export const ACTION_STATUSES = ["open", "in_progress", "completed", "verified", "cancelled"] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];
export const ACTION_STATUS_LABELS = labels<ActionStatus>({
  open: "Open",
  in_progress: "In progress",
  completed: "Completed, waiting for verification",
  verified: "Verified effective",
  cancelled: "Cancelled",
});
export const actionCode = (id: number) => `CA-${String(id).padStart(3, "0")}`;

// ── Regulatory alerts ────────────────────────────────────────────────────────
export const ALERT_STATUSES = ["new", "reviewing", "action_needed", "actioned", "no_impact"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];
export const ALERT_STATUS_LABELS = labels<AlertStatus>({
  new: "New",
  reviewing: "Reviewing",
  action_needed: "Action needed",
  actioned: "Actioned",
  no_impact: "No impact",
});
export const alertCode = (id: number) => `RA-${String(id).padStart(3, "0")}`;
