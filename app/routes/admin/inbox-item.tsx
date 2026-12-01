// /admin/inbox/:id: one inquiry, its answers, status and internal notes.

import { data, Form, Link, redirect, useSearchParams } from "react-router";
import { Mail } from "lucide-react";

import type { Route } from "./+types/inbox-item";
import { ActionButton, AdminPage, Badge, formatDateTime, FormMessages, Panel, SaveButton, SelectField, TextArea } from "~/components/admin/ui";
import { idOrNull, str } from "~/lib/admin/forms";
import { can, INQUIRY_STATUS_LABELS, INQUIRY_STATUSES } from "~/lib/admin/labels";
import { deleteInquiry, getInquiry, inquiryAnswers, markInquiryRead, updateInquiry } from "~/lib/admin/inbox.server";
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
    inquiry.status = "read";
  }
  return { inquiry, answers: inquiryAnswers(inquiry), canWrite: can(user, "inquiries.write") };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const id = idOrNull(params.id);
  if (!id) throw data(null, { status: 404 });
  const form = await request.formData();
  if (form.get("intent") === "delete") {
    await deleteInquiry(request, user, id);
    return redirect("/admin/inbox?deleted=1");
  }
  const result = await updateInquiry(request, user, id, { status: str(form, "status"), notes: str(form, "notes") });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/inbox/${id}?saved=1`);
}

export default function InboxItem({ loaderData, actionData }: Route.ComponentProps) {
  const { inquiry, answers, canWrite } = loaderData;
  const [params] = useSearchParams();
  const subject = encodeURIComponent(`Re: your ${INQUIRY_FORMS[inquiry.kind].title.toLowerCase()} to ${SITE.name}`);

  return (
    <AdminPage
      title={inquiry.company || inquiry.name}
      description={
        <>
          <Badge tone="gold">{INQUIRY_FORMS[inquiry.kind].title}</Badge> received {formatDateTime(inquiry.createdAt)}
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
      <FormMessages errors={actionData?.errors} saved={params.get("saved") === "1"} />
      <div className="adm-grid adm-grid--main">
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
        <div>
          <Panel title="Follow-up">
            <Form method="post" className="adm-form">
              <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} className="adm-form">
                <SelectField
                  name="status"
                  label="Status"
                  defaultValue={inquiry.status}
                  options={INQUIRY_STATUSES.map((s) => ({ value: s, label: INQUIRY_STATUS_LABELS[s] }))}
                  errors={actionData?.errors}
                />
                <TextArea name="notes" label="Internal notes" rows={6} defaultValue={inquiry.notes} errors={actionData?.errors} help="Only visible in the admin area." />
                {canWrite ? (
                  <div className="adm-form__actions">
                    <SaveButton>Save</SaveButton>
                  </div>
                ) : null}
              </fieldset>
            </Form>
          </Panel>
          {canWrite ? (
            <Panel title="Delete">
              <p className="adm-sub" style={{ marginBottom: "0.75rem" }}>
                Permanently removes this inquiry and the contact details in it, for example when someone asks for their data to be deleted.
              </p>
              <ActionButton intent="delete" label="Delete permanently" tone="danger" confirm="Delete this inquiry and its contact details permanently? This cannot be undone." />
            </Panel>
          ) : null}
        </div>
      </div>
    </AdminPage>
  );
}
