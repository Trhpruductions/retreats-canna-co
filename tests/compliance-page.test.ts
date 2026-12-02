// Specialization Phase 7: the public compliance numbers come from the real
// records, count only what is approved, and never invent coverage.

import { beforeEach, describe, expect, it } from "vitest";

import { getCompliancePublic } from "~/lib/compliance-public.server";
import type { TestD1 } from "./d1";
import { freshDatabase } from "./setup-db";

let db: TestD1;
beforeEach(async () => {
  db = await freshDatabase();
});

describe("public compliance numbers", () => {
  it("count planned products and only cleared files as approved", async () => {
    const before = await getCompliancePublic();
    expect(before.productsPlanned).toBeGreaterThan(0);
    expect(before.productsCleared).toBe(0);
    db.db.prepare("UPDATE products SET compliance_cleared = 1 WHERE id = (SELECT MIN(id) FROM products)").run();
    expect((await getCompliancePublic()).productsCleared).toBe(1);
  });

  it("count live legal entries, attorney reviews and sources awaiting a re-check", async () => {
    const add = db.db.prepare(
      "INSERT INTO legal_authorities (title, jurisdiction, citation, official_url, status, last_verified_on, attorney_status, source_changed_at, created_at, updated_at) VALUES (?, ?, 'c', 'https://example.gov', ?, ?, ?, ?, '2026-12-01', '2026-12-01')",
    );
    add.run("LAW-001", "federal", "current", "2026-11-20", "reviewed", null);
    add.run("LAW-002", "texas", "pending", "2026-11-25", "not_reviewed", "2026-11-30T10:00:00Z");
    add.run("LAW-003", "texas", "repealed", "2026-11-29", "not_reviewed", null);
    const n = await getCompliancePublic();
    expect(n).toMatchObject({ authorities: 2, jurisdictions: 2, attorneyReviewed: 1, lastVerifiedOn: "2026-11-25", needsReverify: 1 });
  });
});
