// Product compliance files: names and rules the admin pages need in the
// browser as well as on the server. Nothing secret lives here; the server
// checks every permission and every approval rule itself
// (product-compliance.server.ts).

// ── Regulatory classification ────────────────────────────────────────────────
// Categories for organising the review, not legal conclusions: the basis for a
// classification is written down and approved by a person, and the legal
// review records whether an attorney has looked at it.

export const CLASSIFICATIONS = ["undetermined", "hemp_cbd", "hemp_thc", "hemp_food", "marijuana", "accessory"] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

export const CLASSIFICATION_LABELS: Record<Classification, string> = {
  undetermined: "Not yet determined",
  hemp_cbd: "Hemp-derived, non-intoxicating (for example CBD)",
  hemp_thc: "Hemp-derived intoxicating cannabinoids (for example THC from hemp, THCA, delta-8)",
  hemp_food: "Hemp seed or hemp food ingredient",
  marijuana: "Marijuana (cannabis above the legal hemp THC limit)",
  accessory: "Not a cannabis product (merchandise, papers, devices)",
};

/** Accessories carry no cannabinoids, so lab testing and ingredient lists may be recorded as not applicable. */
export const isAccessory = (c: Classification) => c === "accessory";

// ── Ingredients ──────────────────────────────────────────────────────────────

export const INGREDIENT_ROLES = ["active", "carrier", "flavor", "preservative", "packaging_contact", "other"] as const;
export type IngredientRole = (typeof INGREDIENT_ROLES)[number];
export const INGREDIENT_ROLE_LABELS: Record<IngredientRole, string> = {
  active: "Active (cannabinoid or main ingredient)",
  carrier: "Carrier or base",
  flavor: "Flavor or terpene",
  preservative: "Preservative or stabilizer",
  packaging_contact: "Material touching the product",
  other: "Other",
};

// ── Lab tests ────────────────────────────────────────────────────────────────

export const TEST_TYPES = ["potency", "pesticides", "heavy_metals", "microbials", "mycotoxins", "residual_solvents", "moisture", "foreign_matter", "full_panel"] as const;
export type TestType = (typeof TEST_TYPES)[number];
export const TEST_TYPE_LABELS: Record<TestType, string> = {
  potency: "Cannabinoid potency",
  pesticides: "Pesticides",
  heavy_metals: "Heavy metals",
  microbials: "Microbials",
  mycotoxins: "Mycotoxins",
  residual_solvents: "Residual solvents",
  moisture: "Moisture / water activity",
  foreign_matter: "Foreign matter",
  full_panel: "Full panel",
};

export const TEST_RESULTS = ["pending", "pass", "fail"] as const;
export type TestResult = (typeof TEST_RESULTS)[number];
export const TEST_RESULT_LABELS: Record<TestResult, string> = { pending: "Pending", pass: "Pass", fail: "Fail" };

// ── Review areas and the approval chain ──────────────────────────────────────

export const REVIEW_AREAS = ["classification", "formulation", "sourcing", "testing", "labeling", "legal"] as const;
export type ReviewArea = (typeof REVIEW_AREAS)[number];

export const REVIEW_AREA_LABELS: Record<ReviewArea, string> = {
  classification: "Regulatory classification",
  formulation: "Ingredients and formulation",
  sourcing: "Supplier and manufacturer",
  testing: "Lab testing and certificates of analysis",
  labeling: "Label and packaging",
  legal: "Legal review",
};

/** What each area needs before it can be approved (shown on the page; enforced on the server). */
export const REVIEW_AREA_EVIDENCE: Record<ReviewArea, string> = {
  classification: "A classification other than “Not yet determined”, and the basis for it written down.",
  formulation: "At least one ingredient listed with its role (for a non-cannabis product, a written description is enough).",
  sourcing: "The manufacturer chosen from Vendors.",
  testing: "At least one passing lab test with its certificate of analysis attached (not needed for a non-cannabis product: say why in the review note).",
  labeling: "The current label artwork attached and the required label statements written down.",
  legal: "Every other area approved first, and a review note saying what was checked and by whom.",
};

export const REVIEW_DECISIONS = ["approved", "rejected", "reopened"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];
export type AreaStatus = "not_started" | ReviewDecision;

export const AREA_STATUS_LABELS: Record<AreaStatus, string> = {
  not_started: "Not reviewed",
  approved: "Approved",
  rejected: "Changes needed",
  reopened: "Needs review again",
};
