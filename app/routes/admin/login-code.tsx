// /admin/login/code: the second step of signing in. Reached only with the
// short-lived challenge set after a correct password; it can only take a code.

import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/login-code";
import { Emblem } from "~/components/Emblem";
import { Flash, TextField } from "~/components/admin/ui";
import { completeSignIn, recordActivity, userForSignIn } from "~/lib/auth.server";
import { codeAttemptAllowed, endChallenge, failChallenge, readChallenge, verifySecondStep } from "~/lib/twofactor.server";
import { SITE } from "~/lib/site";

import "~/styles/admin.css";

export async function loader({ request }: Route.LoaderArgs) {
  const challenge = await readChallenge(request);
  if (!challenge) throw redirect("/admin/login?expired=1", { headers: { "Set-Cookie": await endChallenge(request, null) } });
  return { triesLeft: 5 - challenge.tries };
}

export async function action({ request }: Route.ActionArgs) {
  const challenge = await readChallenge(request);
  if (!challenge) throw redirect("/admin/login?expired=1", { headers: { "Set-Cookie": await endChallenge(request, null) } });

  const limit = await codeAttemptAllowed(request);
  if (!limit.allowed) return data({ message: limit.message }, { status: 429 });

  const form = await request.formData();
  const code = String(form.get("code") ?? "").trim().slice(0, 40);
  const user = await userForSignIn(challenge.userId);
  if (!user) throw redirect("/admin/login", { headers: { "Set-Cookie": await endChallenge(request, challenge) } });

  const method = await verifySecondStep(user.id, code);
  if (!method) {
    const left = await failChallenge(challenge);
    await recordActivity(request, user, "two-step failed", "user", String(user.id), "A wrong sign-in code was entered after a correct password.");
    if (left === 0) {
      throw redirect("/admin/login?expired=1", { headers: { "Set-Cookie": await endChallenge(request, null) } });
    }
    return data({ message: `That code did not work. ${left} ${left === 1 ? "try" : "tries"} left.` }, { status: 400 });
  }

  const cleared = await endChallenge(request, challenge);
  const { cookie } = await completeSignIn(request, user, method === "app" ? "app code" : "recovery code");
  const headers = new Headers();
  headers.append("Set-Cookie", cleared);
  headers.append("Set-Cookie", cookie);
  const target = method === "recovery" ? "/admin/account?recovery=used" : challenge.next;
  return redirect(target, { headers });
}

export function meta() {
  return [{ title: `Sign-in code | ${SITE.name}` }, { name: "robots", content: "noindex, nofollow" }];
}

export default function LoginCode({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  return (
    <main className="adm-auth">
      <div className="adm-auth__card">
        <Emblem className="adm-auth__emblem" width={176} alt={`${SITE.name} emblem`} priority />
        <h1 className="adm-auth__title">Enter your code</h1>
        <p className="adm-auth__text">Open your authenticator app and type the 6-digit code for your {SITE.name} account.</p>
        {actionData?.message ? <Flash kind="error">{actionData.message}</Flash> : null}
        <Form method="post" className="adm-form">
          <TextField
            name="code"
            label="Sign-in code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            help="Lost your phone? Enter one of your recovery codes instead (like abcd-efgh-ijkl)."
          />
          <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
            {busy ? "Checking…" : "Sign in"}
          </button>
        </Form>
        <p className="adm-auth__foot">
          {loaderData.triesLeft < 5 ? `${loaderData.triesLeft} tries left. ` : ""}
          <Link to="/admin/login">Start over</Link>
        </p>
      </div>
    </main>
  );
}
