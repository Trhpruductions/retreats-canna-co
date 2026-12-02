// Legal Research Center (Specialization Phase 3): names and rules shared by
// the server and the pages. The library is research, never legal advice:
// every entry shows whether an attorney has reviewed it.

const labels = <T extends string>(entries: Record<T, string>) => entries;

export const AUTHORITY_TYPES = ["statute", "regulation", "agency_guidance", "executive_order", "court_decision", "proposed_rule", "local_ordinance"] as const;
export type AuthorityType = (typeof AUTHORITY_TYPES)[number];
export const AUTHORITY_TYPE_LABELS = labels<AuthorityType>({
  statute: "Statute",
  regulation: "Regulation (administrative rule)",
  agency_guidance: "Agency guidance",
  executive_order: "Executive order",
  court_decision: "Court decision",
  proposed_rule: "Proposed rule",
  local_ordinance: "Local ordinance",
});

export const AUTHORITY_STATUSES = ["current", "pending", "proposed", "superseded", "repealed"] as const;
export type AuthorityStatus = (typeof AUTHORITY_STATUSES)[number];
export const AUTHORITY_STATUS_LABELS = labels<AuthorityStatus>({
  current: "In effect",
  pending: "Enacted, not yet in effect",
  proposed: "Proposed",
  superseded: "Superseded",
  repealed: "Repealed",
});

export const TOPICS = [
  "hemp",
  "cannabis",
  "licensing",
  "testing",
  "labeling",
  "packaging",
  "advertising",
  "sales",
  "age_restriction",
  "production",
  "controlled_substances",
  "food_and_drug",
  "tax",
  "corporate",
  "employment",
  "privacy",
] as const;
export type Topic = (typeof TOPICS)[number];
export const TOPIC_LABELS = labels<Topic>({
  hemp: "Hemp",
  cannabis: "Cannabis / marijuana",
  licensing: "Licensing",
  testing: "Testing",
  labeling: "Labeling",
  packaging: "Packaging",
  advertising: "Advertising",
  sales: "Sales",
  age_restriction: "Age limits",
  production: "Production",
  controlled_substances: "Controlled substances",
  food_and_drug: "Food and drug",
  tax: "Tax",
  corporate: "Corporate",
  employment: "Employment",
  privacy: "Privacy",
});

export const CONFIDENCES = ["low", "medium", "high"] as const;
export type Confidence = (typeof CONFIDENCES)[number];
export const CONFIDENCE_LABELS = labels<Confidence>({
  low: "Low: not fully confirmed",
  medium: "Medium: read on the source, details unclear",
  high: "High: read directly on the official source",
});

export const ATTORNEY_STATUSES = ["not_reviewed", "in_review", "reviewed", "needs_update"] as const;
export type AttorneyStatus = (typeof ATTORNEY_STATUSES)[number];
export const ATTORNEY_STATUS_LABELS = labels<AttorneyStatus>({
  not_reviewed: "Not reviewed by an attorney",
  in_review: "With an attorney",
  reviewed: "Reviewed by an attorney",
  needs_update: "Changed since the attorney's review",
});

export const QUESTION_STATUSES = ["open", "answered", "needs_attorney", "closed"] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];
export const QUESTION_STATUS_LABELS = labels<QuestionStatus>({
  open: "Open",
  answered: "Answered (research)",
  needs_attorney: "Needs an attorney",
  closed: "Closed",
});

/** Days after which an entry must be checked against its source again. */
export const REVERIFY_AFTER_DAYS = 180;

export const authorityCode = (id: number) => `LAW-${String(id).padStart(3, "0")}`;
export const questionCode = (id: number) => `RQ-${String(id).padStart(3, "0")}`;

/**
 * Official sources only: government hosts (.gov, .mil, state .us domains such
 * as sos.state.tx.us). Blogs, law-firm pages and summary sites are refused.
 */
export function officialSourceProblem(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "Enter the full address of the official source, starting with https://";
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "Use an address that starts with https://";
  const host = parsed.hostname.toLowerCase();
  const official = /\.gov$/.test(host) || /\.mil$/.test(host) || /\.gov\.[a-z]{2}$/.test(host) || /(^|\.)state\.[a-z]{2}\.us$/.test(host) || /\.[a-z]{2}\.us$/.test(host);
  return official ? null : "Use the official government source (a .gov or state .us address), not a blog, news story or law-firm summary.";
}
