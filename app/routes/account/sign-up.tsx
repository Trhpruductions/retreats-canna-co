// /account/sign-up: create a member account.

import { data, Form, Link, redirect, useNavigation, useRouteLoaderData } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/sign-up";
import { AccountShell, CheckField, Field, FormGuards, Status } from "~/components/account/AccountUI";
import { getMember, signUp } from "~/lib/members.server";
import { recordAuthEvent } from "~/lib/log.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";
import { SITE } from "~/lib/site";

export async function loader({ request }: Route.LoaderArgs) {
  if (await getMember(request)) throw redirect("/account");
  return { minLength: PASSWORD_MIN_LENGTH };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const text = (key: string) => String(form.get(key) ?? "");
  const result = await signUp(request, {
    name: text("name"),
    email: text("email"),
    password: text("password"),
    confirm: text("confirm"),
    ageConfirmed: form.get("ageConfirmed") === "on",
    termsAccepted: form.get("termsAccepted") === "on",
    launchUpdates: form.get("launchUpdates") === "on",
    formToken: form.get("formToken"),
    trap: text("fax_number"),
  });
  if (!result.ok) {
    await recordAuthEvent("member", "register", false, Object.keys(result.errors).join(", "));
    return data({ errors: result.errors, values: { name: text("name"), email: text("email") } }, { status: result.status });
  }
  await recordAuthEvent("member", "register", true, result.emailSent ? "confirmation email sent" : "confirmation email FAILED");
  return data({ done: true as const, email: result.email, emailSent: result.emailSent });
}

export function meta() {
  return [{ title: `Create an account | ${SITE.name}` }, { name: "robots", content: "noindex" }];
}

export default function SignUp({ loaderData, actionData }: Route.ComponentProps) {
  const site = useRouteLoaderData("routes/site") as { formToken?: string } | undefined;
  const busy = useNavigation().state === "submitting";

  if (actionData && "done" in actionData) {
    return (
      <AccountShell title="Check your email">
        {actionData.emailSent ? (
          <>
          <Status kind="ok" title="Almost there">
            We sent a confirmation link to <strong>{actionData.email}</strong>. Open it within 24 hours to finish creating
            your account.
          </Status>
          <Status kind="info" title="Not in your inbox?">
            Look in <strong>Spam</strong> and <strong>Promotions</strong> for “Confirm your email for {SITE.name}” from{" "}
            <strong>{SITE.email.noReply}</strong>. If it is there, mark it “Not spam” so the next one arrives normally. Still
            nothing after a few minutes? <Link to="/account/sign-in">Sign in</Link> and choose “Send the confirmation link
            again”; there is no need to sign up again.
          </Status>
          </>
        ) : (
          <Status kind="error" title="We could not send the email right now">
            Your details were saved, but the confirmation email did not go out. Try{" "}
            <Link to="/account/sign-in">signing in</Link> later and choose “send the link again”.
          </Status>
        )}
        <p className="acct__links">
          <Link to="/">Back to the website</Link>
          <Link to="/account/sign-in">Sign in</Link>
        </p>
      </AccountShell>
    );
  }

  const errors = actionData && "errors" in actionData ? actionData.errors : undefined;
  const values = actionData && "values" in actionData ? actionData.values : undefined;
  return (
    <AccountShell
      title="Create your account"
      intro={
        <p>
          Hear about launches first and keep a list of the products you are interested in. Nothing is for sale here, and
          an account is free.
        </p>
      }
    >
      {errors?.form ? <Status kind="error" title="Not sent yet">{errors.form}</Status> : null}
      <Form method="post" className="form" noValidate={false}>
        <FormGuards formToken={site?.formToken ?? ""} />
        <Field name="name" label="Your name" autoComplete="name" defaultValue={values?.name} errors={errors} maxLength={80} />
        <Field name="email" label="Email" type="email" autoComplete="email" defaultValue={values?.email} errors={errors} />
        <Field
          name="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          errors={errors}
          help="Any length you like. A short phrase is easy to remember and hard to guess."
        />
        <Field name="confirm" label="Password again" type="password" autoComplete="new-password" errors={errors} />
        <CheckField name="ageConfirmed" required errors={errors}>
          I am {SITE.minimumAge} or older.
        </CheckField>
        <CheckField name="termsAccepted" required errors={errors}>
          I agree to the <Link to="/legal/terms">Terms</Link> and the <Link to="/legal/privacy">Privacy Policy</Link>.
        </CheckField>
        <CheckField name="launchUpdates">Email me launch news and updates. (Optional; turn it off any time.)</CheckField>
        <div className="form__foot">
          <button type="submit" className="btn btn--neon" disabled={busy}>
            {busy ? "Creating…" : "Create account"}
            <ArrowUpRight aria-hidden="true" />
          </button>
        </div>
      </Form>
      <p className="acct__links">
        <span>
          Already have an account? <Link to="/account/sign-in">Sign in</Link>
        </span>
      </p>
    </AccountShell>
  );
}
