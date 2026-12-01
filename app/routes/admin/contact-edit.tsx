// /admin/contacts/new and /admin/contacts/<id>: one contact, their inquiries,
// follow-up tasks, files and dated notes.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/contact-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { RelatedTasks } from "~/components/admin/RelatedTasks";
import { ActionButton, AdminPage, EmptyState, Flash, FormMessages, formatDateTime, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { CONTACT_TYPE_LABELS, RELATIONSHIP_LABELS } from "~/lib/admin/company";
import { deleteContact, getContact, inquiriesFrom, saveContact } from "~/lib/admin/directory.server";
import { idOrNull } from "~/lib/admin/forms";
import { can, INQUIRY_STATUS_LABELS, type InquiryStatus } from "~/lib/admin/labels";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { tasksFor } from "~/lib/admin/tasks.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "contacts.read");
  const canWrite = can(user, "contacts.write");
  if (!params.id) {
    assertCan(user, "contacts.write");
    return { contact: null, notes: [], files: [], tasks: [], inquiries: [], canWrite, canTask: can(user, "tasks.write") };
  }
  const id = idOrNull(params.id);
  const contact = id ? await getContact(user, id) : null;
  if (!contact || !id) throw data(null, { status: 404 });
  const [notes, files, tasks, inquiries] = await Promise.all([
    listNotes(user, "contact", id),
    listAttachments(user, "contact", id),
    tasksFor(user, "contact", id),
    inquiriesFrom(user, contact.email),
  ]);
  return { contact, notes, files, tasks, inquiries, canWrite, canTask: can(user, "tasks.write") };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "contact", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/contacts/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteContact(request, user, id);
      return redirect("/admin/contacts?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveContact(request, user, id, {
    name: text("name"),
    organization: text("organization"),
    kind: text("kind"),
    contactType: text("contactType"),
    email: text("email"),
    phone: text("phone"),
    website: text("website"),
    address: text("address"),
    relationship: text("relationship"),
    followUpDate: text("followUpDate"),
    notes: text("notes"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/contacts/${result.id}?saved=1`);
}

export default function ContactEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { contact, notes, files, tasks, inquiries, canWrite, canTask } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={contact ? contact.name : "New contact"}
      description={contact ? `${CONTACT_TYPE_LABELS[contact.contactType]}${contact.organization ? ` · ${contact.organization}` : ""} · ${RELATIONSHIP_LABELS[contact.relationship]}` : "Private to the company."}
      actions={<Link to="/admin/contacts" className="adm-btn adm-btn--quiet">All contacts</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {contact?.followUpDue ? <Flash kind="warn">A follow-up with this contact is due.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={contact?.updatedAt ?? "new"}>
              <fieldset disabled={!canWrite} className="adm-fieldset">
                <div className="adm-grid adm-grid--2">
                  <TextField name="name" label="Name" defaultValue={contact?.name} errors={errors} required maxLength={120} />
                  <TextField name="organization" label="Organization" defaultValue={contact?.organization} errors={errors} maxLength={160} />
                  <SelectField name="kind" label="This is a" defaultValue={contact?.kind ?? "person"} options={[{ value: "person", label: "Person" }, { value: "company", label: "Company" }]} errors={errors} />
                  <SelectField name="contactType" label="Type" defaultValue={contact?.contactType ?? "other"} options={options(CONTACT_TYPE_LABELS)} errors={errors} />
                  <TextField name="email" label="Email" type="email" defaultValue={contact?.email} errors={errors} maxLength={200} />
                  <TextField name="phone" label="Phone" type="tel" defaultValue={contact?.phone} errors={errors} maxLength={40} />
                  <TextField name="website" label="Website" defaultValue={contact?.website} errors={errors} maxLength={300} />
                  <SelectField name="relationship" label="Relationship" defaultValue={contact?.relationship ?? "new"} options={options(RELATIONSHIP_LABELS)} errors={errors} />
                  <TextField name="followUpDate" label="Follow up by" type="date" defaultValue={contact?.followUpDate ?? ""} errors={errors} />
                </div>
                <TextArea name="address" label="Address" defaultValue={contact?.address} errors={errors} rows={2} />
                <TextArea name="notes" label="Background" defaultValue={contact?.notes} errors={errors} rows={4} help="Who they are and how you met. Dated notes go in the Notes panel." />
              </fieldset>
              {canWrite ? <div className="adm-form__actions"><SaveButton>{contact ? "Save contact" : "Add contact"}</SaveButton></div> : null}
            </Form>
            {contact && canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete contact" tone="danger" confirm={`Delete ${contact.name}, their notes and files? Setting the relationship to Archived keeps the history instead.`} />
              </div>
            ) : null}
          </Panel>
          {contact ? <NotesPanel items={notes} canWrite={canWrite} error={errors?.note} title="Contact history" /> : null}
        </div>
        {contact ? (
          <div className="adm-grid">
            <RelatedTasks tasks={tasks} related="contact" relatedId={contact.id} suggestedTitle={`Follow up with ${contact.name}`} canWrite={canTask} />
            <Panel title="Inquiries from this email">
              {inquiries.length ? (
                <ul className="adm-files">
                  {inquiries.map((i) => (
                    <li key={i.id} className="adm-files__item">
                      <Link to={`/admin/inbox/${i.id}`}>{i.kind} inquiry</Link>
                      <span className="adm-sub">{INQUIRY_STATUS_LABELS[i.status as InquiryStatus] ?? i.status} · {formatDateTime(i.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="None." />
              )}
            </Panel>
            <AttachmentsPanel items={files} canWrite={canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
