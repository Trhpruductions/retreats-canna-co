// /account: a signed-in member's own page.

import { data, Form, Link, redirect, useNavigation, useSearchParams } from "react-router";

import type { Route } from "./+types/index";
import { AccountShell, CheckField, Field, Status } from "~/components/account/AccountUI";
import { all } from "~/lib/db.server";
import {
  confirmMemberPassword,
  changeMemberPassword,
  deleteOwnAccount,
  endAllMemberSessions,
  requireMember,
  savedProductSlugs,
  signOutMember,
  updateProfile,
} from "~/lib/members.server";
import { PASSWORD_MIN_LENGTH } from "~/lib/security.server";
import { SITE } from "~/lib/site";
import { regenerateRecoveryCodes, remainingRecoveryCodes } from "~/lib/twofactor.server";

export async function loader({ request }: Route.LoaderArgs) {
  const member = await requireMember(request);
  const slugs = await savedProductSlugs(member.id);
  const saved = slugs.length
    ? await all<{ slug: string; name: string }>(
        `SELECT slug, name FROM products WHERE published = 1 AND slug IN (${slugs.map(() => "?").join(",")})`,
        ...slugs,
      )
    : [];
  return { member, saved, minLength: PASSWORD_MIN_LENGTH, recoveryLeft: await remainingRecoveryCodes(member.id, "member") };
}

export async function action({ request }: Route.ActionArgs) {
  const member = await requireMember(request);
  const form = await request.formData();
  const intent = form.get("intent");
  const text = (key: string) => String(form.get(key) ?? "");

  if (intent === "profile") {
    const result = await updateProfile(member, { name: text("name"), launchUpdates: form.get("launchUpdates") === "on" });
    if (!result.ok) return data({ errors: result.errors }, { status: 400 });
    return redirect("/account?saved=1");
  }
  if (intent === "password") {
    const result = await changeMemberPassword(request, member, { current: text("current"), next: text("next"), confirm: text("confirm") });
    if (!result.ok) return data({ errors: result.errors }, { status: 400 });
    return redirect("/account?password=1", { headers: { "Set-Cookie": result.cookie } });
  }
  if (intent === "recovery-new") {
    const confirmed = await confirmMemberPassword(member.id, text("recoveryPassword"));
    if (!confirmed.ok) return data({ errors: { recoveryPassword: confirmed.message } as Record<string, string> }, { status: 400 });
    const codes = await regenerateRecoveryCodes(member.id, "member");
    return data({ recoveryCodes: codes ?? [] });
  }
  if (intent === "everywhere") {
    await endAllMemberSessions(member.id);
    return redirect("/account/sign-in", { headers: { "Set-Cookie": await signOutMember(request) } });
  }
  if (intent === "delete") {
    if (form.get("confirmDelete") !== "on") return data({ errors: { confirmDelete: "Tick the box to confirm." } as Record<string, string> }, { status: 400 });
    const result = await deleteOwnAccount(member, text("deletePassword"));
    if (!result.ok) return data({ errors: result.errors }, { status: 400 });
    return redirect("/account/sign-in?deleted=1", { headers: { "Set-Cookie": await signOutMember(request) } });
  }
  return data({ errors: { form: "Unknown request." } as Record<string, string> }, { status: 400 });
}

export function meta() {
  return [{ title: `Your account | ${SITE.name}` }, { name: "robots", content: "noindex" }];
}

export default function AccountHome({ loaderData, actionData }: Route.ComponentProps) {
  const { member, saved, minLength, recoveryLeft } = loaderData;
  const [params] = useSearchParams();
  const busy = useNavigation().state === "submitting";
  const result = actionData as { errors?: Record<string, string>; recoveryCodes?: string[] } | undefined;
  const errors = result?.errors;
  return (
    <AccountShell wide title={`Hi, ${member.name.split(" ")[0]}`} intro={<p>{member.email}</p>}>
      {params.get("welcome") === "1" ? <Status kind="ok" title="Your email is confirmed">Welcome to {SITE.name}. Your account is ready.</Status> : null}
      {params.get("reset") === "1" || params.get("password") === "1" ? (
        <Status kind="ok" title="Password changed">You were signed out on every other device.</Status>
      ) : null}
      {params.get("saved") === "1" ? <Status kind="ok">Saved.</Status> : null}
      {errors?.form ? <Status kind="error">{errors.form}</Status> : null}
      {params.get("recovery") === "used" ? (
        <Status kind="error" title="You used a recovery code">That code is used up; {recoveryLeft} remain. Make new ones below once you can.</Status>
      ) : null}

      <section className="acct__section" aria-labelledby="acct-profile">
        <h2 id="acct-profile">Profile</h2>
        <Form method="post" className="form">
          <input type="hidden" name="intent" value="profile" />
          <Field name="name" label="Your name" autoComplete="name" defaultValue={member.name} errors={errors} maxLength={80} />
          <CheckField name="launchUpdates" defaultChecked={member.launchUpdates}>
            Email me launch news and updates.
          </CheckField>
          <div className="acct__row">
            <button type="submit" className="btn btn--neon" disabled={busy}>Save</button>
          </div>
        </Form>
      </section>

      <section className="acct__section" aria-labelledby="acct-saved">
        <h2 id="acct-saved">Saved products</h2>
        {saved.length ? (
          <ul className="acct__saved">
            {saved.map((p) => (
              <li key={p.slug}>
                <Link to={`/products/${p.slug}`}>{p.name}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="acct__muted">
            Nothing saved yet. When products are published, use “Save” on any product page to keep it here.{" "}
            <Link to="/products">See the planned products</Link>.
          </p>
        )}
      </section>

      <section className="acct__section" aria-labelledby="acct-twostep">
        <h2 id="acct-twostep">Two-step sign-in</h2>
        <p className="acct__muted">
          On. Signing in and resetting your password ask for the code from Authy (or your authenticator app). {recoveryLeft} recovery{" "}
          {recoveryLeft === 1 ? "code" : "codes"} left. Lost your phone and your recovery codes? <Link to="/contact">Contact us</Link> to reset it.
        </p>
        {result?.recoveryCodes ? (
          <>
            <Status kind="ok" title="New recovery codes">Save these now; they are shown only once. The old ones no longer work.</Status>
            <ol className="acct__codes">
              {result.recoveryCodes.map((c) => (
                <li key={c}>
                  <code>{c}</code>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <Form method="post" className="form">
            <input type="hidden" name="intent" value="recovery-new" />
            <Field name="recoveryPassword" label="Your password, to make new recovery codes" type="password" autoComplete="current-password" errors={errors} />
            <div className="acct__row">
              <button type="submit" className="btn btn--glass" disabled={busy}>Make new recovery codes</button>
            </div>
          </Form>
        )}
      </section>

      <section className="acct__section" aria-labelledby="acct-password">
        <h2 id="acct-password">Password</h2>
        <Form method="post" className="form">
          <input type="hidden" name="intent" value="password" />
          <Field name="current" label="Current password" type="password" autoComplete="current-password" errors={errors} />
          <div className="form__row form__row--2">
            <Field name="next" label="New password" type="password" autoComplete="new-password" errors={errors} help={`At least ${minLength} characters.`} />
            <Field name="confirm" label="New password again" type="password" autoComplete="new-password" errors={errors} />
          </div>
          <div className="acct__row">
            <button type="submit" className="btn btn--glass" disabled={busy}>Change password</button>
          </div>
        </Form>
      </section>

      <section className="acct__section" aria-labelledby="acct-devices">
        <h2 id="acct-devices">Sign out</h2>
        <div className="acct__row">
          <Form method="post" action="/account/sign-out">
            <button type="submit" className="btn btn--glass">Sign out</button>
          </Form>
          <Form method="post">
            <input type="hidden" name="intent" value="everywhere" />
            <button type="submit" className="btn btn--glass">Sign out on every device</button>
          </Form>
        </div>
      </section>

      <section className="acct__section" aria-labelledby="acct-data">
        <h2 id="acct-data">Your data</h2>
        <p className="acct__muted">
          Download everything we store about your account, or delete it. Deleting removes your account, saved products and
          sign-ins for good. See the <Link to="/legal/privacy">Privacy Policy</Link>.
        </p>
        <div className="acct__row">
          <a className="btn btn--glass" href="/account/data" download>
            Download my data
          </a>
        </div>
        <Form method="post" className="form">
          <input type="hidden" name="intent" value="delete" />
          <Field name="deletePassword" label="Your password, to delete the account" type="password" autoComplete="current-password" errors={errors} />
          <CheckField name="confirmDelete" errors={errors}>
            I understand this cannot be undone.
          </CheckField>
          <div className="acct__row">
            <button type="submit" className="btn btn--glass acct__danger" disabled={busy}>Delete my account</button>
          </div>
        </Form>
      </section>
    </AccountShell>
  );
}
