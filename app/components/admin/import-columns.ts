// The spreadsheet import's columns and limits. Kept apart from the server
// code so the import screen can show them in the browser.

export const IMPORT_MAX_BYTES = 1024 * 1024;
export const IMPORT_MAX_ROWS = 200;

/** The spreadsheet columns, in the order the template lists them. */
export const IMPORT_COLUMNS = [
  "name",
  "category",
  "summary",
  "description",
  "additional_info",
  "format",
  "net_quantity",
  "strain_type",
  "development_status",
  "sort_order",
  "published",
] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];

/** The template file: a header row and nothing else. */
export const IMPORT_TEMPLATE = `${IMPORT_COLUMNS.join(",")}
`;
