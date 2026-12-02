// /admin/products/:id/compliance: the product's compliance file and its
// approval chain (Specialization Phase 1).

import { FileText } from "lucide-react";
import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/product-compliance";
import { ActionButton, AdminPage, Badge, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField, formatDateTime } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { idOrNull, str } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import {
  AREA_STATUS_LABELS,
  CLASSIFICATION_LABELS,
  CLASSIFICATIONS,
  INGREDIENT_ROLE_LABELS,
  INGREDIENT_ROLES,
  REVIEW_AREA_EVIDENCE,
  REVIEW_AREA_LABELS,
  TEST_RESULT_LABELS,
  TEST_RESULTS,
  TEST_TYPE_LABELS,
  TEST_TYPES,
  type AreaStatus,
} from "~/lib/admin/product-compliance";
import {
  addIngredient,
  addLabTest,
  getComplianceView,
  removeIngredient,
  removeLabelFile,
  removeLabTest,
  reviewArea,
  saveComplianceFile,
  setLabelFile,
  vendorChoices,
} from "~/lib/admin/product-compliance.server";
import { readRecordForm } from "~/lib/admin/record-actions.server";
import { authoritiesForProduct } from "~/lib/admin/legal.server";
import { ATTORNEY_STATUS_LABELS } from "~/lib/admin/legal";
import { actorFrom } from "~/lib/auth.server";

const CHILD_RESISTANT = [
  { value: "unknown", label: "Not decided yet" },
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "not_applicable", label: "Not applicable" },
];

const tone = (s: AreaStatus) => (s === "approved" ? "green" : s === "rejected" ? "red" : s === "reopened" ? "gold" : "neutral");

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const id = idOrNull(params.id);
  const view = id ? await getComplianceView(user, id) : null;
  if (!view) throw data(null, { status: 404 });
  const laws = (await authoritiesForProduct(user, id!)).map((a) => ({ id: a.id, citation: a.citation, title: a.title, attorneyStatus: a.attorneyStatus, reverifyDue: a.reverifyDue }));
  return { view, laws, canSeeLaws: can(user, "operations.read"), vendors: await vendorChoices(user), canWrite: can(user, "content.write"), canReview: can(user, "compliance.manage") };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const id = idOrNull(params.id);
  if (!id) throw data(null, { status: 404 });
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { form: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const back = (anchor = "") => redirect(`/admin/products/${id}/compliance?saved=1${anchor}`);
  const fail = (errors: Record<string, string>) => data({ errors }, { status: 400 });

  switch (form.get("intent")) {
    case "save-file": {
      const r = await saveComplianceFile(request, user, id, {
        classification: str(form, "classification"),
        classificationBasis: String(form.get("classificationBasis") ?? ""),
        intendedUse: String(form.get("intendedUse") ?? ""),
        formulation: String(form.get("formulation") ?? ""),
        manufacturerVendorId: idOrNull(form.get("manufacturerVendorId")),
        supplierVendorId: idOrNull(form.get("supplierVendorId")),
        sourcingNotes: String(form.get("sourcingNotes") ?? ""),
        labelStatements: String(form.get("labelStatements") ?? ""),
        packagingNotes: String(form.get("packagingNotes") ?? ""),
        childResistant: str(form, "childResistant"),
        legalNotes: String(form.get("legalNotes") ?? ""),
      });
      return r.ok ? back("#file") : fail(r.errors);
    }
    case "add-ingredient": {
      const r = await addIngredient(request, user, id, {
        name: str(form, "ingredientName"),
        role: str(form, "ingredientRole"),
        amount: str(form, "ingredientAmount"),
        supplierVendorId: idOrNull(form.get("ingredientSupplier")),
        notes: str(form, "ingredientNotes"),
      });
      return r.ok ? back("#ingredients") : fail(r.errors);
    }
    case "remove-ingredient": {
      const ingredientId = idOrNull(form.get("ingredientId"));
      if (ingredientId) await removeIngredient(request, user, id, ingredientId);
      return back("#ingredients");
    }
    case "add-test": {
      const r = await addLabTest(request, user, id, {
        labName: str(form, "labName"),
        labAccreditation: str(form, "labAccreditation"),
        batchRef: str(form, "batchRef"),
        testTypes: form.getAll("testTypes").map(String),
        testedOn: str(form, "testedOn"),
        result: str(form, "result"),
        keyResults: String(form.get("keyResults") ?? ""),
        coa: form.get("coa"),
      });
      return r.ok ? back("#tests") : fail(r.errors);
    }
    case "remove-test": {
      const testId = idOrNull(form.get("testId"));
      if (testId) await removeLabTest(request, user, id, testId);
      return back("#tests");
    }
    case "upload-label": {
      const r = await setLabelFile(request, user, id, form.get("label"));
      return r.ok ? back("#label") : fail({ label: r.error });
    }
    case "remove-label":
      await removeLabelFile(request, user, id);
      return back("#label");
    case "review": {
      const r = await reviewArea(request, user, id, { area: str(form, "area"), decision: str(form, "decision"), notes: String(form.get("notes") ?? "") });
      return r.ok ? back("#reviews") : fail({ review: r.error });
    }
  }
  return fail({ form: "Unknown request." });
}

export default function ProductCompliance({ loaderData, actionData }: Route.ComponentProps) {
  const { view, laws, canSeeLaws, vendors, canWrite, canReview } = loaderData;
  const { product, file, ingredients, tests, areas, history } = view;
  const errors = actionData?.errors;
  const [params] = useSearchParams();

  return (
    <AdminPage
      title={`Compliance file: ${product.name}`}
      description={`${view.approvedCount} of 6 review areas approved${product.cleared ? ": cleared for sale once sales are authorized company-wide" : ""}.`}
      actions={<Link to={`/admin/products/${product.id}`} className="adm-btn">Back to the product</Link>}
    >
      <FormMessages errors={errors && !errors.review ? errors : undefined} saved={params.get("saved") === "1"} />
      <Flash kind="info">
        Approvals here are the company's own internal sign-off, given by an owner. They are not a regulator's approval and do not mean the company may sell.
        A product can be marked Available only when all six areas are approved and sales are authorized in Settings; any later change reopens the review.
      </Flash>

      <section id="reviews">
        <Panel title="Review status" aside={<Badge tone={product.cleared ? "green" : "gold"}>{product.cleared ? "All six approved" : `${view.approvedCount}/6 approved`}</Badge>}>
          {errors?.review ? <Flash kind="error">{errors.review}</Flash> : null}
          <ul className="adm-review-list">
            {areas.map((a) => (
              <li key={a.area} className="adm-review">
                <div className="adm-review__head">
                  <strong>{REVIEW_AREA_LABELS[a.area]}</strong> <Badge tone={tone(a.status)}>{AREA_STATUS_LABELS[a.status]}</Badge>
                </div>
                <p className="adm-sub">Needs: {REVIEW_AREA_EVIDENCE[a.area]}</p>
                {a.missing ? <p className="adm-sub">Still missing: {a.missing}</p> : <p className="adm-sub">Evidence is in the file.</p>}
                {a.last ? (
                  <p className="adm-sub">
                    Last: {AREA_STATUS_LABELS[a.last.decision]} by {a.last.reviewerName}, {formatDateTime(a.last.createdAt)}
                    {a.last.notes ? `: ${a.last.notes}` : ""}
                  </p>
                ) : null}
                {canReview ? (
                  <Form method="post" className="adm-form adm-review__form">
                    <input type="hidden" name="intent" value="review" />
                    <input type="hidden" name="area" value={a.area} />
                    <label className="visually-hidden" htmlFor={`note-${a.area}`}>Review note for {REVIEW_AREA_LABELS[a.area]}</label>
                    <textarea id={`note-${a.area}`} name="notes" rows={2} maxLength={4000} className="adm-input" placeholder="Review note (what you checked, or what must change)" />
                    <div className="adm-form__actions">
                      <button type="submit" name="decision" value="approved" className="adm-btn adm-btn--sm" disabled={!a.ready}>
                        Approve
                      </button>
                      <button type="submit" name="decision" value="rejected" className="adm-btn adm-btn--sm adm-btn--danger">
                        Needs changes
                      </button>
                    </div>
                  </Form>
                ) : null}
              </li>
            ))}
          </ul>
          {!canReview ? <p className="adm-sub">Only an owner can approve or send back a review area.</p> : null}
        </Panel>
      </section>

      <section id="file">
        <Panel title="File details">
          <Form method="post" className="adm-form" key={file.updatedAt ?? "new"}>
            <input type="hidden" name="intent" value="save-file" />
            <fieldset disabled={!canWrite} className="adm-fieldset">
              <h3 className="adm-method__title">Classification</h3>
              <SelectField name="classification" label="Regulatory classification" defaultValue={file.classification} options={CLASSIFICATIONS.map((c) => ({ value: c, label: CLASSIFICATION_LABELS[c] }))} errors={errors} />
              <TextArea name="classificationBasis" label="Basis for the classification" defaultValue={file.classificationBasis} errors={errors} rows={3} maxLength={4000} help="What it is made from and why it falls in this category, with the source you relied on." />
              <TextArea name="intendedUse" label="Intended use" defaultValue={file.intendedUse} errors={errors} rows={2} maxLength={1000} help="How the product is meant to be used. No health claims." />
              <h3 className="adm-method__title">Formulation</h3>
              <TextArea name="formulation" label="Formulation notes" defaultValue={file.formulation} errors={errors} rows={3} maxLength={8000} help="Recipe, process or materials. Ingredients are listed one by one below." />
              <h3 className="adm-method__title">Sourcing</h3>
              <div className="adm-grid adm-grid--2">
                <SelectField name="manufacturerVendorId" label="Manufacturer" defaultValue={file.manufacturerVendorId ?? ""} options={vendors} emptyLabel="Not chosen" errors={errors} help="Add companies under Vendors first." />
                <SelectField name="supplierVendorId" label="Main supplier" defaultValue={file.supplierVendorId ?? ""} options={vendors} emptyLabel="Not chosen" errors={errors} />
              </div>
              <TextArea name="sourcingNotes" label="Sourcing notes" defaultValue={file.sourcingNotes} errors={errors} rows={2} maxLength={4000} help="Licenses or registrations seen, agreements, minimum orders." />
              <h3 className="adm-method__title">Label and packaging</h3>
              <TextArea name="labelStatements" label="Required label statements" defaultValue={file.labelStatements} errors={errors} rows={3} maxLength={4000} help="The warnings and statements the label must carry, and where each requirement comes from." />
              <TextArea name="packagingNotes" label="Packaging notes" defaultValue={file.packagingNotes} errors={errors} rows={2} maxLength={4000} />
              <SelectField name="childResistant" label="Child-resistant packaging" defaultValue={file.childResistant} options={CHILD_RESISTANT} errors={errors} />
              <h3 className="adm-method__title">Legal</h3>
              <TextArea name="legalNotes" label="Legal notes" defaultValue={file.legalNotes} errors={errors} rows={3} maxLength={8000} help="Laws checked, open questions, and whether an attorney has reviewed this product. Not legal advice." />
            </fieldset>
            {canWrite ? <div className="adm-form__actions"><SaveButton>Save the file</SaveButton></div> : null}
          </Form>
        </Panel>
      </section>

      <div className="adm-grid adm-grid--2">
        <section id="ingredients">
          <Panel title="Ingredients">
            {ingredients.length ? (
              <table className="adm-table">
                <thead>
                  <tr><th>Ingredient</th><th>Role</th><th>Amount</th><th>Supplier</th>{canWrite ? <th><span className="visually-hidden">Remove</span></th> : null}</tr>
                </thead>
                <tbody>
                  {ingredients.map((i) => (
                    <tr key={i.id}>
                      <td>{i.name}{i.notes ? <div className="adm-sub">{i.notes}</div> : null}</td>
                      <td>{INGREDIENT_ROLE_LABELS[i.role]}</td>
                      <td>{i.amount || "—"}</td>
                      <td>{i.supplierName ?? "—"}</td>
                      {canWrite ? <td><ActionButton intent="remove-ingredient" label="Remove" tone="danger" fields={{ ingredientId: i.id }} confirm={`Remove “${i.name}”?`} /></td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="adm-sub">No ingredients listed yet.</p>
            )}
            {canWrite ? (
              <Form method="post" className="adm-form" style={{ marginTop: "1rem" }}>
                <input type="hidden" name="intent" value="add-ingredient" />
                <TextField name="ingredientName" label="Ingredient" errors={errors} maxLength={200} required />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="ingredientRole" label="Role" defaultValue="active" options={INGREDIENT_ROLES.map((r) => ({ value: r, label: INGREDIENT_ROLE_LABELS[r] }))} errors={errors} />
                  <TextField name="ingredientAmount" label="Amount" errors={errors} maxLength={100} help="As formulated, for example 25 mg per unit." />
                </div>
                <SelectField name="ingredientSupplier" label="Supplier" options={vendors} emptyLabel="Not chosen" errors={errors} />
                <TextField name="ingredientNotes" label="Notes" errors={errors} maxLength={1000} />
                <div className="adm-form__actions"><SaveButton>Add ingredient</SaveButton></div>
              </Form>
            ) : null}
          </Panel>
        </section>

        <section id="label">
          <Panel title="Label artwork">
            {file.labelFileId ? (
              <p className="adm-files__item">
                <FileText aria-hidden="true" />{" "}
                <a href={`/admin/files/${file.labelFileId}`} target="_blank" rel="noopener">{file.labelFileName}</a>{" "}
                {canWrite ? <ActionButton intent="remove-label" label="Remove" tone="danger" confirm="Remove the label artwork? The labeling review will reopen." /> : null}
              </p>
            ) : (
              <p className="adm-sub">No label artwork attached yet.</p>
            )}
            {canWrite ? (
              <Form method="post" encType="multipart/form-data" className="adm-form">
                <input type="hidden" name="intent" value="upload-label" />
                <label className="adm-field__label" htmlFor="label-file">{file.labelFileId ? "Replace with a new version" : "Upload the label"} (PDF or image, up to 10 MB)</label>
                <input id="label-file" name="label" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required />
                {errors?.label ? <p className="adm-field__error">{errors.label}</p> : null}
                <div className="adm-form__actions"><button type="submit" className="adm-btn">Upload</button></div>
              </Form>
            ) : null}
          </Panel>
        </section>
      </div>

      <section id="tests">
        <Panel title="Lab tests and certificates of analysis">
          {tests.length ? (
            <table className="adm-table">
              <thead>
                <tr><th>Date</th><th>Laboratory</th><th>Batch</th><th>Tests</th><th>Result</th><th>Certificate</th>{canWrite ? <th><span className="visually-hidden">Remove</span></th> : null}</tr>
              </thead>
              <tbody>
                {tests.map((t) => (
                  <tr key={t.id}>
                    <td>{t.testedOn ? formatDay(t.testedOn) : "—"}</td>
                    <td>{t.labName}{t.labAccreditation ? <div className="adm-sub">{t.labAccreditation}</div> : null}</td>
                    <td>{t.batchRef || "—"}</td>
                    <td>{t.testTypes.map((x) => TEST_TYPE_LABELS[x]).join(", ")}{t.keyResults ? <div className="adm-sub">{t.keyResults}</div> : null}</td>
                    <td><Badge tone={t.result === "pass" ? "green" : t.result === "fail" ? "red" : "gold"}>{TEST_RESULT_LABELS[t.result]}</Badge></td>
                    <td>{t.coaFileId ? <a href={`/admin/files/${t.coaFileId}`} target="_blank" rel="noopener">{t.coaFileName}</a> : "—"}</td>
                    {canWrite ? <td><ActionButton intent="remove-test" label="Remove" tone="danger" fields={{ testId: t.id }} confirm="Remove this lab test and its certificate? The testing review will reopen." /></td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="adm-sub">No lab tests recorded yet.</p>
          )}
          {canWrite ? (
            <Form method="post" encType="multipart/form-data" className="adm-form" style={{ marginTop: "1rem" }}>
              <input type="hidden" name="intent" value="add-test" />
              <div className="adm-grid adm-grid--2">
                <TextField name="labName" label="Laboratory" errors={errors} maxLength={200} required />
                <TextField name="labAccreditation" label="Accreditation" errors={errors} maxLength={300} help="For example ISO/IEC 17025, and its certificate number." />
                <TextField name="batchRef" label="Batch or lot" errors={errors} maxLength={100} />
                <TextField name="testedOn" label="Date tested" type="date" errors={errors} />
              </div>
              <fieldset className="adm-fieldset">
                <legend className="adm-field__label">Tests performed</legend>
                <div className="adm-checks">
                  {TEST_TYPES.map((t) => (
                    <label key={t} className="adm-check">
                      <input type="checkbox" name="testTypes" value={t} /> {TEST_TYPE_LABELS[t]}
                    </label>
                  ))}
                </div>
                {errors?.testTypes ? <p className="adm-field__error">{errors.testTypes}</p> : null}
              </fieldset>
              <SelectField name="result" label="Result" defaultValue="pending" options={TEST_RESULTS.map((r) => ({ value: r, label: TEST_RESULT_LABELS[r] }))} errors={errors} />
              <TextArea name="keyResults" label="Key results" errors={errors} rows={2} maxLength={4000} help="As written on the certificate. Kept private; never shown on the website." />
              <label className="adm-field__label" htmlFor="coa-file">Certificate of analysis (PDF or image, up to 10 MB; required for a pass)</label>
              <input id="coa-file" name="coa" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" />
              {errors?.coa ? <p className="adm-field__error">{errors.coa}</p> : null}
              <div className="adm-form__actions"><SaveButton>Add lab test</SaveButton></div>
            </Form>
          ) : null}
        </Panel>
      </section>

      {canSeeLaws ? (
        <Panel title="Laws that apply (Legal Research Center)">
          {laws.length ? (
            <ul className="adm-sys-list">
              {laws.map((l) => (
                <li key={l.id}>
                  <Link to={`/admin/legal/authorities/${l.id}`}>{l.citation}</Link> {l.title}{" "}
                  <Badge tone={l.attorneyStatus === "reviewed" ? "green" : "gold"}>{ATTORNEY_STATUS_LABELS[l.attorneyStatus]}</Badge>
                  {l.reverifyDue ? <> <Badge tone="red">Check again</Badge></> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="adm-sub">No library entries are linked to this product yet. Link them from each entry in the <Link to="/admin/legal">Legal Research Center</Link>.</p>
          )}
        </Panel>
      ) : null}

      <Panel title="Approval history">
        {history.length ? (
          <table className="adm-table">
            <thead><tr><th>When</th><th>Area</th><th>Decision</th><th>By</th><th>Note</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>{formatDateTime(h.createdAt)}</td>
                  <td>{REVIEW_AREA_LABELS[h.area]}</td>
                  <td><Badge tone={tone(h.decision)}>{AREA_STATUS_LABELS[h.decision]}</Badge></td>
                  <td>{h.reviewerName}</td>
                  <td>{h.notes || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="adm-sub">No review decisions yet.</p>
        )}
      </Panel>
    </AdminPage>
  );
}
