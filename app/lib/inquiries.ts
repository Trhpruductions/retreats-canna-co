// The four inquiry forms: what each one asks for and how answers are checked.
//
// This file is shared by the browser (to draw the fields) and the server (to
// validate what was sent), so the form and its checks can never drift apart.
// The server is the authority: it re-checks everything, whatever the browser did.

import { z } from "zod";

export const INQUIRY_KINDS = ["manufacturer", "supplier", "investor", "general"] as const;
export type InquiryKind = (typeof INQUIRY_KINDS)[number];

export function isInquiryKind(value: unknown): value is InquiryKind {
  return typeof value === "string" && (INQUIRY_KINDS as readonly string[]).includes(value);
}

export const GENERAL_INQUIRY_TYPES = [
  { value: "general", label: "General inquiry" },
  { value: "partnership", label: "Business partnership" },
  { value: "supplier", label: "Supplier inquiry" },
  { value: "media", label: "Media inquiry" },
  { value: "collaboration", label: "Collaboration request" },
  { value: "careers", label: "Careers and opportunities" },
  { value: "other", label: "Something else" },
] as const;

export type FieldSpec = {
  name: string;
  label: string;
  type: "text" | "email" | "url" | "textarea" | "select";
  required: boolean;
  maxLength: number;
  placeholder?: string;
  help?: string;
  autoComplete?: string;
  options?: readonly { value: string; label: string }[];
  /** Fields with the same `row` share a line on wide screens. */
  row?: string;
};

export type InquiryFormSpec = {
  kind: InquiryKind;
  /** Name used in menus, tabs and the admin inbox. */
  label: string;
  title: string;
  intro: string;
  submitLabel: string;
  fields: FieldSpec[];
};

const company = (required: boolean): FieldSpec => ({
  name: "company",
  label: "Company name",
  type: "text",
  required,
  maxLength: 160,
  autoComplete: "organization",
  row: "who",
});

const website: FieldSpec = {
  name: "website",
  label: "Website",
  type: "url",
  required: false,
  maxLength: 300,
  placeholder: "https://",
  autoComplete: "url",
  row: "where",
};

const message = (label: string, required: boolean, help?: string): FieldSpec => ({
  name: "message",
  label,
  type: "textarea",
  required,
  maxLength: 4000,
  help,
});

export const INQUIRY_FORMS: Record<InquiryKind, InquiryFormSpec> = {
  manufacturer: {
    kind: "manufacturer",
    label: "Manufacturers",
    title: "Manufacturer inquiry",
    intro: "For licensed manufacturers and processors who may be able to produce future Retreats Canna Co. products.",
    submitLabel: "Send manufacturer inquiry",
    fields: [
      company(true),
      { name: "name", label: "Contact name", type: "text", required: true, maxLength: 120, autoComplete: "name", row: "who" },
      { name: "email", label: "Business email", type: "email", required: true, maxLength: 200, autoComplete: "email", row: "where" },
      website,
      { name: "location", label: "Location", type: "text", required: true, maxLength: 160, placeholder: "City, state or region", autoComplete: "address-level2" },
      {
        name: "capabilities",
        label: "Manufacturing capabilities",
        type: "textarea",
        required: true,
        maxLength: 3000,
        help: "What you make, the licenses or certifications you hold, and typical minimums or lead times.",
      },
      message("Additional information", false),
    ],
  },
  supplier: {
    kind: "supplier",
    label: "Suppliers",
    title: "Supplier inquiry",
    intro: "For agricultural suppliers, packaging companies, laboratories, distributors and other service providers.",
    submitLabel: "Send supplier inquiry",
    fields: [
      company(true),
      { name: "name", label: "Contact name", type: "text", required: true, maxLength: 120, autoComplete: "name", row: "who" },
      { name: "email", label: "Business email", type: "email", required: true, maxLength: 200, autoComplete: "email", row: "where" },
      website,
      {
        name: "offerings",
        label: "Products or services offered",
        type: "textarea",
        required: true,
        maxLength: 3000,
        help: "For example packaging, cultivation supplies, laboratory testing, equipment or distribution.",
      },
      message("Additional information", false),
    ],
  },
  investor: {
    kind: "investor",
    label: "Investors",
    title: "Investor and strategic inquiry",
    intro: "For potential investors and strategic partners who would like to start a conversation.",
    submitLabel: "Send investor inquiry",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, maxLength: 120, autoComplete: "name", row: "who" },
      { ...company(false), label: "Business or organization" },
      { name: "email", label: "Email", type: "email", required: true, maxLength: 200, autoComplete: "email" },
      {
        name: "interest",
        label: "Investment or partnership interest",
        type: "textarea",
        required: true,
        maxLength: 3000,
        help: "Tell us what kind of involvement you have in mind. Please do not send funds or financial account details.",
      },
      message("Additional information", false),
    ],
  },
  general: {
    kind: "general",
    label: "General",
    title: "General inquiry",
    intro: "Questions, media requests, collaborations and anything that does not fit the other forms.",
    submitLabel: "Send message",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, maxLength: 120, autoComplete: "name", row: "who" },
      { name: "email", label: "Email", type: "email", required: true, maxLength: 200, autoComplete: "email", row: "who" },
      {
        name: "inquiryType",
        label: "Inquiry type",
        type: "select",
        required: true,
        maxLength: 40,
        options: GENERAL_INQUIRY_TYPES,
      },
      message("Message", true),
    ],
  },
};

// ── Validation ───────────────────────────────────────────────────────────────

/** Collapses whitespace runs and trims; keeps line breaks in long answers. */
function clean(value: string, multiline: boolean): string {
  const normalised = value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  return multiline
    ? normalised.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim()
    : normalised.replace(/\s+/g, " ").trim();
}

function fieldSchema(field: FieldSpec): z.ZodType<string> {
  const multiline = field.type === "textarea";
  let schema = z
    .string({ error: `${field.label} is required.` })
    .transform((v) => clean(v, multiline))
    .pipe(z.string().max(field.maxLength, `${field.label} must be ${field.maxLength} characters or fewer.`));

  const checked = schema.superRefine((value, ctx) => {
    if (!value) {
      if (field.required) ctx.addIssue({ code: "custom", message: `Please fill in “${field.label}”.` });
      return;
    }
    if (field.type === "email" && !(value.length <= 254 && /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/.test(value))) {
      ctx.addIssue({ code: "custom", message: "Please enter a valid email address, like name@company.com." });
    }
    if (field.type === "url") {
      let ok = false;
      try {
        const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
        ok = (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".");
      } catch {
        ok = false;
      }
      if (!ok) ctx.addIssue({ code: "custom", message: "Please enter a web address, like https://company.com." });
    }
    if (field.type === "select" && !field.options?.some((o) => o.value === value)) {
      ctx.addIssue({ code: "custom", message: `Please choose an option for “${field.label}”.` });
    }
    if (multiline && field.required && value.length < 10) {
      ctx.addIssue({ code: "custom", message: "Please add a little more detail (at least 10 characters)." });
    }
  });

  schema = checked as unknown as typeof schema;
  return schema as unknown as z.ZodType<string>;
}

export type InquiryValues = Record<string, string>;
export type InquiryErrors = Record<string, string>;

export type InquiryValidation =
  | { ok: true; values: InquiryValues }
  | { ok: false; values: InquiryValues; errors: InquiryErrors };

/**
 * Checks one submitted form. `raw` is whatever arrived, by field name.
 * Returns cleaned values, or one message per field that needs fixing.
 */
export function validateInquiry(kind: InquiryKind, raw: Record<string, unknown>): InquiryValidation {
  const spec = INQUIRY_FORMS[kind];
  const values: InquiryValues = {};
  const errors: InquiryErrors = {};

  for (const field of spec.fields) {
    const input = typeof raw[field.name] === "string" ? (raw[field.name] as string) : "";
    const result = fieldSchema(field).safeParse(input);
    if (result.success) {
      let value = result.data;
      if (field.type === "url" && value && !/^https?:\/\//i.test(value)) value = `https://${value}`;
      if (field.type === "email") value = value.toLowerCase();
      values[field.name] = value;
    } else {
      values[field.name] = clean(input, field.type === "textarea").slice(0, field.maxLength);
      errors[field.name] = result.error.issues[0]?.message ?? `Please check ${field.label.toLowerCase()}.`;
    }
  }

  return Object.keys(errors).length ? { ok: false, values, errors } : { ok: true, values };
}

/** What the form route answers with. */
export type InquiryResult =
  | { status: "sent"; kind: InquiryKind }
  | { status: "invalid"; kind: InquiryKind; values: InquiryValues; errors: InquiryErrors }
  | { status: "error"; kind: InquiryKind; values: InquiryValues; message: string };
