// Specialization Phase 1: no product becomes available for sale because
// somebody clicks Publish. Every area of its compliance file must be approved,
// by an owner, with evidence, and any later change reopens the review.

import { beforeEach, describe, expect, it } from "vitest";

import { saveProduct, type ProductInput } from "~/lib/admin/catalog.server";
import { createUser } from "~/lib/admin/people.server";
import {
  addIngredient,
  addLabTest,
  getComplianceView,
  removeLabTest,
  reviewArea,
  saveComplianceFile,
  setLabelFile,
  type FileInput,
} from "~/lib/admin/product-compliance.server";
import { readPrivateFileFor } from "~/lib/admin/records.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import { getPublishedProduct } from "~/lib/data.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

let db: TestD1;
let owner: AdminUser;
let editor: AdminUser;
let productId: number;
let vendorId: number;
const req = () => siteRequest("/admin", { method: "POST" });
const pdf = (text = "coa") => new File([new TextEncoder().encode(`%PDF-1.4\n% ${text}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF`)], `${text}.pdf`, { type: "application/pdf" });
const one = <T>(sql: string, ...args: unknown[]) => db.db.prepare(sql).get(...(args as never[])) as T;

const baseProduct = (over: Partial<ProductInput> = {}): ProductInput => ({
  name: "Sunrise Test Blend",
  slug: "sunrise-test-blend",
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
  devStatus: "development",
  availability: "not_available",
  sortOrder: 0,
  published: true,
  ...over,
});

const fullFile = (over: Partial<FileInput> = {}): FileInput => ({
  classification: "hemp_cbd",
  classificationBasis: "Made from hemp flower tested below the federal THC limit.",
  intendedUse: "Adult use.",
  formulation: "",
  manufacturerVendorId: vendorId,
  supplierVendorId: null,
  sourcingNotes: "",
  labelStatements: "Keep out of reach of children. 21+ only.",
  packagingNotes: "",
  childResistant: "yes",
  legalNotes: "",
  ...over,
});

async function completeFile() {
  expect((await saveComplianceFile(req(), owner, productId, fullFile())).ok).toBe(true);
  expect((await addIngredient(req(), owner, productId, { name: "Hemp extract", role: "active", amount: "25 mg", supplierVendorId: vendorId, notes: "" })).ok).toBe(true);
  expect((await addLabTest(req(), owner, productId, { labName: "Test Lab", labAccreditation: "ISO 17025", batchRef: "A-1", testTypes: ["full_panel"], testedOn: "2026-11-30", result: "pass", keyResults: "", coa: pdf() })).ok).toBe(true);
  expect((await setLabelFile(req(), owner, productId, pdf("label"))).ok).toBe(true);
}

async function approveAll() {
  for (const area of ["classification", "formulation", "sourcing", "testing", "labeling"]) {
    const r = await reviewArea(req(), owner, productId, { area, decision: "approved", notes: "Checked." });
    expect(r).toEqual({ ok: true });
  }
  expect(await reviewArea(req(), owner, productId, { area: "legal", decision: "approved", notes: "Reviewed by the owner; no attorney yet." })).toEqual({ ok: true });
}

beforeEach(async () => {
  db = await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
  const made = await createUser(req(), owner, { name: "Eddie Editor", email: "editor@example.com", role: "editor", password: "another-long-passphrase-77" });
  if (!made.ok) throw new Error("user");
  editor = { id: made.id, email: "editor@example.com", name: "Eddie Editor", role: "editor", disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: true } as AdminUser;
  const saved = await saveProduct(req(), owner, null, baseProduct());
  if (!saved.ok) throw new Error(JSON.stringify(saved.errors));
  productId = saved.id;
  vendorId = Number(db.db.prepare("INSERT INTO vendors (name, created_at, updated_at) VALUES ('Acme Manufacturing', '2026-12-01', '2026-12-01')").run().lastInsertRowid);
  db.db.prepare("UPDATE settings SET value = 'true' WHERE key = 'sales_authorized'").run();
});

describe("the approval chain", () => {
  it("an empty file cannot be approved, and says what is missing", async () => {
    const view = (await getComplianceView(owner, productId))!;
    expect(view.areas.every((a) => !a.ready || a.area === "testing")).toBe(true);
    const r = await reviewArea(req(), owner, productId, { area: "classification", decision: "approved", notes: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Choose a classification/);
  });

  it("only an owner can approve; an editor prepares the file", async () => {
    await completeFile();
    const r = await reviewArea(req(), editor, productId, { area: "classification", decision: "approved", notes: "" });
    expect(r.ok).toBe(false);
    expect((await saveComplianceFile(req(), editor, productId, fullFile({ intendedUse: "Edited by editor." }))).ok).toBe(true);
  });

  it("legal comes last, and needs a note", async () => {
    await completeFile();
    const early = await reviewArea(req(), owner, productId, { area: "legal", decision: "approved", notes: "Looks fine" });
    expect(early.ok).toBe(false);
    if (!early.ok) expect(early.error).toMatch(/Approve these first/);
    for (const area of ["classification", "formulation", "sourcing", "testing", "labeling"]) await reviewArea(req(), owner, productId, { area, decision: "approved", notes: "" });
    expect((await reviewArea(req(), owner, productId, { area: "legal", decision: "approved", notes: "" })).ok).toBe(false);
  });

  it("a passing test needs its certificate; testing cannot be approved without one", async () => {
    const r = await addLabTest(req(), owner, productId, { labName: "Lab", labAccreditation: "", batchRef: "", testTypes: ["potency"], testedOn: "", result: "pass", keyResults: "", coa: null });
    expect(r.ok).toBe(false);
    await addLabTest(req(), owner, productId, { labName: "Lab", labAccreditation: "", batchRef: "", testTypes: ["potency"], testedOn: "", result: "pending", keyResults: "", coa: null });
    const view = (await getComplianceView(owner, productId))!;
    expect(view.areas.find((a) => a.area === "testing")?.ready).toBe(false);
  });
});

describe("going on sale", () => {
  it("Publish alone never makes a product available", async () => {
    const r = await saveProduct(req(), owner, productId, baseProduct({ availability: "available" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.availability).toMatch(/compliance file/);
  });

  it("with all six approved and sales authorized, it can be marked available and shows so publicly", async () => {
    await completeFile();
    await approveAll();
    expect(one<{ compliance_cleared: number }>("SELECT compliance_cleared FROM products WHERE id = ?", productId).compliance_cleared).toBe(1);
    const r = await saveProduct(req(), owner, productId, baseProduct({ availability: "available" }));
    expect(r.ok).toBe(true);
    expect((await getPublishedProduct("sunrise-test-blend"))?.availability).toBe("available");
  });

  it("a change after approval reopens the area and the legal review, and takes the product off sale", async () => {
    await completeFile();
    await approveAll();
    await saveProduct(req(), owner, productId, baseProduct({ availability: "available" }));
    // An editor swaps the lab test out.
    const test = one<{ id: number }>("SELECT id FROM product_tests WHERE product_id = ?", productId);
    await removeLabTest(req(), editor, productId, test.id);
    const view = (await getComplianceView(owner, productId))!;
    expect(view.areas.find((a) => a.area === "testing")?.status).toBe("reopened");
    expect(view.areas.find((a) => a.area === "legal")?.status).toBe("reopened");
    expect(view.areas.find((a) => a.area === "labeling")?.status).toBe("approved");
    expect(view.product.cleared).toBe(false);
    expect(view.product.availability).toBe("coming_soon");
    expect((await getPublishedProduct("sunrise-test-blend"))?.availability).not.toBe("available");
  });

  it("even if the stored availability says available, the public site hides it while the file is not cleared", async () => {
    db.db.prepare("UPDATE products SET availability = 'available', compliance_cleared = 0 WHERE id = ?").run(productId);
    expect((await getPublishedProduct("sunrise-test-blend"))?.availability).toBe("not_available");
  });

  it("rejecting an area sends the legal sign-off back too", async () => {
    await completeFile();
    await approveAll();
    await reviewArea(req(), owner, productId, { area: "labeling", decision: "rejected", notes: "Warning text too small." });
    const view = (await getComplianceView(owner, productId))!;
    expect(view.areas.find((a) => a.area === "labeling")?.status).toBe("rejected");
    expect(view.areas.find((a) => a.area === "legal")?.status).toBe("reopened");
    expect(view.product.cleared).toBe(false);
  });
});

describe("records", () => {
  it("keeps every decision as history and logs it", async () => {
    await completeFile();
    await approveAll();
    const n = one<{ n: number }>("SELECT COUNT(*) n FROM product_reviews WHERE product_id = ?", productId).n;
    expect(n).toBe(6);
    expect(one<{ n: number }>("SELECT COUNT(*) n FROM activity_log WHERE action = 'approved review'").n).toBe(6);
  });

  it("certificates and label files are private: viewers of the product may open them, nobody else", async () => {
    await completeFile();
    const view = (await getComplianceView(owner, productId))!;
    const coa = view.tests[0].coaFileId!;
    expect(await readPrivateFileFor(owner, coa)).not.toBeNull();
    expect(await readPrivateFileFor(editor, view.file.labelFileId!)).not.toBeNull();
    const relations = { ...editor, id: 999, role: "relations" } as AdminUser;
    expect(await readPrivateFileFor(relations, coa)).not.toBeNull(); // relations can read content
    const disabled = { ...editor, disabled: true } as AdminUser;
    expect(await readPrivateFileFor(disabled, coa)).toBeNull();
  });

  it("a non-cannabis product needs no lab test, but the reason must be written", async () => {
    await saveComplianceFile(req(), owner, productId, fullFile({ classification: "accessory", formulation: "Cotton tee, screen printed." }));
    const r = await reviewArea(req(), owner, productId, { area: "testing", decision: "approved", notes: "" });
    expect(r.ok).toBe(false);
    expect((await reviewArea(req(), owner, productId, { area: "testing", decision: "approved", notes: "Merchandise: no cannabinoids, no lab test needed." })).ok).toBe(true);
  });
});
