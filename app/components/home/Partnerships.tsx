// Homepage section 06: an invitation to the industry, with the seven kinds of
// people the company wants to hear from set as a stepped index.

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import { Paragraphs, SectionHeading } from "~/components/blocks";
import type { HomeContent } from "~/content/home";

const WANTED = [
  "Licensed manufacturers",
  "Cultivators",
  "Agricultural suppliers",
  "Packaging companies",
  "Testing laboratories",
  "Distribution partners",
  "Industry professionals",
];

export function Partnerships({ c }: { c: HomeContent }) {
  return (
    <section id="partnerships" className="section section--char home-partners" aria-labelledby="partnerships-title">
      <div className="container home-partners__grid">
        <div className="home-partners__copy">
          <SectionHeading num="06" eyebrow="Industry partnerships" title={c.partnershipsTitle} lede={c.partnershipsLede} id="partnerships-title" />
          <div className="btn-row btn-row--stack" data-reveal>
            <Link to="/partnerships#inquiry" className="btn btn--neon" viewTransition>
              Start a partnership inquiry
              <ArrowUpRight aria-hidden="true" />
            </Link>
            <Link to="/investors" className="btn btn--gold" viewTransition>
              Investor and business inquiries
            </Link>
          </div>
          <div className="home-partners__note" data-reveal>
            <Paragraphs text={c.partnershipsNote} />
          </div>
        </div>

        <div className="home-partners__index">
          <h3 className="home-partners__index-title" data-reveal="fade">
            We want to hear from
          </h3>
          <ol className="home-wanted">
            {WANTED.map((who, i) => (
              <li key={who} className="home-wanted__item" data-reveal style={{ "--i": i, "--reveal-i": i } as React.CSSProperties}>
                <span className="home-wanted__num" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="home-wanted__who">{who}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
