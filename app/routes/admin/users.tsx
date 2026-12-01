// /admin/users and /admin/users/:id: who can sign in, and with which role.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/users";
import { ActionButton, AdminPage, Badge, Checkbox, Flash, formatDateTime, FormMessages, Panel, SaveButton, SelectField, TextField } from "~/components/admin/ui";
import { bool, idOrNull, str } from "~/lib/admin/forms";
import { ROLE_LABELS, ROLE_NOTES, ROLES } from "~/lib/admin/labels";
import { assignableRoles, canManageAccount, createUser, resetTwoStep, deleteUser, getUserById, listUsers, updateUser } from "~/lib/admin/people.server";
import { actorFrom } from "~/lib/auth.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const users = await listUsers(user);
  const id = params.id ? idOrNull(params.id) : null;
  const editing = id ? await getUserById(user, id) : null;
  if (params.id && !editing) throw data(null, { status: 404 });
  return {
    users,
    editing,
    canEditTarget: editing ? canManageAccount(user, editing) : false,
    isOwner: user.role === "owner",
    me: user.id,
    roles: assignableRoles(user),
    minLength: PASSWORD_MIN_LENGTH,
  };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const id = params.id ? idOrNull(params.id) : null;
  if (form.get("intent") === "reset-two-step" && id) {
    const result = await resetTwoStep(request, user, id);
    if (!result.ok) return data({ errors: result.errors }, { status: 400 });
    return redirect(`/admin/users/${id}?saved=1`);
  }
  if (form.get("intent") === "delete" && id) {
    const result = await deleteUser(request, user, id);
    if (!result.ok) return data({ errors: result.errors }, { status: 400 });
    return redirect("/admin/users?saved=1");
  }
  if (id) {
    const result = await updateUser(request, user, id, {
      name: str(form, "name"),
      role: str(form, "role"),
      disabled: bool(form, "disabled"),
      newPassword: String(form.get("newPassword") ?? ""),
    });
    if (!result.ok) return data({ errors: result.errors }, { status: 400 });
    return redirect(`/admin/users/${id}?saved=1`);
  }
  const result = await createUser(request, user, {
    name: str(form, "name"),
    email: str(form, "email"),
    role: str(form, "role"),
    password: String(form.get("password") ?? ""),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect("/admin/users?saved=1");
}

export default function Users({ loaderData, actionData }: Route.ComponentProps) {
  const { users, editing, canEditTarget, isOwner, me, roles, minLength } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  const roleOptions = (editing && !roles.includes(editing.role) ? [...roles, editing.role] : roles).map((r) => ({ value: r, label: ROLE_LABELS[r] }));

  return (
    <AdminPage title="Users" description="Give each person their own account with the smallest role that covers their work.">
      <FormMessages errors={errors} saved={params.get("saved") === "1"} />
      <div className="adm-grid adm-grid--main">
        <div>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col">Role</th>
                  <th scope="col">Last sign-in</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <Link to={`/admin/users/${u.id}`}>{u.name}</Link>
                      {u.id === me ? <Badge tone="gold">You</Badge> : null}
                      <span className="adm-sub">{u.email}</span>
                    </td>
                    <td>
                      {ROLE_LABELS[u.role]} {u.disabled ? <Badge tone="red">Disabled</Badge> : null}{" "}
                      {u.twoStepEnabled ? <Badge tone="green">Two-step on</Badge> : <Badge tone="gold">No two-step</Badge>}
                    </td>
                    <td>{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : <span className="adm-sub">Never</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Panel title="What each role can do">
            <dl className="adm-dl">
              {ROLES.map((r) => (
                <div key={r}>
                  <dt>{ROLE_LABELS[r]}</dt>
                  <dd>{ROLE_NOTES[r]}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </div>

        {editing && !canEditTarget ? (
          <Panel title={editing.name}>
            <p className="adm-sub">{editing.email}</p>
            <Flash kind="info">
              Only an owner can change {editing.role === "owner" ? "an owner's" : "an admin's"} account.
            </Flash>
            <div className="adm-form__actions">
              <Link to="/admin/users" className="adm-btn adm-btn--quiet">Back to people</Link>
            </div>
          </Panel>
        ) : editing ? (
          <Panel title={`Edit ${editing.name}`}>
            <Form method="post" className="adm-form" key={editing.id}>
              <p className="adm-sub">{editing.email}</p>
              <TextField name="name" label="Name" defaultValue={editing.name} errors={errors} required />
              <SelectField name="role" label="Role" defaultValue={editing.role} options={roleOptions} errors={errors} />
              <Checkbox name="disabled" label="Disabled (cannot sign in)" defaultChecked={editing.disabled} errors={errors} />
              {editing.id !== me ? (
                <TextField
                  name="newPassword"
                  label="Set a new password"
                  type="password"
                  autoComplete="new-password"
                  errors={errors}
                  help={`Optional. At least ${minLength} characters. Give it to the person privately; they will be asked to choose their own at their next sign-in.`}
                />
              ) : null}
              <div className="adm-form__actions">
                <SaveButton>Save changes</SaveButton>
                <Link to="/admin/users" className="adm-btn adm-btn--quiet">Add someone instead</Link>
              </div>
            </Form>
            {isOwner && editing.id !== me && editing.twoStepEnabled ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton
                  intent="reset-two-step"
                  label="Reset two-step sign-in (lost phone)"
                  confirm={`Reset two-step sign-in for ${editing.email}? They will be signed out and must set it up again.`}
                />
              </div>
            ) : null}
            {editing.id !== me ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton
                  intent="delete"
                  label="Delete account"
                  tone="danger"
                  confirm={`Delete ${editing.email} permanently? Disabling keeps their history readable and is usually better.`}
                />
              </div>
            ) : null}
          </Panel>
        ) : (
          <Panel title="Add a person">
            <Form method="post" className="adm-form">
              <TextField name="name" label="Name" errors={errors} required />
              <TextField name="email" label="Email" type="email" autoComplete="off" errors={errors} required />
              <SelectField name="role" label="Role" defaultValue="editor" options={roleOptions} errors={errors} />
              <TextField
                name="password"
                label="Starting password"
                type="password"
                autoComplete="new-password"
                errors={errors}
                required
                help={`At least ${minLength} characters. Share it privately; they will be asked to choose their own the first time they sign in.`}
              />
              <div className="adm-form__actions">
                <SaveButton>Add person</SaveButton>
              </div>
            </Form>
          </Panel>
        )}
      </div>
    </AdminPage>
  );
}
