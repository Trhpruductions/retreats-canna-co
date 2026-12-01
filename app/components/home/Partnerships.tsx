// Homepage "Partnerships": a big invitation to the industry and a wall of the
// seven kinds of people the company wants to hear from, lit cyan and green.

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import { Paragraphs, RichLine } from "~/components/blocks";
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
    <section id="partnerships" className="section home-partners" aria-labelledby="partnerships-title">
      <span className="home-partners__light" aria-hidden="true" />
      <div className="container">
        <div className="home-partners__head">
          <h2 id="partnerships-title" className="display-l home-partners__title" data-reveal>
            <RichLine text={c.partnershipsTitle} />
          </h2>
          <Paragraphs text={c.partnershipsLede} className="lead home-partners__lede" />
        </div>

        <h3 className="visually-hidden">We want to hear from</h3>
        <ul className="home-wanted">
          {WANTED.map((who, i) => (
            <li
              key={who}
              className="home-wanted__item"
              data-reveal
              style={{ "--i": i, "--reveal-i": i } as React.CSSProperties}
            >
              {who}
            </li>
          ))}
        </ul>

        <div className="home-partners__actions" data-reveal>
          <div className="btn-row btn-row--stack">
            <Link to="/partnerships#inquiry" className="btn btn--neon" viewTransition>
              Start a partnership inquiry
              <ArrowUpRight aria-hidden="true" />
            </Link>
            <Link to="/investors" className="btn btn--glass" viewTransition>
              Investor and business inquiries
            </Link>
          </div>
          <Paragraphs text={c.partnershipsNote} className="home-partners__note" />
        </div>
      </div>
    </section>
  );
}
