// /admin/account: your own name, password and two-step sign-in.

import { data, Form, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/account";
import { AdminPage, Flash, FormMessages, Panel, SaveButton, TextField } from "~/components/admin/ui";
import { ROLE_LABELS, ROLE_NOTES } from "~/lib/admin/labels";
import { changeOwnPassword, updateOwnName } from "~/lib/admin/people.server";
import { actorFrom, endAllSessions, recordActivity, signOut } from "~/lib/auth.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";
import {
  beginEnrolment,
  clearTwoStep,
  confirmEnrolment,
  groupedKey,
  otpauthUri,
  pendingSecret,
  qrDataUrl,
  regenerateRecoveryCodes,
  remainingRecoveryCodes,
  twoStepRequired,
  verifySecondStep,
} from "~/lib/twofactor.server";

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const secret = user.twoStepEnabled ? null : await pendingSecret(user.id);
  return {
    user,
    roleLabel: ROLE_LABELS[user.role],
    roleNote: ROLE_NOTES[user.role],
    minLength: PASSWORD_MIN_LENGTH,
    twoStep: {
      enabled: user.twoStepEnabled,
      required: twoStepRequired(user.role),
      // Shown only to the person setting it up, only until it is confirmed.
      setup: secret ? { qr: qrDataUrl(otpauthUri(secret, user.email)), key: groupedKey(secret) } : null,
      recoveryLeft: user.twoStepEnabled ? await remainingRecoveryCodes(user.id) : 0,
    },
  };
}

type ActionResult = { errors?: Record<string, string>; recoveryCodes?: string[] };

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const intent = form.get("intent");
  const code = String(form.get("code") ?? "").trim().slice(0, 40);
  const fail = (errors: Record<string, string>, status = 400) => data<ActionResult>({ errors }, { status });

  if (intent === "name") {
    const result = await updateOwnName(request, user, String(form.get("name") ?? ""));
    if (!result.ok) return fail(result.errors);
    return redirect("/admin/account?saved=1");
  }
  if (intent === "password") {
    const result = await changeOwnPassword(request, user, {
      current: String(form.get("current") ?? ""),
      next: String(form.get("next") ?? ""),
      confirm: String(form.get("confirm") ?? ""),
    });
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

  // ── Two-step sign-in ──
  if (intent === "twostep-start") {
    if (user.twoStepEnabled) return fail({ form: "Two-step sign-in is already on." });
    await beginEnrolment(user.id);
    return redirect("/admin/account#two-step");
  }
  if (intent === "twostep-confirm") {
    const codes = await confirmEnrolment(user.id, code);
    if (!codes) return fail({ code: "That code did not match. Check the time on your phone is set automatically, then try the newest code." });
    await recordActivity(request, user, "two-step on", "user", String(user.id), `${user.name} turned on two-step sign-in.`);
    return data<ActionResult>({ recoveryCodes: codes });
  }
  if (intent === "twostep-recovery") {
    const codes = await regenerateRecoveryCodes(user.id, code);
    if (!codes) return fail({ code: "That code did not work. Use a current code from your authenticator app." });
    await recordActivity(request, user, "recovery codes", "user", String(user.id), `${user.name} made new recovery codes; the old ones stopped working.`);
    return data<ActionResult>({ recoveryCodes: codes });
  }
  if (intent === "twostep-off") {
    if (twoStepRequired(user.role)) return fail({ form: `Two-step sign-in is required for the ${ROLE_LABELS[user.role]} role and cannot be turned off.` }, 403);
    if ((await verifySecondStep(user.id, code)) === null) return fail({ code: "That code did not work." });
    await clearTwoStep(user.id);
    await recordActivity(request, user, "two-step off", "user", String(user.id), `${user.name} turned off two-step sign-in.`);
    return redirect("/admin/account?saved=1");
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
        <Flash kind="warn">
          Your password was set by someone else. Choose your own password below before using the rest of the admin area.
        </Flash>
      ) : twoStep.required && !twoStep.enabled ? (
        <Flash kind="warn">
          The {roleLabel} role needs two-step sign-in. Set it up below to use the rest of the admin area. It takes about a
          minute with an authenticator app on your phone.
        </Flash>
      ) : null}
      {params.get("recovery") === "used" ? (
        <Flash kind="warn">
          You signed in with a recovery code. That code is now used up; {twoStep.recoveryLeft} remain. If your phone is lost,
          make new recovery codes once you have it back, or ask an owner to reset your two-step sign-in.
        </Flash>
      ) : null}
      <FormMessages errors={errors} saved={params.get("saved") === "1"} />

      <div id="two-step">
        <Panel title="Two-step sign-in">
          {recoveryCodes ? (
            <div className="adm-form">
              <Flash kind="ok">Done. Save these recovery codes now. They are shown only once.</Flash>
              <p className="adm-sub">
                Each code works once, in place of the 6-digit code, if you lose your phone. Keep them somewhere safe and
                private, such as a password manager or printed in a locked drawer.
              </p>
              <ol className="adm-codes">
                {recoveryCodes.map((c) => (
                  <li key={c}>
                    <code>{c}</code>
                  </li>
                ))}
              </ol>
            </div>
          ) : twoStep.enabled ? (
            <div className="adm-form">
              <p>
                <strong>On.</strong> Signing in asks for a code from your authenticator app after your password.{" "}
                {twoStep.recoveryLeft} recovery {twoStep.recoveryLeft === 1 ? "code" : "codes"} left.
              </p>
              <Form method="post" className="adm-form">
                <input type="hidden" name="intent" value="twostep-recovery" />
                <TextField name="code" label="Current code from your app" inputMode="numeric" autoComplete="one-time-code" errors={errors} required />
                <div className="adm-form__actions">
                  <SaveButton>Make new recovery codes</SaveButton>
                </div>
              </Form>
              {!twoStep.required ? (
                <Form method="post" className="adm-form">
                  <input type="hidden" name="intent" value="twostep-off" />
                  <TextField name="code" label="Code to turn it off" inputMode="numeric" autoComplete="one-time-code" errors={errors} required />
                  <div className="adm-form__actions">
                    <button type="submit" className="adm-btn adm-btn--danger">Turn off two-step sign-in</button>
                  </div>
                </Form>
              ) : (
                <p className="adm-sub">Required for your role, so it cannot be turned off.</p>
              )}
            </div>
          ) : twoStep.setup ? (
            <div className="adm-form">
              <p>
                <strong>1.</strong> Open an authenticator app (Google Authenticator, Microsoft Authenticator, Authy or
                1Password) and scan this code.
              </p>
              <img className="adm-qr" src={twoStep.setup.qr} width={210} height={210} alt="QR code for your authenticator app" />
              <p className="adm-sub">
                Cannot scan? Choose “enter a setup key” in the app and type: <code className="adm-key">{twoStep.setup.key}</code>
              </p>
              <Form method="post" className="adm-form">
                <input type="hidden" name="intent" value="twostep-confirm" />
                <TextField
                  name="code"
                  label="2. Type the 6-digit code the app shows"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  errors={errors}
                  required
                />
                <div className="adm-form__actions">
                  <SaveButton>Turn on two-step sign-in</SaveButton>
                </div>
              </Form>
            </div>
          ) : (
            <Form method="post" className="adm-form">
              <input type="hidden" name="intent" value="twostep-start" />
              <p>
                Adds a 6-digit code from an app on your phone after your password, so a stolen password alone cannot open
                your account.
              </p>
              <div className="adm-form__actions">
                <SaveButton>Set up two-step sign-in</SaveButton>
              </div>
            </Form>
          )}
        </Panel>
      </div>

      <div className="adm-grid adm-grid--2">
        <Panel title="Name">
          <Form method="post" className="adm-form">
            <input type="hidden" name="intent" value="name" />
            <TextField name="name" label="Display name" defaultValue={user.name} errors={errors} required />
            <div className="adm-form__actions">
              <SaveButton>Save name</SaveButton>
            </div>
          </Form>
        </Panel>
        <Panel title="Password">
          <Form method="post" className="adm-form">
            <input type="hidden" name="intent" value="password" />
            <TextField name="current" label="Current password" type="password" autoComplete="current-password" errors={errors} required />
            <TextField name="next" label="New password" type="password" autoComplete="new-password" errors={errors} required help={`At least ${minLength} characters.`} />
            <TextField name="confirm" label="New password again" type="password" autoComplete="new-password" errors={errors} required />
            <div className="adm-form__actions">
              <SaveButton>Change password</SaveButton>
            </div>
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
