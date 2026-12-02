// /admin/licenses/new and /admin/licenses/<id>: one license or permit.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/license-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Badge, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { JURISDICTION_LABELS, LICENSE_KIND_LABELS, LICENSE_STATUS_LABELS } from "~/lib/admin/compliance-center";
import { deleteLicense, getLicense, productChoices, recheckLicenseEvidence, saveLicense } from "~/lib/admin/compliance-center.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { teamChoices } from "~/lib/admin/operations.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const [team, products] = await Promise.all([teamChoices(), productChoices()]);
  if (!params.id) {
    assertCan(user, "operations.write");
    return { license: null, notes: [], files: [], team, products, canWrite };
  }
  const id = idOrNull(params.id);
  const license = id ? await getLicense(user, id) : null;
  if (!license || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "license", id), listAttachments(user, "license", id)]);
  return { license, notes, files, team, products, canWrite };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "license", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      if (form.get("intent") === "remove-attachment") await recheckLicenseEvidence(request, user, id);
      return redirect(`/admin/licenses/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteLicense(request, user, id);
      return redirect("/admin/compliance-center?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveLicense(request, user, id, {
    name: text("name"),
    kind: text("kind"),
    jurisdiction: text("jurisdiction"),
    agency: text("agency"),
    licenseNumber: text("licenseNumber"),
    holder: text("holder"),
    status: text("status"),
    appliedOn: text("appliedOn"),
    issuedOn: text("issuedOn"),
    expiresOn: text("expiresOn"),
    renewalLeadDays: text("renewalLeadDays"),
    responsibleId: text("responsibleId"),
    scope: text("scope"),
    sourceUrl: text("sourceUrl"),
    notes: text("notes"),
    productIds: form.getAll("productIds").map(Number),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/licenses/${result.id}?saved=1`);
}

export default function LicenseEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { license: l } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={l ? `${l.code} ${l.name}` : "New license or permit"}
      description={l ? `${LICENSE_KIND_LABELS[l.kind]} · ${JURISDICTION_LABELS[l.jurisdiction]} · ${LICENSE_STATUS_LABELS[l.effectiveStatus]}` : "A license, permit or registration the company holds, has applied for, or is researching."}
      actions={<Link to="/admin/compliance-center" className="adm-btn adm-btn--quiet">Command Center</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {l?.effectiveStatus === "expired" ? <Flash kind="error">This license expired on {formatDay(l.expiresOn!)}.</Flash> : null}
      {l?.renewalDue ? <Flash kind="warn">Time to renew: it expires on {formatDay(l.expiresOn!)}.</Flash> : null}
      <Flash kind="info">
        A license is marked Active only with its number, the date it was issued and the license document attached. Record only licenses that really exist or are really being applied for.
      </Flash>
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={l?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextField name="name" label="Name" defaultValue={l?.name} errors={errors} required maxLength={200} help="As the agency calls it." />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="kind" label="Kind" defaultValue={l?.kind ?? "other"} options={options(LICENSE_KIND_LABELS)} errors={errors} />
                  <SelectField name="jurisdiction" label="Jurisdiction" defaultValue={l?.jurisdiction ?? "texas"} options={options(JURISDICTION_LABELS)} errors={errors} />
                  <TextField name="agency" label="Issuing agency" defaultValue={l?.agency} errors={errors} maxLength={200} />
                  <SelectField name="status" label="Status" defaultValue={l?.status ?? "researching"} options={options(LICENSE_STATUS_LABELS)} errors={errors} />
                  <TextField name="licenseNumber" label="License number" defaultValue={l?.licenseNumber} errors={errors} maxLength={100} />
                  <TextField name="holder" label="Holder (legal name on it)" defaultValue={l?.holder} errors={errors} maxLength={200} />
                  <TextField name="appliedOn" label="Applied on" type="date" defaultValue={l?.appliedOn ?? ""} errors={errors} />
                  <TextField name="issuedOn" label="Issued on" type="date" defaultValue={l?.issuedOn ?? ""} errors={errors} />
                  <TextField name="expiresOn" label="Expires on" type="date" defaultValue={l?.expiresOn ?? ""} errors={errors} />
                  <TextField name="renewalLeadDays" label="Start renewing this many days before" type="number" defaultValue={l?.renewalLeadDays ?? 60} errors={errors} />
                  <SelectField name="responsibleId" label="Responsible person" defaultValue={l?.responsibleId ?? ""} options={d.team.map((t) => ({ value: t.id, label: t.label }))} emptyLabel="Nobody yet" errors={errors} />
                  <TextField name="sourceUrl" label="Official source" type="url" defaultValue={l?.sourceUrl} errors={errors} maxLength={500} help="The agency page or rule that requires it." />
                </div>
                <TextArea name="scope" label="What it covers" defaultValue={l?.scope} errors={errors} rows={2} maxLength={4000} help="Activities, locations or products it allows, and its conditions." />
                <label className="adm-field__label" htmlFor="license-products">Products it covers</label>
                <select id="license-products" name="productIds" multiple size={6} className="adm-input" defaultValue={(l?.productIds ?? []).map(String)}>
                  {d.products.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
                <p className="adm-sub">Hold Ctrl (or Cmd) to choose several.</p>
                <TextArea name="notes" label="Notes" defaultValue={l?.notes} errors={errors} rows={3} help="For “Not required”, write why and the source you relied on." />
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{l ? "Save" : "Add license or permit"}</SaveButton></div> : null}
            </Form>
            {l && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete" tone="danger" confirm={`Delete ${l.code} "${l.name}" and its files?`} />
              </div>
            ) : null}
          </Panel>
          {l ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {l ? (
          <div className="adm-grid">
            <Panel title="At a glance">
              <p><Badge tone={l.effectiveStatus === "active" ? "green" : "gold"}>{LICENSE_STATUS_LABELS[l.effectiveStatus]}</Badge></p>
              <ul className="adm-sys-list">
                <li>Number: {l.licenseNumber || "—"}</li>
                <li>Issued: {l.issuedOn ? formatDay(l.issuedOn) : "—"}</li>
                <li>Expires: {l.expiresOn ? formatDay(l.expiresOn) : "—"}</li>
                <li>Start renewal by: {l.renewBy ? formatDay(l.renewBy) : "—"}</li>
                <li>License documents: {l.files}</li>
                <li>Products covered: {l.productIds.length}</li>
              </ul>
            </Panel>
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
