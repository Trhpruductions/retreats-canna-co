// /admin/corrective-actions/new and /admin/corrective-actions/<id>.
// Completed needs the action plan and date; Verified is a later step that
// needs verification notes and evidence attached.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/corrective-action-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Badge, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { ACTION_SOURCE_LABELS, ACTION_STATUS_LABELS } from "~/lib/admin/compliance-center";
import { deleteCorrectiveAction, getCorrectiveAction, recheckActionEvidence, saveCorrectiveAction } from "~/lib/admin/compliance-center.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { teamChoices } from "~/lib/admin/operations.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const team = await teamChoices();
  if (!params.id) {
    assertCan(user, "operations.write");
    const url = new URL(request.url);
    return { action: null, notes: [], files: [], team, canWrite, from: { type: url.searchParams.get("source") ?? "other", id: url.searchParams.get("sourceId") ?? "" } };
  }
  const id = idOrNull(params.id);
  const item = id ? await getCorrectiveAction(user, id) : null;
  if (!item || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "corrective_action", id), listAttachments(user, "corrective_action", id)]);
  return { action: item, notes, files, team, canWrite, from: null };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "corrective_action", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      if (form.get("intent") === "remove-attachment") await recheckActionEvidence(request, user, id);
      return redirect(`/admin/corrective-actions/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteCorrectiveAction(request, user, id);
      return redirect("/admin/compliance-center?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveCorrectiveAction(request, user, id, {
    title: text("title"),
    sourceType: text("sourceType"),
    sourceId: text("sourceId"),
    description: text("description"),
    rootCause: text("rootCause"),
    actionPlan: text("actionPlan"),
    ownerId: text("ownerId"),
    dueOn: text("dueOn"),
    status: text("status"),
    completedOn: text("completedOn"),
    verificationNotes: text("verificationNotes"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/corrective-actions/${result.id}?saved=1`);
}

export default function CorrectiveActionEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { action: a } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={a ? `${a.code} ${a.title}` : "New corrective action"}
      description={a ? `${ACTION_SOURCE_LABELS[a.sourceType]} · ${ACTION_STATUS_LABELS[a.status]}` : "What went wrong, why, what will be done about it, and proof that it worked."}
      actions={<Link to="/admin/compliance-center" className="adm-btn adm-btn--quiet">Command Center</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {a?.overdue ? <Flash kind="error">Overdue: it was due on {formatDay(a.dueOn!)}.</Flash> : null}
      <Flash kind="info">Completed needs the action taken and the date. Verified is a separate, later step: say how you confirmed it worked and attach the evidence.</Flash>
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={a?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextField name="title" label="Title" defaultValue={a?.title} errors={errors} required maxLength={200} />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="sourceType" label="Came from" defaultValue={a?.sourceType ?? d.from?.type ?? "other"} options={options(ACTION_SOURCE_LABELS)} errors={errors} />
                  <TextField name="sourceId" label="Its record number" defaultValue={a?.sourceId ? String(a.sourceId) : (d.from?.id ?? "")} errors={errors} inputMode="numeric" help="For example the inspection or incident number, if any." />
                  <SelectField name="ownerId" label="Owner" defaultValue={a?.ownerId ?? ""} options={d.team.map((t) => ({ value: t.id, label: t.label }))} emptyLabel="Nobody yet" errors={errors} />
                  <TextField name="dueOn" label="Due" type="date" defaultValue={a?.dueOn ?? ""} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={a?.status ?? "open"} options={options(ACTION_STATUS_LABELS)} errors={errors} />
                  <TextField name="completedOn" label="Completed on" type="date" defaultValue={a?.completedOn ?? ""} errors={errors} />
                </div>
                <TextArea name="description" label="The problem" defaultValue={a?.description} errors={errors} rows={3} maxLength={8000} />
                <TextArea name="rootCause" label="Root cause" defaultValue={a?.rootCause} errors={errors} rows={2} maxLength={8000} help="Why it happened, not just what happened." />
                <TextArea name="actionPlan" label="Action taken or planned" defaultValue={a?.actionPlan} errors={errors} rows={3} maxLength={8000} />
                <TextArea name="verificationNotes" label="Verification" defaultValue={a?.verificationNotes} errors={errors} rows={2} maxLength={8000} help="How you confirmed the fix worked (or why the action was cancelled)." />
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{a ? "Save" : "Open corrective action"}</SaveButton></div> : null}
            </Form>
            {a && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete" tone="danger" confirm={`Delete ${a.code} and its files?`} />
              </div>
            ) : null}
          </Panel>
          {a ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {a ? (
          <div className="adm-grid">
            <Panel title="At a glance">
              <p><Badge tone={a.status === "verified" ? "green" : a.status === "cancelled" ? "neutral" : "gold"}>{ACTION_STATUS_LABELS[a.status]}</Badge></p>
              <ul className="adm-sys-list">
                <li>Source: {a.sourceHref ? <Link to={a.sourceHref}>{ACTION_SOURCE_LABELS[a.sourceType]} #{a.sourceId}</Link> : ACTION_SOURCE_LABELS[a.sourceType]}</li>
                <li>Owner: {a.ownerName ?? "—"}</li>
                <li>Due: {a.dueOn ? formatDay(a.dueOn) : "—"}</li>
                <li>Completed: {a.completedOn ? formatDay(a.completedOn) : "—"}</li>
                <li>Verified: {a.verifiedOn ? `${formatDay(a.verifiedOn)} by ${a.verifiedByName ?? "—"}` : "—"}</li>
                <li>Evidence files: {a.files}</li>
              </ul>
            </Panel>
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
