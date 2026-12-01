// /account/two-step: set up Authy (or any authenticator app). Every member
// account needs it; until it is on, this is the only account page that opens.

import { data, Form, Link, redirect, useNavigation } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/two-step";
import { recordAuthEvent } from "~/lib/log.server";
import { AccountShell, Field, Status } from "~/components/account/AccountUI";
import { confirmMemberPassword, requireMember } from "~/lib/members.server";
import { beginEnrolment, confirmEnrolment, groupedKey, otpauthUri, pendingSecret, qrDataUrl } from "~/lib/twofactor.server";
import { SITE } from "~/lib/site";

export async function loader({ request }: Route.LoaderArgs) {
  const member = await requireMember(request, { setup: true });
  // Already on (for example right after setup, while the recovery codes are
  // on screen): no new secret, and the page shows the codes or a link onward.
  if (member.twoStepEnabled) return { done: true as const, qr: "", key: "" };
  // A fresh secret the first time this page opens; the same one after that until it is confirmed.
  const secret = (await pendingSecret(member.id, "member")) ?? (await beginEnrolment(member.id, "member"));
  if (!secret) throw redirect("/account");
  return { done: false as const, qr: qrDataUrl(otpauthUri(secret, member.email)), key: groupedKey(secret) };
}

export async function action({ request }: Route.ActionArgs) {
  const member = await requireMember(request, { setup: true });
  if (member.twoStepEnabled) throw redirect("/account");
  const form = await request.formData();
  const confirmed = await confirmMemberPassword(member.id, String(form.get("password") ?? ""));
  if (!confirmed.ok) return data({ errors: { password: confirmed.message } as Record<string, string> }, { status: 400 });
  const codes = await confirmEnrolment(member.id, String(form.get("code") ?? "").trim().slice(0, 20), "member");
  if (!codes) {
    await recordAuthEvent("member", "twostep_setup", false, "wrong code");
    return data({ errors: { code: "That code did not match. Check your phone's time is set automatically, then try the newest code." } as Record<string, string> }, { status: 400 });
  }
  await recordAuthEvent("member", "twostep_setup", true);
  return data({ recoveryCodes: codes });
}

export function meta() {
  return [{ title: `Set up two-step sign-in | ${SITE.name}` }, { name: "robots", content: "noindex" }];
}

export default function TwoStep({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const result = actionData as { errors?: Record<string, string>; recoveryCodes?: string[] } | undefined;

  if (result?.recoveryCodes) {
    return (
      <AccountShell title="You're all set">
        <Status kind="ok" title="Two-step sign-in is on">
          From now on, signing in and resetting your password ask for the code from your app.
        </Status>
        <p>
          <strong>Save these recovery codes now.</strong> They are shown only once. Each one works once in place of an app code if you
          lose your phone. Keep them somewhere safe, such as a password manager.
        </p>
        <ol className="acct__codes">
          {result.recoveryCodes.map((c) => (
            <li key={c}>
              <code>{c}</code>
            </li>
          ))}
        </ol>
        <p className="acct__links">
          <Link to="/account" className="btn btn--neon">
            I saved them, continue <ArrowUpRight aria-hidden="true" />
          </Link>
        </p>
      </AccountShell>
    );
  }

  if (loaderData.done) {
    return (
      <AccountShell title="Two-step sign-in is on">
        <Status kind="ok">Your account is protected with your authenticator app.</Status>
        <p className="acct__links">
          <Link to="/account" className="btn btn--neon">
            Go to your account <ArrowUpRight aria-hidden="true" />
          </Link>
        </p>
      </AccountShell>
    );
  }

  const errors = result?.errors;
  return (
    <AccountShell
      title="Set up two-step sign-in"
      intro={
        <p>
          Every {SITE.name} account is protected with a code from an app on your phone. Install <strong>Authy</strong> (free), or use
          Google Authenticator, Microsoft Authenticator or 1Password.
        </p>
      }
    >
      <ol className="acct__steps">
        <li>Open the app and add a new account.</li>
        <li>Scan this code with it.</li>
      </ol>
      <img className="acct__qr" src={loaderData.qr} width={210} height={210} alt="QR code for your authenticator app" />
      <p className="acct__muted">
        Cannot scan? Choose “enter a setup key” in the app and type: <code className="acct__key">{loaderData.key}</code>
      </p>
      <Form method="post" className="form">
        <Field name="password" label="Your password, to confirm" type="password" autoComplete="current-password" errors={errors} />
        <Field name="code" label="The 6-digit code the app shows" inputMode="numeric" autoComplete="one-time-code" errors={errors} maxLength={10} />
        <div className="form__foot">
          <button type="submit" className="btn btn--neon" disabled={busy}>
            {busy ? "Checking…" : "Turn on two-step sign-in"}
            <ArrowUpRight aria-hidden="true" />
          </button>
        </div>
      </Form>
      <p className="acct__links">
        <Form method="post" action="/account/sign-out">
          <button type="submit" className="btn btn--glass">Sign out</button>
        </Form>
      </p>
    </AccountShell>
  );
}
