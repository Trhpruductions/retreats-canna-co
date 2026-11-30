// /admin/login: sign in to the admin area.

import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/login";
import { Emblem } from "~/components/Emblem";
import { Flash, TextField } from "~/components/admin/ui";
import { afterSignIn, getUser, needsSetup, signIn } from "~/lib/auth.server";
import { SITE } from "~/lib/site";

import "~/styles/admin.css";

export async function loader({ request }: Route.LoaderArgs) {
  if (await needsSetup()) throw redirect("/admin/setup");
  const next = new URL(request.url).searchParams.get("next");
  if (await getUser(request)) throw redirect(afterSignIn(next));
  return { next: next ?? "" };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const result = await signIn(request, email, password);
  if (!result.ok) return data({ message: result.message, email }, { status: result.status });
  return redirect(afterSignIn(form.get("next")), { headers: { "Set-Cookie": result.cookie } });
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
        <h1 className="adm-auth__title">Admin sign-in</h1>
        <p className="adm-auth__text">For the {SITE.name} team.</p>
        {actionData?.message ? <Flash kind="error">{actionData.message}</Flash> : null}
        <Form method="post" className="adm-form">
          <input type="hidden" name="next" value={loaderData.next} />
          <TextField name="email" label="Email" type="email" autoComplete="username" defaultValue={actionData?.email} required />
          <TextField name="password" label="Password" type="password" autoComplete="current-password" required />
          <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </Form>
        <p className="adm-auth__foot">
          Forgot your password? Ask an owner to set a new one for you. <Link to="/">Back to the website</Link>
        </p>
      </div>
    </main>
  );
}
