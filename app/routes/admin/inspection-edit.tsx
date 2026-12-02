// /admin/inspections/new and /admin/inspections/<id>: an inspection or audit.
// Findings automatically open a corrective action.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/inspection-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { INSPECTION_KIND_LABELS, INSPECTION_RESULT_LABELS } from "~/lib/admin/compliance-center";
import { deleteInspection, getInspection, licenseChoices, saveInspection } from "~/lib/admin/compliance-center.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";
import { all } from "~/lib/db.server";
import { actionCode } from "~/lib/admin/compliance-center";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const licenses = await licenseChoices();
  if (!params.id) {
    assertCan(user, "operations.write");
    return { inspection: null, notes: [], files: [], licenses, actions: [], canWrite };
  }
  const id = idOrNull(params.id);
  const inspection = id ? await getInspection(user, id) : null;
  if (!inspection || !id) throw data(null, { status: 404 });
  const [notes, files, actions] = await Promise.all([
    listNotes(user, "inspection", id),
    listAttachments(user, "inspection", id),
    all<{ id: number; title: string; status: string }>("SELECT id, title, status FROM corrective_actions WHERE source_type = 'inspection' AND source_id = ? ORDER BY id", id),
  ]);
  return { inspection, notes, files, licenses, actions, canWrite };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "inspection", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/inspections/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteInspection(request, user, id);
      return redirect("/admin/compliance-center?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveInspection(request, user, id, {
    licenseId: text("licenseId"),
    agency: text("agency"),
    kind: text("kind"),
    scheduledOn: text("scheduledOn"),
    completedOn: text("completedOn"),
    inspector: text("inspector"),
    result: text("result"),
    findings: text("findings"),
    notes: text("notes"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/inspections/${result.id}?saved=1`);
}

export default function InspectionEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { inspection: i } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={i ? `${i.code} ${i.agency}` : "New inspection or audit"}
      description={i ? `${INSPECTION_KIND_LABELS[i.kind]} · ${INSPECTION_RESULT_LABELS[i.result]}` : "An inspection by an agency, or the company's own self-audit."}
      actions={<Link to="/admin/compliance-center" className="adm-btn adm-btn--quiet">Command Center</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      <Flash kind="info">Failed, or passed with findings: write the findings down. A corrective action is opened for them automatically.</Flash>
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={i?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <div className="adm-grid adm-grid--2">
                  <TextField name="agency" label="Agency or auditor" defaultValue={i?.agency} errors={errors} required maxLength={200} />
                  <SelectField name="kind" label="Kind" defaultValue={i?.kind ?? "routine"} options={options(INSPECTION_KIND_LABELS)} errors={errors} />
                  <SelectField name="licenseId" label="Related license" defaultValue={i?.licenseId ?? ""} options={d.licenses.map((l) => ({ value: l.id, label: l.label }))} emptyLabel="None" errors={errors} />
                  <TextField name="inspector" label="Inspector" defaultValue={i?.inspector} errors={errors} maxLength={200} />
                  <TextField name="scheduledOn" label="Scheduled for" type="date" defaultValue={i?.scheduledOn ?? ""} errors={errors} />
                  <TextField name="completedOn" label="Took place on" type="date" defaultValue={i?.completedOn ?? ""} errors={errors} />
                  <SelectField name="result" label="Result" defaultValue={i?.result ?? "scheduled"} options={options(INSPECTION_RESULT_LABELS)} errors={errors} />
                </div>
                <TextArea name="findings" label="Findings" defaultValue={i?.findings} errors={errors} rows={4} maxLength={8000} help="As written in the inspection report." />
                <TextArea name="notes" label="Notes" defaultValue={i?.notes} errors={errors} rows={3} />
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{i ? "Save" : "Add inspection"}</SaveButton></div> : null}
            </Form>
            {i && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete" tone="danger" confirm={`Delete ${i.code} and its files? Its corrective actions stay.`} />
              </div>
            ) : null}
          </Panel>
          {i ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {i ? (
          <div className="adm-grid">
            <Panel title="Corrective actions">
              {d.actions.length ? (
                <ul className="adm-sys-list">
                  {d.actions.map((a) => <li key={a.id}><Link to={`/admin/corrective-actions/${a.id}`}>{actionCode(a.id)} {a.title}</Link></li>)}
                </ul>
              ) : (
                <p className="adm-sub">None.</p>
              )}
            </Panel>
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
