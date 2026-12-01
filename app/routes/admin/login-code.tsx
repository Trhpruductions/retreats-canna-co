// /admin/login/code: the second step of signing in. Reached only with the
// short-lived challenge set after a correct password; it can only send a code
// (by email or text, to methods the person turned on) and check one.

import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/login-code";
import { Emblem } from "~/components/Emblem";
import { Flash, TextField } from "~/components/admin/ui";
import { completeSignIn, recordActivity, userForSignIn } from "~/lib/auth.server";
import { discordDmAvailable, maskEmail, maskPhone, pendingChannels, sendCode, smsAvailable } from "~/lib/two-step-codes.server";
import { codeAttemptAllowed, endChallenge, excludedChannels, failChallenge, methodsFor, readChallenge, verifySecondStep } from "~/lib/twofactor.server";
import { SITE } from "~/lib/site";

import "~/styles/admin.css";

async function challengeOrRestart(request: Request) {
  const challenge = await readChallenge(request);
  if (!challenge) throw redirect("/admin/login?expired=1", { headers: { "Set-Cookie": await endChallenge(request, null) } });
  return challenge;
}

export async function loader({ request }: Route.LoaderArgs) {
  const challenge = await challengeOrRestart(request);
  const user = await userForSignIn(challenge.userId);
  if (!user) throw redirect("/admin/login", { headers: { "Set-Cookie": await endChallenge(request, challenge) } });
  const methods = await methodsFor(user.id);
  const excluded = excludedChannels(challenge.via);
  const sent = (await pendingChannels(user.id, "signin")).filter((s) => !excluded.includes(s.channel));
  return {
    triesLeft: 5 - challenge.tries,
    app: methods.app,
    email: methods.email && !excluded.includes("email") ? maskEmail(user.email) : null,
    sms: methods.sms && smsAvailable() ? maskPhone(methods.phone) : null,
    discord: methods.discord && discordDmAvailable() && !excluded.includes("discord"),
    sentTo: sent[0]?.to ?? null,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const challenge = await challengeOrRestart(request);
  const form = await request.formData();
  const intent = form.get("intent");
  const user = await userForSignIn(challenge.userId);
  if (!user) throw redirect("/admin/login", { headers: { "Set-Cookie": await endChallenge(request, challenge) } });
  const methods = await methodsFor(user.id);
  const excluded = excludedChannels(challenge.via);

  // Send a code by email or text: only to a method this person turned on, only to the address or number on the account.
  if (intent === "send-email" || intent === "send-sms" || intent === "send-discord") {
    const channel = intent === "send-email" ? "email" : intent === "send-sms" ? "sms" : "discord";
    if (excluded.includes(channel)) return data({ message: "That way of getting a code cannot be used after this sign-in. Use another one." }, { status: 400 });
    if (channel === "email" && !methods.email) return data({ message: "Email codes are not turned on for this account." }, { status: 400 });
    if (channel === "sms" && (!methods.sms || !methods.phone)) return data({ message: "Text messages are not turned on for this account." }, { status: 400 });
    if (channel === "discord" && (!methods.discord || !methods.discordId)) return data({ message: "Discord codes are not turned on for this account." }, { status: 400 });
    const to = channel === "email" ? user.email : channel === "sms" ? (methods.phone as string) : (methods.discordId as string);
    const sent = await sendCode(request, user, "signin", channel, to);
    if (!sent.ok) return data({ message: sent.message }, { status: 429 });
    return data({ notice: `We sent a code to ${sent.to}. It works for 10 minutes.` });
  }

  const limit = await codeAttemptAllowed(request);
  if (!limit.allowed) return data({ message: limit.message }, { status: 429 });
  const code = String(form.get("code") ?? "").trim().slice(0, 40);

  const method = await verifySecondStep(user.id, code, excluded);
  if (!method) {
    const left = await failChallenge(challenge);
    await recordActivity(request, user, "two-step failed", "user", String(user.id), "A wrong sign-in code was entered after a correct password.");
    if (left === 0) {
      throw redirect("/admin/login?expired=1", { headers: { "Set-Cookie": await endChallenge(request, null) } });
    }
    return data({ message: `That code did not work. ${left} ${left === 1 ? "try" : "tries"} left.` }, { status: 400 });
  }

  const cleared = await endChallenge(request, challenge);
  const how = method === "app" ? "app code" : method === "email" ? "email code" : method === "sms" ? "text code" : method === "discord" ? "discord code" : "recovery code";
  const { cookie } = await completeSignIn(request, user, how);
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
  const { app, email, sms, discord, sentTo, triesLeft } = loaderData;
  const result = actionData as { message?: string; notice?: string } | undefined;
  const where = [app ? "your authenticator app" : null, sentTo ? `the message sent to ${sentTo}` : null].filter(Boolean).join(" or ");
  return (
    <main className="adm-auth">
      <div className="adm-auth__card">
        <Emblem className="adm-auth__emblem" width={176} alt={`${SITE.name} emblem`} priority />
        <h1 className="adm-auth__title">Enter your code</h1>
        <p className="adm-auth__text">
          {where ? `Type the 6-digit code from ${where}.` : "Choose how to get your 6-digit code."}
        </p>
        {result?.message ? <Flash kind="error">{result.message}</Flash> : null}
        {result?.notice ? <Flash kind="ok">{result.notice}</Flash> : null}

        {email || sms || discord ? (
          <div className="adm-form__actions adm-send-row">
            {email ? (
              <Form method="post">
                <input type="hidden" name="intent" value="send-email" />
                <button type="submit" className="adm-btn" disabled={busy}>Email me a code ({email})</button>
              </Form>
            ) : null}
            {sms ? (
              <Form method="post">
                <input type="hidden" name="intent" value="send-sms" />
                <button type="submit" className="adm-btn" disabled={busy}>Text me a code ({sms})</button>
              </Form>
            ) : null}
            {discord ? (
              <Form method="post">
                <input type="hidden" name="intent" value="send-discord" />
                <button type="submit" className="adm-btn" disabled={busy}>Send me a code on Discord</button>
              </Form>
            ) : null}
          </div>
        ) : null}

        <Form method="post" className="adm-form">
          <input type="hidden" name="intent" value="check" />
          <TextField
            name="code"
            label="Sign-in code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            help="No access to your phone or email? Enter one of your recovery codes instead (like abcd-efgh-ijkl)."
          />
          <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
            {busy ? "Checking…" : "Sign in"}
          </button>
        </Form>
        <p className="adm-auth__foot">
          {triesLeft < 5 ? `${triesLeft} tries left. ` : ""}
          <Link to="/admin/login">Start over</Link>
        </p>
      </div>
    </main>
  );
}
