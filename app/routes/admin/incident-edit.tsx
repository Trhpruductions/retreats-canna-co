// /admin/incidents/new and /admin/incidents/<id>

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/incident-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { INCIDENT_STATUS_LABELS, SEVERITY_LABELS } from "~/lib/admin/operations";
import { deleteIncident, getIncident, riskChoices, saveIncident } from "~/lib/admin/operations.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes, todayInCompanyZone } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context, request }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const risks = await riskChoices();
  if (!params.id) {
    assertCan(user, "operations.write");
    return { incident: null, notes: [], files: [], risks, canWrite, today: todayInCompanyZone(), presetRisk: new URL(request.url).searchParams.get("risk") ?? "" };
  }
  const id = idOrNull(params.id);
  const incident = id ? await getIncident(user, id) : null;
  if (!incident || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "incident", id), listAttachments(user, "incident", id)]);
  return { incident, notes, files, risks, canWrite, today: todayInCompanyZone(), presetRisk: "" };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "incident", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/incidents/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteIncident(request, user, id);
      return redirect("/admin/risks?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveIncident(request, user, id, {
    occurredOn: text("occurredOn"),
    title: text("title"),
    severity: text("severity"),
    description: text("description"),
    impact: text("impact"),
    immediateResponse: text("immediateResponse"),
    correctiveActions: text("correctiveActions"),
    followUp: text("followUp"),
    followUpDate: text("followUpDate"),
    status: text("status"),
    riskId: text("riskId"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/incidents/${result.id}?saved=1`);
}

export default function IncidentEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { incident } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={incident ? `${incident.code} ${incident.title}` : "Record an incident"}
      description={incident ? `${formatDay(incident.occurredOn)} · ${SEVERITY_LABELS[incident.severity]} · ${INCIDENT_STATUS_LABELS[incident.status]}` : "Something that went wrong: what happened, the effect, what was done, and what changes."}
      actions={<Link to="/admin/risks" className="adm-btn adm-btn--quiet">Risks & incidents</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {incident?.followUpDue ? <Flash kind="warn">The follow-up is due.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={incident?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextField name="title" label="What happened (short)" defaultValue={incident?.title} errors={errors} required maxLength={200} />
                <div className="adm-grid adm-grid--2">
                  <TextField name="occurredOn" label="Date" type="date" defaultValue={incident?.occurredOn ?? d.today} errors={errors} required />
                  <SelectField name="severity" label="Severity" defaultValue={incident?.severity ?? "medium"} options={options(SEVERITY_LABELS)} errors={errors} />
                  <SelectField name="status" label="Resolution status" defaultValue={incident?.status ?? "open"} options={options(INCIDENT_STATUS_LABELS)} errors={errors} />
                  <SelectField name="riskId" label="Related risk" defaultValue={incident?.riskId ?? d.presetRisk} options={d.risks.map((r) => ({ value: r.id, label: r.label }))} emptyLabel="None" errors={errors} />
                </div>
                <TextArea name="description" label="Description" defaultValue={incident?.description} errors={errors} rows={3} required />
                <TextArea name="impact" label="Impact" defaultValue={incident?.impact} errors={errors} rows={2} />
                <TextArea name="immediateResponse" label="Immediate response" defaultValue={incident?.immediateResponse} errors={errors} rows={2} />
                <TextArea name="correctiveActions" label="Corrective actions" defaultValue={incident?.correctiveActions} errors={errors} rows={2} help="Needed before the incident can be resolved or closed." />
                <TextArea name="followUp" label="Follow-up" defaultValue={incident?.followUp} errors={errors} rows={2} />
                <TextField name="followUpDate" label="Follow-up date" type="date" defaultValue={incident?.followUpDate ?? ""} errors={errors} />
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{incident ? "Save incident" : "Record incident"}</SaveButton></div> : null}
            </Form>
            {incident && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete incident" tone="danger" confirm={`Delete ${incident.code} "${incident.title}" and its files?`} />
              </div>
            ) : null}
          </Panel>
          {incident ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {incident ? (
          <div className="adm-grid">
            {incident.riskId ? (
              <Panel title="Related risk">
                <Link to={`/admin/risks/${incident.riskId}`}>{incident.riskLabel}</Link>
              </Panel>
            ) : null}
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
