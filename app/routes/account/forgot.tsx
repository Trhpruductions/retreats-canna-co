// /account/forgot: ask for a password reset link.

import { data, Form, Link, useNavigation } from "react-router";

import type { Route } from "./+types/forgot";
import { recordAuthEvent } from "~/lib/log.server";
import { AccountShell, Field, Status } from "~/components/account/AccountUI";
import { requestPasswordReset } from "~/lib/members.server";
import { SITE } from "~/lib/site";

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const result = await requestPasswordReset(request, String(form.get("email") ?? ""));
  if (!result.ok) {
    await recordAuthEvent("member", "reset_request", false, result.message);
    return data({ sent: false, message: result.message }, { status: 400 });
  }
  await recordAuthEvent("member", "reset_request", true);
  return data({ sent: true, message: "" });
}

export function meta() {
  return [{ title: `Reset your password | ${SITE.name}` }, { name: "robots", content: "noindex" }];
}

export default function Forgot({ actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  if (actionData?.sent) {
    return (
      <AccountShell title="Check your email">
        <Status kind="ok" title="If that email has an account, a link is on its way">
          The link works for 1 hour and only once. If nothing arrives in a few minutes, check spam.
        </Status>
        <p className="acct__links">
          <Link to="/account/sign-in">Back to sign in</Link>
        </p>
      </AccountShell>
    );
  }
  return (
    <AccountShell title="Forgot your password?" intro={<p>Enter your email and we will send you a link to choose a new one.</p>}>
      {actionData?.message ? <Status kind="error">{actionData.message}</Status> : null}
      <Form method="post" className="form">
        <Field name="email" label="Email" type="email" autoComplete="email" />
        <div className="form__foot">
          <button type="submit" className="btn btn--neon" disabled={busy}>
            {busy ? "Sending…" : "Send the reset link"}
          </button>
        </div>
      </Form>
      <p className="acct__links">
        <Link to="/account/sign-in">Back to sign in</Link>
      </p>
    </AccountShell>
  );
}
