// /legal: the register of the five legal documents, each with a one-line
// summary, and a note on their status (working draft until reviewed).

import { Link } from "react-router";
import { ArrowRight } from "lucide-react";

import type { Route } from "./+types/index";
import { ClosingCta, PageHero } from "~/components/blocks";
import { DraftBanner } from "~/components/legal/LegalDocument";
import { LEGAL_DOCS } from "~/components/legal/documents";
import { LEGAL_FACTS } from "~/content/legal-facts";
import { getPublicSettings } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";
import { formatDate } from "~/lib/types";
import "~/styles/pages/legal.css";

export async function loader() {
  const { legalReviewed } = await getPublicSettings();
  return { legalReviewed };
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
    <>
      <PageHero
        eyebrow="Legal"
        title="The fine print, *in plain English.*"
        lede="Five short documents that describe how this website works today and where the company stands."
      >
        {loaderData.legalReviewed ? null : <DraftBanner />}
      </PageHero>

      <section className="section section--ink" aria-labelledby="legal-register-title">
        <div className="container legal-index">
          <div>
            <h2 id="legal-register-title" className="visually-hidden">
              Legal documents
            </h2>
            <ol className="legal-register">
              {LEGAL_DOCS.map((doc, i) => (
                <li key={doc.slug} className="legal-register__item" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                  <Link to={doc.path} className="legal-register__link" viewTransition>
                    <span className="legal-register__num" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="legal-register__title">
                      {doc.title}
                      <ArrowRight aria-hidden="true" />
                    </span>
                    <span className="legal-register__summary">{doc.summary}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>

          <aside className="legal-index__aside" aria-label="About these documents">
            <p className="legal-updated">
              <span className="legal-updated__label">Last updated</span>{" "}
              <time dateTime={LEGAL_FACTS.lastUpdated}>{formatDate(LEGAL_FACTS.lastUpdated)}</time>
            </p>
            <div className="legal-index__note">
              <p>
                {SITE.name} is a brand in development. It sells nothing, holds no licence and operates no facility. These
                documents are written to match that, and to describe exactly what this website does with the little
                information it receives.
              </p>
              <p>
                Questions about any of them can be sent through the <Link to="/contact">contact form</Link>.
              </p>
            </div>
          </aside>
        </div>
      </section>

      <ClosingCta
        title="Questions about *these documents?*"
        text="Send us a message through the contact form and choose General inquiry."
        primary={{ label: "Contact us", to: "/contact" }}
        secondary={{ label: "About the company", to: "/about" }}
      />
    </>
  );
}
