// /admin/reset?token=…: choose a new team password. Needs the emailed link
// AND the code from the authenticator app (or a recovery code).

import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/reset";
import { recordAuthEvent } from "~/lib/log.server";
import { Emblem } from "~/components/Emblem";
import { Flash, TextField } from "~/components/admin/ui";
import { resetTeamPassword, teamResetLinkValid } from "~/lib/admin/password-reset.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";
import { SITE } from "~/lib/site";

import "~/styles/admin.css";

export async function loader({ request }: Route.LoaderArgs) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  return { token, valid: await teamResetLinkValid(token), minLength: PASSWORD_MIN_LENGTH };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await resetTeamPassword(request, { token: text("token"), code: text("code"), password: text("password"), confirm: text("confirm") });
  if (!result.ok) {
    await recordAuthEvent("team", "reset", false, result.errors.form ? "invalid, expired or used link" : result.errors.code ? "wrong or missing Authy code" : "password rejected");
    return data({ errors: result.errors }, { status: result.status });
  }
  await recordAuthEvent("team", "reset", true);
  return redirect("/admin/login?reset=1");
}

export function meta() {
  return [
    { title: `Choose a new password | ${SITE.name}` },
    { name: "robots", content: "noindex, nofollow" },
    { name: "referrer", content: "no-referrer" },
  ];
}

export default function Reset({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const errors = (actionData as { errors?: Record<string, string> } | undefined)?.errors;
  const expired = !loaderData.valid || Boolean(errors?.form);
  return (
    <main className="adm-auth">
      <div className="adm-auth__card">
        <Emblem className="adm-auth__emblem" width={176} alt={`${SITE.name} emblem`} priority />
        <h1 className="adm-auth__title">{expired ? "This link has expired" : "Choose a new password"}</h1>
        {expired ? (
          <>
            <Flash kind="error">{errors?.form ?? "The reset link is out of date or was already used."}</Flash>
            <p className="adm-auth__foot">
              <Link to="/admin/forgot">Ask for a new link</Link>
            </p>
          </>
        ) : (
          <>
            <p className="adm-auth__text">You will be signed out on every device.</p>
            <Form method="post" className="adm-form">
              <input type="hidden" name="token" value={loaderData.token} />
              <TextField
                name="code"
                label="Code from Authy (your authenticator app)"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                errors={errors}
                help="Lost your phone? Enter one of your recovery codes instead."
              />
              <TextField name="password" label="New password" type="password" autoComplete="new-password" required errors={errors} help={`At least ${loaderData.minLength} characters.`} />
              <TextField name="confirm" label="New password again" type="password" autoComplete="new-password" required errors={errors} />
              <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
                {busy ? "Saving…" : "Save new password"}
              </button>
            </Form>
          </>
        )}
      </div>
    </main>
  );
}
