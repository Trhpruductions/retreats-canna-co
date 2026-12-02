// /admin/alerts/new and /admin/alerts/<id>: a change to a law, rule or agency
// guidance, with its official source and the products it affects.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/alert-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { ALERT_STATUS_LABELS, JURISDICTION_LABELS } from "~/lib/admin/compliance-center";
import { deleteAlert, getAlert, productChoices, saveAlert } from "~/lib/admin/compliance-center.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const products = await productChoices();
  if (!params.id) {
    assertCan(user, "operations.write");
    return { alert: null, notes: [], files: [], products, canWrite };
  }
  const id = idOrNull(params.id);
  const alert = id ? await getAlert(user, id) : null;
  if (!alert || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "alert", id), listAttachments(user, "alert", id)]);
  return { alert, notes, files, products, canWrite };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "alert", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/alerts/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteAlert(request, user, id);
      return redirect("/admin/compliance-center?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveAlert(request, user, id, {
    title: text("title"),
    jurisdiction: text("jurisdiction"),
    sourceUrl: text("sourceUrl"),
    publishedOn: text("publishedOn"),
    effectiveOn: text("effectiveOn"),
    summary: text("summary"),
    impactAssessment: text("impactAssessment"),
    status: text("status"),
    productIds: form.getAll("productIds").map(Number),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/alerts/${result.id}?saved=1`);
}

export default function AlertEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { alert: a } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={a ? `${a.code} ${a.title}` : "Log a regulatory change"}
      description={a ? `${JURISDICTION_LABELS[a.jurisdiction]} · ${ALERT_STATUS_LABELS[a.status]}` : "A new or changed law, rule or agency guidance that may affect the company."}
      actions={<Link to="/admin/compliance-center" className="adm-btn adm-btn--quiet">Command Center</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      <Flash kind="info">
        Link the official source itself (the statute, rule, register notice or agency page), not a news story. Before marking it Actioned or No impact, write the impact assessment.
        This is research, not legal advice.
      </Flash>
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={a?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextField name="title" label="What changed" defaultValue={a?.title} errors={errors} required maxLength={300} />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="jurisdiction" label="Jurisdiction" defaultValue={a?.jurisdiction ?? "texas"} options={options(JURISDICTION_LABELS)} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={a?.status ?? "new"} options={options(ALERT_STATUS_LABELS)} errors={errors} />
                  <TextField name="publishedOn" label="Published on" type="date" defaultValue={a?.publishedOn ?? ""} errors={errors} />
                  <TextField name="effectiveOn" label="Takes effect on" type="date" defaultValue={a?.effectiveOn ?? ""} errors={errors} />
                </div>
                <TextField name="sourceUrl" label="Official source" type="url" defaultValue={a?.sourceUrl} errors={errors} required maxLength={500} />
                <TextArea name="summary" label="Summary in plain words" defaultValue={a?.summary} errors={errors} rows={4} maxLength={8000} />
                <TextArea name="impactAssessment" label="Impact on the company" defaultValue={a?.impactAssessment} errors={errors} rows={4} maxLength={8000} help="What it means for products, licenses and operations, and what must be done." />
                <label className="adm-field__label" htmlFor="alert-products">Products affected</label>
                <select id="alert-products" name="productIds" multiple size={6} className="adm-input" defaultValue={(a?.productIds ?? []).map(String)}>
                  {d.products.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
                <p className="adm-sub">Hold Ctrl (or Cmd) to choose several.</p>
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{a ? "Save" : "Log change"}</SaveButton></div> : null}
            </Form>
            {a && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete" tone="danger" confirm={`Delete ${a.code}?`} />
              </div>
            ) : null}
          </Panel>
          {a ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {a ? (
          <div className="adm-grid">
            <Panel title="Source">
              <p><a href={a.sourceUrl} target="_blank" rel="noopener noreferrer">{a.sourceUrl}</a></p>
              {d.canWrite ? (
                <p className="adm-sub">
                  Needs work? <Link to={`/admin/corrective-actions/new?source=other`}>Open a corrective action</Link> or <Link to="/admin/tasks/new">a task</Link>.
                </p>
              ) : null}
            </Panel>
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
