// The shapes of the site's data, shared by pages, the admin area and the
// server. Nothing here touches the database, so it is safe to import anywhere.

// ── Products ─────────────────────────────────────────────────────────────────

export const DEV_STATUSES = [
  "planned",
  "research",
  "development",
  "awaiting_regulatory_approval",
  "approved_for_publication",
] as const;
export type DevStatus = (typeof DEV_STATUSES)[number];

export const DEV_STATUS_LABELS: Record<DevStatus, string> = {
  planned: "Planned",
  research: "Research",
  development: "Development",
  awaiting_regulatory_approval: "Awaiting Regulatory Approval",
  approved_for_publication: "Approved for Publication",
};

/** One line explaining each stage, for the public catalog and the admin form. */
export const DEV_STATUS_NOTES: Record<DevStatus, string> = {
  planned: "On the roadmap. Details have not been finalized.",
  research: "Being researched: formats, sourcing and requirements.",
  development: "In active development with potential partners.",
  awaiting_regulatory_approval: "Developed, waiting on the approvals it needs.",
  approved_for_publication: "Cleared to be shown here in full.",
};

export const AVAILABILITIES = ["not_available", "coming_soon", "available"] as const;
export type Availability = (typeof AVAILABILITIES)[number];

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  not_available: "Not available",
  coming_soon: "Coming soon",
  available: "Available",
};

export type Category = {
  id: number;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  /** How many published products are in the category (public lists only). */
  productCount: number;
};

export type Product = {
  id: number;
  slug: string;
  name: string;
  categoryId: number | null;
  categoryName: string | null;
  categorySlug: string | null;
  /** One or two sentences for cards. */
  summary: string;
  /** Full description. Blank lines separate paragraphs. */
  description: string;
  /** Anything else worth knowing. Blank lines separate paragraphs. */
  additionalInfo: string;
  /** Address of the product image on this site, or null when none was uploaded. */
  imageUrl: string | null;
  imageAlt: string;
  devStatus: DevStatus;
  availability: Availability;
  sortOrder: number;
  published: boolean;
  updatedAt: string;
  /** Product format as the company describes it, e.g. "Pre-roll" or "Tincture". Empty when not set. */
  format: string;
  /** Net quantity or size as it will be labelled, e.g. "1 g". Empty when not set. */
  netQuantity: string;
  /** Strain classification, or "" when not set or not applicable. */
  strainType: StrainType | "";
  /** Address of the lab report (certificate of analysis) PDF, or null when none is attached. */
  coaUrl: string | null;
  /** What the lab report covers, e.g. a batch or lot name. Empty when not set. */
  coaLabel: string;
};

/** Strain classifications a catalog may show. Labels only: no effects are implied. */
export const STRAIN_TYPES = ["indica", "sativa", "hybrid", "cbd_dominant", "not_applicable"] as const;
export type StrainType = (typeof STRAIN_TYPES)[number];

export const STRAIN_TYPE_LABELS: Record<StrainType, string> = {
  indica: "Indica",
  sativa: "Sativa",
  hybrid: "Hybrid",
  cbd_dominant: "CBD-dominant",
  not_applicable: "Not applicable",
};

export function isStrainType(value: unknown): value is StrainType {
  return typeof value === "string" && (STRAIN_TYPES as readonly string[]).includes(value);
}

export type CatalogSummary = {
  /** How many products the company is planning in total (42). */
  planned: number;
  /** How many have a published entry in the catalog so far. */
  published: number;
  /** Published products per development stage. */
  byStatus: Record<DevStatus, number>;
  categories: Category[];
};

// ── News ─────────────────────────────────────────────────────────────────────

export const NEWS_CATEGORIES = ["business", "website", "product", "partnership", "community", "milestone"] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export const NEWS_CATEGORY_LABELS: Record<NewsCategory, string> = {
  business: "Business announcement",
  website: "Website update",
  product: "Product development",
  partnership: "Partnership",
  community: "Community",
  milestone: "Company milestone",
};

export type NewsPost = {
  id: number;
  slug: string;
  title: string;
  category: NewsCategory;
  excerpt: string;
  /**
   * The article text. Blank lines separate paragraphs. A line starting with
   * "## " is a sub-heading and lines starting with "- " form a list.
   */
  body: string;
  coverUrl: string | null;
  coverAlt: string;
  status: "draft" | "published";
  /** ISO date-time, e.g. "2026-11-29T18:00:00.000Z". Null while a draft. */
  publishedAt: string | null;
  authorName: string | null;
  updatedAt: string;
};

// ── Announcements and FAQs ───────────────────────────────────────────────────

export type Announcement = {
  id: number;
  title: string;
  message: string;
  linkUrl: string | null;
  linkLabel: string | null;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
};

export type Faq = {
  id: number;
  question: string;
  answer: string;
  sortOrder: number;
  published: boolean;
};

// ── Settings shown publicly ──────────────────────────────────────────────────

export type SocialLink = { label: string; url: string };

export type PublicSettings = {
  contactEmail: string | null;
  /** Profiles the company has set. Empty ones are left out. */
  social: SocialLink[];
  /** Invite link to the community Discord, when one has been set. */
  discordUrl: string | null;
  /** True only after the owner confirms the legal pages were professionally reviewed. */
  legalReviewed: boolean;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

/** "November 29, 2026" from an ISO date. Always in US English and UTC so server and browser agree. */
export function formatDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

/** Lowercase letters, numbers and single dashes: the form a web address needs. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
