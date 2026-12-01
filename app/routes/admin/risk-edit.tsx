// /admin/risks/new and /admin/risks/<id>

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/risk-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { INCIDENT_STATUS_LABELS, LIKELIHOOD_LABELS, RISK_CATEGORY_LABELS, RISK_STATUS_LABELS, SEVERITY_LABELS } from "~/lib/admin/operations";
import { deleteRisk, getRisk, listIncidents, saveRisk, teamChoices } from "~/lib/admin/operations.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes, todayInCompanyZone } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const team = await teamChoices();
  if (!params.id) {
    assertCan(user, "operations.write");
    return { risk: null, notes: [], files: [], incidents: [], team, canWrite, today: todayInCompanyZone() };
  }
  const id = idOrNull(params.id);
  const risk = id ? await getRisk(user, id) : null;
  if (!risk || !id) throw data(null, { status: 404 });
  const [notes, files, all] = await Promise.all([listNotes(user, "risk", id), listAttachments(user, "risk", id), listIncidents(user, { status: "" })]);
  return { risk, notes, files, incidents: all.filter((i) => i.riskId === id), team, canWrite, today: todayInCompanyZone() };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "risk", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/risks/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteRisk(request, user, id);
      return redirect("/admin/risks?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveRisk(request, user, id, {
    title: text("title"),
    category: text("category"),
    description: text("description"),
    severity: text("severity"),
    likelihood: text("likelihood"),
    status: text("status"),
    mitigation: text("mitigation"),
    ownerId: text("ownerId"),
    identifiedOn: text("identifiedOn"),
    reviewDate: text("reviewDate"),
    notes: text("notes"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/risks/${result.id}?saved=1`);
}

export default function RiskEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { risk } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={risk ? `${risk.code} ${risk.title}` : "New risk"}
      description={risk ? `${SEVERITY_LABELS[risk.severity]} × ${LIKELIHOOD_LABELS[risk.likelihood]} (score ${risk.score}/20) · ${RISK_STATUS_LABELS[risk.status]}` : "Something that could harm the company, and what is being done about it."}
      actions={<Link to="/admin/risks" className="adm-btn adm-btn--quiet">Risk register</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {risk?.reviewDue ? <Flash kind="warn">This risk is due for review.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={risk?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextField name="title" label="Risk" defaultValue={risk?.title} errors={errors} required maxLength={200} />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="category" label="Category" defaultValue={risk?.category ?? "operational"} options={options(RISK_CATEGORY_LABELS)} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={risk?.status ?? "open"} options={options(RISK_STATUS_LABELS)} errors={errors} />
                  <SelectField name="severity" label="Severity" defaultValue={risk?.severity ?? "medium"} options={options(SEVERITY_LABELS)} errors={errors} />
                  <SelectField name="likelihood" label="Likelihood" defaultValue={risk?.likelihood ?? "possible"} options={options(LIKELIHOOD_LABELS)} errors={errors} />
                  <SelectField name="ownerId" label="Risk owner" defaultValue={risk?.ownerId ?? ""} options={d.team.map((t) => ({ value: t.id, label: t.label }))} emptyLabel="Nobody yet" errors={errors} />
                  <TextField name="identifiedOn" label="Date identified" type="date" defaultValue={risk?.identifiedOn ?? d.today} errors={errors} required />
                  <TextField name="reviewDate" label="Next review" type="date" defaultValue={risk?.reviewDate ?? ""} errors={errors} />
                </div>
                <TextArea name="description" label="Description" defaultValue={risk?.description} errors={errors} rows={3} />
                <TextArea name="mitigation" label="Mitigation" defaultValue={risk?.mitigation} errors={errors} rows={3} help="What is being done to make it less likely or less harmful." />
                <TextArea name="notes" label="Notes" defaultValue={risk?.notes} errors={errors} rows={2} />
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{risk ? "Save risk" : "Add risk"}</SaveButton></div> : null}
            </Form>
            {risk && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete risk" tone="danger" confirm={`Delete ${risk.code} "${risk.title}"? Setting the status to Closed keeps the record instead.`} />
              </div>
            ) : null}
          </Panel>
          {risk ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {risk ? (
          <div className="adm-grid">
            <Panel title="Related incidents" aside={d.canWrite ? <Link to={`/admin/incidents/new?risk=${risk.id}`}>Record one</Link> : null}>
              {d.incidents.length ? (
                <ul className="adm-sys-list">
                  {d.incidents.map((i) => (
                    <li key={i.id}><Link to={`/admin/incidents/${i.id}`}>{i.code} {i.title}</Link> · {formatDay(i.occurredOn)} · {INCIDENT_STATUS_LABELS[i.status]}</li>
                  ))}
                </ul>
              ) : (
                <p className="adm-sub">None recorded.</p>
              )}
            </Panel>
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
