// /account/sign-in: members sign in with email and password.

import { data, Form, Link, redirect, useNavigation, useSearchParams } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/sign-in";
import { recordAuthEvent } from "~/lib/log.server";
import { AccountShell, Field, Status } from "~/components/account/AccountUI";
import { afterMemberSignIn, getMember, resendConfirmation, signInMember } from "~/lib/members.server";
import { SITE } from "~/lib/site";

export async function loader({ request }: Route.LoaderArgs) {
  const next = new URL(request.url).searchParams.get("next");
  if (await getMember(request)) throw redirect(afterMemberSignIn(next));
  return { next: next ?? "", expired: new URL(request.url).searchParams.get("expired") === "1" };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "");
  if (form.get("intent") === "resend") {
    const sent = await resendConfirmation(request, email);
    return data({ resent: sent.ok, message: sent.ok ? undefined : sent.message, email });
  }
  const result = await signInMember(request, email, String(form.get("password") ?? ""), String(form.get("next") ?? ""));
  if (!result.ok) {
    await recordAuthEvent("member", "login", false, result.status === 429 ? "rate limited" : result.unconfirmed ? "email not confirmed" : "wrong email or password");
    return data({ message: result.message, unconfirmed: result.unconfirmed ?? false, email }, { status: result.status });
  }
  await recordAuthEvent("member", "login", true, result.step === "code" ? "password ok, code next" : "password ok, Authy setup next");
  // Right password: on to the code from the app (not signed in yet).
  if (result.step === "code") return redirect("/account/sign-in/code", { headers: { "Set-Cookie": result.cookie } });
  return redirect("/account/two-step", { headers: { "Set-Cookie": result.cookie } });
}

export function meta() {
  return [{ title: `Sign in | ${SITE.name}` }, { name: "robots", content: "noindex" }];
}

export default function SignIn({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const [params] = useSearchParams();
  const result = actionData as { message?: string; unconfirmed?: boolean; resent?: boolean; email?: string } | undefined;
  return (
    <AccountShell title="Sign in" intro={<p>Welcome back to {SITE.name}.</p>}>
      {loaderData.expired ? <Status kind="error">That sign-in expired. Please sign in again.</Status> : null}
      {params.get("reset") === "1" ? <Status kind="ok" title="Password changed">You are signed out everywhere else.</Status> : null}
      {params.get("deleted") === "1" ? <Status kind="ok" title="Account deleted">Everything stored with it has been removed.</Status> : null}
      {result?.resent ? (
        <Status kind="ok" title="Check your email">
          If that email has an unconfirmed account, a new link is on its way from <strong>{SITE.email.noReply}</strong>. Check
          Spam and Promotions too, and mark it “Not spam” if it lands there.
        </Status>
      ) : result?.message ? (
        <Status kind="error">{result.message}</Status>
      ) : null}
      {result?.unconfirmed ? (
        <Form method="post">
          <input type="hidden" name="intent" value="resend" />
          <input type="hidden" name="email" value={result.email ?? ""} />
          <button type="submit" className="btn btn--glass">Send the confirmation link again</button>
        </Form>
      ) : null}
      <Form method="post" className="form">
        <input type="hidden" name="next" value={loaderData.next} />
        <Field name="email" label="Email" type="email" autoComplete="username" defaultValue={result?.email} />
        <Field name="password" label="Password" type="password" autoComplete="current-password" />
        <div className="form__foot">
          <button type="submit" className="btn btn--neon" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
            <ArrowUpRight aria-hidden="true" />
          </button>
        </div>
      </Form>
      <p className="acct__links">
        <Link to="/account/forgot">Forgot your password?</Link>
        <Link to="/account/sign-up">Create an account</Link>
      </p>
    </AccountShell>
  );
}
