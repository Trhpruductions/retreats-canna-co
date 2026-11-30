// /admin/content and /admin/content/:page: the website's editable page text.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/content";
import { AdminPage, Badge, Flash, FormMessages, Panel, SaveButton, TextArea, TextField } from "~/components/admin/ui";
import { complianceWarnings } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import type { ContentField } from "~/lib/content";
import { getContentForEdit, listContentPages, saveContent } from "~/lib/admin/publishing.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const pages = await listContentPages(user);
  if (!params.page) return { pages, current: null, canWrite: can(user, "content.write"), warnings: [] as string[] };
  const current = await getContentForEdit(user, params.page);
  if (!current) throw data(null, { status: 404 });
  return { pages, current, canWrite: can(user, "content.write"), warnings: complianceWarnings(...Object.values(current.values)) };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  if (!params.page) return data({ errors: { form: "Choose a page first." } as Record<string, string> }, { status: 400 });
  const form = await request.formData();
  const submitted: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && key !== "intent") submitted[key] = value.replace(/\r\n?/g, "\n").trim();
  }
  if (form.get("intent") === "reset") {
    const current = await getContentForEdit(user, params.page);
    for (const key of Object.keys(current?.definition.fields ?? {})) submitted[key] = "";
  }
  const result = await saveContent(request, user, params.page, submitted);
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/content/${params.page}?saved=1`);
}

export default function Content({ loaderData, actionData }: Route.ComponentProps) {
  const { pages, current, canWrite, warnings } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;

  const groups = new Map<string, [string, ContentField][]>();
  if (current) {
    for (const [key, field] of Object.entries(current.definition.fields)) {
      const group = field.group ?? "Text";
      groups.set(group, [...(groups.get(group) ?? []), [key, field]]);
    }
  }

  return (
    <AdminPage
      title={current ? current.definition.title : "Website content"}
      description="Change headlines and paragraphs without touching code. Words between *asterisks* are highlighted in gold. A blank line starts a new paragraph. An emptied box goes back to the original wording."
      actions={current ? <Link to="/admin/content" className="adm-btn">All pages</Link> : null}
    >
      {!current ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Page</th>
                <th scope="col">Editable pieces</th>
                <th scope="col">Changed</th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.page}>
                  <td>
                    <Link to={`/admin/content/${p.page}`}>{p.title}</Link>
                  </td>
                  <td>{p.fieldCount}</td>
                  <td>{p.editedCount ? <Badge tone="gold">{p.editedCount} edited</Badge> : <span className="adm-sub">Original wording</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <FormMessages errors={errors} warnings={warnings} saved={params.get("saved") === "1"} />
          {!canWrite ? <Flash kind="info">Your role can read this text but not change it.</Flash> : null}
          <Form method="post">
            <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
              {[...groups.entries()].map(([group, fields]) => (
                <Panel key={group} title={group}>
                  <div className="adm-form">
                    {fields.map(([key, field]) =>
                      field.multiline ? (
                        <TextArea
                          key={key}
                          name={key}
                          label={field.label}
                          rows={Math.min(10, Math.max(3, Math.ceil(current.values[key].length / 90)))}
                          defaultValue={current.values[key]}
                          errors={errors}
                          help={[field.help, current.edited.includes(key) ? "Edited." : null].filter(Boolean).join(" ") || undefined}
                        />
                      ) : (
                        <TextField
                          key={key}
                          name={key}
                          label={field.label}
                          defaultValue={current.values[key]}
                          errors={errors}
                          help={[field.help, current.edited.includes(key) ? "Edited." : null].filter(Boolean).join(" ") || undefined}
                        />
                      ),
                    )}
                  </div>
                </Panel>
              ))}
              {canWrite ? (
                <div className="adm-form__actions">
                  <SaveButton>Save page text</SaveButton>
                  <button
                    type="submit"
                    name="intent"
                    value="reset"
                    className="adm-btn adm-btn--quiet"
                    onClick={(event) => {
                      if (!window.confirm("Put every piece of text on this page back to its original wording?")) event.preventDefault();
                    }}
                  >
                    Restore original wording
                  </button>
                </div>
              ) : null}
            </fieldset>
          </Form>
        </>
      )}
    </AdminPage>
  );
}
