// Labels for the operations modules (assets, compliance, calendar, risks,
// incidents). Shared by the server and the pages.

const labels = <T extends string>(entries: Record<T, string>) => entries;

// ── Assets ───────────────────────────────────────────────────────────────────
export const ASSET_CATEGORIES = ["equipment", "cultivation", "technology", "furniture", "tools", "vehicle", "safety", "other"] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];
export const ASSET_CATEGORY_LABELS = labels<AssetCategory>({
  equipment: "Business equipment",
  cultivation: "Cultivation equipment",
  technology: "Computers and technology",
  furniture: "Furniture",
  tools: "Tools",
  vehicle: "Vehicle",
  safety: "Safety and security",
  other: "Other",
});
export const ASSET_STATUSES = ["planned", "ordered", "received", "active", "maintenance", "retired", "disposed"] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];
export const ASSET_STATUS_LABELS = labels<AssetStatus>({
  planned: "Planned",
  ordered: "Ordered",
  received: "Received",
  active: "Active",
  maintenance: "Under maintenance",
  retired: "Retired",
  disposed: "Disposed",
});
export const ASSET_CONDITIONS = ["new", "good", "fair", "poor", "broken", "unknown"] as const;
export type AssetCondition = (typeof ASSET_CONDITIONS)[number];
export const ASSET_CONDITION_LABELS = labels<AssetCondition>({ new: "New", good: "Good", fair: "Fair", poor: "Poor", broken: "Not working", unknown: "Not checked" });

// ── Compliance & readiness ───────────────────────────────────────────────────
export const COMPLIANCE_CATEGORIES = ["formation", "legal", "regulatory", "licensing", "insurance", "tax", "banking", "property", "contracts", "privacy", "website", "general"] as const;
export type ComplianceCategory = (typeof COMPLIANCE_CATEGORIES)[number];
export const COMPLIANCE_CATEGORY_LABELS = labels<ComplianceCategory>({
  formation: "Business formation",
  legal: "Legal review",
  regulatory: "Regulatory research",
  licensing: "Licensing verification",
  insurance: "Insurance",
  tax: "Tax",
  banking: "Banking",
  property: "Property",
  contracts: "Contracts",
  privacy: "Privacy",
  website: "Website",
  general: "General business",
});
export const COMPLIANCE_STATUSES = ["not_started", "research", "awaiting_review", "awaiting_docs", "in_progress", "verified", "complete", "blocked", "not_applicable"] as const;
export type ComplianceStatus = (typeof COMPLIANCE_STATUSES)[number];
export const COMPLIANCE_STATUS_LABELS = labels<ComplianceStatus>({
  not_started: "Not started",
  research: "Research required",
  awaiting_review: "Awaiting professional review",
  awaiting_docs: "Awaiting documentation",
  in_progress: "In progress",
  verified: "Verified",
  complete: "Complete",
  blocked: "Blocked",
  not_applicable: "Not applicable",
});
/** What the "verified" rests on. Personal research is never presented as professional verification. */
export const EVIDENCE_TYPES = ["none", "personal_research", "professional"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];
export const EVIDENCE_TYPE_LABELS = labels<EvidenceType>({
  none: "No evidence yet",
  personal_research: "Personal research (not professional advice)",
  professional: "Professional verification (attorney, CPA, agency, insurer…)",
});

// ── Calendar ─────────────────────────────────────────────────────────────────
export const EVENT_CATEGORIES = ["deadline", "meeting", "legal_review", "document_review", "insurance_renewal", "vendor_follow_up", "milestone", "website_update", "company_event", "other"] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];
export const EVENT_CATEGORY_LABELS = labels<EventCategory>({
  deadline: "Business deadline",
  meeting: "Meeting",
  legal_review: "Legal review",
  document_review: "Document review",
  insurance_renewal: "Insurance renewal",
  vendor_follow_up: "Vendor follow-up",
  milestone: "Milestone",
  website_update: "Website update",
  company_event: "Company event",
  other: "Other",
});
export const RECURRENCES = ["none", "weekly", "monthly", "yearly"] as const;
export type Recurrence = (typeof RECURRENCES)[number];
export const RECURRENCE_LABELS = labels<Recurrence>({ none: "Does not repeat", weekly: "Every week", monthly: "Every month", yearly: "Every year" });

// Where a calendar item comes from.
export type CalendarSource = "event" | "task" | "document" | "follow_up" | "compliance" | "asset" | "risk" | "incident" | "regulatory" | "company";
export const SOURCE_LABELS: Record<CalendarSource, string> = {
  event: "Event",
  task: "Task",
  document: "Document",
  follow_up: "Follow-up",
  compliance: "Compliance",
  asset: "Asset",
  risk: "Risk review",
  incident: "Incident follow-up",
  regulatory: "Licenses & inspections",
  company: "Company records",
};

// ── Risks & incidents ────────────────────────────────────────────────────────
export const RISK_CATEGORIES = ["regulatory", "legal", "financial", "operational", "supplier", "security", "reputational", "health_safety", "other"] as const;
export type RiskCategory = (typeof RISK_CATEGORIES)[number];
export const RISK_CATEGORY_LABELS = labels<RiskCategory>({
  regulatory: "Regulatory",
  legal: "Legal",
  financial: "Financial",
  operational: "Operational",
  supplier: "Supplier",
  security: "Security and data",
  reputational: "Reputational",
  health_safety: "Health and safety",
  other: "Other",
});
export const SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const SEVERITY_LABELS = labels<Severity>({ low: "Low", medium: "Medium", high: "High", critical: "Critical" });
export const LIKELIHOODS = ["rare", "unlikely", "possible", "likely", "almost_certain"] as const;
export type Likelihood = (typeof LIKELIHOODS)[number];
export const LIKELIHOOD_LABELS = labels<Likelihood>({ rare: "Rare", unlikely: "Unlikely", possible: "Possible", likely: "Likely", almost_certain: "Almost certain" });
export const RISK_STATUSES = ["open", "monitoring", "mitigated", "accepted", "closed"] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];
export const RISK_STATUS_LABELS = labels<RiskStatus>({ open: "Open", monitoring: "Monitoring", mitigated: "Mitigated", accepted: "Accepted", closed: "Closed" });
export const INCIDENT_STATUSES = ["open", "investigating", "resolved", "closed"] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export const INCIDENT_STATUS_LABELS = labels<IncidentStatus>({ open: "Open", investigating: "Investigating", resolved: "Resolved", closed: "Closed" });

/** Severity × likelihood on a 1–20 scale, for sorting the register. */
export const riskScore = (severity: Severity, likelihood: Likelihood) => (SEVERITIES.indexOf(severity) + 1) * (LIKELIHOODS.indexOf(likelihood) + 1);
export const riskCode = (id: number) => `R-${String(id).padStart(3, "0")}`;
export const incidentCode = (id: number) => `INC-${String(id).padStart(3, "0")}`;
export const assetCode = (id: number) => `A-${String(id).padStart(4, "0")}`;
