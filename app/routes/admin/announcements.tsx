// /admin/announcements: short notices. The newest switched-on one shows on
// the website (inside its dates, if any). ?edit=<id> opens one for editing.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/announcements";
import { ActionButton, AdminPage, Badge, Checkbox, EmptyState, formatDateTime, FormMessages, Panel, SaveButton, TextArea, TextField, toDateTimeLocal } from "~/components/admin/ui";
import { bool, complianceWarnings, idOrNull, str } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { deleteAnnouncement, listAnnouncementsAdmin, saveAnnouncement } from "~/lib/admin/publishing.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const items = await listAnnouncementsAdmin(user);
  const editId = idOrNull(new URL(request.url).searchParams.get("edit"));
  const editing = items.find((a) => a.id === editId) ?? null;
  return {
    items,
    editing,
    canWrite: can(user, "content.write"),
    warnings: editing ? complianceWarnings(editing.title, editing.message) : [],
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const id = idOrNull(form.get("id"));
  if (form.get("intent") === "delete" && id) {
    await deleteAnnouncement(request, user, id);
    return redirect("/admin/announcements?saved=1");
  }
  // datetime-local inputs carry no time zone; they are entered and shown in UTC.
  const asUtc = (value: string) => (value ? `${value}:00Z` : "");
  const result = await saveAnnouncement(request, user, id, {
    title: str(form, "title"),
    message: str(form, "message"),
    linkUrl: str(form, "linkUrl"),
    linkLabel: str(form, "linkLabel"),
    active: bool(form, "active"),
    startsAt: asUtc(str(form, "startsAt")),
    endsAt: asUtc(str(form, "endsAt")),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/announcements?edit=${result.id}&saved=1`);
}

export default function Announcements({ loaderData, actionData }: Route.ComponentProps) {
  const { items, editing, canWrite, warnings } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;

  return (
    <AdminPage
      title="Announcements"
      description="A one-line notice shown in a bar on the website. Only the newest announcement that is switched on (and inside its dates) is shown."
    >
      <FormMessages errors={errors} warnings={warnings} saved={params.get("saved") === "1"} />
      <div className="adm-grid adm-grid--main">
        <div>
          {items.length ? (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th scope="col">Announcement</th>
                    <th scope="col">Status</th>
                    {canWrite ? <th scope="col"><span className="visually-hidden">Actions</span></th> : null}
                  </tr>
                </thead>
                <tbody>
                  {items.map((a) => (
                    <tr key={a.id}>
                      <td>
                        {a.title}
                        <span className="adm-sub">{a.message}</span>
                        {a.startsAt || a.endsAt ? (
                          <span className="adm-sub">
                            {a.startsAt ? `From ${formatDateTime(a.startsAt)}` : ""} {a.endsAt ? `until ${formatDateTime(a.endsAt)}` : ""}
                          </span>
                        ) : null}
                      </td>
                      <td>{a.active ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>}</td>
                      {canWrite ? (
                        <td>
                          <div className="adm-row-actions">
                            <Link to={`?edit=${a.id}`} className="adm-btn adm-btn--sm">Edit</Link>
                            <ActionButton intent="delete" label="Delete" tone="danger" fields={{ id: a.id }} confirm={`Delete the announcement “${a.title}”?`} />
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="adm-panel">
              <EmptyState title="No announcements." />
            </div>
          )}
        </div>

        {canWrite ? (
          <Panel title={editing ? "Edit announcement" : "New announcement"}>
            <Form method="post" className="adm-form" key={editing?.id ?? "new"}>
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
              <TextField name="title" label="Title" defaultValue={editing?.title} errors={errors} required maxLength={80} />
              <TextArea name="message" label="Message" rows={2} defaultValue={editing?.message} errors={errors} maxLength={240} />
              <TextField name="linkUrl" label="Link" defaultValue={editing?.linkUrl} errors={errors} help="A page on this site (/news/…) or a full address. Optional." />
              <TextField name="linkLabel" label="Link text" defaultValue={editing?.linkLabel} errors={errors} maxLength={40} />
              <TextField name="startsAt" label="Show from (UTC)" type="datetime-local" defaultValue={toDateTimeLocal(editing?.startsAt)} errors={errors} help="Optional." />
              <TextField name="endsAt" label="Show until (UTC)" type="datetime-local" defaultValue={toDateTimeLocal(editing?.endsAt)} errors={errors} help="Optional." />
              <Checkbox name="active" label="Switched on" defaultChecked={editing?.active ?? true} />
              <div className="adm-form__actions">
                <SaveButton>{editing ? "Save changes" : "Add announcement"}</SaveButton>
                {editing ? <Link to="/admin/announcements" className="adm-btn adm-btn--quiet">New instead</Link> : null}
              </div>
            </Form>
          </Panel>
        ) : null}
      </div>
    </AdminPage>
  );
}
