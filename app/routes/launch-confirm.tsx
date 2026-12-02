// /launch-list/confirm?token=…: confirm a launch-list address from the emailed
// link. Opening the link only shows a button; the press confirms. Some mail
// apps open links on their own to scan them, and that must not confirm.

import { data, Form, Link, useNavigation } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/launch-confirm";
import { confirmLaunchSignup, launchLinkIsValid } from "~/lib/launch.server";
import { SITE } from "~/lib/site";

import "~/styles/launch.css";

export async function loader({ request }: Route.LoaderArgs) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  return { token, valid: await launchLinkIsValid(token) };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const ok = await confirmLaunchSignup(String(form.get("token") ?? ""));
  return data({ confirmed: ok }, { status: ok ? 200 : 400 });
}

export function meta() {
  return [{ title: `Confirm the launch list | ${SITE.name}` }, { name: "robots", content: "noindex" }, { name: "referrer", content: "same-origin" }];
}

export default function LaunchConfirm({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const confirmed = actionData?.confirmed === true;
  const failed = actionData?.confirmed === false || (!actionData && !loaderData.valid);

  return (
    <section className={`launch-page${confirmed ? " launch-page--done" : ""}`} aria-labelledby="launch-confirm-title">
      <span className="launch-page__light" aria-hidden="true" />
      <div className="container launch-page__grid">
        <div className="launch-page__copy">
          <h1 id="launch-confirm-title" className="display-xl launch-page__title">
            {confirmed ? (
              <>
                You are <span className="spray">on the list.</span>
              </>
            ) : failed ? (
              <>
                This link has <span className="spray">expired.</span>
              </>
            ) : (
              <>
                One last <span className="spray">click.</span>
              </>
            )}
          </h1>
          <p className="lead launch-page__lede">
            {confirmed
              ? "Thank you. We will email you only about the topics you chose. Ask to be removed at any time."
              : failed
                ? "It was already used or is more than 7 days old. If you already confirmed, you are on the list. Otherwise, sign up again for a fresh link."
                : "Confirm it was you who asked to join, and we will add this address to the launch list."}
          </p>
          <div className="btn-row btn-row--stack">
            {!confirmed && !failed ? (
              <Form method="post">
                <input type="hidden" name="token" value={loaderData.token} />
                <button type="submit" className="btn btn--neon" disabled={busy}>
                  {busy ? "Confirming…" : "Yes, add me to the list"}
                  <ArrowUpRight aria-hidden="true" />
                </button>
              </Form>
            ) : failed ? (
              <Link to="/launch-list" className="btn btn--neon" viewTransition>
                Sign up again
                <ArrowUpRight aria-hidden="true" />
              </Link>
            ) : (
              <Link to="/products" className="btn btn--neon" viewTransition>
                See the catalog
                <ArrowUpRight aria-hidden="true" />
              </Link>
            )}
            <Link to="/" className="btn btn--glass" viewTransition>
              Back to the homepage
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
