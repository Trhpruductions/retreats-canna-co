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
  return [{ title: `Confirm your email | ${SITE.name}` }, { name: "robots", content: "noindex" }, { name: "referrer", content: "no-referrer" }];
}

export default function Verify({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  if (!loaderData.valid || actionData?.failed) {
    return (
      <AccountShell title="This link has expired">
        <Status kind="error">
          The confirmation link is out of date or was already used. Sign in and choose “send the link again” for a new one.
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
