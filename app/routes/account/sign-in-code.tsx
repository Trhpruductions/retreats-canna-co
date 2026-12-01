// /account/sign-in/code: the second step of a member's sign-in. Reached only
// with the short-lived challenge set after a correct password.

import { data, Form, Link, redirect, useNavigation } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/sign-in-code";
import { recordAuthEvent } from "~/lib/log.server";
import { AccountShell, Field, Status } from "~/components/account/AccountUI";
import { completeMemberSignIn } from "~/lib/members.server";
import { codeAttemptAllowed, endChallenge, failChallenge, readChallenge, verifySecondStep } from "~/lib/twofactor.server";
import { SITE } from "~/lib/site";

async function challengeOrRestart(request: Request) {
  const challenge = await readChallenge(request, "member");
  if (!challenge) throw redirect("/account/sign-in?expired=1", { headers: { "Set-Cookie": await endChallenge(request, null, "member") } });
  return challenge;
}

export async function loader({ request }: Route.LoaderArgs) {
  const challenge = await challengeOrRestart(request);
  return { triesLeft: 5 - challenge.tries };
}

export async function action({ request }: Route.ActionArgs) {
  const challenge = await challengeOrRestart(request);
  const form = await request.formData();
  const limit = await codeAttemptAllowed(request);
  if (!limit.allowed) return data({ message: limit.message }, { status: 429 });

  const method = await verifySecondStep(challenge.userId, String(form.get("code") ?? "").trim().slice(0, 40), "member");
  if (!method) {
    await recordAuthEvent("member", "login_code", false, "wrong code");
    const left = await failChallenge(challenge);
    if (left === 0) throw redirect("/account/sign-in?expired=1", { headers: { "Set-Cookie": await endChallenge(request, null, "member") } });
    return data({ message: `That code did not work. ${left} ${left === 1 ? "try" : "tries"} left.` }, { status: 400 });
  }
  await recordAuthEvent("member", "login_code", true, method === "recovery" ? "recovery code" : "app code");
  const cleared = await endChallenge(request, challenge);
  const cookie = await completeMemberSignIn(request, challenge.userId);
  if (!cookie) throw redirect("/account/sign-in", { headers: { "Set-Cookie": cleared } });
  const headers = new Headers();
  headers.append("Set-Cookie", cleared);
  headers.append("Set-Cookie", cookie);
  return redirect(method === "recovery" ? "/account?recovery=used" : challenge.next, { headers });
}

export function meta() {
  return [{ title: `Sign-in code | ${SITE.name}` }, { name: "robots", content: "noindex" }];
}

export default function SignInCode({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const result = actionData as { message?: string } | undefined;
  return (
    <AccountShell title="Enter your code" intro={<p>Open Authy (or your authenticator app) and type the 6-digit code for {SITE.name}.</p>}>
      {result?.message ? <Status kind="error">{result.message}</Status> : null}
      <Form method="post" className="form">
        <Field
          name="code"
          label="Code from your app"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={40}
          help="Lost your phone? Enter one of your recovery codes instead (like abcd-efgh-ijkl)."
        />
        <div className="form__foot">
          <button type="submit" className="btn btn--neon" disabled={busy}>
            {busy ? "Checking…" : "Sign in"}
            <ArrowUpRight aria-hidden="true" />
          </button>
        </div>
      </Form>
      <p className="acct__links">
        {loaderData.triesLeft < 5 ? <span>{loaderData.triesLeft} tries left.</span> : null}
        <Link to="/account/sign-in">Start over</Link>
      </p>
    </AccountShell>
  );
}
