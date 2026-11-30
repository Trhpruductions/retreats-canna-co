import { useEffect, useRef } from "react";
import { Form, Link, useLocation } from "react-router";

import { Emblem, EMBLEM_ALT } from "~/components/Emblem";
import { SITE } from "~/lib/site";

/**
 * Asks first-time visitors to confirm their age before using the site.
 *
 * The answer is posted to /age-check, which remembers a "yes" in a cookie for
 * 30 days. It is an ordinary form, so it works before scripts load and with
 * scripts turned off. The page content stays in the HTML behind the panel
 * (search engines can still read it) but is made inert while the panel is up.
 */
export function AgeGate() {
  const location = useLocation();
  const yesRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    yesRef.current?.focus();
    document.documentElement.classList.add("is-gated");
    return () => document.documentElement.classList.remove("is-gated");
  }, []);

  return (
    <div className="gate" role="dialog" aria-modal="true" aria-labelledby="gate-title" aria-describedby="gate-text">
      <div className="gate__panel">
        <Emblem className="gate__emblem" width={260} alt={EMBLEM_ALT} priority />
        <p className="eyebrow eyebrow--plain eyebrow--center">Adults only</p>
        <h2 id="gate-title" className="h-serif h-serif--sm gate__title">
          Are you {SITE.minimumAge} or older?
        </h2>
        <p id="gate-text" className="gate__text">
          This website shares information about a hemp and cannabis company in development. It is intended only for
          adults of legal age. No products are sold here.
        </p>
        <Form method="post" action="/age-check" className="gate__actions" reloadDocument>
          <input type="hidden" name="returnTo" value={`${location.pathname}${location.search}`} />
          <button ref={yesRef} type="submit" name="answer" value="yes" className="btn btn--neon">
            Yes, I am {SITE.minimumAge}+
          </button>
          <button type="submit" name="answer" value="no" className="btn btn--ghost">
            No, I am not
          </button>
        </Form>
        <p className="gate__fine">
          By entering you agree to our <Link to="/legal/terms">Terms</Link> and{" "}
          <Link to="/legal/privacy">Privacy Policy</Link>. We remember your answer on this device for 30 days.
        </p>
      </div>
    </div>
  );
}
