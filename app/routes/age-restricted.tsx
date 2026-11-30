import { Link } from "react-router";

import type { Route } from "./+types/age-restricted";
import { Emblem, EMBLEM_ALT } from "~/components/Emblem";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({ matches, path: "/age-restricted", title: "Adults only", noindex: true });
}

/** Shown to visitors who answer "No" at the age check. */
export default function AgeRestricted() {
  return (
    <main className="error-page">
      <Emblem className="error-page__emblem" width={280} alt={EMBLEM_ALT} priority />
      <p className="eyebrow eyebrow--plain eyebrow--center">Adults only</p>
      <h1 className="h-serif">This website is for adults {SITE.minimumAge} and older.</h1>
      <p className="lede">
        {SITE.name} shares information about a hemp and cannabis company in development. If you are not yet{" "}
        {SITE.minimumAge}, please come back when you are.
      </p>
      <Link to="/" className="btn btn--ghost" reloadDocument>
        I answered by mistake
      </Link>
    </main>
  );
}
