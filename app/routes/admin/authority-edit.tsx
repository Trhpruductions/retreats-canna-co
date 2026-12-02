// /admin/legal/authorities/new and /admin/legal/authorities/<id>: one legal
// authority from its official source, with its attorney review.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/authority-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Badge, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { JURISDICTION_LABELS } from "~/lib/admin/compliance-center";
import { productChoices } from "~/lib/admin/compliance-center.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import {
  ATTORNEY_STATUS_LABELS,
  AUTHORITY_STATUS_LABELS,
  AUTHORITY_TYPE_LABELS,
  CONFIDENCE_LABELS,
  REVERIFY_AFTER_DAYS,
  TOPIC_LABELS,
  TOPICS,
} from "~/lib/admin/legal";
import { deleteAuthority, getAuthority, recordAttorneyReview, saveAuthority } from "~/lib/admin/legal.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes, todayInCompanyZone } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const canReview = can(user, "compliance.manage");
  const products = await productChoices();
  const today = todayInCompanyZone();
  if (!params.id) {
    assertCan(user, "operations.write");
    return { authority: null, notes: [], files: [], products, canWrite, canReview, today };
  }
  const id = idOrNull(params.id);
  const authority = id ? await getAuthority(user, id) : null;
  if (!authority || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "authority", id), listAttachments(user, "authority", id)]);
  return { authority, notes, files, products, canWrite, canReview, today };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  const text = (k: string) => String(form.get(k) ?? "");
  if (id) {
    const shared = await handleRecordIntent(request, user, "authority", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/legal/authorities/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteAuthority(request, user, id);
      return redirect("/admin/legal?deleted=1");
    }
    if (form.get("intent") === "attorney") {
      const r = await recordAttorneyReview(request, user, id, { status: text("attorneyStatus"), attorneyName: text("attorneyName"), reviewedOn: text("attorneyReviewedOn"), notes: text("attorneyNotes") });
      if (!r.ok) return data({ errors: r.errors }, { status: 400 });
      return redirect(`/admin/legal/authorities/${id}?saved=1`);
    }
  }
  const result = await saveAuthority(request, user, id, {
    title: text("title"),
    jurisdiction: text("jurisdiction"),
    authorityType: text("authorityType"),
    citation: text("citation"),
    officialUrl: text("officialUrl"),
    effectiveOn: text("effectiveOn"),
    status: text("status"),
    topics: form.getAll("topics").map(String),
    summary: text("summary"),
    complianceImpact: text("complianceImpact"),
    confidence: text("confidence"),
    openQuestions: text("openQuestions"),
    lastVerifiedOn: text("lastVerifiedOn"),
    productIds: form.getAll("productIds").map(Number),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/legal/authorities/${result.id}?saved=1`);
}

export default function AuthorityEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { authority: a } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={a ? `${a.citation}` : "Add a legal authority"}
      description={a ? `${a.code} · ${a.title} · ${JURISDICTION_LABELS[a.jurisdiction]}` : "A statute, rule or agency guidance, taken from its official source."}
      actions={<Link to="/admin/legal" className="adm-btn adm-btn--quiet">Legal Research Center</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {a?.sourceChangedAt ? <Flash kind="error">The official source page changed on {formatDay(a.sourceChangedAt.slice(0, 10))}. Read it again and update this entry, then set “Last checked”.</Flash> : null}
      {a?.reverifyDue && !a.sourceChangedAt ? <Flash kind="warn">Not checked against the source in the last {REVERIFY_AFTER_DAYS} days. Read it again and update “Last checked”.</Flash> : null}
      {a?.attorneyStatus === "needs_update" ? <Flash kind="warn">This entry changed after the attorney's review; it needs reviewing again.</Flash> : null}
      <Flash kind="info">Official sources only (.gov or state .us addresses). Summarize in your own words. Research, not legal advice.</Flash>
      <FormMessages errors={errors && !errors.attach && !errors.note && !errors.attorney ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Entry">
            <Form method="post" className="adm-form" key={a?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextField name="title" label="Title" defaultValue={a?.title} errors={errors} required maxLength={300} help="Plain words, for example “Federal definition of hemp”." />
                <div className="adm-grid adm-grid--2">
                  <TextField name="citation" label="Citation" defaultValue={a?.citation} errors={errors} required maxLength={300} help="For example 7 U.S.C. § 1639o, or 25 TAC Chapter 300." />
                  <SelectField name="authorityType" label="Kind" defaultValue={a?.authorityType ?? "statute"} options={options(AUTHORITY_TYPE_LABELS)} errors={errors} />
                  <SelectField name="jurisdiction" label="Jurisdiction" defaultValue={a?.jurisdiction ?? "texas"} options={options(JURISDICTION_LABELS)} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={a?.status ?? "current"} options={options(AUTHORITY_STATUS_LABELS)} errors={errors} />
                  <TextField name="effectiveOn" label="Effective date" type="date" defaultValue={a?.effectiveOn ?? ""} errors={errors} />
                  <TextField name="lastVerifiedOn" label="Last checked against the source" type="date" defaultValue={a?.lastVerifiedOn ?? d.today} errors={errors} />
                </div>
                <TextField name="officialUrl" label="Official source" type="url" defaultValue={a?.officialUrl} errors={errors} required maxLength={600} />
                <fieldset className="adm-fieldset">
                  <legend className="adm-field__label">Topics</legend>
                  <div className="adm-checks">
                    {TOPICS.map((t) => (
                      <label key={t} className="adm-check"><input type="checkbox" name="topics" value={t} defaultChecked={a?.topics.includes(t)} /> {TOPIC_LABELS[t]}</label>
                    ))}
                  </div>
                </fieldset>
                <TextArea name="summary" label="What it says" defaultValue={a?.summary} errors={errors} rows={5} maxLength={8000} />
                <TextArea name="complianceImpact" label="What it means for the company" defaultValue={a?.complianceImpact} errors={errors} rows={4} maxLength={8000} />
                <SelectField name="confidence" label="Confidence" defaultValue={a?.confidence ?? "medium"} options={options(CONFIDENCE_LABELS)} errors={errors} />
                <TextArea name="openQuestions" label="Open questions" defaultValue={a?.openQuestions} errors={errors} rows={3} maxLength={8000} help="What is unclear, and what an attorney should decide." />
                <label className="adm-field__label" htmlFor="authority-products">Products it affects</label>
                <select id="authority-products" name="productIds" multiple size={6} className="adm-input" defaultValue={(a?.productIds ?? []).map(String)}>
                  {d.products.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
                <p className="adm-sub">Hold Ctrl (or Cmd) to choose several. They appear on each product's compliance file.</p>
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{a ? "Save" : "Add to the library"}</SaveButton></div> : null}
            </Form>
            {a && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete" tone="danger" confirm={`Delete ${a.code} ${a.citation}? Research answers that cite it lose the citation.`} />
              </div>
            ) : null}
          </Panel>
          {a ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {a ? (
          <div className="adm-grid">
            <Panel title="Attorney review">
              <p><Badge tone={a.attorneyStatus === "reviewed" ? "green" : a.attorneyStatus === "needs_update" ? "red" : "gold"}>{ATTORNEY_STATUS_LABELS[a.attorneyStatus]}</Badge></p>
              {a.attorneyName ? <p className="adm-sub">{a.attorneyName}{a.attorneyReviewedOn ? `, ${formatDay(a.attorneyReviewedOn)}` : ""}</p> : null}
              {a.attorneyNotes ? <p className="adm-sub">{a.attorneyNotes}</p> : null}
              {errors?.attorney ? <Flash kind="error">{errors.attorney}</Flash> : null}
              {d.canReview ? (
                <Form method="post" className="adm-form">
                  <input type="hidden" name="intent" value="attorney" />
                  <SelectField
                    name="attorneyStatus"
                    label="Record"
                    defaultValue={a.attorneyStatus === "needs_update" ? "not_reviewed" : a.attorneyStatus}
                    options={[
                      { value: "not_reviewed", label: ATTORNEY_STATUS_LABELS.not_reviewed },
                      { value: "in_review", label: ATTORNEY_STATUS_LABELS.in_review },
                      { value: "reviewed", label: ATTORNEY_STATUS_LABELS.reviewed },
                    ]}
                    errors={errors}
                  />
                  <TextField name="attorneyName" label="Attorney or firm" defaultValue={a.attorneyName} errors={errors} maxLength={200} />
                  <TextField name="attorneyReviewedOn" label="Review date" type="date" defaultValue={a.attorneyReviewedOn ?? ""} errors={errors} />
                  <TextArea name="attorneyNotes" label="Attorney's notes" defaultValue={a.attorneyNotes} errors={errors} rows={3} maxLength={8000} />
                  <div className="adm-form__actions"><SaveButton>Record</SaveButton></div>
                </Form>
              ) : (
                <p className="adm-sub">Only an owner records an attorney's review.</p>
              )}
            </Panel>
            <Panel title="Source checks">
              <ul className="adm-sys-list">
                <li><a href={a.officialUrl} target="_blank" rel="noopener noreferrer">Open the official source</a></li>
                <li>Last checked by a person: {a.lastVerifiedOn ? `${formatDay(a.lastVerifiedOn)}${a.verifiedByName ? ` (${a.verifiedByName})` : ""}` : "never"}</li>
                <li>Automatic page check: {a.sourceCheckedAt ? formatDay(a.sourceCheckedAt.slice(0, 10)) : "not yet"}{a.sourceCheckError ? ` (could not read it: ${a.sourceCheckError})` : ""}</li>
              </ul>
            </Panel>
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
