// /admin/compliance/new and /admin/compliance/<id>

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/compliance-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Badge, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { COMPLIANCE_CATEGORY_LABELS, COMPLIANCE_STATUS_LABELS, EVIDENCE_TYPE_LABELS } from "~/lib/admin/operations";
import { deleteCompliance, getCompliance, recheckComplianceEvidence, saveCompliance, teamChoices } from "~/lib/admin/operations.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const team = await teamChoices();
  if (!params.id) {
    assertCan(user, "operations.write");
    return { item: null, notes: [], files: [], team, canWrite };
  }
  const id = idOrNull(params.id);
  const item = id ? await getCompliance(user, id) : null;
  if (!item || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "compliance", id), listAttachments(user, "compliance", id)]);
  return { item, notes, files, team, canWrite };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "compliance", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      // Removing the evidence un-verifies the item.
      if (form.get("intent") === "remove-attachment") await recheckComplianceEvidence(request, user, id);
      return redirect(`/admin/compliance/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteCompliance(request, user, id);
      return redirect("/admin/compliance?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveCompliance(request, user, id, {
    requirement: text("requirement"),
    category: text("category"),
    responsibleId: text("responsibleId"),
    status: text("status"),
    deadline: text("deadline"),
    reviewDate: text("reviewDate"),
    evidenceType: text("evidenceType"),
    verificationSource: text("verificationSource"),
    reviewer: text("reviewer"),
    lastVerified: text("lastVerified"),
    notes: text("notes"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/compliance/${result.id}?saved=1`);
}

export default function ComplianceEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { item } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={item ? item.requirement : "New requirement"}
      description={item ? `${COMPLIANCE_CATEGORY_LABELS[item.category]} · ${COMPLIANCE_STATUS_LABELS[item.status]}` : "An obligation to research, document or have verified."}
      actions={<Link to="/admin/compliance" className="adm-btn adm-btn--quiet">All requirements</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {item?.overdue ? <Flash kind="warn">The deadline ({formatDay(item.deadline)}) has passed.</Flash> : null}
      <Flash kind="info">
        To mark an item Verified or Complete you must attach the supporting document, name the source, give the date it was verified, and say whether it is
        personal research or professional verification. Personal research is never shown as professional advice.
      </Flash>
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={item?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextField name="requirement" label="Requirement" defaultValue={item?.requirement} errors={errors} required maxLength={300} />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="category" label="Category" defaultValue={item?.category ?? "general"} options={options(COMPLIANCE_CATEGORY_LABELS)} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={item?.status ?? "not_started"} options={options(COMPLIANCE_STATUS_LABELS)} errors={errors} />
                  <SelectField name="responsibleId" label="Responsible person" defaultValue={item?.responsibleId ?? ""} options={d.team.map((t) => ({ value: t.id, label: t.label }))} emptyLabel="Nobody yet" errors={errors} />
                  <TextField name="deadline" label="Deadline" type="date" defaultValue={item?.deadline ?? ""} errors={errors} />
                  <TextField name="reviewDate" label="Next review date" type="date" defaultValue={item?.reviewDate ?? ""} errors={errors} />
                </div>
                <h3 className="adm-method__title">Verification</h3>
                <SelectField name="evidenceType" label="What the evidence is" defaultValue={item?.evidenceType ?? "none"} options={options(EVIDENCE_TYPE_LABELS)} errors={errors} />
                <TextField name="verificationSource" label="Verification source" defaultValue={item?.verificationSource} errors={errors} maxLength={500} help="Who or what confirmed it: the attorney, agency, statute, insurer, letter…" />
                <div className="adm-grid adm-grid--2">
                  <TextField name="reviewer" label="Reviewer" defaultValue={item?.reviewer} errors={errors} maxLength={160} />
                  <TextField name="lastVerified" label="Last verified" type="date" defaultValue={item?.lastVerified ?? ""} errors={errors} />
                </div>
                <TextArea name="notes" label="Notes" defaultValue={item?.notes} errors={errors} rows={3} />
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{item ? "Save" : "Add requirement"}</SaveButton></div> : null}
            </Form>
            {item && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete requirement" tone="danger" confirm={`Delete "${item.requirement}" and its evidence files?`} />
              </div>
            ) : null}
          </Panel>
          {item ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {item ? (
          <div className="adm-grid">
            <Panel title="Verification status">
              <p>
                <Badge tone={item.status === "verified" || item.status === "complete" ? "green" : "gold"}>{COMPLIANCE_STATUS_LABELS[item.status]}</Badge>{" "}
                {item.evidenceType !== "none" ? <Badge tone={item.evidenceType === "professional" ? "green" : "gold"}>{EVIDENCE_TYPE_LABELS[item.evidenceType]}</Badge> : null}
              </p>
              <ul className="adm-sys-list">
                <li>Evidence files: {item.evidenceFiles}</li>
                <li>Source: {item.verificationSource || "—"}</li>
                <li>Reviewer: {item.reviewer || "—"}</li>
                <li>Last verified: {item.lastVerified ? formatDay(item.lastVerified) : "—"}</li>
              </ul>
            </Panel>
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
