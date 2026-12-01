// /admin/account: your own name, password and two-step sign-in (a code from
// an authenticator app such as Authy). Every team account must have two-step
// sign-in; until it is set up, this is the only admin page that opens.

import { data, Form, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/account";
import { recordAuthEvent } from "~/lib/log.server";
import { AdminPage, Flash, FormMessages, Panel, SaveButton, TextField } from "~/components/admin/ui";
import { ROLE_LABELS, ROLE_NOTES } from "~/lib/admin/labels";
import { changeOwnPassword, confirmOwnPassword, updateOwnName } from "~/lib/admin/people.server";
import { actorFrom, endAllSessions, recordActivity, signOut } from "~/lib/auth.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";
import {
  beginEnrolment,
  confirmEnrolment,
  groupedKey,
  isTwoStepOn,
  otpauthUri,
  pendingSecret,
  qrDataUrl,
  regenerateRecoveryCodes,
  remainingRecoveryCodes,
} from "~/lib/twofactor.server";

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const on = await isTwoStepOn(user.id);
  const secret = on ? null : await pendingSecret(user.id);
  return {
    user,
    roleLabel: ROLE_LABELS[user.role],
    roleNote: ROLE_NOTES[user.role],
    minLength: PASSWORD_MIN_LENGTH,
    twoStep: {
      on,
      setup: secret ? { qr: qrDataUrl(otpauthUri(secret, user.email)), key: groupedKey(secret) } : null,
      recoveryLeft: await remainingRecoveryCodes(user.id),
    },
  };
}

type ActionResult = { errors?: Record<string, string>; recoveryCodes?: string[]; notice?: string };

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const intent = form.get("intent");
  const text = (k: string) => String(form.get(k) ?? "");
  const fail = (errors: Record<string, string>, status = 400) => data<ActionResult>({ errors }, { status });

  if (intent === "name") {
    const result = await updateOwnName(request, user, text("name"));
    if (!result.ok) return fail(result.errors);
    return redirect("/admin/account?saved=1");
  }
  if (intent === "password") {
    const result = await changeOwnPassword(request, user, { current: text("current"), next: text("next"), confirm: text("confirm") });
    if (!result.ok) return fail(result.errors);
    // A new password signs you out everywhere, including here.
    await endAllSessions(user.id);
    return redirect("/admin/login?changed=1", { headers: { "Set-Cookie": await signOut(request) } });
  }
  if (intent === "everywhere") {
    await endAllSessions(user.id);
    await recordActivity(request, user, "signed out everywhere", "user", String(user.id), `${user.name} signed out on every device.`);
    return redirect("/admin/login", { headers: { "Set-Cookie": await signOut(request) } });
  }

  // ── Authenticator app ──
  if (intent === "twostep-start") {
    if (!(await beginEnrolment(user.id))) return fail({ form: "Two-step sign-in is already set up." });
    return redirect("/admin/account#two-step");
  }
  if (intent === "twostep-confirm") {
    // The password too, so a borrowed session cannot attach someone else's phone.
    const confirmed = await confirmOwnPassword(user, text("password"));
    if (!confirmed.ok) return fail({ setupPassword: confirmed.message });
    const codes = await confirmEnrolment(user.id, text("code").trim().slice(0, 20));
    if (!codes) {
      await recordAuthEvent("team", "twostep_setup", false, "wrong code");
      return fail({ appCode: "That code did not match. Check the time on your phone is set automatically, then try the newest code." });
    }
    await recordAuthEvent("team", "twostep_setup", true);
    await recordActivity(request, user, "two-step on", "user", String(user.id), `${user.name} set up two-step sign-in with an authenticator app.`);
    return data<ActionResult>({ recoveryCodes: codes });
  }
  if (intent === "recovery-new") {
    const confirmed = await confirmOwnPassword(user, text("password"));
    if (!confirmed.ok) return fail({ recovery: confirmed.message });
    const codes = await regenerateRecoveryCodes(user.id);
    if (!codes) return fail({ recovery: "Set up two-step sign-in first." });
    await recordActivity(request, user, "recovery codes", "user", String(user.id), `${user.name} made new recovery codes; the old ones stopped working.`);
    return data<ActionResult>({ recoveryCodes: codes });
  }
  return fail({ form: "Unknown request." });
}

export default function Account({ loaderData, actionData }: Route.ComponentProps) {
  const { user, roleLabel, roleNote, minLength, twoStep } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  const recoveryCodes = actionData?.recoveryCodes;

  return (
    <AdminPage title="My account" description={`${user.email} · ${roleLabel}: ${roleNote}`}>
      {user.mustChangePassword ? (
        <Flash kind="warn">Your password was set by someone else. Choose your own password below before using the rest of the admin area.</Flash>
      ) : !twoStep.on && !recoveryCodes ? (
        <Flash kind="warn">Set up two-step sign-in below (Authy or another authenticator app) to use the rest of the admin area.</Flash>
      ) : null}
      {params.get("recovery") === "used" ? (
        <Flash kind="warn">You signed in with a recovery code. That code is used up; {twoStep.recoveryLeft} remain. Make new ones below once you can.</Flash>
      ) : null}
      {actionData?.notice ? <Flash kind="ok">{actionData.notice}</Flash> : null}
      <FormMessages errors={errors?.form ? { form: errors.form } : undefined} saved={params.get("saved") === "1"} />

      <div id="two-step">
        <Panel title="Two-step sign-in">
          {recoveryCodes ? (
            <div className="adm-form adm-method">
              <Flash kind="ok">Done. Save these recovery codes now. They are shown only once.</Flash>
              <p className="adm-sub">
                Each code works once, in place of a code from the app, if you lose your phone. You also need one to reset a forgotten
                password without your phone. Keep them somewhere safe and private, such as a password manager.
              </p>
              <ol className="adm-codes">
                {recoveryCodes.map((c) => (
                  <li key={c}><code>{c}</code></li>
                ))}
              </ol>
            </div>
          ) : null}

          {twoStep.on ? (
            <section className="adm-method" aria-labelledby="m-app">
              <h3 id="m-app" className="adm-method__title">Authenticator app <span className="adm-method__on">On</span></h3>
              <p className="adm-sub">
                Signing in, and resetting your password, ask for the 6-digit code from your app. {twoStep.recoveryLeft} recovery{" "}
                {twoStep.recoveryLeft === 1 ? "code" : "codes"} left. Lost your phone? An owner or admin can reset two-step sign-in for you.
              </p>
              <Form method="post" className="adm-form adm-inline-form">
                <input type="hidden" name="intent" value="recovery-new" />
                <TextField name="password" label="Your password, to confirm" type="password" autoComplete="current-password" required errors={errors?.recovery ? { password: errors.recovery } : undefined} />
                <div className="adm-form__actions"><button type="submit" className="adm-btn">Make new recovery codes</button></div>
              </Form>
            </section>
          ) : twoStep.setup ? (
            <section className="adm-method adm-form" aria-labelledby="m-app">
              <h3 id="m-app" className="adm-method__title">Set up your authenticator app</h3>
              <p>Open Authy (or Google Authenticator, Microsoft Authenticator, 1Password) and scan this code.</p>
              <img className="adm-qr" src={twoStep.setup.qr} width={210} height={210} alt="QR code for your authenticator app" />
              <p className="adm-sub">Cannot scan? Choose “enter a setup key” and type: <code className="adm-key">{twoStep.setup.key}</code></p>
              <Form method="post" className="adm-form">
                <input type="hidden" name="intent" value="twostep-confirm" />
                <TextField name="password" label="Your password, to confirm" type="password" autoComplete="current-password" required errors={errors?.setupPassword ? { password: errors.setupPassword } : undefined} />
                <TextField name="code" label="The 6-digit code the app shows" inputMode="numeric" autoComplete="one-time-code" required errors={errors?.appCode ? { code: errors.appCode } : undefined} />
                <div className="adm-form__actions"><SaveButton>Turn on two-step sign-in</SaveButton></div>
              </Form>
            </section>
          ) : (
            <Form method="post" className="adm-form adm-method">
              <input type="hidden" name="intent" value="twostep-start" />
              <p className="adm-sub">After your password, signing in asks for a 6-digit code from an app on your phone, such as Authy.</p>
              <div className="adm-form__actions"><SaveButton>Set up Authy / authenticator app</SaveButton></div>
            </Form>
          )}
        </Panel>
      </div>

      <div className="adm-grid adm-grid--2">
        <Panel title="Name">
          <Form method="post" className="adm-form">
            <input type="hidden" name="intent" value="name" />
            <TextField name="name" label="Display name" defaultValue={user.name} errors={errors} required />
            <div className="adm-form__actions"><SaveButton>Save name</SaveButton></div>
          </Form>
        </Panel>
        <Panel title="Password">
          <Form method="post" className="adm-form">
            <input type="hidden" name="intent" value="password" />
            <TextField name="current" label="Current password" type="password" autoComplete="current-password" errors={errors} required />
            <TextField name="next" label="New password" type="password" autoComplete="new-password" errors={errors} required help={`At least ${minLength} characters.`} />
            <TextField name="confirm" label="New password again" type="password" autoComplete="new-password" errors={errors} required />
            <div className="adm-form__actions"><SaveButton>Change password</SaveButton></div>
            <p className="adm-sub">Changing your password signs you out on every device.</p>
          </Form>
        </Panel>
      </div>
      <Panel title="Sessions">
        <Form method="post">
          <input type="hidden" name="intent" value="everywhere" />
          <button type="submit" className="adm-btn">Sign out on every device</button>
        </Form>
      </Panel>
    </AdminPage>
  );
}
