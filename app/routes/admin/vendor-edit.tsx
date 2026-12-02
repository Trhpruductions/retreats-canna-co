// /admin/vendors/new and /admin/vendors/<id>: one vendor, its quotes and
// agreements (files), follow-up tasks and notes.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/vendor-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { RelatedTasks } from "~/components/admin/RelatedTasks";
import { ActionButton, AdminPage, Badge, Checkbox, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { VERIFICATION_STATUSES } from "~/lib/admin/registers";
import { getVendorVerification, recheckVendorVerification, saveVendorVerification } from "~/lib/admin/registers.server";
import { VENDOR_CATEGORY_LABELS, VENDOR_STATUS_LABELS } from "~/lib/admin/company";
import { contactChoices, deleteVendor, getVendor, saveVendor } from "~/lib/admin/directory.server";
import { EXPENSE_STATUS_LABELS, money } from "~/lib/admin/finance";
import { expensesForVendor } from "~/lib/admin/finance.server";
import { formatDay } from "~/lib/admin/company";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { tasksFor } from "~/lib/admin/tasks.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "contacts.read");
  const canWrite = can(user, "contacts.write");
  const contacts = await contactChoices(user);
  if (!params.id) {
    assertCan(user, "contacts.write");
    return { vendor: null, notes: [], files: [], tasks: [], purchases: null, verification: null, contacts, canWrite, canTask: can(user, "tasks.write") };
  }
  const id = idOrNull(params.id);
  const vendor = id ? await getVendor(user, id) : null;
  if (!vendor || !id) throw data(null, { status: 404 });
  const [notes, files, tasks, purchases, verification] = await Promise.all([listNotes(user, "vendor", id), listAttachments(user, "vendor", id), tasksFor(user, "vendor", id), expensesForVendor(user, id), getVendorVerification(user, id)]);
  return { vendor, notes, files, tasks, purchases, verification, contacts, canWrite, canTask: can(user, "tasks.write") };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "vendor", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      if (form.get("intent") === "remove-attachment") await recheckVendorVerification(request, user, id);
      return redirect(`/admin/vendors/${id}?saved=1`);
    }
    if (form.get("intent") === "verify") {
      const keys = ["verificationStatus", "licenseType", "licenseNumber", "checkedOn", "coaOnFile", "verificationNotes"];
      const r = await saveVendorVerification(request, user, id, Object.fromEntries(keys.map((k) => [k, String(form.get(k) ?? "")])));
      if (!r.ok) return data({ errors: r.errors }, { status: 400 });
      return redirect(`/admin/vendors/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteVendor(request, user, id);
      return redirect("/admin/vendors?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveVendor(request, user, id, {
    name: text("name"),
    category: text("category"),
    status: text("status"),
    contactName: text("contactName"),
    email: text("email"),
    phone: text("phone"),
    website: text("website"),
    notes: text("notes"),
    followUpDate: text("followUpDate"),
    contactId: text("contactId"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/vendors/${result.id}?saved=1`);
}

export default function VendorEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { vendor, notes, files, tasks, purchases, verification, contacts, canWrite, canTask } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={vendor ? vendor.name : "New vendor"}
      description={vendor ? `${VENDOR_CATEGORY_LABELS[vendor.category]} · ${VENDOR_STATUS_LABELS[vendor.status]}` : "After saving, expenses recorded with this vendor show here as its purchase history."}
      actions={<Link to="/admin/vendors" className="adm-btn adm-btn--quiet">All vendors</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {vendor?.followUpDue ? <Flash kind="warn">A follow-up with this vendor is due.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={vendor?.updatedAt ?? "new"}>
              <fieldset disabled={!canWrite} className="adm-fieldset">
                <div className="adm-grid adm-grid--2">
                  <TextField name="name" label="Vendor name" defaultValue={vendor?.name} errors={errors} required maxLength={160} />
                  <SelectField name="category" label="Category" defaultValue={vendor?.category ?? "other"} options={options(VENDOR_CATEGORY_LABELS)} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={vendor?.status ?? "prospect"} options={options(VENDOR_STATUS_LABELS)} errors={errors} />
                  <TextField name="followUpDate" label="Follow up by" type="date" defaultValue={vendor?.followUpDate ?? ""} errors={errors} />
                  <TextField name="contactName" label="Contact person" defaultValue={vendor?.contactName} errors={errors} maxLength={120} />
                  <SelectField name="contactId" label="Linked contact" defaultValue={vendor?.contactId} options={contacts.map((c) => ({ value: c.id, label: c.label }))} emptyLabel="None" errors={errors} />
                  <TextField name="email" label="Email" type="email" defaultValue={vendor?.email} errors={errors} maxLength={200} />
                  <TextField name="phone" label="Phone" type="tel" defaultValue={vendor?.phone} errors={errors} maxLength={40} />
                </div>
                <TextField name="website" label="Website" defaultValue={vendor?.website} errors={errors} maxLength={300} />
                <TextArea name="notes" label="Notes" defaultValue={vendor?.notes} errors={errors} rows={4} help="What they offer, terms, lead times. Attach quotes and agreements as files." />
              </fieldset>
              {canWrite ? <div className="adm-form__actions"><SaveButton>{vendor ? "Save vendor" : "Add vendor"}</SaveButton></div> : null}
            </Form>
            {vendor && canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete vendor" tone="danger" confirm={`Delete ${vendor.name}, its notes and files? Setting the status to Archived keeps the record instead.`} />
              </div>
            ) : null}
          </Panel>
          {vendor ? <NotesPanel items={notes} canWrite={canWrite} error={errors?.note} /> : null}
        </div>
        {vendor ? (
          <div className="adm-grid">
            {verification ? (
              <Panel title="Supplier verification" aside={<Badge tone={verification.status === "verified" ? "green" : verification.status === "rejected" ? "red" : "gold"}>{VERIFICATION_STATUSES[verification.status]}</Badge>}>
                <p className="adm-sub">Before buying anything regulated: check their license or registration, ask for certificates of analysis, and attach what you checked under Files.</p>
                {verification.checkedByName ? <p className="adm-sub">Last decision by {verification.checkedByName}{verification.checkedOn ? `, checked ${formatDay(verification.checkedOn)}` : ""}.</p> : null}
                <Form method="post" className="adm-form">
                  <input type="hidden" name="intent" value="verify" />
                  <fieldset disabled={!canWrite} className="adm-fieldset">
                    <SelectField name="verificationStatus" label="Status" defaultValue={verification.status} options={Object.entries(VERIFICATION_STATUSES).map(([value, label]) => ({ value, label }))} errors={errors} />
                    <TextField name="licenseType" label="License or registration" defaultValue={verification.licenseType} errors={errors} maxLength={200} help="For example a Texas DSHS consumable hemp license." />
                    <TextField name="licenseNumber" label="Number" defaultValue={verification.licenseNumber} errors={errors} maxLength={100} />
                    <TextField name="checkedOn" label="Checked on" type="date" defaultValue={verification.checkedOn ?? ""} errors={errors} />
                    <Checkbox name="coaOnFile" label="Certificates of analysis received" defaultChecked={verification.coaOnFile} />
                    <TextArea name="verificationNotes" label="What was checked" defaultValue={verification.notes} errors={errors} rows={3} maxLength={8000} />
                  </fieldset>
                  {canWrite ? <div className="adm-form__actions"><SaveButton>Save verification</SaveButton></div> : null}
                </Form>
              </Panel>
            ) : null}
            <RelatedTasks tasks={tasks} related="vendor" relatedId={vendor.id} suggestedTitle={`Follow up with ${vendor.name}`} canWrite={canTask} />
            <AttachmentsPanel items={files} canWrite={canWrite} error={errors?.attach} />
            {purchases ? (
              <Panel title="Purchase history" aside={<Link to={`/admin/expenses?vendor=${vendor.id}`}>All</Link>}>
                {purchases.expenses.length ? (
                  <>
                    <p className="adm-sub">Total: {money(purchases.sumCents)}</p>
                    <ul className="adm-sys-list">
                      {purchases.expenses.slice(0, 10).map((e) => (
                        <li key={e.id}>
                          <Link to={`/admin/expenses/${e.id}`}>{e.description}</Link> · {money(e.amountCents)} · {formatDay(e.date)} · {EXPENSE_STATUS_LABELS[e.status]}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="adm-sub">No expenses recorded with this vendor yet.</p>
                )}
              </Panel>
            ) : null}
            {vendor.contactId ? (
              <Panel title="Linked contact">
                <Link to={`/admin/contacts/${vendor.contactId}`}>{vendor.contactLabel}</Link>
              </Panel>
            ) : null}
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
