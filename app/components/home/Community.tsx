// Homepage "Community": a full magenta-to-violet panel with Retreats Fam and
// Tree Fam set huge, a short line about each, and the way in.

import { Link } from "react-router";
import { ArrowRight, ArrowUpRight } from "lucide-react";

import { Paragraphs, RichLine } from "~/components/blocks";
import type { HomeContent } from "~/content/home";
import { SITE } from "~/lib/site";

export function Community({ c }: { c: HomeContent }) {
  return (
    <section id="community" className="section section--tight home-fam" aria-labelledby="community-title">
      <div className="container">
        <div className="home-fam__panel" data-reveal>
          <span className="home-fam__smoke" aria-hidden="true" />
          <p className="display-xl home-fam__names" aria-hidden="true">
            <span>Retreats Fam.</span>
            <span>Tree Fam.</span>
          </p>

          <div className="home-fam__copy">
            <h2 id="community-title" className="title home-fam__title">
              <RichLine text={c.communityTitle} />
            </h2>
            <Paragraphs text={c.communityLede} className="home-fam__lede" />
            <Paragraphs text={c.communityBody} className="home-fam__body" />
            <div className="btn-row btn-row--stack home-fam__actions">
              <Link to="/community" className="btn home-fam__primary" viewTransition>
                Meet the community
                <ArrowRight aria-hidden="true" />
              </Link>
              <a href={SITE.sister.url} className="btn home-fam__secondary" target="_blank" rel="noopener noreferrer">
                Visit {SITE.sister.name}
                <ArrowUpRight aria-hidden="true" />
                <span className="visually-hidden">(opens in a new tab)</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
