// Finance labels and money helpers, shared by the server and the pages.
// Amounts are stored as whole cents (integers), so totals never drift.

export const EXPENSE_CATEGORIES = [
  "formation",
  "legal",
  "accounting",
  "insurance",
  "technology",
  "website",
  "equipment",
  "office",
  "utilities",
  "property",
  "professional_services",
  "marketing",
  "travel",
  "supplies",
  "maintenance",
  "other",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  formation: "Formation",
  legal: "Legal",
  accounting: "Accounting",
  insurance: "Insurance",
  technology: "Technology",
  website: "Website",
  equipment: "Equipment",
  office: "Office",
  utilities: "Utilities",
  property: "Property",
  professional_services: "Professional services",
  marketing: "Marketing",
  travel: "Travel",
  supplies: "Supplies",
  maintenance: "Maintenance",
  other: "Other",
};

export const EXPENSE_STATUSES = ["paid", "pending", "refunded", "void"] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];
export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  paid: "Paid",
  pending: "Pending (owed)",
  refunded: "Refunded",
  void: "Void (entered by mistake)",
};

export const PAYMENT_METHODS = ["card", "bank_transfer", "cash", "check", "paypal", "other", "unknown"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card: "Card",
  bank_transfer: "Bank transfer",
  cash: "Cash",
  check: "Check",
  paypal: "PayPal",
  other: "Other",
  unknown: "Not recorded",
};

export const BUDGET_CATEGORIES = [
  "formation",
  "legal",
  "regulatory",
  "insurance",
  "accounting",
  "technology",
  "property",
  "utilities",
  "equipment",
  "cultivation",
  "supplies",
  "operating",
  "reserves",
  "other",
] as const;
export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number];
export const BUDGET_CATEGORY_LABELS: Record<BudgetCategory, string> = {
  formation: "Formation",
  legal: "Legal consultation",
  regulatory: "Regulatory consultation",
  insurance: "Insurance",
  accounting: "Accounting",
  technology: "Technology",
  property: "Property",
  utilities: "Utilities",
  equipment: "Business equipment",
  cultivation: "Cultivation equipment",
  supplies: "Supplies",
  operating: "General operating expenses",
  reserves: "Emergency reserves",
  other: "Other",
};

/** How firm a budget line is. Only "paid" money has actually left the business. */
export const BUDGET_STAGES = ["estimated", "quoted", "approved", "purchased", "paid", "cancelled"] as const;
export type BudgetStage = (typeof BUDGET_STAGES)[number];
export const BUDGET_STAGE_LABELS: Record<BudgetStage, string> = {
  estimated: "Estimated (not verified)",
  quoted: "Quoted by a vendor",
  approved: "Approved to buy",
  purchased: "Purchased, not fully paid",
  paid: "Paid",
  cancelled: "Cancelled",
};

export const PRIORITIES = ["low", "normal", "high", "critical"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { low: "Low", normal: "Normal", high: "High", critical: "Critical" };

/** The owner decides what each payment is; the site never guesses. */
export const CONTRIBUTION_CLASSES = [
  "unclassified",
  "capital_contribution",
  "loan",
  "reimbursement",
  "revenue",
  "founder_compensation",
  "business_expense",
] as const;
export type ContributionClass = (typeof CONTRIBUTION_CLASSES)[number];
export const CONTRIBUTION_CLASS_LABELS: Record<ContributionClass, string> = {
  unclassified: "Not classified yet",
  capital_contribution: "Capital contribution",
  loan: "Loan to the company",
  reimbursement: "Reimbursement",
  revenue: "Business revenue",
  founder_compensation: "Founder compensation",
  business_expense: "Business expense paid personally",
};

// ── Money ────────────────────────────────────────────────────────────────────

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** 297367 → "$2,973.67" */
export const money = (cents: number | null | undefined) => usd.format((cents ?? 0) / 100);

/** "$1,234.56" / "1234.5" / "1234" → 123456 cents. Null when it is not a usable amount. */
export function parseMoney(input: string): number | null {
  const clean = input.trim().replace(/[$,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** 123456 → "1234.56" for an input's default value. */
export const moneyInput = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2));
