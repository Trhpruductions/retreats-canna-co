// /account/complete: the last step for someone new who signed in with
// Discord or Google. They still confirm 21+ and accept the Terms before an
// account exists.

import { data, Form, Link, redirect, useNavigation } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/complete";
import { AccountShell, CheckField, Field, Status } from "~/components/account/AccountUI";
import { createMemberFromProvider, signInMemberById } from "~/lib/members.server";
import { clearPendingSignup, linkIdentity, PROVIDER_LABELS, readPendingSignup } from "~/lib/oauth.server";
import { SITE } from "~/lib/site";

export async function loader({ request }: Route.LoaderArgs) {
  const pending = await readPendingSignup(request);
  if (!pending) throw redirect("/account/sign-in?oauth=expired");
  return { provider: PROVIDER_LABELS[pending.provider], email: pending.email, name: pending.name };
}

export async function action({ request }: Route.ActionArgs) {
  const pending = await readPendingSignup(request);
  if (!pending) throw redirect("/account/sign-in?oauth=expired");
  const form = await request.formData();
  const created = await createMemberFromProvider({
    email: pending.email,
    name: String(form.get("name") ?? ""),
    ageConfirmed: form.get("ageConfirmed") === "on",
    termsAccepted: form.get("termsAccepted") === "on",
    launchUpdates: form.get("launchUpdates") === "on",
  });
  if (!created.ok) return data({ errors: created.errors }, { status: 400 });
  await linkIdentity(pending, "member", created.id);
  const cookie = await signInMemberById(request, created.id);
  const headers = new Headers();
  headers.append("Set-Cookie", clearPendingSignup(request));
  if (cookie) headers.append("Set-Cookie", cookie);
  return redirect("/account?welcome=1", { headers });
}

export function meta() {
  return [{ title: `Finish creating your account | ${SITE.name}` }, { name: "robots", content: "noindex" }];
}

export default function Complete({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const errors = actionData?.errors;
  return (
    <AccountShell title="One last step" intro={<p>You signed in with {loaderData.provider} as <strong>{loaderData.email}</strong>. Confirm a few things to finish your account.</p>}>
      {errors?.form ? <Status kind="error">{errors.form}</Status> : null}
      <Form method="post" className="form">
        <Field name="name" label="Your name" autoComplete="name" defaultValue={loaderData.name} errors={errors} maxLength={80} />
        <CheckField name="ageConfirmed" required errors={errors}>I am {SITE.minimumAge} or older.</CheckField>
        <CheckField name="termsAccepted" required errors={errors}>
          I agree to the <Link to="/legal/terms">Terms</Link> and the <Link to="/legal/privacy">Privacy Policy</Link>.
        </CheckField>
        <CheckField name="launchUpdates">Email me launch news and updates. (Optional; turn it off any time.)</CheckField>
        <div className="form__foot">
          <button type="submit" className="btn btn--neon" disabled={busy}>
            {busy ? "Creating…" : "Create my account"}
            <ArrowUpRight aria-hidden="true" />
          </button>
        </div>
      </Form>
    </AccountShell>
  );
}
