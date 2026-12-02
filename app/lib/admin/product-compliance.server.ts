// Product compliance files (Specialization Phase 1).
//
// Every product has a compliance file in six review areas. An area can be
// approved only by an owner, only when its evidence is in the file, and the
// legal review only after the other five. Any later change to an approved
// area reopens it (and the legal review with it). A product can be offered as
// "Available" only while all six are approved AND the company-wide sales
// switch is on; clicking Publish never does it.
//
// Approvals here are the company's own internal sign-off. They are never a
// regulator's approval, and nothing here says the company may sell.

import {
  CLASSIFICATIONS,
  INGREDIENT_ROLES,
  isAccessory,
  REVIEW_AREA_LABELS,
  REVIEW_AREAS,
  TEST_RESULTS,
  TEST_TYPES,
  type AreaStatus,
  type Classification,
  type IngredientRole,
  type ReviewArea,
  type TestResult,
  type TestType,
} from "~/lib/admin/product-compliance";
import { tooLong, type FormErrors } from "~/lib/admin/forms";
import { parseDate, storePrivateFile } from "~/lib/admin/records.server";
import { assertCan, can, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";

// ── Reading ──────────────────────────────────────────────────────────────────

export type ComplianceFile = {
  classification: Classification;
  classificationBasis: string;
  intendedUse: string;
  formulation: string;
  manufacturerVendorId: number | null;
  manufacturerName: string | null;
  supplierVendorId: number | null;
  supplierName: string | null;
  sourcingNotes: string;
  labelFileId: number | null;
  labelFileName: string | null;
  labelStatements: string;
  packagingNotes: string;
  childResistant: "unknown" | "yes" | "no" | "not_applicable";
  legalNotes: string;
  updatedAt: string | null;
};

export type Ingredient = { id: number; name: string; role: IngredientRole; amount: string; supplierVendorId: number | null; supplierName: string | null; notes: string };
export type LabTest = {
  id: number;
  labName: string;
  labAccreditation: string;
  batchRef: string;
  testTypes: TestType[];
  testedOn: string | null;
  result: TestResult;
  keyResults: string;
  coaFileId: number | null;
  coaFileName: string | null;
  createdAt: string;
};
export type Review = { id: number; area: ReviewArea; decision: "approved" | "rejected" | "reopened"; notes: string; reviewerName: string; createdAt: string };
export type AreaState = { area: ReviewArea; status: AreaStatus; ready: boolean; missing: string | null; last: Review | null };

const EMPTY_FILE: ComplianceFile = {
  classification: "undetermined",
  classificationBasis: "",
  intendedUse: "",
  formulation: "",
  manufacturerVendorId: null,
  manufacturerName: null,
  supplierVendorId: null,
  supplierName: null,
  sourcingNotes: "",
  labelFileId: null,
  labelFileName: null,
  labelStatements: "",
  packagingNotes: "",
  childResistant: "unknown",
  legalNotes: "",
  updatedAt: null,
};

type FileRow = {
  classification: Classification;
  classification_basis: string;
  intended_use: string;
  formulation: string;
  manufacturer_vendor_id: number | null;
  manufacturer_name: string | null;
  supplier_vendor_id: number | null;
  supplier_name: string | null;
  sourcing_notes: string;
  label_file_id: number | null;
  label_file_name: string | null;
  label_statements: string;
  packaging_notes: string;
  child_resistant: ComplianceFile["childResistant"];
  legal_notes: string;
  updated_at: string;
};

async function readFile(productId: number): Promise<ComplianceFile> {
  const r = await first<FileRow>(
    `SELECT pc.*, m.name AS manufacturer_name, s.name AS supplier_name, f.filename AS label_file_name
     FROM product_compliance pc
     LEFT JOIN vendors m ON m.id = pc.manufacturer_vendor_id
     LEFT JOIN vendors s ON s.id = pc.supplier_vendor_id
     LEFT JOIN private_files f ON f.id = pc.label_file_id
     WHERE pc.product_id = ?`,
    productId,
  );
  if (!r) return { ...EMPTY_FILE };
  return {
    classification: r.classification,
    classificationBasis: r.classification_basis,
    intendedUse: r.intended_use,
    formulation: r.formulation,
    manufacturerVendorId: r.manufacturer_vendor_id,
    manufacturerName: r.manufacturer_name,
    supplierVendorId: r.supplier_vendor_id,
    supplierName: r.supplier_name,
    sourcingNotes: r.sourcing_notes,
    labelFileId: r.label_file_id,
    labelFileName: r.label_file_name,
    labelStatements: r.label_statements,
    packagingNotes: r.packaging_notes,
    childResistant: r.child_resistant,
    legalNotes: r.legal_notes,
    updatedAt: r.updated_at,
  };
}

async function readIngredients(productId: number): Promise<Ingredient[]> {
  const rows = await all<{ id: number; name: string; role: IngredientRole; amount: string; supplier_vendor_id: number | null; supplier_name: string | null; notes: string }>(
    `SELECT i.id, i.name, i.role, i.amount, i.supplier_vendor_id, v.name AS supplier_name, i.notes
     FROM product_ingredients i LEFT JOIN vendors v ON v.id = i.supplier_vendor_id
     WHERE i.product_id = ? ORDER BY i.id`,
    productId,
  );
  return rows.map((r) => ({ id: r.id, name: r.name, role: r.role, amount: r.amount, supplierVendorId: r.supplier_vendor_id, supplierName: r.supplier_name, notes: r.notes }));
}

async function readTests(productId: number): Promise<LabTest[]> {
  const rows = await all<{
    id: number;
    lab_name: string;
    lab_accreditation: string;
    batch_ref: string;
    test_types: string;
    tested_on: string | null;
    result: TestResult;
    key_results: string;
    coa_file_id: number | null;
    coa_file_name: string | null;
    created_at: string;
  }>(
    `SELECT t.*, f.filename AS coa_file_name FROM product_tests t LEFT JOIN private_files f ON f.id = t.coa_file_id
     WHERE t.product_id = ? ORDER BY COALESCE(t.tested_on, t.created_at) DESC, t.id DESC`,
    productId,
  );
  return rows.map((r) => ({
    id: r.id,
    labName: r.lab_name,
    labAccreditation: r.lab_accreditation,
    batchRef: r.batch_ref,
    testTypes: r.test_types.split(",").filter((t): t is TestType => (TEST_TYPES as readonly string[]).includes(t)),
    testedOn: r.tested_on,
    result: r.result,
    keyResults: r.key_results,
    coaFileId: r.coa_file_id,
    coaFileName: r.coa_file_name,
    createdAt: r.created_at,
  }));
}

async function readReviews(productId: number): Promise<Review[]> {
  const rows = await all<{ id: number; area: ReviewArea; decision: Review["decision"]; notes: string; reviewer_name: string; created_at: string }>(
    "SELECT id, area, decision, notes, reviewer_name, created_at FROM product_reviews WHERE product_id = ? ORDER BY id DESC",
    productId,
  );
  return rows.map((r) => ({ id: r.id, area: r.area, decision: r.decision, notes: r.notes, reviewerName: r.reviewer_name, createdAt: r.created_at }));
}

/** What is still missing before an area can be approved (null = ready). */
function missingEvidence(area: ReviewArea, file: ComplianceFile, ingredients: Ingredient[], tests: LabTest[], latest: Map<ReviewArea, AreaStatus>): string | null {
  const accessory = isAccessory(file.classification);
  switch (area) {
    case "classification":
      if (file.classification === "undetermined") return "Choose a classification.";
      if (!file.classificationBasis.trim()) return "Write down the basis for the classification.";
      return null;
    case "formulation":
      if (ingredients.length) return null;
      if (accessory && file.formulation.trim()) return null;
      return accessory ? "Describe what the product is made of." : "List at least one ingredient.";
    case "sourcing":
      return file.manufacturerVendorId ? null : "Choose the manufacturer from Vendors.";
    case "testing":
      if (accessory) return null;
      return tests.some((t) => t.result === "pass" && t.coaFileId) ? null : "Add a passing lab test with its certificate of analysis attached.";
    case "labeling":
      if (!file.labelFileId) return "Attach the current label artwork.";
      if (!file.labelStatements.trim()) return "Write down the required label statements.";
      return null;
    case "legal": {
      const notApproved = REVIEW_AREAS.filter((a) => a !== "legal" && latest.get(a) !== "approved");
      return notApproved.length ? `Approve these first: ${notApproved.map((a) => REVIEW_AREA_LABELS[a]).join(", ")}.` : null;
    }
  }
}

async function latestStatuses(productId: number): Promise<Map<ReviewArea, AreaStatus>> {
  const rows = await all<{ area: ReviewArea; decision: AreaStatus }>(
    `SELECT r.area, r.decision FROM product_reviews r
     WHERE r.product_id = ? AND r.id = (SELECT MAX(id) FROM product_reviews WHERE product_id = r.product_id AND area = r.area)`,
    productId,
  );
  const map = new Map<ReviewArea, AreaStatus>(REVIEW_AREAS.map((a) => [a, "not_started"]));
  for (const r of rows) map.set(r.area, r.decision);
  return map;
}

export type ComplianceView = {
  product: { id: number; name: string; slug: string; availability: string; published: boolean; cleared: boolean };
  file: ComplianceFile;
  ingredients: Ingredient[];
  tests: LabTest[];
  areas: AreaState[];
  history: Review[];
  approvedCount: number;
};

export async function getComplianceView(actor: AdminUser, productId: number): Promise<ComplianceView | null> {
  assertCan(actor, "content.read");
  const product = await first<{ id: number; name: string; slug: string; availability: string; published: number; compliance_cleared: number }>(
    "SELECT id, name, slug, availability, published, compliance_cleared FROM products WHERE id = ?",
    productId,
  );
  if (!product) return null;
  const [file, ingredients, tests, history, latest] = await Promise.all([
    readFile(productId),
    readIngredients(productId),
    readTests(productId),
    readReviews(productId),
    latestStatuses(productId),
  ]);
  const areas = REVIEW_AREAS.map((area) => {
    const missing = missingEvidence(area, file, ingredients, tests, latest);
    return { area, status: latest.get(area) ?? "not_started", ready: missing === null, missing, last: history.find((h) => h.area === area) ?? null };
  });
  return {
    product: { id: product.id, name: product.name, slug: product.slug, availability: product.availability, published: product.published === 1, cleared: product.compliance_cleared === 1 },
    file,
    ingredients,
    tests,
    areas,
    history,
    approvedCount: areas.filter((a) => a.status === "approved").length,
  };
}

/** Approved areas per product (0–6), for the product list. */
export async function complianceProgress(actor: AdminUser): Promise<Record<number, number>> {
  assertCan(actor, "content.read");
  const rows = await all<{ product_id: number; n: number }>(
    `SELECT r.product_id, COUNT(*) AS n FROM product_reviews r
     WHERE r.decision = 'approved' AND r.id = (SELECT MAX(id) FROM product_reviews WHERE product_id = r.product_id AND area = r.area)
     GROUP BY r.product_id`,
  );
  return Object.fromEntries(rows.map((r) => [r.product_id, r.n]));
}

/** Vendor names for the manufacturer and supplier pickers (names only). */
export async function vendorChoices(actor: AdminUser): Promise<{ value: number; label: string }[]> {
  assertCan(actor, "content.read");
  const rows = await all<{ id: number; name: string }>("SELECT id, name FROM vendors ORDER BY name COLLATE NOCASE");
  return rows.map((r) => ({ value: r.id, label: r.name }));
}

// ── Reopening and the cleared flag ───────────────────────────────────────────

/**
 * After a change: every listed area whose latest decision is "approved" gets a
 * "reopened" row, and the legal review reopens with any of them. Then the
 * product's cleared flag is recomputed.
 */
async function reopen(request: Request, actor: AdminUser, productId: number, areas: ReviewArea[], why: string): Promise<void> {
  if (areas.length) {
    const latest = await latestStatuses(productId);
    const toReopen = new Set(areas.filter((a) => latest.get(a) === "approved"));
    if (toReopen.size && latest.get("legal") === "approved") toReopen.add("legal");
    const now = nowIso();
    for (const area of REVIEW_AREAS.filter((a) => toReopen.has(a))) {
      await run(
        "INSERT INTO product_reviews (product_id, area, decision, notes, reviewer_id, reviewer_name, created_at) VALUES (?, ?, 'reopened', ?, NULL, ?, ?)",
        productId,
        area,
        `Reopened automatically: ${why}`,
        `System (change by ${actor.name})`,
        now,
      );
    }
    if (toReopen.size) {
      await recordActivity(request, actor, "reopened review", "product", String(productId), `Compliance review reopened (${[...toReopen].map((a) => REVIEW_AREA_LABELS[a]).join(", ")}): ${why}`);
    }
  }
  await refreshCleared(request, actor, productId);
}

/** Sets products.compliance_cleared; a product that stops being cleared stops being "Available". */
async function refreshCleared(request: Request, actor: AdminUser, productId: number): Promise<void> {
  const latest = await latestStatuses(productId);
  const cleared = REVIEW_AREAS.every((a) => latest.get(a) === "approved") ? 1 : 0;
  const current = await first<{ compliance_cleared: number; availability: string; name: string }>("SELECT compliance_cleared, availability, name FROM products WHERE id = ?", productId);
  if (!current) return;
  if (current.compliance_cleared !== cleared) await run("UPDATE products SET compliance_cleared = ? WHERE id = ?", cleared, productId);
  if (!cleared && current.availability === "available") {
    await run("UPDATE products SET availability = 'coming_soon', updated_at = ? WHERE id = ?", nowIso(), productId);
    await recordActivity(request, actor, "unavailable", "product", String(productId), `“${current.name}” is no longer marked Available: its compliance file is not fully approved.`);
  }
}

async function ensureFile(actor: AdminUser, productId: number): Promise<void> {
  await run("INSERT OR IGNORE INTO product_compliance (product_id, updated_at, updated_by) VALUES (?, ?, ?)", productId, nowIso(), actor.id);
}

async function productName(productId: number): Promise<string | null> {
  return (await first<{ name: string }>("SELECT name FROM products WHERE id = ?", productId))?.name ?? null;
}

async function vendorExists(id: number | null): Promise<boolean> {
  return id === null || Boolean(await first("SELECT id FROM vendors WHERE id = ?", id));
}

// ── Writing the file ─────────────────────────────────────────────────────────

export type FileInput = {
  classification: string;
  classificationBasis: string;
  intendedUse: string;
  formulation: string;
  manufacturerVendorId: number | null;
  supplierVendorId: number | null;
  sourcingNotes: string;
  labelStatements: string;
  packagingNotes: string;
  childResistant: string;
  legalNotes: string;
};

type Result = { ok: true } | { ok: false; errors: FormErrors };

export async function saveComplianceFile(request: Request, actor: AdminUser, productId: number, input: FileInput): Promise<Result> {
  assertCan(actor, "content.write");
  const name = await productName(productId);
  if (!name) return { ok: false, errors: { form: "That product no longer exists." } };
  const errors: FormErrors = {};
  if (!(CLASSIFICATIONS as readonly string[]).includes(input.classification)) errors.classification = "Choose a classification.";
  if (!["unknown", "yes", "no", "not_applicable"].includes(input.childResistant)) errors.childResistant = "Choose an answer.";
  tooLong(errors, "classificationBasis", "Basis", input.classificationBasis, 4000);
  tooLong(errors, "intendedUse", "Intended use", input.intendedUse, 1000);
  tooLong(errors, "formulation", "Formulation", input.formulation, 8000);
  tooLong(errors, "sourcingNotes", "Sourcing notes", input.sourcingNotes, 4000);
  tooLong(errors, "labelStatements", "Label statements", input.labelStatements, 4000);
  tooLong(errors, "packagingNotes", "Packaging notes", input.packagingNotes, 4000);
  tooLong(errors, "legalNotes", "Legal notes", input.legalNotes, 8000);
  if (!(await vendorExists(input.manufacturerVendorId))) errors.manufacturerVendorId = "That vendor no longer exists.";
  if (!(await vendorExists(input.supplierVendorId))) errors.supplierVendorId = "That vendor no longer exists.";
  if (Object.keys(errors).length) return { ok: false, errors };

  const before = await readFile(productId);
  await ensureFile(actor, productId);
  await run(
    `UPDATE product_compliance SET classification = ?, classification_basis = ?, intended_use = ?, formulation = ?,
       manufacturer_vendor_id = ?, supplier_vendor_id = ?, sourcing_notes = ?, label_statements = ?, packaging_notes = ?,
       child_resistant = ?, legal_notes = ?, updated_at = ?, updated_by = ?
     WHERE product_id = ?`,
    input.classification,
    input.classificationBasis.trim(),
    input.intendedUse.trim(),
    input.formulation.trim(),
    input.manufacturerVendorId,
    input.supplierVendorId,
    input.sourcingNotes.trim(),
    input.labelStatements.trim(),
    input.packagingNotes.trim(),
    input.childResistant,
    input.legalNotes.trim(),
    nowIso(),
    actor.id,
    productId,
  );

  // Which approved areas this change touches.
  const changed: ReviewArea[] = [];
  if (before.classification !== input.classification || before.classificationBasis !== input.classificationBasis.trim() || before.intendedUse !== input.intendedUse.trim())
    changed.push("classification");
  if (before.formulation !== input.formulation.trim()) changed.push("formulation");
  if (before.manufacturerVendorId !== input.manufacturerVendorId || before.supplierVendorId !== input.supplierVendorId || before.sourcingNotes !== input.sourcingNotes.trim())
    changed.push("sourcing");
  if (before.labelStatements !== input.labelStatements.trim() || before.packagingNotes !== input.packagingNotes.trim() || before.childResistant !== input.childResistant)
    changed.push("labeling");
  if (before.legalNotes !== input.legalNotes.trim()) changed.push("legal");
  // Classification decides whether testing applies, so it reopens testing too.
  if (before.classification !== input.classification) changed.push("testing", "formulation");

  await recordActivity(request, actor, "updated", "product", String(productId), `Updated the compliance file of “${name}”.`);
  await reopen(request, actor, productId, changed, "the compliance file was edited after approval.");
  return { ok: true };
}

// ── Ingredients ──────────────────────────────────────────────────────────────

export type IngredientInput = { name: string; role: string; amount: string; supplierVendorId: number | null; notes: string };

export async function addIngredient(request: Request, actor: AdminUser, productId: number, input: IngredientInput): Promise<Result> {
  assertCan(actor, "content.write");
  const name = await productName(productId);
  if (!name) return { ok: false, errors: { form: "That product no longer exists." } };
  const errors: FormErrors = {};
  if (!input.name.trim()) errors.ingredientName = "Name the ingredient.";
  tooLong(errors, "ingredientName", "Ingredient", input.name, 200);
  tooLong(errors, "ingredientAmount", "Amount", input.amount, 100);
  tooLong(errors, "ingredientNotes", "Notes", input.notes, 1000);
  if (!(INGREDIENT_ROLES as readonly string[]).includes(input.role)) errors.ingredientRole = "Choose a role.";
  if (!(await vendorExists(input.supplierVendorId))) errors.ingredientSupplier = "That vendor no longer exists.";
  if (Object.keys(errors).length) return { ok: false, errors };
  await ensureFile(actor, productId);
  await run(
    "INSERT INTO product_ingredients (product_id, name, role, amount, supplier_vendor_id, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    productId,
    input.name.trim(),
    input.role,
    input.amount.trim(),
    input.supplierVendorId,
    input.notes.trim(),
    nowIso(),
  );
  await recordActivity(request, actor, "added ingredient", "product", String(productId), `Added ingredient “${input.name.trim()}” to “${name}”.`);
  await reopen(request, actor, productId, ["formulation"], "an ingredient was added.");
  return { ok: true };
}

export async function removeIngredient(request: Request, actor: AdminUser, productId: number, ingredientId: number): Promise<boolean> {
  assertCan(actor, "content.write");
  const row = await first<{ name: string }>("SELECT name FROM product_ingredients WHERE id = ? AND product_id = ?", ingredientId, productId);
  if (!row) return false;
  await run("DELETE FROM product_ingredients WHERE id = ?", ingredientId);
  await recordActivity(request, actor, "removed ingredient", "product", String(productId), `Removed ingredient “${row.name}”.`);
  await reopen(request, actor, productId, ["formulation"], "an ingredient was removed.");
  return true;
}

// ── Files (label artwork, certificates of analysis) ──────────────────────────

/** Stores the upload as a private file attached to the product, so only people who may see the product can open it. */
async function storeProductFile(actor: AdminUser, productId: number, file: unknown): Promise<{ ok: true; fileId: number } | { ok: false; error: string }> {
  const stored = await storePrivateFile(actor, file);
  if (!stored.ok) return stored;
  await run("INSERT INTO attachments (entity_type, entity_id, file_id, created_by, created_at) VALUES ('product', ?, ?, ?, ?)", productId, stored.file.id, actor.id, nowIso());
  return { ok: true, fileId: stored.file.id };
}

async function dropProductFile(productId: number, fileId: number | null): Promise<void> {
  if (!fileId) return;
  await run("DELETE FROM attachments WHERE entity_type = 'product' AND entity_id = ? AND file_id = ?", productId, fileId);
  const stillUsed = await first("SELECT 1 FROM attachments WHERE file_id = ? UNION ALL SELECT 1 FROM documents WHERE file_id = ?", fileId, fileId);
  if (!stillUsed) await run("DELETE FROM private_files WHERE id = ?", fileId);
}

export async function setLabelFile(request: Request, actor: AdminUser, productId: number, file: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  assertCan(actor, "content.write");
  const name = await productName(productId);
  if (!name) return { ok: false, error: "That product no longer exists." };
  const stored = await storeProductFile(actor, productId, file);
  if (!stored.ok) return stored;
  await ensureFile(actor, productId);
  const before = await readFile(productId);
  await run("UPDATE product_compliance SET label_file_id = ?, updated_at = ?, updated_by = ? WHERE product_id = ?", stored.fileId, nowIso(), actor.id, productId);
  await dropProductFile(productId, before.labelFileId);
  await recordActivity(request, actor, "uploaded label", "product", String(productId), `Uploaded new label artwork for “${name}”.`);
  await reopen(request, actor, productId, ["labeling"], "the label artwork was replaced.");
  return { ok: true };
}

export async function removeLabelFile(request: Request, actor: AdminUser, productId: number): Promise<void> {
  assertCan(actor, "content.write");
  const before = await readFile(productId);
  if (!before.labelFileId) return;
  await run("UPDATE product_compliance SET label_file_id = NULL, updated_at = ?, updated_by = ? WHERE product_id = ?", nowIso(), actor.id, productId);
  await dropProductFile(productId, before.labelFileId);
  await recordActivity(request, actor, "removed label", "product", String(productId), "Removed the label artwork.");
  await reopen(request, actor, productId, ["labeling"], "the label artwork was removed.");
}

// ── Lab tests ────────────────────────────────────────────────────────────────

export type TestInput = { labName: string; labAccreditation: string; batchRef: string; testTypes: string[]; testedOn: string; result: string; keyResults: string; coa: unknown };

export async function addLabTest(request: Request, actor: AdminUser, productId: number, input: TestInput): Promise<Result> {
  assertCan(actor, "content.write");
  const name = await productName(productId);
  if (!name) return { ok: false, errors: { form: "That product no longer exists." } };
  const errors: FormErrors = {};
  if (!input.labName.trim()) errors.labName = "Name the laboratory.";
  tooLong(errors, "labName", "Laboratory", input.labName, 200);
  tooLong(errors, "labAccreditation", "Accreditation", input.labAccreditation, 300);
  tooLong(errors, "batchRef", "Batch", input.batchRef, 100);
  tooLong(errors, "keyResults", "Key results", input.keyResults, 4000);
  const types = input.testTypes.filter((t) => (TEST_TYPES as readonly string[]).includes(t));
  if (!types.length) errors.testTypes = "Tick at least one kind of test.";
  if (!(TEST_RESULTS as readonly string[]).includes(input.result)) errors.result = "Choose the result.";
  const testedOn = parseDate(input.testedOn);
  if (testedOn === undefined) errors.testedOn = "Use a real date.";
  const hasCoa = input.coa instanceof File && input.coa.size > 0;
  if (input.result === "pass" && !hasCoa) errors.coa = "A passing result needs its certificate of analysis attached.";
  if (Object.keys(errors).length) return { ok: false, errors };

  let coaFileId: number | null = null;
  if (hasCoa) {
    const stored = await storeProductFile(actor, productId, input.coa);
    if (!stored.ok) return { ok: false, errors: { coa: stored.error } };
    coaFileId = stored.fileId;
  }
  await ensureFile(actor, productId);
  await run(
    `INSERT INTO product_tests (product_id, lab_name, lab_accreditation, batch_ref, test_types, tested_on, result, key_results, coa_file_id, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    productId,
    input.labName.trim(),
    input.labAccreditation.trim(),
    input.batchRef.trim(),
    types.join(","),
    testedOn ?? null,
    input.result,
    input.keyResults.trim(),
    coaFileId,
    actor.id,
    nowIso(),
  );
  await recordActivity(request, actor, "added lab test", "product", String(productId), `Recorded a ${input.result} lab test from ${input.labName.trim()} for “${name}”.`);
  await reopen(request, actor, productId, ["testing"], "a lab test was added.");
  return { ok: true };
}

export async function removeLabTest(request: Request, actor: AdminUser, productId: number, testId: number): Promise<boolean> {
  assertCan(actor, "content.write");
  const row = await first<{ lab_name: string; coa_file_id: number | null }>("SELECT lab_name, coa_file_id FROM product_tests WHERE id = ? AND product_id = ?", testId, productId);
  if (!row) return false;
  await run("DELETE FROM product_tests WHERE id = ?", testId);
  await dropProductFile(productId, row.coa_file_id);
  await recordActivity(request, actor, "removed lab test", "product", String(productId), `Removed a lab test from ${row.lab_name}.`);
  await reopen(request, actor, productId, ["testing"], "a lab test was removed.");
  return true;
}

// ── Reviews (owners only) ────────────────────────────────────────────────────

export async function reviewArea(
  request: Request,
  actor: AdminUser,
  productId: number,
  input: { area: string; decision: string; notes: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  // Only owners sign off; editors prepare the file.
  if (!can(actor, "compliance.manage")) return { ok: false, error: "Only an owner can approve or reject a review area." };
  const area = input.area as ReviewArea;
  if (!(REVIEW_AREAS as readonly string[]).includes(area)) return { ok: false, error: "Unknown review area." };
  if (input.decision !== "approved" && input.decision !== "rejected") return { ok: false, error: "Choose approve or reject." };
  const notes = input.notes.trim();
  if (notes.length > 4000) return { ok: false, error: "The review note is too long (4,000 characters at most)." };
  if (input.decision === "rejected" && !notes) return { ok: false, error: "Say what needs to change." };
  if (area === "legal" && input.decision === "approved" && !notes) return { ok: false, error: "Say what was checked for the legal review, and by whom." };
  const accessory = isAccessory((await readFile(productId)).classification);
  if (area === "testing" && input.decision === "approved" && accessory && !notes) return { ok: false, error: "Say why lab testing does not apply to this product." };

  const view = await getComplianceView(actor, productId);
  if (!view) return { ok: false, error: "That product no longer exists." };
  if (input.decision === "approved") {
    const state = view.areas.find((a) => a.area === area)!;
    if (state.missing) return { ok: false, error: `${REVIEW_AREA_LABELS[area]} cannot be approved yet. ${state.missing}` };
  }
  await run(
    "INSERT INTO product_reviews (product_id, area, decision, notes, reviewer_id, reviewer_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    productId,
    area,
    input.decision,
    notes,
    actor.id,
    actor.name,
    nowIso(),
  );
  await recordActivity(
    request,
    actor,
    input.decision === "approved" ? "approved review" : "rejected review",
    "product",
    String(productId),
    `${input.decision === "approved" ? "Approved" : "Asked for changes to"} ${REVIEW_AREA_LABELS[area]} for “${view.product.name}”.${notes ? ` Note: ${notes.slice(0, 200)}` : ""}`,
  );
  // A rejection of any area also takes the legal sign-off back.
  if (input.decision === "rejected" && area !== "legal") await reopen(request, actor, productId, ["legal"], `${REVIEW_AREA_LABELS[area]} was sent back for changes.`);
  else await refreshCleared(request, actor, productId);
  return { ok: true };
}
