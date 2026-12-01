// /admin/inbox/:id: one inquiry: what was sent, its status and owner, the
// dated note history, follow-up tasks, files, and "save as a contact".

import { data, Form, Link, redirect, useSearchParams } from "react-router";
import { Mail, UserPlus } from "lucide-react";

import type { Route } from "./+types/inbox-item";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { RelatedTasks } from "~/components/admin/RelatedTasks";
import { ActionButton, AdminPage, Badge, formatDateTime, FormMessages, Panel, SaveButton, SelectField, TextArea } from "~/components/admin/ui";
import { contactFromInquiry } from "~/lib/admin/directory.server";
import { idOrNull, str } from "~/lib/admin/forms";
import { can, INQUIRY_STATUS_LABELS, INQUIRY_STATUSES } from "~/lib/admin/labels";
import { deleteInquiry, getInquiry, inquiryAnswers, markInquiryRead, markInquiryUnread, updateInquiry } from "~/lib/admin/inbox.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { activeTeam, listAttachments, listNotes } from "~/lib/admin/records.server";
import { tasksFor } from "~/lib/admin/tasks.server";
import { actorFrom } from "~/lib/auth.server";
import { INQUIRY_FORMS } from "~/lib/inquiries";
import { SITE } from "~/lib/site";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const id = idOrNull(params.id);
  const inquiry = id ? await getInquiry(user, id) : null;
  if (!inquiry || !id) throw data(null, { status: 404 });
  if (inquiry.status === "new") {
    await markInquiryRead(request, user, id);
    inquiry.status = "reviewed";
  }
  const [notes, files, tasks, team] = await Promise.all([listNotes(user, "inquiry", id), listAttachments(user, "inquiry", id), tasksFor(user, "inquiry", id), activeTeam()]);
  return {
    inquiry,
    answers: inquiryAnswers(inquiry),
    notes,
    files,
    tasks,
    team,
    canWrite: can(user, "inquiries.write"),
    canTask: can(user, "tasks.write"),
    canContact: can(user, "contacts.write"),
  };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const id = idOrNull(params.id);
  if (!id) throw data(null, { status: 404 });
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const shared = await handleRecordIntent(request, user, "inquiry", id, form);
  if (shared.handled) {
    if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
    return redirect(`/admin/inbox/${id}?saved=1`);
  }
  const intent = form.get("intent");
  if (intent === "delete") {
    await deleteInquiry(request, user, id);
    return redirect("/admin/inbox?deleted=1");
  }
  if (intent === "unread") {
    await markInquiryUnread(request, user, id);
    return redirect("/admin/inbox");
  }
  if (intent === "contact") {
    const contactId = await contactFromInquiry(request, user, id);
    return contactId ? redirect(`/admin/contacts/${contactId}?saved=1`) : data({ errors: { form: "The contact could not be created." } as Record<string, string> }, { status: 400 });
  }
  const result = await updateInquiry(request, user, id, { status: str(form, "status"), notes: str(form, "notes"), assignedTo: str(form, "assignedTo") });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/inbox/${id}?saved=1`);
}

export default function InboxItem({ loaderData, actionData }: Route.ComponentProps) {
  const { inquiry, answers, notes, files, tasks, team, canWrite, canTask, canContact } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  const subject = encodeURIComponent(`Re: your ${INQUIRY_FORMS[inquiry.kind].title.toLowerCase()} to ${SITE.name}`);

  return (
    <AdminPage
      title={inquiry.company || inquiry.name}
      description={
        <>
          <Badge tone="gold">{INQUIRY_FORMS[inquiry.kind].title}</Badge> received {formatDateTime(inquiry.createdAt)}
          {inquiry.assigneeName ? ` · assigned to ${inquiry.assigneeName}` : ""}
        </>
      }
      actions={
        <>
          <a href={`mailto:${inquiry.email}?subject=${subject}`} className="adm-btn adm-btn--primary">
            <Mail aria-hidden="true" /> Reply by email
          </a>
          <Link to="/admin/inbox" className="adm-btn">Back to inbox</Link>
        </>
      }
    >
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} saved={params.get("saved") === "1"} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="What they sent">
            <dl className="adm-dl">
              {answers.map((answer) => (
                <div key={answer.label}>
                  <dt>{answer.label}</dt>
                  <dd>
                    {answer.type === "email" ? (
                      <a href={`mailto:${answer.value}`}>{answer.value}</a>
                    ) : answer.type === "url" ? (
                      // Shown as text, not a link: an address typed into a public form is not trusted.
                      <span>{answer.value}</span>
                    ) : (
                      answer.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
          <NotesPanel items={notes} canWrite={canWrite} error={errors?.note} title="Notes and follow-up history" />
        </div>
        <div className="adm-grid">
          <Panel title="Status">
            <Form method="post" className="adm-form">
              <fieldset disabled={!canWrite} className="adm-fieldset">
                <SelectField name="status" label="Status" defaultValue={inquiry.status} options={INQUIRY_STATUSES.map((s) => ({ value: s, label: INQUIRY_STATUS_LABELS[s] }))} errors={errors} />
                <SelectField name="assignedTo" label="Assigned to" defaultValue={inquiry.assignedTo} options={team.map((t) => ({ value: t.id, label: t.name }))} emptyLabel="Nobody" errors={errors} />
                <TextArea name="notes" label="Summary" rows={3} defaultValue={inquiry.notes} errors={errors} help="A one-line overview. Dated notes go in the history." />
              </fieldset>
              {canWrite ? (
                <div className="adm-form__actions">
                  <SaveButton>Save</SaveButton>
                </div>
              ) : null}
            </Form>
            {canWrite ? (
              <div className="adm-form__actions" style={{ marginTop: "1rem" }}>
                <ActionButton intent="unread" label="Mark unread" />
                {canContact ? (
                  <Form method="post">
                    <input type="hidden" name="intent" value="contact" />
                    <button type="submit" className="adm-btn"><UserPlus aria-hidden="true" /> Save as contact</button>
                  </Form>
                ) : null}
              </div>
            ) : null}
          </Panel>
          <RelatedTasks tasks={tasks} related="inquiry" relatedId={inquiry.id} suggestedTitle={`Reply to ${inquiry.company || inquiry.name}`} canWrite={canTask} />
          <AttachmentsPanel items={files} canWrite={canWrite} error={errors?.attach} />
          {canWrite ? (
            <Panel title="Delete">
              <p className="adm-sub" style={{ marginBottom: "0.75rem" }}>
                Permanently removes this inquiry, its notes and files, for example when someone asks for their data to be deleted. To keep it but move it out of the way, set the status to Archived.
              </p>
              <ActionButton intent="delete" label="Delete permanently" tone="danger" confirm="Delete this inquiry, its notes and files permanently? This cannot be undone." />
            </Panel>
          ) : null}
        </div>
      </div>
    </AdminPage>
  );
}
