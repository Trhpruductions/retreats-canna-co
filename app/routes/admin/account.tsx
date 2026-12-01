// /admin/account: your own name, password and two-step sign-in methods
// (authenticator app, email codes, text-message codes).

import { data, Form, redirect, redirectDocument, useSearchParams } from "react-router";

import type { Route } from "./+types/account";
import { AdminPage, Flash, FormMessages, Panel, SaveButton, TextField } from "~/components/admin/ui";
import { ROLE_LABELS, ROLE_NOTES } from "~/lib/admin/labels";
import { changeOwnPassword, confirmOwnPassword, updateOwnName } from "~/lib/admin/people.server";
import { actorFrom, endAllSessions, recordActivity, signOut } from "~/lib/auth.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";
import { discordDmAvailable, maskEmail, maskPhone, normalisePhone, pendingChannels, sendCode, smsAvailable } from "~/lib/two-step-codes.server";
import { availableProviders, isProvider, linkedFor, linkGrantCookie, oauthErrorMessage, PROVIDER_LABELS, unlinkIdentity } from "~/lib/oauth.server";
import {
  beginEnrolment,
  confirmDiscordMethod,
  confirmEmailMethod,
  confirmEnrolment,
  confirmSmsMethod,
  groupedKey,
  methodsFor,
  otpauthUri,
  pendingSecret,
  qrDataUrl,
  regenerateRecoveryCodes,
  remainingRecoveryCodes,
  turnOffMethod,
  twoStepRequired,
  type TwoStepMethod,
} from "~/lib/twofactor.server";

const METHOD_LABELS: Record<TwoStepMethod, string> = { app: "authenticator app", email: "email codes", sms: "text-message codes", discord: "Discord codes" };

export async function loader({ context, request }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const methods = await methodsFor(user.id);
  const secret = methods.app ? null : await pendingSecret(user.id);
  const [emailPending, smsPending, discordPending, linked] = await Promise.all([
    pendingChannels(user.id, "enroll_email"),
    pendingChannels(user.id, "enroll_sms"),
    pendingChannels(user.id, "enroll_discord"),
    linkedFor("user", user.id),
  ]);
  return {
    user,
    roleLabel: ROLE_LABELS[user.role],
    roleNote: ROLE_NOTES[user.role],
    minLength: PASSWORD_MIN_LENGTH,
    twoStep: {
      required: twoStepRequired(user.role),
      methods: { app: methods.app, email: methods.email, sms: methods.sms, discord: methods.discord },
      anyOn: methods.app || methods.email || methods.sms || methods.discord,
      appSetup: secret ? { qr: qrDataUrl(otpauthUri(secret, user.email)), key: groupedKey(secret) } : null,
      maskedEmail: maskEmail(user.email),
      maskedPhone: maskPhone(methods.phone),
      emailCodeSent: emailPending[0]?.to ?? null,
      smsCodeSent: smsPending[0]?.to ?? null,
      smsAvailable: smsAvailable(),
      discordAvailable: discordDmAvailable(),
      discordLinked: methods.discordId !== null,
      discordCodeSent: discordPending.length > 0,
      recoveryLeft: await remainingRecoveryCodes(user.id),
    },
    linked: linked.map((l) => ({ provider: l.provider, label: PROVIDER_LABELS[l.provider], name: l.displayName || maskEmail(l.email) })),
    providers: availableProviders(),
    oauthError: oauthErrorMessage(new URL(request.url).searchParams.get("oauth")),
  };
}

type ActionResult = { errors?: Record<string, string>; recoveryCodes?: string[]; notice?: string };

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const intent = form.get("intent");
  const text = (k: string) => String(form.get(k) ?? "");
  const code = text("code").trim().slice(0, 40);
  const fail = (errors: Record<string, string>, status = 400) => data<ActionResult>({ errors }, { status });
  const done = (result: ActionResult = {}) => data<ActionResult>(result);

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

  // Turning a method on needs the password too, so someone holding a borrowed
  // session cannot add a phone, app or inbox of their own as a second step.
  if (intent === "twostep-confirm" || intent === "email-confirm" || intent === "sms-confirm" || intent === "discord-confirm") {
    const confirmed = await confirmOwnPassword(user, text("password"));
    if (!confirmed.ok) return fail({ [`confirm-${String(intent).replace("-confirm", "")}`]: confirmed.message });
  }

  // ── Authenticator app ──
  if (intent === "twostep-start") {
    if ((await methodsFor(user.id)).app) return fail({ form: "The authenticator app is already set up." });
    await beginEnrolment(user.id);
    return redirect("/admin/account#two-step");
  }
  if (intent === "twostep-confirm") {
    const codes = await confirmEnrolment(user.id, code);
    if (!codes) return fail({ appCode: "That code did not match. Check the time on your phone is set automatically, then try the newest code." });
    await recordActivity(request, user, "two-step on", "user", String(user.id), `${user.name} turned on the authenticator app for two-step sign-in.`);
    return done(codes.length ? { recoveryCodes: codes } : { notice: "Authenticator app is on." });
  }

  // ── Email codes ──
  if (intent === "email-start" || intent === "email-confirm") {
    if ((await methodsFor(user.id)).email) return fail({ emailCode: "Email codes are already on." });
  }
  if (intent === "sms-start" || intent === "sms-confirm") {
    // Changing the number means turning text messages off first, which needs the password.
    if ((await methodsFor(user.id)).sms) return fail({ phone: "Text messages are already on. Turn them off first to use a different number." });
  }
  if (intent === "discord-start" || intent === "discord-confirm") {
    if ((await methodsFor(user.id)).discord) return fail({ discordCode: "Discord codes are already on." });
  }
  if (intent === "email-start") {
    const sent = await sendCode(request, user, "enroll_email", "email", user.email);
    if (!sent.ok) return fail({ emailCode: sent.message });
    return done({ notice: `We emailed a code to ${sent.to}.` });
  }
  if (intent === "email-confirm") {
    const result = await confirmEmailMethod(user.id, code);
    if (!result) return fail({ emailCode: "That code did not work. Send a new one and try again." });
    await recordActivity(request, user, "two-step on", "user", String(user.id), `${user.name} turned on email codes for two-step sign-in.`);
    return done(result.recoveryCodes ? { recoveryCodes: result.recoveryCodes } : { notice: "Email codes are on." });
  }

  // ── Text messages ──
  if (intent === "sms-start") {
    const phone = normalisePhone(text("phone"));
    if (!phone) return fail({ phone: "Enter a mobile number, like (512) 555-0142 or +1 512 555 0142." });
    const sent = await sendCode(request, user, "enroll_sms", "sms", phone);
    if (!sent.ok) return fail({ phone: sent.message });
    return done({ notice: `We texted a code to ${sent.to}.` });
  }
  if (intent === "sms-confirm") {
    const result = await confirmSmsMethod(user.id, code);
    if (!result) return fail({ smsCode: "That code did not work. Send a new one and try again." });
    await recordActivity(request, user, "two-step on", "user", String(user.id), `${user.name} turned on text-message codes for two-step sign-in (${maskPhone(result.phone)}).`);
    return done(result.recoveryCodes ? { recoveryCodes: result.recoveryCodes } : { notice: "Text-message codes are on." });
  }

  // ── Discord codes (needs a linked Discord account) ──
  if (intent === "discord-start") {
    const methods = await methodsFor(user.id);
    if (!methods.discordId) return fail({ discordCode: "Link your Discord account first (under Sign in with)." });
    const sent = await sendCode(request, user, "enroll_discord", "discord", methods.discordId);
    if (!sent.ok) return fail({ discordCode: sent.message });
    return done({ notice: "We sent a code to your Discord DMs." });
  }
  if (intent === "discord-confirm") {
    const result = await confirmDiscordMethod(user.id, code);
    if (!result) return fail({ discordCode: "That code did not work. Send a new one and try again." });
    await recordActivity(request, user, "two-step on", "user", String(user.id), `${user.name} turned on Discord codes for two-step sign-in.`);
    return done(result.recoveryCodes ? { recoveryCodes: result.recoveryCodes } : { notice: "Discord codes are on." });
  }

  // ── Linking a Discord or Google account: needs the password ──
  if (intent === "link") {
    const provider = text("provider");
    if (!isProvider(provider)) return fail({ form: "Unknown account." });
    const confirmed = await confirmOwnPassword(user, text("password"));
    if (!confirmed.ok) return fail({ [`link-${provider}`]: confirmed.message });
    return redirectDocument(`/auth/${provider}/start?for=link-user&next=%2Fadmin%2Faccount`, {
      headers: { "Set-Cookie": await linkGrantCookie(request, user.id, provider) },
    });
  }

  // ── Unlinking a Discord or Google account: needs the password ──
  if (intent === "unlink") {
    const provider = text("provider");
    if (!isProvider(provider)) return fail({ form: "Unknown account." });
    const confirmed = await confirmOwnPassword(user, text("password"));
    if (!confirmed.ok) return fail({ [`unlink-${provider}`]: confirmed.message });
    if (provider === "discord" && (await methodsFor(user.id)).discord) {
      const off = await turnOffMethod(user.id, "discord", twoStepRequired(user.role));
      if (!off.ok) return fail({ "unlink-discord": "Discord codes are your only two-step method. Turn on another method before unlinking Discord." });
    }
    await unlinkIdentity(provider, "user", user.id);
    await recordActivity(request, user, "unlinked", "user", String(user.id), `${user.name} unlinked their ${PROVIDER_LABELS[provider]} account.`);
    return redirect("/admin/account?saved=1#sign-in-with");
  }

  // ── Turning a method off, new recovery codes: both need the password ──
  if (intent === "method-off" || intent === "recovery-new") {
    const confirmed = await confirmOwnPassword(user, text("password"));
    if (!confirmed.ok) return fail({ [intent === "method-off" ? `off-${text("method")}` : "recovery"]: confirmed.message });
    if (intent === "recovery-new") {
      const codes = await regenerateRecoveryCodes(user.id);
      if (!codes) return fail({ recovery: "Turn on a two-step method first." });
      await recordActivity(request, user, "recovery codes", "user", String(user.id), `${user.name} made new recovery codes; the old ones stopped working.`);
      return done({ recoveryCodes: codes });
    }
    const method = text("method") as TwoStepMethod;
    if (!(method in METHOD_LABELS)) return fail({ form: "Unknown method." });
    const result = await turnOffMethod(user.id, method, twoStepRequired(user.role));
    if (!result.ok) return fail({ [`off-${method}`]: result.message });
    await recordActivity(request, user, "two-step off", "user", String(user.id), `${user.name} turned off ${METHOD_LABELS[method]}.`);
    return redirect("/admin/account?saved=1#two-step");
  }
  return fail({ form: "Unknown request." });
}

function PasswordConfirm({ intent, method, label, error }: { intent: string; method?: string; label: string; error?: string }) {
  return (
    <Form method="post" className="adm-form adm-inline-form">
      <input type="hidden" name="intent" value={intent} />
      {method ? <input type="hidden" name="method" value={method} /> : null}
      <TextField name="password" label="Your password, to confirm" type="password" autoComplete="current-password" required errors={error ? { password: error } : undefined} />
      <div className="adm-form__actions">
        <button type="submit" className={intent === "method-off" ? "adm-btn adm-btn--danger" : "adm-btn"}>{label}</button>
      </div>
    </Form>
  );
}

export default function Account({ loaderData, actionData }: Route.ComponentProps) {
  const { user, roleLabel, roleNote, minLength, twoStep } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  const recoveryCodes = actionData?.recoveryCodes;
  const m = twoStep.methods;
  const onCount = [m.app, m.email, m.sms, m.discord].filter(Boolean).length;
  const { linked, providers, oauthError } = loaderData;
  const lastRequired = twoStep.required && onCount === 1;

  return (
    <AdminPage title="My account" description={`${user.email} · ${roleLabel}: ${roleNote}`}>
      {user.mustChangePassword ? (
        <Flash kind="warn">Your password was set by someone else. Choose your own password below before using the rest of the admin area.</Flash>
      ) : twoStep.required && !twoStep.anyOn ? (
        <Flash kind="warn">
          The {roleLabel} role needs two-step sign-in. Turn on at least one method below (an authenticator app, email codes or text
          messages) to use the rest of the admin area.
        </Flash>
      ) : null}
      {params.get("recovery") === "used" ? (
        <Flash kind="warn">
          You signed in with a recovery code. That code is used up; {twoStep.recoveryLeft} remain. Make new ones below once you can.
        </Flash>
      ) : null}
      {actionData?.notice ? <Flash kind="ok">{actionData.notice}</Flash> : null}
      <FormMessages errors={errors?.form ? { form: errors.form } : undefined} saved={params.get("saved") === "1"} />

      <div id="two-step">
        <Panel title="Two-step sign-in">
          {recoveryCodes ? (
            <div className="adm-form adm-method">
              <Flash kind="ok">Done. Save these recovery codes now. They are shown only once.</Flash>
              <p className="adm-sub">
                Each code works once, in place of a sign-in code, if you cannot reach your phone or email. Keep them somewhere safe and
                private, such as a password manager.
              </p>
              <ol className="adm-codes">
                {recoveryCodes.map((c) => (
                  <li key={c}><code>{c}</code></li>
                ))}
              </ol>
            </div>
          ) : null}

          <p className="adm-sub">
            After your password, sign-in asks for a 6-digit code from any method you turn on. {twoStep.required ? "Your role needs at least one." : ""}
            {twoStep.anyOn ? ` ${twoStep.recoveryLeft} recovery ${twoStep.recoveryLeft === 1 ? "code" : "codes"} left.` : ""}
          </p>

          {/* Authenticator app */}
          <section className="adm-method" aria-labelledby="m-app">
            <h3 id="m-app" className="adm-method__title">Authenticator app {m.app ? <span className="adm-method__on">On</span> : null}</h3>
            {m.app ? (
              lastRequired ? <p className="adm-sub">Your only method, so it stays on. Turn on another to be able to remove it.</p> : (
                <PasswordConfirm intent="method-off" method="app" label="Turn off the authenticator app" error={errors?.["off-app"]} />
              )
            ) : twoStep.appSetup ? (
              <div className="adm-form">
                <p>Scan this with Google Authenticator, Microsoft Authenticator, Authy or 1Password.</p>
                <img className="adm-qr" src={twoStep.appSetup.qr} width={210} height={210} alt="QR code for your authenticator app" />
                <p className="adm-sub">Cannot scan? Choose “enter a setup key” and type: <code className="adm-key">{twoStep.appSetup.key}</code></p>
                <Form method="post" className="adm-form">
                  <input type="hidden" name="intent" value="twostep-confirm" />
                    <TextField name="password" label="Your password, to confirm" type="password" autoComplete="current-password" required errors={errors?.["confirm-twostep"] ? { password: errors["confirm-twostep"] } : undefined} />
                  <TextField name="code" label="Then type the 6-digit code the app shows" inputMode="numeric" autoComplete="one-time-code" required errors={errors?.appCode ? { code: errors.appCode } : undefined} />
                  <div className="adm-form__actions"><SaveButton>Turn on the authenticator app</SaveButton></div>
                </Form>
              </div>
            ) : (
              <Form method="post" className="adm-form">
                <input type="hidden" name="intent" value="twostep-start" />
                <p className="adm-sub">The strongest option: codes come from an app on your phone, with no message to intercept.</p>
                <div className="adm-form__actions"><SaveButton>Set up an authenticator app</SaveButton></div>
              </Form>
            )}
          </section>

          {/* Email codes */}
          <section className="adm-method" aria-labelledby="m-email">
            <h3 id="m-email" className="adm-method__title">Email codes {m.email ? <span className="adm-method__on">On</span> : null}</h3>
            {m.email ? (
              <>
                <p className="adm-sub">Codes go to {twoStep.maskedEmail}.</p>
                {lastRequired ? <p className="adm-sub">Your only method, so it stays on.</p> : <PasswordConfirm intent="method-off" method="email" label="Turn off email codes" error={errors?.["off-email"]} />}
              </>
            ) : (
              <div className="adm-form">
                <p className="adm-sub">Get a code by email at {twoStep.maskedEmail}. Convenient, but anyone who gets into your email could use it too.</p>
                <Form method="post">
                  <input type="hidden" name="intent" value="email-start" />
                  <button type="submit" className="adm-btn">{twoStep.emailCodeSent ? "Send a new code" : `Email a code to ${twoStep.maskedEmail}`}</button>
                </Form>
                {twoStep.emailCodeSent ? (
                  <Form method="post" className="adm-form">
                    <input type="hidden" name="intent" value="email-confirm" />
                    <TextField name="password" label="Your password, to confirm" type="password" autoComplete="current-password" required errors={errors?.["confirm-email"] ? { password: errors["confirm-email"] } : undefined} />
                    <TextField name="code" label={`Code emailed to ${twoStep.emailCodeSent}`} inputMode="numeric" autoComplete="one-time-code" required errors={errors?.emailCode ? { code: errors.emailCode } : undefined} />
                    <div className="adm-form__actions"><SaveButton>Turn on email codes</SaveButton></div>
                  </Form>
                ) : errors?.emailCode ? <p className="adm-field__error">{errors.emailCode}</p> : null}
              </div>
            )}
          </section>

          {/* Text messages */}
          <section className="adm-method" aria-labelledby="m-sms">
            <h3 id="m-sms" className="adm-method__title">Text messages {m.sms ? <span className="adm-method__on">On</span> : null}</h3>
            {m.sms ? (
              <>
                <p className="adm-sub">Codes go to {twoStep.maskedPhone}.</p>
                {lastRequired ? <p className="adm-sub">Your only method, so it stays on.</p> : <PasswordConfirm intent="method-off" method="sms" label="Turn off text messages" error={errors?.["off-sms"]} />}
              </>
            ) : !twoStep.smsAvailable ? (
              <p className="adm-sub">Not connected yet. Text messages need a texting service (Twilio) to be connected to the website first.</p>
            ) : (
              <div className="adm-form">
                <Form method="post" className="adm-form">
                  <input type="hidden" name="intent" value="sms-start" />
                  <TextField name="phone" label="Mobile number" type="tel" autoComplete="tel" required errors={errors?.phone ? { phone: errors.phone } : undefined} help="US numbers can be typed as (512) 555-0142." />
                  <div className="adm-form__actions"><button type="submit" className="adm-btn">{twoStep.smsCodeSent ? "Send a new code" : "Text me a code"}</button></div>
                </Form>
                {twoStep.smsCodeSent ? (
                  <Form method="post" className="adm-form">
                    <input type="hidden" name="intent" value="sms-confirm" />
                    <TextField name="password" label="Your password, to confirm" type="password" autoComplete="current-password" required errors={errors?.["confirm-sms"] ? { password: errors["confirm-sms"] } : undefined} />
                    <TextField name="code" label={`Code texted to ${twoStep.smsCodeSent}`} inputMode="numeric" autoComplete="one-time-code" required errors={errors?.smsCode ? { code: errors.smsCode } : undefined} />
                    <div className="adm-form__actions"><SaveButton>Turn on text messages</SaveButton></div>
                  </Form>
                ) : null}
              </div>
            )}
          </section>

          {/* Discord codes */}
          <section className="adm-method" aria-labelledby="m-discord">
            <h3 id="m-discord" className="adm-method__title">Discord {m.discord ? <span className="adm-method__on">On</span> : null}</h3>
            {m.discord ? (
              <>
                <p className="adm-sub">Codes come as a direct message from the Retreats bot.</p>
                {lastRequired ? <p className="adm-sub">Your only method, so it stays on.</p> : <PasswordConfirm intent="method-off" method="discord" label="Turn off Discord codes" error={errors?.["off-discord"]} />}
              </>
            ) : !twoStep.discordAvailable ? (
              <p className="adm-sub">Not connected yet. Discord codes need the Retreats Discord bot to be connected to the website first.</p>
            ) : !twoStep.discordLinked ? (
              <p className="adm-sub">Link your Discord account below (Sign in with) to get codes as Discord messages.</p>
            ) : (
              <div className="adm-form">
                <p className="adm-sub">The Retreats bot sends the code as a direct message. You need to share a server with the bot.</p>
                <Form method="post">
                  <input type="hidden" name="intent" value="discord-start" />
                  <button type="submit" className="adm-btn">{twoStep.discordCodeSent ? "Send a new code" : "Send me a code on Discord"}</button>
                </Form>
                {twoStep.discordCodeSent ? (
                  <Form method="post" className="adm-form">
                    <input type="hidden" name="intent" value="discord-confirm" />
                    <TextField name="password" label="Your password, to confirm" type="password" autoComplete="current-password" required errors={errors?.["confirm-discord"] ? { password: errors["confirm-discord"] } : undefined} />
                    <TextField name="code" label="Code from your Discord DMs" inputMode="numeric" autoComplete="one-time-code" required errors={errors?.discordCode ? { code: errors.discordCode } : undefined} />
                    <div className="adm-form__actions"><SaveButton>Turn on Discord codes</SaveButton></div>
                  </Form>
                ) : errors?.discordCode ? <p className="adm-field__error">{errors.discordCode}</p> : null}
              </div>
            )}
          </section>

          {twoStep.anyOn ? (
            <section className="adm-method" aria-labelledby="m-recovery">
              <h3 id="m-recovery" className="adm-method__title">Recovery codes</h3>
              <PasswordConfirm intent="recovery-new" label="Make new recovery codes" error={errors?.recovery} />
            </section>
          ) : null}
        </Panel>
      </div>

      <div id="sign-in-with">
        <Panel title="Sign in with">
          {params.get("linked") ? <Flash kind="ok">Linked. You can now sign in with it on the Team login page.</Flash> : null}
          {oauthError ? <Flash kind="error">{oauthError}</Flash> : null}
          <p className="adm-sub">
            Link your Discord or Google account to sign in with it. Your two-step sign-in still applies after it.
          </p>
          {(["discord", "google"] as const).map((p) => {
            const link = linked.find((l) => l.provider === p);
            const label = p === "discord" ? "Discord" : "Google";
            return (
              <section key={p} className="adm-method" aria-label={label}>
                <h3 className="adm-method__title">{label} {link ? <span className="adm-method__on">Linked</span> : null}</h3>
                {link ? (
                  <>
                    <p className="adm-sub">Linked to {link.name}.</p>
                    <Form method="post" className="adm-form adm-inline-form">
                      <input type="hidden" name="intent" value="unlink" />
                      <input type="hidden" name="provider" value={p} />
                      <TextField name="password" label="Your password, to confirm" type="password" autoComplete="current-password" required errors={errors?.[`unlink-${p}`] ? { password: errors[`unlink-${p}`] } : undefined} />
                      <div className="adm-form__actions"><button type="submit" className="adm-btn adm-btn--danger">Unlink {label}</button></div>
                    </Form>
                  </>
                ) : providers.includes(p) ? (
                  <Form method="post" className="adm-form adm-inline-form">
                    <input type="hidden" name="intent" value="link" />
                    <input type="hidden" name="provider" value={p} />
                    <TextField name="password" label="Your password, to confirm" type="password" autoComplete="current-password" required errors={errors?.[`link-${p}`] ? { password: errors[`link-${p}`] } : undefined} />
                    <div className="adm-form__actions"><button type="submit" className="adm-btn">Link my {label} account</button></div>
                  </Form>
                ) : (
                  <p className="adm-sub">Not connected yet: {label} sign-in needs its keys set up first.</p>
                )}
              </section>
            );
          })}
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
