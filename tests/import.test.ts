import { describe, expect, it } from "vitest";

import {
  IMPORT_MAX_ROWS,
  IMPORT_TEMPLATE,
  parseCsv,
  parseDevStatus,
  parseProductSheet,
  parseSortOrder,
  parseStrainType,
  parseYesNo,
} from "~/lib/admin/import.server";

describe("CSV reading", () => {
  it("reads plain rows", () => {
    expect(parseCsv("a,b,c\n1,2,3\n").rows).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
  });
  it("handles CRLF and a final line without a break", () => {
    expect(parseCsv("a,b\r\n1,2").rows).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("handles old-style CR line ends", () => {
    expect(parseCsv("a,b\r1,2\r").rows).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("strips a UTF-8 byte-order mark", () => {
    expect(parseCsv("﻿name,summary\nX,Y").rows[0]).toEqual(["name", "summary"]);
  });
  it("reads quoted cells with commas", () => {
    expect(parseCsv('"Smith, Jo",b\n').rows).toEqual([["Smith, Jo", "b"]]);
  });
  it("reads doubled quotes inside quoted cells", () => {
    expect(parseCsv('"say ""hi""",x').rows).toEqual([['say "hi"', "x"]]);
  });
  it("keeps line breaks inside quotes, in LF and CRLF", () => {
    expect(parseCsv('"one\ntwo",b\n"three\r\nfour",d').rows).toEqual([["one\ntwo", "b"], ["three\r\nfour", "d"]]);
  });
  it("keeps empty cells", () => {
    expect(parseCsv("a,,c\n,,\n").rows).toEqual([["a", "", "c"], ["", "", ""]]);
  });
  it("treats a quote in the middle of an unquoted cell as text", () => {
    expect(parseCsv('5" pipe,b').rows).toEqual([['5" pipe', "b"]]);
  });
  it("reports a quote that is never closed", () => {
    expect(parseCsv('a,"open\nb').error).toMatch(/never closed/);
  });
  it("returns nothing for empty input", () => {
    expect(parseCsv("").rows).toEqual([]);
  });
});

describe("cell values", () => {
  it("reads yes and no", () => {
    expect(parseYesNo("Yes")).toBe(true);
    expect(parseYesNo(" TRUE ")).toBe(true);
    expect(parseYesNo("no")).toBe(false);
    expect(parseYesNo("")).toBe(false);
    expect(parseYesNo("maybe")).toBeNull();
  });
  it("reads development status by label or value", () => {
    expect(parseDevStatus("")).toBe("planned");
    expect(parseDevStatus("Research")).toBe("research");
    expect(parseDevStatus("Awaiting Regulatory Approval")).toBe("awaiting_regulatory_approval");
    expect(parseDevStatus("approved_for_publication")).toBe("approved_for_publication");
    expect(parseDevStatus("shipping")).toBeNull();
  });
  it("reads strain type by label or value", () => {
    expect(parseStrainType("")).toBe("");
    expect(parseStrainType("Indica")).toBe("indica");
    expect(parseStrainType("CBD-dominant")).toBe("cbd_dominant");
    expect(parseStrainType("cbd_dominant")).toBe("cbd_dominant");
    expect(parseStrainType("relaxing")).toBeNull();
  });
  it("reads sort order", () => {
    expect(parseSortOrder("")).toBe(0);
    expect(parseSortOrder("12")).toBe(12);
    expect(parseSortOrder("-3")).toBe(-3);
    expect(parseSortOrder("1.5")).toBeNull();
    expect(parseSortOrder("abc")).toBeNull();
  });
});

describe("product sheet", () => {
  it("accepts any column order and any header case", () => {
    const sheet = parseProductSheet("Summary,NAME\nShort,Import Test One\n");
    expect(sheet.fileProblems).toEqual([]);
    expect(sheet.rows[0].cells).toEqual({ summary: "Short", name: "Import Test One" });
    expect(sheet.rows[0].line).toBe(2);
  });
  it("requires a name column", () => {
    expect(parseProductSheet("summary\nx\n").fileProblems.join(" ")).toMatch(/“name”/);
  });
  it("notes unknown columns and ignores them", () => {
    const sheet = parseProductSheet("name,price\nImport Test One,5\n");
    expect(sheet.fileProblems).toEqual([]);
    expect(sheet.notes.join(" ")).toMatch(/price/);
    expect(sheet.rows[0].cells).toEqual({ name: "Import Test One" });
  });
  it("rejects a repeated column", () => {
    expect(parseProductSheet("name,name\na,b\n").fileProblems.join(" ")).toMatch(/more than once/);
  });
  it("skips blank rows but keeps real row numbers", () => {
    const sheet = parseProductSheet("name\n\nImport Test One\n,\nImport Test Two\n");
    expect(sheet.rows.map((r) => r.line)).toEqual([3, 5]);
  });
  it("rejects a header with no products", () => {
    expect(parseProductSheet(IMPORT_TEMPLATE).fileProblems.join(" ")).toMatch(/no products/);
  });
  it("rejects more rows than allowed", () => {
    const lines = ["name", ...Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, i) => `Import Test ${i}`)];
    expect(parseProductSheet(lines.join("\n")).fileProblems.join(" ")).toMatch(/most that can be imported/);
  });
  it("accepts exactly the allowed number of rows", () => {
    const lines = ["name", ...Array.from({ length: IMPORT_MAX_ROWS }, (_, i) => `Import Test ${i}`)];
    expect(parseProductSheet(lines.join("\n")).fileProblems).toEqual([]);
  });
  it("rejects a file over 1 MB", () => {
    expect(parseProductSheet(`name\n${"x".repeat(1024 * 1024)}`).fileProblems.join(" ")).toMatch(/1 MB/);
  });
  it("keeps multi-line quoted descriptions in one cell", () => {
    const sheet = parseProductSheet('name,description\nImport Test One,"Line one.\n\nLine two."\n');
    expect(sheet.rows[0].cells.description).toBe("Line one.\n\nLine two.");
  });
  it("the template is only a header row", () => {
    expect(IMPORT_TEMPLATE.trim().split(/\r?\n/)).toHaveLength(1);
    expect(IMPORT_TEMPLATE).toMatch(/^name,/);
  });
});
