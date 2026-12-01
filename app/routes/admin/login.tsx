// /admin/login: sign in to the admin area.

import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/login";
import { recordAuthEvent } from "~/lib/log.server";
import { Emblem } from "~/components/Emblem";
import { Flash, TextField } from "~/components/admin/ui";
import { afterSignIn, getUser, needsSetup, signIn } from "~/lib/auth.server";
import { SITE } from "~/lib/site";

import "~/styles/admin.css";

export async function loader({ request }: Route.LoaderArgs) {
  if (await needsSetup()) throw redirect("/admin/setup");
  const next = new URL(request.url).searchParams.get("next");
  if (await getUser(request)) throw redirect(afterSignIn(next));
  const search = new URL(request.url).searchParams;
  return { next: next ?? "", expired: search.get("expired") === "1", reset: search.get("reset") === "1", changed: search.get("changed") === "1", restored: search.get("restored"), checkpoint: search.get("checkpoint") };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const next = afterSignIn(form.get("next"));
  const result = await signIn(request, email, password, next);
  if (!result.ok) {
    await recordAuthEvent("team", "login", false, result.status === 429 ? "rate limited" : "wrong email or password");
    return data({ message: result.message, email }, { status: result.status });
  }
  await recordAuthEvent("team", "login", true, result.step === "code" ? "password ok, code next" : "password ok");
  // Password right, two-step on: on to the code page (not signed in yet).
  if (result.step === "code") return redirect("/admin/login/code", { headers: { "Set-Cookie": result.cookie } });
  return redirect(next, { headers: { "Set-Cookie": result.cookie } });
}

export function meta() {
  return [{ title: `Sign in | ${SITE.name}` }, { name: "robots", content: "noindex, nofollow" }];
}

export default function Login({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  return (
    <main className="adm-auth">
      <div className="adm-auth__card">
        <Emblem className="adm-auth__emblem" width={176} alt={`${SITE.name} emblem`} priority />
        <h1 className="adm-auth__title">Team login</h1>
        <p className="adm-auth__text">For the {SITE.name} team.</p>
        {actionData?.message ? <Flash kind="error">{actionData.message}</Flash> : null}
        {!actionData && loaderData.expired ? <Flash kind="info">For your security, sign in again.</Flash> : null}
        {!actionData && loaderData.reset ? <Flash kind="ok">Password changed. Sign in with your new password.</Flash> : null}
        {!actionData && loaderData.changed ? <Flash kind="ok">Password changed. Sign in again on this device.</Flash> : null}
        {!actionData && loaderData.restored && /^\d+$/.test(loaderData.restored) ? (
          <Flash kind="ok">
            Backup #{loaderData.restored} was restored and everyone was signed out. Sign in again.
            {loaderData.checkpoint && /^\d+$/.test(loaderData.checkpoint) ? ` To undo it, restore recovery checkpoint #${loaderData.checkpoint} on the Backups page.` : ""}
          </Flash>
        ) : null}
        <Form method="post" className="adm-form">
          <input type="hidden" name="next" value={loaderData.next} />
          <TextField name="email" label="Email" type="email" autoComplete="username" defaultValue={actionData?.email} required />
          <TextField name="password" label="Password" type="password" autoComplete="current-password" required />
          <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </Form>
        <p className="adm-auth__foot">
          <Link to="/admin/forgot">Forgot your password?</Link> · <Link to="/">Back to the website</Link>
        </p>
      </div>
    </main>
  );
}
