// /launch-list: where the "Get notified at launch" form sends. Forms elsewhere
// post here in the background and show the result in place; without scripts
// the visitor lands here and sees the same result, with the form again if
// something needs fixing. Visited directly, it shows the form on its own:
// one short, colourful screen with the signup beside the headline.

import { data, Link } from "react-router";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/launch-list";
import { LaunchSignup } from "~/components/LaunchSignup";
import { handleLaunchSignup } from "~/lib/launch.server";
import { pageMeta } from "~/lib/meta";

import "~/styles/launch.css";

export async function action({ request }: Route.ActionArgs) {
  const { result, status } = await handleLaunchSignup(request);
  return data(result, { status });
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({ matches, path: "/launch-list", title: "Launch list", noindex: true });
}

export default function LaunchListPage({ actionData }: Route.ComponentProps) {
  const joined = actionData?.status === "joined";
  const failed = actionData !== undefined && !joined;

  return (
    <section className={`launch-page${joined ? " launch-page--done" : ""}`} aria-labelledby="launch-page-title">
      <span className="launch-page__light" aria-hidden="true" />
      <div className="container launch-page__grid">
        <div className="launch-page__copy">
          <h1 id="launch-page-title" className="display-xl launch-page__title">
            {joined ? (
              <>
                Check your <span className="spray">email.</span>
              </>
            ) : failed ? (
              <>
                Not added <span className="spray">yet.</span>
              </>
            ) : (
              <>
                Hear it <span className="spray">first.</span>
              </>
            )}
          </h1>
          <p className="lead launch-page__lede">
            {joined
              ? "We sent a link to confirm it is you. Click it and you are on the list; until then your address is not added. Nothing arrives? Look in Spam and Promotions."
              : failed
                ? "Your address has not been added yet. The note in the form says what to change."
                : "Pick your topics and confirm you are 21 or older. We will write only about those."}
          </p>
          {joined ? (
            <div className="btn-row btn-row--stack">
              <Link to="/products" className="btn btn--neon" viewTransition>
                See the catalog
                <ArrowUpRight aria-hidden="true" />
              </Link>
              <Link to="/" className="btn btn--glass" viewTransition>
                <ArrowLeft aria-hidden="true" />
                Back to the homepage
              </Link>
            </div>
          ) : null}
        </div>

        {joined ? null : (
          <div className="launch-page__form">
            <LaunchSignup
              placement="page"
              layout="panel"
              headingLevel={2}
              title="Your signup."
              text="An email address and the consent box are all it takes. Topics are optional."
              result={actionData}
            />
          </div>
        )}
      </div>
    </section>
  );
}
