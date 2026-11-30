// Homepage section 01: who Retreats Canna Co. is, in a heading, two
// paragraphs and a short fact sheet.

import { Paragraphs, SectionHeading } from "~/components/blocks";
import type { HomeContent } from "~/content/home";
import { SITE } from "~/lib/site";

export function Welcome({ c }: { c: HomeContent }) {
  return (
    <section id="welcome" className="section section--ink home-welcome" aria-labelledby="welcome-title">
      <div className="container home-welcome__grid">
        <div>
          <SectionHeading num="01" eyebrow={`Welcome to ${SITE.name}`} title={c.welcomeTitle} id="welcome-title" />
          <div className="home-welcome__lede" data-reveal>
            <Paragraphs text={c.welcomeLede} className="lede" />
          </div>
        </div>

        <div className="home-welcome__side">
          <div className="prose" data-reveal>
            <Paragraphs text={c.welcomeBody} />
          </div>

          <dl className="home-sheet" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
            <div className="home-sheet__row">
              <dt>Company</dt>
              <dd>{SITE.name}</dd>
            </div>
            <div className="home-sheet__row">
              <dt>Part of</dt>
              <dd>The {SITE.sister.name} family</dd>
            </div>
            <div className="home-sheet__row">
              <dt>Stage</dt>
              <dd>In development</dd>
            </div>
            <div className="home-sheet__row">
              <dt>On the plan</dt>
              <dd>{SITE.plannedProducts} planned products</dd>
            </div>
            <div className="home-sheet__row">
              <dt>For</dt>
              <dd>Adults {SITE.minimumAge}+</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
