// /account/verify?token=…: confirm an email address from the emailed link.
// Opening the link only shows a button; the press confirms. Some mail apps
// open links on their own to scan them, and that must not use the link up.

import { Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/verify";
import { recordAuthEvent } from "~/lib/log.server";
import { AccountShell, Status } from "~/components/account/AccountUI";
import { confirmEmail, linkIsValid } from "~/lib/members.server";
import { SITE } from "~/lib/site";

export async function loader({ request }: Route.LoaderArgs) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  return { token, valid: await linkIsValid(token, "verify") };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const result = await confirmEmail(request, String(form.get("token") ?? ""));
  if (!result.ok) {
    await recordAuthEvent("member", "verify", false, "invalid, expired or used link");
    return { failed: true };
  }
  await recordAuthEvent("member", "verify", true);
  return redirect("/account?welcome=1", { headers: { "Set-Cookie": result.cookie } });
}

export function meta() {
  return [{ title: `Confirm your email | ${SITE.name}` }, { name: "robots", content: "noindex" }, { name: "referrer", content: "same-origin" }];
}

export default function Verify({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  if (!loaderData.valid || actionData?.failed) {
    return (
      <AccountShell title="This link has already been used or has expired">
        <Status kind="info" title="Already confirmed?">
          If you pressed “Confirm my email” before, your account is ready: just sign in.
        </Status>
        <Status kind="error" title="Not confirmed yet?">
          Sign in with your email and password, then choose “Send the confirmation link again”. The new link arrives in a
          minute; check Spam and Promotions too.
        </Status>
        <p className="acct__links">
          <Link to="/account/sign-in">Sign in</Link>
        </p>
      </AccountShell>
    );
  }
  return (
    <AccountShell title="Confirm your email" intro={<p>One last step to finish creating your account.</p>}>
      <Form method="post">
        <input type="hidden" name="token" value={loaderData.token} />
        <button type="submit" className="btn btn--neon" disabled={busy}>
          {busy ? "Confirming…" : "Confirm my email"}
        </button>
      </Form>
    </AccountShell>
  );
}
