// /admin/launch-list: people who asked to hear about the launch. Private.
// Search by email, remove an address on request, download a spreadsheet.

import { data, Form, redirect, useSearchParams } from "react-router";
import { Download } from "lucide-react";

import type { Route } from "./+types/launch";
import { ActionButton, AdminPage, Badge, EmptyState, Flash, formatDateTime, Panel } from "~/components/admin/ui";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { actorFrom, assertCan } from "~/lib/auth.server";
import { LAUNCH_INTERESTS } from "~/lib/launch";
import { deleteLaunchSignup, listLaunchSignups } from "~/lib/launch.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "inquiries.read");
  const url = new URL(request.url);

  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const { signups, total, pending } = await listLaunchSignups(user, q);
  return { signups, total, pending, q, canWrite: can(user, "inquiries.write"), canExport: can(user, "export") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const id = idOrNull(form.get("id"));
  if (form.get("intent") === "delete" && id) {
    const removed = await deleteLaunchSignup(request, user, id);
    if (removed) return redirect("/admin/launch-list?removed=1");
  }
  return data({ message: "That address could not be found. It may already have been removed." }, { status: 404 });
}

/** A plain link to the export route, which answers with a real file (works without scripts). */
function DownloadButton() {
  return (
    <a href="/admin/export?type=launch" className="adm-btn">
      <Download aria-hidden="true" /> Download spreadsheet
    </a>
  );
}

const topicLabel = (value: string) => LAUNCH_INTERESTS.find((i) => i.value === value)?.label ?? value;

export default function AdminLaunch({ loaderData, actionData }: Route.ComponentProps) {
  const { signups, total, pending, q, canWrite, canExport } = loaderData;
  const [params] = useSearchParams();

  return (
    <AdminPage
      title="Launch list"
      description="People who asked to hear when the company launches. Email each address only about the topics that person chose."
      actions={
        canExport && total ? (
          <DownloadButton />
        ) : null
      }
    >
      {params.get("removed") === "1" ? <Flash kind="ok">Address removed.</Flash> : null}
      {actionData && "message" in actionData ? <Flash kind="error">{actionData.message}</Flash> : null}

      <Panel>
        <p className="adm-count">{total}</p>
        <p className="adm-sub">
          {total === 1 ? "confirmed address on the list" : "confirmed addresses on the list"}. An address joins only after its
          owner clicks the link in our confirmation email
          {pending ? ` (${pending} waiting for that click; removed after 7 days if never confirmed)` : ""}. These are private:
          only people with access to inquiries can see them.
        </p>
      </Panel>

      <Form method="get" className="adm-search" role="search">
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="launch-q">Search by email</label>
          <input id="launch-q" name="q" type="search" className="adm-input" defaultValue={q} placeholder="Part of an email address" maxLength={100} />
        </div>
        <button type="submit" className="adm-btn">Search</button>
      </Form>

      {signups.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Topics</th>
                <th scope="col">Signed up</th>
                {canWrite ? <th scope="col"><span className="visually-hidden">Actions</span></th> : null}
              </tr>
            </thead>
            <tbody>
              {signups.map((s) => (
                <tr key={s.id}>
                  <td style={{ overflowWrap: "anywhere" }}>{s.email}</td>
                  <td>
                    {s.interests.length ? (
                      <span style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem" }}>
                        {s.interests.map((t) => (
                          <Badge key={t} tone="gold">{topicLabel(t)}</Badge>
                        ))}
                      </span>
                    ) : (
                      <span className="adm-sub">None chosen</span>
                    )}
                  </td>
                  <td>
                    <time dateTime={s.createdAt}>{formatDateTime(s.createdAt)}</time>
                  </td>
                  {canWrite ? (
                    <td>
                      <ActionButton
                        intent="delete"
                        label="Remove"
                        tone="danger"
                        fields={{ id: s.id }}
                        confirm={`Remove ${s.email} from the launch list permanently? Do this when the person asks to be taken off. It cannot be undone.`}
                      />
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title={q ? "No addresses match this search." : "No one has joined the launch list yet."} />
        </div>
      )}
      {signups.length >= 500 ? <p className="adm-sub">Showing the 500 most recent. Search to find others, or download the spreadsheet for everyone.</p> : null}
    </AdminPage>
  );
}
