// /legal: the five legal documents as large link rows, each with a one-line
// summary, and a note on their status (working draft until reviewed).

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/index";
import { PageHero } from "~/components/blocks";
import { DraftBanner } from "~/components/legal/LegalDocument";
import { LEGAL_DOCS } from "~/components/legal/documents";
import { LEGAL_FACTS } from "~/content/legal-facts";
import { getPublicSettings } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";
import { formatDate } from "~/lib/types";
import "~/styles/pages/legal.css";
import "~/styles/pages/legal-index.css";

export async function loader() {
  const { legalReviewed } = await getPublicSettings();
  return { legalReviewed: Boolean(legalReviewed) };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/legal",
    title: "Legal",
    description:
      "The Retreats Canna Co. Privacy Policy, Terms and Conditions, Website Disclaimer, Age Verification and Regulatory Disclosures.",
  });
}

export default function LegalIndex({ loaderData }: Route.ComponentProps) {
  return (
    <div className="legal-page">
      <PageHero
        eyebrow="Legal"
        title="The fine print, *in plain English.*"
        lede="Five short documents on how this website works today and where the company stands."
      >
        <p className="legal-chips">
          <span className="chip chip--plain">
            Updated <time dateTime={LEGAL_FACTS.lastUpdated}>{formatDate(LEGAL_FACTS.lastUpdated)}</time>
          </span>
          <span className="chip chip--plain">{loaderData.legalReviewed ? "Reviewed" : "Working draft"}</span>
          <span className="chip chip--plain">Adults {SITE.minimumAge}+</span>
        </p>
        {loaderData.legalReviewed ? null : <DraftBanner />}
      </PageHero>

      <section className="section section--tight section--ink" aria-labelledby="legal-register-title">
        <div className="container">
          <h2 id="legal-register-title" className="visually-hidden">
            Legal documents
          </h2>
          <ul className="legal-register">
            {LEGAL_DOCS.map((doc, i) => (
              <li key={doc.slug} data-reveal style={{ "--reveal-i": Math.min(i, 3) } as React.CSSProperties}>
                <Link to={doc.path} className="legal-register__link" viewTransition>
                  <span className="legal-register__title">{doc.title}</span>
                  <span className="legal-register__summary">{doc.summary}</span>
                  <span className="legal-register__go" aria-hidden="true">
                    <ArrowUpRight />
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <div className="legal-index__note glass" data-reveal>
            <p>
              {SITE.name} is a brand in development. It sells nothing, holds no licence and operates no facility. These
              documents are written to match that, and to describe exactly what this website does with the little
              information it receives.
            </p>
            <p>
              Questions about any of them can be sent through the <Link to="/contact">contact form</Link>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
