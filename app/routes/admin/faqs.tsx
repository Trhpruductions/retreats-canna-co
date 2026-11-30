// /admin/faqs: the questions and answers on the FAQ page. ?edit=<id> opens one.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/faqs";
import { ActionButton, AdminPage, Badge, Checkbox, FormMessages, Panel, SaveButton, TextArea, TextField } from "~/components/admin/ui";
import { bool, complianceWarnings, idOrNull, int, str } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { deleteFaq, listFaqsAdmin, saveFaq } from "~/lib/admin/publishing.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const faqs = await listFaqsAdmin(user);
  const editId = idOrNull(new URL(request.url).searchParams.get("edit"));
  const editing = faqs.find((f) => f.id === editId) ?? null;
  return {
    faqs,
    editing,
    canWrite: can(user, "content.write"),
    warnings: editing ? complianceWarnings(editing.question, editing.answer) : [],
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const id = idOrNull(form.get("id"));
  if (form.get("intent") === "delete" && id) {
    await deleteFaq(request, user, id);
    return redirect("/admin/faqs?saved=1");
  }
  const result = await saveFaq(request, user, id, {
    question: str(form, "question"),
    answer: str(form, "answer"),
    sortOrder: int(form, "sortOrder"),
    published: bool(form, "published"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/faqs?edit=${result.id}&saved=1`);
}

export default function Faqs({ loaderData, actionData }: Route.ComponentProps) {
  const { faqs, editing, canWrite, warnings } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;

  return (
    <AdminPage title="FAQs" description="Questions shown on the FAQ page, in order.">
      <FormMessages errors={errors} warnings={warnings} saved={params.get("saved") === "1"} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Question</th>
                <th scope="col">Order</th>
                <th scope="col">Status</th>
                {canWrite ? <th scope="col"><span className="visually-hidden">Actions</span></th> : null}
              </tr>
            </thead>
            <tbody>
              {faqs.map((f) => (
                <tr key={f.id}>
                  <td>{f.question}</td>
                  <td>{f.sortOrder}</td>
                  <td>{f.published ? <Badge tone="green">Shown</Badge> : <Badge>Hidden</Badge>}</td>
                  {canWrite ? (
                    <td>
                      <div className="adm-row-actions">
                        <Link to={`?edit=${f.id}`} className="adm-btn adm-btn--sm">Edit</Link>
                        <ActionButton intent="delete" label="Delete" tone="danger" fields={{ id: f.id }} confirm="Delete this question?" />
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {canWrite ? (
          <Panel title={editing ? "Edit question" : "New question"}>
            <Form method="post" className="adm-form" key={editing?.id ?? "new"}>
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
              <TextField name="question" label="Question" defaultValue={editing?.question} errors={errors} required maxLength={200} />
              <TextArea name="answer" label="Answer" rows={6} defaultValue={editing?.answer} errors={errors} required maxLength={2000} />
              <TextField name="sortOrder" label="Order" type="number" defaultValue={editing?.sortOrder ?? (faqs.length + 1) * 10} errors={errors} />
              <Checkbox name="published" label="Shown on the website" defaultChecked={editing?.published ?? true} />
              <div className="adm-form__actions">
                <SaveButton>{editing ? "Save changes" : "Add question"}</SaveButton>
                {editing ? <Link to="/admin/faqs" className="adm-btn adm-btn--quiet">New instead</Link> : null}
              </div>
            </Form>
          </Panel>
        ) : null}
      </div>
    </AdminPage>
  );
}
