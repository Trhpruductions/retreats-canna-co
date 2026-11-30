// Homepage section 07: Retreats Fam and Tree Fam, set as a large two-line
// lockup with a brush accent, and the links to the community page and to the
// wider Retreats site.

import { Link } from "react-router";
import { ArrowRight, ArrowUpRight } from "lucide-react";

import { Paragraphs, SectionHeading } from "~/components/blocks";
import type { HomeContent } from "~/content/home";
import { SITE } from "~/lib/site";

export function Community({ c }: { c: HomeContent }) {
  return (
    <section id="community" className="section section--ink home-fam" aria-labelledby="community-title">
      <div className="container home-fam__grid">
        <div className="home-fam__lockup" data-reveal="left">
          <span className="home-fam__glow" aria-hidden="true" />
          <p className="h-display home-fam__names">
            <span>Retreats Fam</span>
            <span className="home-fam__amp" aria-hidden="true">
              &amp;
            </span>
            <span className="visually-hidden"> and </span>
            <span className="gold-text">Tree Fam</span>
          </p>
          <p className="brush home-fam__brush">One community.</p>
        </div>

        <div className="home-fam__copy">
          <SectionHeading num="07" eyebrow="Community" title={c.communityTitle} lede={c.communityLede} id="community-title" />
          <div className="prose" data-reveal>
            <Paragraphs text={c.communityBody} />
          </div>
          <div className="home-fam__links" data-reveal>
            <Link to="/community" className="btn btn--gold" viewTransition>
              Meet the community
              <ArrowRight aria-hidden="true" />
            </Link>
            <a href={SITE.sister.url} className="link-arrow" target="_blank" rel="noopener noreferrer">
              Visit {SITE.sister.name}
              <ArrowUpRight aria-hidden="true" />
              <span className="visually-hidden">(opens in a new tab)</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
