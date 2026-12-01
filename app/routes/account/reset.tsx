// /account/reset?token=…: choose a new password from the emailed link.

import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/reset";
import { recordAuthEvent } from "~/lib/log.server";
import { AccountShell, Field, Status } from "~/components/account/AccountUI";
import { linkIsValid, resetNeedsCode, resetPassword } from "~/lib/members.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";
import { SITE } from "~/lib/site";

export async function loader({ request }: Route.LoaderArgs) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  return { token, valid: await linkIsValid(token, "reset"), needsCode: await resetNeedsCode(token), minLength: PASSWORD_MIN_LENGTH };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const result = await resetPassword(request, String(form.get("token") ?? ""), String(form.get("password") ?? ""), String(form.get("confirm") ?? ""), String(form.get("code") ?? ""));
  if (!result.ok) {
    await recordAuthEvent("member", "reset", false, result.errors.form ? "invalid, expired or used link" : result.errors.code ? "wrong or missing Authy code" : "password rejected");
    return data({ errors: result.errors }, { status: result.status });
  }
  await recordAuthEvent("member", "reset", true);
  return redirect("/account?reset=1", { headers: { "Set-Cookie": result.cookie } });
}

export function meta() {
  return [{ title: `Choose a new password | ${SITE.name}` }, { name: "robots", content: "noindex" }, { name: "referrer", content: "no-referrer" }];
}

export default function Reset({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const errors = actionData?.errors;
  if (!loaderData.valid || errors?.form) {
    return (
      <AccountShell title="This link has expired">
        <Status kind="error">{errors?.form ?? "The reset link is out of date or was already used."}</Status>
        <p className="acct__links">
          <Link to="/account/forgot">Ask for a new link</Link>
        </p>
      </AccountShell>
    );
  }
  return (
    <AccountShell title="Choose a new password" intro={<p>You will be signed out on every other device.</p>}>
      <Form method="post" className="form">
        <input type="hidden" name="token" value={loaderData.token} />
        {loaderData.needsCode ? (
          <Field
            name="code"
            label="Code from Authy (your authenticator app)"
            inputMode="numeric"
            autoComplete="one-time-code"
            errors={errors}
            help="Lost your phone? Enter one of your recovery codes instead."
          />
        ) : null}
        <Field name="password" label="New password" type="password" autoComplete="new-password" errors={errors} help={`At least ${loaderData.minLength} characters.`} />
        <Field name="confirm" label="New password again" type="password" autoComplete="new-password" errors={errors} />
        <div className="form__foot">
          <button type="submit" className="btn btn--neon" disabled={busy}>
            {busy ? "Saving…" : "Save new password"}
          </button>
        </div>
      </Form>
    </AccountShell>
  );
}
