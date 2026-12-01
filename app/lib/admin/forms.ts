// Small helpers for reading admin forms and reporting what needs fixing.

export type FormErrors = Record<string, string>;

export type SaveResult<T = { id: number }> =
  | ({ ok: true; warnings?: string[] } & T)
  | { ok: false; errors: FormErrors };

/** A trimmed text value from a form. Line endings are normalised; control characters removed. */
export function str(form: FormData, key: string): string {
  const value = form.get(key);
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();
}

export function bool(form: FormData, key: string): boolean {
  const value = form.get(key);
  return value === "on" || value === "true" || value === "1";
}

export function int(form: FormData, key: string, fallback = 0): number {
  const value = Number.parseInt(String(form.get(key) ?? ""), 10);
  return Number.isFinite(value) ? value : fallback;
}

/** A positive whole-number id from a form or address, or null. */
export function idOrNull(value: unknown): number | null {
  const id = Number.parseInt(String(value ?? ""), 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function tooLong(errors: FormErrors, key: string, label: string, value: string, max: number): void {
  if (value.length > max) errors[key] = `${label} must be ${max} characters or fewer (it is ${value.length}).`;
}

export function required(errors: FormErrors, key: string, label: string, value: string): void {
  if (!value) errors[key] = `${label} is required.`;
}

/** A web address field: empty is allowed; otherwise it must be http(s). */
export function urlProblem(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "Use an address that starts with https://";
    return null;
  } catch {
    return "Enter a full web address, like https://example.com";
  }
}

/** A link field that may also point inside this site ("/news/…"). */
export function linkProblem(value: string): string | null {
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return null;
  return urlProblem(value);
}

// Words that usually signal a health or sales claim. Finding one does not
// block saving; it produces a reminder to have the wording checked.
const CLAIM_PATTERNS: [RegExp, string][] = [
  [/\b(cure[sd]?|treat(s|ed|ment)?|heal(s|ed|ing)?|diagnos\w*|prevent(s|ed)?\s+(disease|illness))\b/i, "medical treatment wording"],
  [/\b(pain|anxiety|depression|insomnia|inflammation|arthritis|cancer|seizure\w*|ptsd)\b/i, "a medical condition"],
  [/\b(relie(f|ve[sd]?)|therapeutic|medicinal|medical[- ]grade|doctor[- ]recommended|clinically)\b/i, "a health benefit claim"],
  [/\b(sleep|focus|calm(ing)?|relax(ing|ation)?|recovery|energi[sz]ing|mood|stress)\b/i, "a function or wellness claim"],
  [/\b(fda[- ]approved|lab[- ]tested|certified|licensed|approved by)\b/i, "an approval or certification claim"],
  [/\b(buy now|order now|for sale|in stock|add to cart|free shipping|\$\s?\d)/i, "sales wording or a price"],
  [/\b\d+(\.\d+)?\s?(mg|%)\s?(thc|cbd|thca|delta)/i, "a potency figure"],
];

/** Reminders about wording that may be a health, approval or sales claim. */
export function complianceWarnings(...texts: string[]): string[] {
  const joined = texts.join("\n");
  const found = new Set<string>();
  for (const [pattern, label] of CLAIM_PATTERNS) {
    const match = joined.match(pattern);
    if (match) found.add(`“${match[0]}” reads as ${label}. Make sure it is accurate and permitted before publishing.`);
  }
  return [...found];
}
