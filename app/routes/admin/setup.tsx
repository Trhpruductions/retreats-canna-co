// /admin/setup: creates the first owner account on a brand-new site.
// Closed for good once any account exists.

import { data, Form, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/setup";
import { Emblem } from "~/components/Emblem";
import { Flash, TextField } from "~/components/admin/ui";
import { createFirstOwner, needsSetup } from "~/lib/auth.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";
import { SITE } from "~/lib/site";

import "~/styles/admin.css";

export async function loader() {
  if (!(await needsSetup())) throw redirect("/admin/login");
  return { minLength: PASSWORD_MIN_LENGTH };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const input = {
    name: String(form.get("name") ?? ""),
    email: String(form.get("email") ?? ""),
    password: String(form.get("password") ?? ""),
    setupCode: String(form.get("setupCode") ?? ""),
  };
  if (input.password !== String(form.get("confirm") ?? "")) {
    return data({ errors: { confirm: "The two passwords do not match." } as Record<string, string>, values: input }, { status: 400 });
  }
  const result = await createFirstOwner(request, input);
  if (!result.ok) return data({ errors: result.errors, values: input }, { status: result.status });
  return redirect("/admin", { headers: { "Set-Cookie": result.cookie } });
}

export function meta() {
  return [{ title: `Set up the admin area | ${SITE.name}` }, { name: "robots", content: "noindex, nofollow" }];
}

export default function Setup({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const errors = actionData?.errors;
  return (
    <main className="adm-auth">
      <div className="adm-auth__card">
        <Emblem className="adm-auth__emblem" width={176} alt={`${SITE.name} emblem`} priority />
        <h1 className="adm-auth__title">Create the owner account</h1>
        <p className="adm-auth__text">
          This page works once, on a new site. You need the setup code that was set when the site was deployed.
        </p>
        {errors?.form ? <Flash kind="error">{errors.form}</Flash> : null}
        <Form method="post" className="adm-form">
          <TextField name="setupCode" label="Setup code" type="password" autoComplete="off" errors={errors} required />
          <TextField name="name" label="Your name" autoComplete="name" defaultValue={actionData?.values.name} errors={errors} required />
          <TextField name="email" label="Email" type="email" autoComplete="username" defaultValue={actionData?.values.email} errors={errors} required />
          <TextField
            name="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            help={`At least ${loaderData.minLength} characters. A short sentence works well.`}
            errors={errors}
            required
          />
          <TextField name="confirm" label="Password again" type="password" autoComplete="new-password" errors={errors} required />
          <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
            {busy ? "Creating…" : "Create the owner account"}
          </button>
        </Form>
      </div>
    </main>
  );
}
