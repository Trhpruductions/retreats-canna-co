// /admin/content and /admin/content/:page: the website's editable page text.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/content";
import { AdminPage, Badge, Flash, formatDateTime, FormMessages, Panel, SaveButton, TextArea, TextField } from "~/components/admin/ui";
import { complianceWarnings } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import type { ContentField } from "~/lib/content";
import { getContentForEdit, listContentPages, saveContent } from "~/lib/admin/publishing.server";
import { discardDraft, lastChange, publishDraft } from "~/lib/admin/content-workflow.server";

import { actorFrom } from "~/lib/auth.server";

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const pages = await listContentPages(user);
  if (!params.page) return { pages, current: null, canWrite: can(user, "content.write"), warnings: [] as string[] };
  const current = await getContentForEdit(user, params.page);
  if (!current) throw data(null, { status: 404 });
  return {
    pages,
    current,
    canWrite: can(user, "content.write"),
    warnings: complianceWarnings(...Object.values(current.values)),
    lastPublished: await lastChange("page", params.page),
    publicPath: PUBLIC_PATHS[params.page] ?? null,
  };
}

/** Where each editable page appears on the website (for Preview). */
const PUBLIC_PATHS: Record<string, string> = { home: "/", about: "/about", press: "/press", partnerships: "/partnerships" };

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  if (!params.page) return data({ errors: { form: "Choose a page first." } as Record<string, string> }, { status: 400 });
  const form = await request.formData();
  if (form.get("intent") === "publish") {
    const r = await publishDraft(request, user, params.page);
    if (!r.ok) return data({ errors: { form: r.error } as Record<string, string> }, { status: 400 });
    return redirect(`/admin/content/${params.page}?published=1`);
  }
  if (form.get("intent") === "discard") {
    await discardDraft(request, user, params.page);
    return redirect(`/admin/content/${params.page}?discarded=1`);
  }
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
  const lastPublished = "lastPublished" in loaderData ? loaderData.lastPublished : null;
  const publicPath = "publicPath" in loaderData ? loaderData.publicPath : null;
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
          <FormMessages errors={errors} warnings={warnings} />
          {params.get("saved") === "1" ? <Flash kind="ok">Draft saved. Nothing has changed on the website yet: preview it, then publish.</Flash> : null}
          {params.get("published") === "1" ? <Flash kind="ok">Published. The website now shows this text.</Flash> : null}
          {params.get("discarded") === "1" ? <Flash kind="ok">Unpublished changes discarded.</Flash> : null}
          {params.get("restored") === "1" ? <Flash kind="ok">The earlier version is loaded as a draft. Preview it, then publish to put it live.</Flash> : null}
          <Panel
            title={current.draft ? `Unpublished changes (${current.draft.changed.length})` : "Published"}
            aside={<Link to={`/admin/history?type=page&key=${current.definition.page}`}>History</Link>}
          >
            {current.draft ? (
              <>
                <p className="adm-sub">
                  Draft saved {formatDateTime(current.draft.updatedAt)}
                  {current.draft.updatedBy ? ` by ${current.draft.updatedBy}` : ""}. Visitors still see the published text.
                </p>
                <div className="adm-form__actions">
                  {publicPath ? (
                    <a className="adm-btn" href={`${publicPath}?preview=draft`} target="_blank" rel="noreferrer">
                      Preview on the website
                    </a>
                  ) : null}
                  {canWrite ? (
                    <Form method="post" style={{ display: "contents" }}>
                      <button type="submit" name="intent" value="publish" className="adm-btn adm-btn--primary">Publish changes</button>
                      <button
                        type="submit"
                        name="intent"
                        value="discard"
                        className="adm-btn adm-btn--quiet"
                        onClick={(event) => {
                          if (!window.confirm("Throw away the unpublished changes and go back to the published text?")) event.preventDefault();
                        }}
                      >
                        Discard changes
                      </button>
                    </Form>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="adm-sub">
                The website shows exactly this text.
                {lastPublished ? ` Last change: ${lastPublished.action} by ${lastPublished.userName}, ${formatDateTime(lastPublished.createdAt)}.` : ""}
              </p>
            )}
          </Panel>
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
                          help={[field.help, current.draft?.changed.includes(key) ? "Changed in the draft (not live yet)." : current.edited.includes(key) ? "Edited." : null].filter(Boolean).join(" ") || undefined}
                        />
                      ) : (
                        <TextField
                          key={key}
                          name={key}
                          label={field.label}
                          defaultValue={current.values[key]}
                          errors={errors}
                          help={[field.help, current.draft?.changed.includes(key) ? "Changed in the draft (not live yet)." : current.edited.includes(key) ? "Edited." : null].filter(Boolean).join(" ") || undefined}
                        />
                      ),
                    )}
                  </div>
                </Panel>
              ))}
              {canWrite ? (
                <div className="adm-form__actions">
                  <SaveButton>Save draft</SaveButton>
                  <button
                    type="submit"
                    name="intent"
                    value="reset"
                    className="adm-btn adm-btn--quiet"
                    onClick={(event) => {
                      if (!window.confirm("Put every piece of text on this page back to its original wording (as a draft you can publish)?")) event.preventDefault();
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
