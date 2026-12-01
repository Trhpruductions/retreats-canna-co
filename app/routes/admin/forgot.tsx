// /admin/forgot: ask for a password-reset link for a team account.

import { data, Form, Link, useNavigation } from "react-router";

import type { Route } from "./+types/forgot";
import { recordAuthEvent } from "~/lib/log.server";
import { Emblem } from "~/components/Emblem";
import { Flash, TextField } from "~/components/admin/ui";
import { requestTeamReset } from "~/lib/admin/password-reset.server";
import { SITE } from "~/lib/site";

import "~/styles/admin.css";

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const result = await requestTeamReset(request, String(form.get("email") ?? ""));
  if (!result.ok) {
    await recordAuthEvent("team", "reset_request", false, result.message);
    return data({ message: result.message }, { status: 400 });
  }
  await recordAuthEvent("team", "reset_request", true);
  return data({ sent: true as const });
}

export function meta() {
  return [{ title: `Forgot your password | ${SITE.name}` }, { name: "robots", content: "noindex, nofollow" }];
}

export default function Forgot({ actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const result = actionData as { message?: string; sent?: true } | undefined;
  return (
    <main className="adm-auth">
      <div className="adm-auth__card">
        <Emblem className="adm-auth__emblem" width={176} alt={`${SITE.name} emblem`} priority />
        <h1 className="adm-auth__title">Forgot your password</h1>
        {result?.sent ? (
          <Flash kind="ok">
            If that email belongs to a team account, a reset link is on its way. It works for 1 hour. You will also need the code from
            Authy (or a recovery code) to choose a new password.
          </Flash>
        ) : (
          <>
            <p className="adm-auth__text">We email you a link. To use it you also need the 6-digit code from Authy, or one of your recovery codes.</p>
            {result?.message ? <Flash kind="error">{result.message}</Flash> : null}
            <Form method="post" className="adm-form">
              <TextField name="email" label="Your team email" type="email" autoComplete="username" required />
              <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
                {busy ? "Sending…" : "Email me a reset link"}
              </button>
            </Form>
          </>
        )}
        <p className="adm-auth__foot">
          No phone and no recovery codes? Ask an owner to set a temporary password for you. <Link to="/admin/login">Back to sign in</Link>
        </p>
      </div>
    </main>
  );
}
