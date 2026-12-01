// The 51-product lineup (migration 8): loaded hidden and planned, in the right
// categories, with every stored "42" brought up to 51, and nothing public.

import { beforeEach, describe, expect, it } from "vitest";

import { getCatalogSummary, listPublishedProducts } from "~/lib/data.server";
import { SITE } from "~/lib/site";
import type { TestD1 } from "./d1";
import { freshDatabase } from "./setup-db";

let db: TestD1;
const q = <T>(sql: string) => db.db.prepare(sql).all() as T[];

beforeEach(async () => {
  db = await freshDatabase();
});

describe("the 51-product lineup", () => {
  it("loads all 51, hidden, planned and not available", () => {
    const rows = q<{ published: number; dev_status: string; availability: string; category_id: number | null }>(
      "SELECT published, dev_status, availability, category_id FROM products",
    );
    expect(rows).toHaveLength(51);
    expect(rows.every((r) => r.published === 0 && r.dev_status === "planned" && r.availability === "not_available")).toBe(true);
    expect(rows.every((r) => r.category_id !== null)).toBe(true);
  });

  it("has no placeholder or duplicate names", () => {
    const names = q<{ name: string; slug: string }>("SELECT name, slug FROM products").map((r) => r.name);
    expect(names.some((n) => /unreadable|needs changing|\(/i.test(n))).toBe(false);
    expect(new Set(q<{ slug: string }>("SELECT slug FROM products").map((r) => r.slug)).size).toBe(51);
  });

  it("files drinks, tinctures and topicals in their own categories", () => {
    const cats = q<{ slug: string; n: number }>(
      "SELECT c.slug, COUNT(p.id) AS n FROM categories c LEFT JOIN products p ON p.category_id = c.id GROUP BY c.slug",
    );
    const by = Object.fromEntries(cats.map((c) => [c.slug, c.n]));
    expect(Object.keys(by)).toHaveLength(9);
    expect(by).toMatchObject({ beverages: 5, "tinctures-capsules": 4, topicals: 2 });
  });

  it("keeps the public catalog empty and counts 51 planned", async () => {
    expect(SITE.plannedProducts).toBe(51);
    expect(await listPublishedProducts()).toHaveLength(0);
    const summary = await getCatalogSummary();
    expect(summary.planned).toBe(51);
    expect(summary.published).toBe(0);
  });

  it("leaves no stored text saying 42 or forty-two", () => {
    const text = q<{ t: string }>(
      `SELECT question || ' ' || answer AS t FROM faqs
       UNION ALL SELECT title || ' ' || excerpt || ' ' || body FROM news_posts
       UNION ALL SELECT title || ' ' || message FROM announcements`,
    )
      .map((r) => r.t)
      .join("\n");
    expect(/\b42\b|forty-two/i.test(text)).toBe(false);
    expect(text).toMatch(/51 planned products|Fifty-one/);
  });
});
