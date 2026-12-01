// /admin/assets/new and /admin/assets/<id>: one asset, its maintenance log,
// files (receipts, manuals, warranty cards) and notes.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/asset-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { money, moneyInput } from "~/lib/admin/finance";
import { vendorChoices } from "~/lib/admin/finance.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { ASSET_CATEGORY_LABELS, ASSET_CONDITION_LABELS, ASSET_STATUS_LABELS } from "~/lib/admin/operations";
import { addMaintenance, deleteAsset, expenseChoices, getAsset, listMaintenance, saveAsset, teamChoices } from "~/lib/admin/operations.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes, todayInCompanyZone } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const [vendors, team, expenses] = await Promise.all([vendorChoices(), teamChoices(), can(user, "finance.read") ? expenseChoices() : Promise.resolve([])]);
  const base = { vendors, team, expenses, canWrite, today: todayInCompanyZone() };
  if (!params.id) {
    assertCan(user, "operations.write");
    return { ...base, asset: null, notes: [], files: [], maintenance: [] };
  }
  const id = idOrNull(params.id);
  const asset = id ? await getAsset(user, id) : null;
  if (!asset || !id) throw data(null, { status: 404 });
  const [notes, files, maintenance] = await Promise.all([listNotes(user, "asset", id), listAttachments(user, "asset", id), listMaintenance(user, id)]);
  return { ...base, asset, notes, files, maintenance };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  const text = (k: string) => String(form.get(k) ?? "");
  if (id) {
    const shared = await handleRecordIntent(request, user, "asset", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/assets/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteAsset(request, user, id);
      return redirect("/admin/assets?deleted=1");
    }
    if (form.get("intent") === "maintenance") {
      const r = await addMaintenance(request, user, id, { doneOn: text("doneOn"), description: text("maintDescription"), cost: text("maintCost"), nextDue: text("nextDue") });
      if (!r.ok) return data({ errors: r.errors }, { status: 400 });
      return redirect(`/admin/assets/${id}?saved=1#maintenance`);
    }
  }
  const result = await saveAsset(request, user, id, {
    name: text("name"),
    category: text("category"),
    status: text("status"),
    purchaseDate: text("purchaseDate"),
    vendorId: text("vendorId"),
    vendorName: text("vendorName"),
    cost: text("cost"),
    expenseId: text("expenseId"),
    warrantyUntil: text("warrantyUntil"),
    serial: text("serial"),
    location: text("location"),
    condition: text("condition"),
    assignedTo: text("assignedTo"),
    notes: text("notes"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/assets/${result.id}?saved=1`);
}

export default function AssetEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { asset } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  const maintErrors = errors && (errors.doneOn || errors.maintDescription || errors.maintCost || errors.nextDue) ? errors : undefined;
  return (
    <AdminPage
      title={asset ? asset.name : "New asset"}
      description={asset ? `${asset.code} · ${ASSET_STATUS_LABELS[asset.status]} · ${ASSET_CATEGORY_LABELS[asset.category]}` : "Equipment or property the company owns or has ordered."}
      actions={<Link to="/admin/assets" className="adm-btn adm-btn--quiet">All assets</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {asset?.warrantyEndingSoon ? <Flash kind="warn">The warranty ends on {formatDay(asset.warrantyUntil)}.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note && !maintErrors ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={asset?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextField name="name" label="Asset name" defaultValue={asset?.name} errors={errors} required maxLength={160} />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="category" label="Category" defaultValue={asset?.category ?? "equipment"} options={options(ASSET_CATEGORY_LABELS)} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={asset?.status ?? "planned"} options={options(ASSET_STATUS_LABELS)} errors={errors} />
                  <SelectField name="condition" label="Condition" defaultValue={asset?.condition ?? "unknown"} options={options(ASSET_CONDITION_LABELS)} errors={errors} />
                  <TextField name="purchaseDate" label="Purchase date" type="date" defaultValue={asset?.purchaseDate ?? ""} errors={errors} />
                  <TextField name="cost" label="Purchase cost (USD)" defaultValue={moneyInput(asset?.costCents)} errors={errors} />
                  <TextField name="warrantyUntil" label="Warranty until" type="date" defaultValue={asset?.warrantyUntil ?? ""} errors={errors} />
                  <SelectField name="vendorId" label="Vendor" defaultValue={asset?.vendorId ?? ""} options={d.vendors.map((v) => ({ value: v.id, label: v.label }))} emptyLabel="Not in the vendor list" errors={errors} />
                  <TextField name="vendorName" label="…or vendor name" defaultValue={asset?.vendorId ? "" : asset?.vendorLabel} errors={errors} maxLength={160} />
                  <TextField name="serial" label="Serial number" defaultValue={asset?.serial} errors={errors} maxLength={120} />
                  <TextField name="location" label="Location" defaultValue={asset?.location} errors={errors} maxLength={160} />
                  <SelectField name="assignedTo" label="Assigned to" defaultValue={asset?.assignedTo ?? ""} options={d.team.map((t) => ({ value: t.id, label: t.label }))} emptyLabel="Nobody" errors={errors} />
                  {d.expenses.length ? (
                    <SelectField name="expenseId" label="Purchase expense" defaultValue={asset?.expenseId ?? ""} options={d.expenses.map((e) => ({ value: e.id, label: e.label }))} emptyLabel="Not linked" errors={errors} />
                  ) : null}
                </div>
                <TextArea name="notes" label="Notes" defaultValue={asset?.notes} errors={errors} rows={3} />
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{asset ? "Save asset" : "Add asset"}</SaveButton></div> : null}
            </Form>
            {asset && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete asset" tone="danger" confirm={`Delete ${asset.code} ${asset.name}, its maintenance log and files? Setting the status to Disposed keeps the history instead.`} />
              </div>
            ) : null}
          </Panel>
          {asset ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} title="History notes" /> : null}
        </div>
        {asset ? (
          <div className="adm-grid">
            <div id="maintenance">
              <Panel title="Maintenance">
                {d.maintenance.length ? (
                  <ul className="adm-sys-list">
                    {d.maintenance.map((m) => (
                      <li key={m.id}>
                        <strong>{formatDay(m.doneOn)}</strong> · {m.description}
                        {m.costCents != null ? ` · ${money(m.costCents)}` : ""}
                        {m.nextDue ? ` · next due ${formatDay(m.nextDue)}` : ""}
                        <span className="adm-sub"> by {m.userName}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="adm-sub">No maintenance recorded.</p>
                )}
                {d.canWrite ? (
                  <Form method="post" className="adm-form" style={{ marginTop: "0.75rem" }}>
                    <input type="hidden" name="intent" value="maintenance" />
                    <div className="adm-grid adm-grid--2">
                      <TextField name="doneOn" label="Done on" type="date" defaultValue={d.today} errors={maintErrors} required />
                      <TextField name="maintCost" label="Cost (USD)" errors={maintErrors} />
                    </div>
                    <TextField name="maintDescription" label="What was done" errors={maintErrors} required maxLength={1000} />
                    <TextField name="nextDue" label="Next maintenance due" type="date" errors={maintErrors} help="Shows on the calendar and as a reminder." />
                    <div className="adm-form__actions"><button type="submit" className="adm-btn">Log maintenance</button></div>
                  </Form>
                ) : null}
              </Panel>
            </div>
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
            {asset.expenseId ? (
              <Panel title="Purchase expense">
                <Link to={`/admin/expenses/${asset.expenseId}`}>{asset.expenseLabel}</Link>
              </Panel>
            ) : null}
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
