// /admin/members: public member accounts. Private; owners and admins only.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/members";
import { ActionButton, AdminPage, Badge, EmptyState, Flash, formatDateTime, Panel } from "~/components/admin/ui";
import { idOrNull } from "~/lib/admin/forms";
import { deleteMemberByAdmin, listMembers, resetMemberTwoStep, setMemberDisabled } from "~/lib/admin/members-admin.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const result = await listMembers(user, q, page);
  return { ...result, q, page };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const id = idOrNull(form.get("id"));
  const intent = form.get("intent");
  if (id && (intent === "disable" || intent === "enable")) {
    if (await setMemberDisabled(request, user, id, intent === "disable")) return redirect("/admin/members?saved=1");
  }
  if (id && intent === "reset-2step") {
    if (await resetMemberTwoStep(request, user, id)) return redirect("/admin/members?saved=1");
  }
  if (id && intent === "delete") {
    if (await deleteMemberByAdmin(request, user, id)) return redirect("/admin/members?removed=1");
  }
  return data({ message: "That account could not be found. It may already have been removed." }, { status: 404 });
}

export default function AdminMembers({ loaderData, actionData }: Route.ComponentProps) {
  const { rows, totals, pages, q, page } = loaderData;
  const [params] = useSearchParams();
  const pageHref = (n: number) => `/admin/members?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`;
  return (
    <AdminPage title="Members" description="People who created an account on the website. Private: only owners and admins can see this page.">
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {params.get("removed") === "1" ? <Flash kind="ok">Account deleted.</Flash> : null}
      {actionData && "message" in actionData ? <Flash kind="error">{actionData.message}</Flash> : null}

      <div className="adm-grid adm-grid--3">
        <Panel>
          <p className="adm-count">{totals.total}</p>
          <p className="adm-sub">{totals.total === 1 ? "account" : "accounts"}</p>
        </Panel>
        <Panel>
          <p className="adm-count">{totals.verified}</p>
          <p className="adm-sub">confirmed their email</p>
        </Panel>
        <Panel>
          <p className="adm-count">{totals.launchUpdates}</p>
          <p className="adm-sub">want launch updates</p>
        </Panel>
      </div>

      <Form method="get" className="adm-search" role="search">
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="members-q">Search by name or email</label>
          <input id="members-q" name="q" type="search" className="adm-input" defaultValue={q} maxLength={100} />
        </div>
        <button type="submit" className="adm-btn">Search</button>
      </Form>

      {rows.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Status</th>
                <th scope="col">Joined</th>
                <th scope="col">Last sign-in</th>
                <th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td style={{ overflowWrap: "anywhere" }}>
                    {m.name}
                    <span className="adm-sub">{m.email}</span>
                  </td>
                  <td>
                    <span style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem" }}>
                      {m.disabled ? <Badge tone="red">Disabled</Badge> : m.verified ? <Badge tone="green">Confirmed</Badge> : <Badge tone="gold">Unconfirmed</Badge>}
                      {m.twoStep ? <Badge tone="green">Authy on</Badge> : <Badge tone="gold">Authy not set up</Badge>}
                      {m.launchUpdates ? <Badge tone="blue">Launch updates</Badge> : null}
                      {m.saved ? <Badge>{m.saved} saved</Badge> : null}
                    </span>
                  </td>
                  <td><time dateTime={m.createdAt}>{formatDateTime(m.createdAt)}</time></td>
                  <td>{m.lastLoginAt ? <time dateTime={m.lastLoginAt}>{formatDateTime(m.lastLoginAt)}</time> : <span className="adm-sub">Never</span>}</td>
                  <td>
                    <span style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                      <ActionButton intent={m.disabled ? "enable" : "disable"} label={m.disabled ? "Enable" : "Disable"} fields={{ id: m.id }} />
                      {m.twoStep ? (
                        <ActionButton
                          intent="reset-2step"
                          label="Reset Authy"
                          fields={{ id: m.id }}
                          confirm={`Reset two-step sign-in for ${m.email}? Only do this after confirming it is really them (lost phone). They will set up Authy again at their next sign-in.`}
                        />
                      ) : null}
                      <ActionButton
                        intent="delete"
                        label="Delete"
                        tone="danger"
                        fields={{ id: m.id }}
                        confirm={`Delete the account ${m.email} and everything stored with it? Do this when the person asks. It cannot be undone.`}
                      />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title={q ? "No accounts match this search." : "No one has created an account yet."} />
        </div>
      )}
      {pages > 1 ? (
        <nav className="adm-pager" aria-label="Pages">
          {page > 1 ? <Link to={pageHref(page - 1)} className="adm-btn adm-btn--quiet">Previous</Link> : null}
          <span className="adm-sub">Page {page} of {pages}</span>
          {page < pages ? <Link to={pageHref(page + 1)} className="adm-btn adm-btn--quiet">Next</Link> : null}
        </nav>
      ) : null}
    </AdminPage>
  );
}
