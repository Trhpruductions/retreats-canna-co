// /admin/account: your own name and password.

import { data, Form, useSearchParams } from "react-router";

import type { Route } from "./+types/account";
import { AdminPage, Flash, FormMessages, Panel, SaveButton, TextField } from "~/components/admin/ui";
import { ROLE_LABELS, ROLE_NOTES } from "~/lib/admin/labels";
import { changeOwnPassword, updateOwnName } from "~/lib/admin/people.server";
import { actorFrom, endAllSessions, recordActivity, signOut } from "~/lib/auth.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";
import { redirect } from "react-router";

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  return { user, roleLabel: ROLE_LABELS[user.role], roleNote: ROLE_NOTES[user.role], minLength: PASSWORD_MIN_LENGTH };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const intent = form.get("intent");
  if (intent === "name") {
    const result = await updateOwnName(request, user, String(form.get("name") ?? ""));
    if (!result.ok) return data({ errors: result.errors }, { status: 400 });
    return redirect("/admin/account?saved=1");
  }
  if (intent === "password") {
    const result = await changeOwnPassword(request, user, {
      current: String(form.get("current") ?? ""),
      next: String(form.get("next") ?? ""),
      confirm: String(form.get("confirm") ?? ""),
    });
    if (!result.ok) return data({ errors: result.errors }, { status: 400 });
    // A new password signs you out everywhere, including here.
    await endAllSessions(user.id);
    return redirect("/admin/login?changed=1", { headers: { "Set-Cookie": await signOut(request) } });
  }
  if (intent === "everywhere") {
    await endAllSessions(user.id);
    await recordActivity(request, user, "signed out everywhere", "user", String(user.id), `${user.name} signed out on every device.`);
    return redirect("/admin/login", { headers: { "Set-Cookie": await signOut(request) } });
  }
  return data({ errors: { form: "Unknown request." } as Record<string, string> }, { status: 400 });
}

export default function Account({ loaderData, actionData }: Route.ComponentProps) {
  const { user, roleLabel, roleNote, minLength } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage title="My account" description={`${user.email} · ${roleLabel}: ${roleNote}`}>
      {user.mustChangePassword ? (
        <Flash kind="warn">
          Your password was set by someone else. Choose your own password below before using the rest of the admin area.
        </Flash>
      ) : null}
      <FormMessages errors={errors} saved={params.get("saved") === "1"} />
      <div className="adm-grid adm-grid--2">
        <Panel title="Name">
          <Form method="post" className="adm-form">
            <input type="hidden" name="intent" value="name" />
            <TextField name="name" label="Display name" defaultValue={user.name} errors={errors} required />
            <div className="adm-form__actions">
              <SaveButton>Save name</SaveButton>
            </div>
          </Form>
        </Panel>
        <Panel title="Password">
          <Form method="post" className="adm-form">
            <input type="hidden" name="intent" value="password" />
            <TextField name="current" label="Current password" type="password" autoComplete="current-password" errors={errors} required />
            <TextField name="next" label="New password" type="password" autoComplete="new-password" errors={errors} required help={`At least ${minLength} characters.`} />
            <TextField name="confirm" label="New password again" type="password" autoComplete="new-password" errors={errors} required />
            <div className="adm-form__actions">
              <SaveButton>Change password</SaveButton>
            </div>
            <p className="adm-sub">Changing your password signs you out on every device.</p>
          </Form>
        </Panel>
      </div>
      <Panel title="Sessions">
        <Form method="post">
          <input type="hidden" name="intent" value="everywhere" />
          <button type="submit" className="adm-btn">Sign out on every device</button>
        </Form>
      </Panel>
    </AdminPage>
  );
}
