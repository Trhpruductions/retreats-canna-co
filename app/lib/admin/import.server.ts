// Admin: bulk product entry from a spreadsheet (CSV).
//
// Two steps. "Check" reads the file and reports every problem, saving nothing.
// "Import" reads the same file again, checks it again, and only when there are
// no problems saves every row in one database batch. The preview is never
// trusted: whatever arrives with the Import step is validated from scratch.
//
// Availability is never imported. New products start as Not available and an
// existing product keeps whatever availability it has.

import { IMPORT_COLUMNS, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, IMPORT_TEMPLATE, type ImportColumn } from "~/components/admin/import-columns";
import { complianceWarnings } from "~/lib/admin/forms";
import { productFieldProblems, productWriteStatement, type ProductInput } from "~/lib/admin/catalog.server";
import { assertCan, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, nowIso, transaction, type Statement } from "~/lib/db.server";
import {
  DEV_STATUS_LABELS,
  DEV_STATUSES,
  slugify,
  STRAIN_TYPE_LABELS,
  STRAIN_TYPES,
  type DevStatus,
  type StrainType,
} from "~/lib/types";

export { IMPORT_COLUMNS, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, IMPORT_TEMPLATE, type ImportColumn };

// ── CSV reading (pure) ───────────────────────────────────────────────────────

/**
 * Reads CSV text into rows of cells. Handles quoted cells, doubled quotes
 * inside them, commas and line breaks inside quotes, CRLF, LF or CR line ends
 * and a leading UTF-8 byte-order mark. Returns an error for a quote that is
 * never closed. A final line break does not create an empty row.
 */
export function parseCsv(input: string): { rows: string[][]; error: string | null } {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let cellStarted = false;

  const endCell = () => {
    row.push(cell);
    cell = "";
    cellStarted = false;
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && !cellStarted) {
      quoted = true;
      cellStarted = true;
    } else if (ch === ",") {
      endCell();
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      endRow();
    } else if (ch === "\n") {
      endRow();
    } else {
      cell += ch;
      cellStarted = true;
    }
  }
  if (quoted) return { rows, error: "A quoted cell is never closed. Check for a missing closing quote mark." };
  if (cellStarted || cell !== "" || row.length > 0) endRow();
  return { rows, error: null };
}

const isBlankRow = (row: string[]) => row.every((cell) => cell.trim() === "");

// ── Reading the product sheet (pure) ─────────────────────────────────────────

export type RawRow = { line: number; cells: Partial<Record<ImportColumn, string>> };

export type ParsedSheet = {
  /** Columns the file has, in the file's order. */
  columns: ImportColumn[];
  rows: RawRow[];
  /** Problems with the file as a whole. When any exist, nothing can be imported. */
  fileProblems: string[];
  /** Harmless remarks, such as columns that are ignored. */
  notes: string[];
};

const normalizeHeader = (text: string) => text.trim().toLowerCase().replace(/[\s-]+/g, "_");

export function parseProductSheet(text: string): ParsedSheet {
  const empty = (fileProblems: string[]): ParsedSheet => ({ columns: [], rows: [], fileProblems, notes: [] });
  if (new TextEncoder().encode(text).length > IMPORT_MAX_BYTES) return empty(["The file is larger than 1 MB."]);
  const parsed = parseCsv(text);
  if (parsed.error) return empty([parsed.error]);
  const lines = parsed.rows.map((cells, index) => ({ cells, line: index + 1 })).filter((r) => !isBlankRow(r.cells));
  if (!lines.length) return empty(["The file is empty. The first row must list the column names."]);

  const [header, ...body] = lines;
  const fileProblems: string[] = [];
  const notes: string[] = [];
  const known = IMPORT_COLUMNS as readonly string[];
  const columnAt: (ImportColumn | null)[] = [];
  const seen = new Set<string>();
  header.cells.forEach((raw) => {
    const name = normalizeHeader(raw);
    if (!name) {
      columnAt.push(null);
      return;
    }
    if (!known.includes(name)) {
      columnAt.push(null);
      notes.push(`Column “${raw.trim()}” is not one of the product columns and will be ignored.`);
      return;
    }
    if (seen.has(name)) {
      fileProblems.push(`The column “${name}” appears more than once in the first row.`);
      columnAt.push(null);
      return;
    }
    seen.add(name);
    columnAt.push(name as ImportColumn);
  });
  if (!seen.has("name")) fileProblems.push("The first row must include a column named “name”.");
  if (body.length > IMPORT_MAX_ROWS) fileProblems.push(`The file has ${body.length} product rows. The most that can be imported at once is ${IMPORT_MAX_ROWS}.`);
  if (!body.length && !fileProblems.length) fileProblems.push("The file has a header row but no products.");

  const rows: RawRow[] = body.map(({ cells, line }) => {
    const out: Partial<Record<ImportColumn, string>> = {};
    columnAt.forEach((column, index) => {
      if (column) out[column] = (cells[index] ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
    });
    return { line, cells: out };
  });
  return { columns: [...seen] as ImportColumn[], rows, fileProblems, notes };
}

// ── Reading single cells (pure) ──────────────────────────────────────────────

const loose = (text: string) => text.trim().toLowerCase().replace(/[\s_-]+/g, " ");

/** "yes", "true", "1", "y" → true; "no", "false", "0", "n" or empty → false; anything else → null. */
export function parseYesNo(value: string): boolean | null {
  const v = loose(value);
  if (["", "no", "n", "false", "0"].includes(v)) return false;
  if (["yes", "y", "true", "1"].includes(v)) return true;
  return null;
}

/** A development status from its label or value; empty means Planned; unknown → null. */
export function parseDevStatus(value: string): DevStatus | null {
  const v = loose(value);
  if (!v) return "planned";
  return DEV_STATUSES.find((s) => loose(s) === v || loose(DEV_STATUS_LABELS[s]) === v) ?? null;
}

/** A strain type from its label or value; empty means not set; unknown → null. */
export function parseStrainType(value: string): StrainType | "" | null {
  const v = loose(value);
  if (!v) return "";
  return STRAIN_TYPES.find((t) => loose(t) === v || loose(STRAIN_TYPE_LABELS[t]) === v) ?? null;
}

/** A whole number, empty meaning 0; anything else → null. */
export function parseSortOrder(value: string): number | null {
  if (value.trim() === "") return 0;
  return /^-?\d{1,6}$/.test(value.trim()) ? Number.parseInt(value.trim(), 10) : null;
}

// ── Checking against the database ────────────────────────────────────────────

type ExistingRow = {
  id: number;
  slug: string;
  name: string;
  category_id: number | null;
  summary: string;
  description: string;
  additional_info: string;
  image_media_id: number | null;
  image_alt: string;
  product_format: string;
  net_quantity: string;
  strain_type: string;
  coa_media_id: number | null;
  coa_label: string;
  dev_status: string;
  availability: string;
  sort_order: number;
  published: number;
};

export type ImportRowReport = {
  line: number;
  name: string;
  slug: string;
  action: "new" | "update";
  problems: string[];
  warnings: string[];
};

export type ImportCheck = {
  fileProblems: string[];
  notes: string[];
  rows: ImportRowReport[];
  /** True only when nothing is wrong anywhere and there is something to import. */
  ok: boolean;
  newCount: number;
  updateCount: number;
};

type Plan = { check: ImportCheck; statements: Statement[] };

async function planImport(text: string): Promise<Plan> {
  const sheet = parseProductSheet(text);
  const reports: ImportRowReport[] = [];
  const statements: Statement[] = [];
  const done = (): Plan => {
    const problems = sheet.fileProblems.length + reports.reduce((n, r) => n + r.problems.length, 0);
    return {
      statements,
      check: {
        fileProblems: sheet.fileProblems,
        notes: sheet.notes,
        rows: reports,
        ok: problems === 0 && reports.length > 0,
        newCount: reports.filter((r) => r.action === "new").length,
        updateCount: reports.filter((r) => r.action === "update").length,
      },
    };
  };
  if (sheet.fileProblems.length) return done();

  const [categories, existing] = await Promise.all([
    all<{ id: number; slug: string; name: string }>("SELECT id, slug, name FROM categories"),
    all<ExistingRow>(
      `SELECT id, slug, name, category_id, summary, description, additional_info, image_media_id, image_alt,
              product_format, net_quantity, strain_type, coa_media_id, coa_label, dev_status, availability,
              sort_order, published
       FROM products`,
    ),
  ]);
  const categoryByKey = new Map<string, number>();
  for (const c of categories) {
    categoryByKey.set(loose(c.name), c.id);
    categoryByKey.set(c.slug, c.id);
  }
  const bySlug = new Map(existing.map((p) => [p.slug, p]));
  const firstLineOfSlug = new Map<string, number>();
  const has = (column: ImportColumn) => sheet.columns.includes(column);
  const now = nowIso();

  for (const raw of sheet.rows) {
    const { cells } = raw;
    const problems: string[] = [];
    const name = cells.name ?? "";
    const slug = slugify(name);
    const current = slug ? bySlug.get(slug) : undefined;

    // Start from the stored product (an update) or from plain defaults (new),
    // then overlay the columns the file actually has.
    const input: ProductInput = current
      ? {
          name: current.name,
          slug: current.slug,
          categoryId: current.category_id,
          summary: current.summary,
          description: current.description,
          additionalInfo: current.additional_info,
          imageMediaId: current.image_media_id,
          imageAlt: current.image_alt,
          format: current.product_format,
          netQuantity: current.net_quantity,
          strainType: current.strain_type,
          coaMediaId: current.coa_media_id,
          coaLabel: current.coa_label,
          devStatus: current.dev_status,
          availability: current.availability,
          sortOrder: current.sort_order,
          published: current.published === 1,
        }
      : {
          name: "",
          slug: "",
          categoryId: null,
          summary: "",
          description: "",
          additionalInfo: "",
          imageMediaId: null,
          imageAlt: "",
          format: "",
          netQuantity: "",
          strainType: "",
          coaMediaId: null,
          coaLabel: "",
          devStatus: "planned",
          availability: "not_available",
          sortOrder: 0,
          published: false,
        };
    input.name = name;
    input.slug = slug;
    if (has("summary")) input.summary = cells.summary ?? "";
    if (has("description")) input.description = cells.description ?? "";
    if (has("additional_info")) input.additionalInfo = cells.additional_info ?? "";
    if (has("format")) input.format = cells.format ?? "";
    if (has("net_quantity")) input.netQuantity = cells.net_quantity ?? "";

    if (has("category")) {
      const value = cells.category ?? "";
      if (!value) input.categoryId = null;
      else {
        const id = categoryByKey.get(loose(value)) ?? categoryByKey.get(slugify(value));
        if (id === undefined) problems.push(`Category “${value}” does not exist. Add it under Categories first, or fix the spelling.`);
        else input.categoryId = id;
      }
    }
    if (has("strain_type")) {
      const strain = parseStrainType(cells.strain_type ?? "");
      if (strain === null) problems.push(`Strain type “${cells.strain_type}” is not recognized. Use: ${STRAIN_TYPES.map((t) => STRAIN_TYPE_LABELS[t]).join(", ")}, or leave it empty.`);
      else input.strainType = strain;
    }
    if (has("development_status")) {
      const status = parseDevStatus(cells.development_status ?? "");
      if (status === null) problems.push(`Development status “${cells.development_status}” is not recognized. Use: ${DEV_STATUSES.map((s) => DEV_STATUS_LABELS[s]).join(", ")}.`);
      else input.devStatus = status;
    }
    if (has("sort_order")) {
      const order = parseSortOrder(cells.sort_order ?? "");
      if (order === null) problems.push(`Sort order “${cells.sort_order}” must be a whole number.`);
      else input.sortOrder = order;
    }
    if (has("published")) {
      const published = parseYesNo(cells.published ?? "");
      if (published === null) problems.push(`Published “${cells.published}” must be yes or no.`);
      else input.published = published;
    }

    // The same rules as the product editor.
    const fieldErrors = productFieldProblems(input);
    for (const message of Object.values(fieldErrors)) problems.push(message);
    if (name && !slug) problems.push("The name needs at least one letter or number to make a web address.");
    if (slug) {
      const earlier = firstLineOfSlug.get(slug);
      if (earlier !== undefined) problems.push(`Same web address (${slug}) as the product on row ${earlier}. Each product needs a different name.`);
      else firstLineOfSlug.set(slug, raw.line);
    }

    reports.push({
      line: raw.line,
      name,
      slug,
      action: current ? "update" : "new",
      problems,
      warnings: complianceWarnings(input.name, input.summary, input.description, input.additionalInfo, input.format, input.netQuantity),
    });
    if (!problems.length) statements.push(productWriteStatement(current ? current.id : null, slug, input, now));
  }
  return done();
}

/** Step 1: reads and checks the file. Saves nothing. */
export async function checkProductImport(actor: AdminUser, text: string): Promise<ImportCheck> {
  assertCan(actor, "content.write");
  return (await planImport(text)).check;
}

/**
 * Step 2: checks the file again and, only when it has no problems, saves every
 * row in one database batch and logs one activity entry.
 */
export async function runProductImport(
  request: Request,
  actor: AdminUser,
  text: string,
): Promise<{ saved: number; check: ImportCheck }> {
  assertCan(actor, "content.write");
  const { check, statements } = await planImport(text);
  if (!check.ok || statements.length !== check.rows.length) return { saved: 0, check };
  await transaction(statements);
  const count = statements.length;
  await recordActivity(
    request,
    actor,
    "imported",
    "product",
    null,
    `Imported ${count} product${count === 1 ? "" : "s"} from a spreadsheet.`,
  );
  return { saved: count, check };
}
