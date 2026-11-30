// Homepage section 05: future cultivation and production. The drawn survey
// sheet shows a site that has not been chosen: contour lines, an undecided
// boundary and blank coordinates.

import { Link } from "react-router";
import { ArrowRight } from "lucide-react";

import { Paragraphs, SectionHeading, StageNotice } from "~/components/blocks";
import type { HomeContent } from "~/content/home";

const BLOB = "M0-100C60-110 120-60 115 5 110 70 50 105-10 100-75 95-120 50-112-15-105-70-55-95 0-100Z";

function SurveySheet() {
  return (
    <div className="home-survey" data-reveal="left">
      <svg viewBox="0 0 520 420" className="home-survey__map" aria-hidden="true" focusable="false" fill="none">
        <g stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke">
          {[0.34, 0.62, 0.92, 1.24, 1.58, 1.94, 2.32].map((s, i) => (
            <path key={`a${s}`} d={BLOB} transform={`translate(190 230) rotate(${i * 7}) scale(${s})`} opacity={0.5 - i * 0.055} vectorEffect="non-scaling-stroke" />
          ))}
          {[0.3, 0.56, 0.86, 1.2].map((s, i) => (
            <path key={`b${s}`} d={BLOB} transform={`translate(402 118) rotate(${150 + i * 9}) scale(${s})`} opacity={0.42 - i * 0.07} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
        <rect className="home-survey__site" x="236" y="150" width="150" height="112" transform="rotate(-8 311 206)" />
        <g className="home-survey__mark">
          <circle className="home-survey__ping" cx="311" cy="206" r="26" />
          <circle cx="311" cy="206" r="4" />
          <path d="M311 176v18M311 218v18M281 206h18M323 206h18" />
        </g>
      </svg>
      <p className="home-survey__tag home-survey__tag--top">Survey sheet · Not to scale</p>
      <div className="home-survey__legend">
        <dl className="home-survey__coords">
          <div>
            <dt>Lat</dt>
            <dd>To be decided</dd>
          </div>
          <div>
            <dt>Long</dt>
            <dd>To be decided</dd>
          </div>
        </dl>
        <p className="home-survey__tag home-survey__tag--site">Site boundary: not decided</p>
      </div>
    </div>
  );
}

export function Cultivation({ c }: { c: HomeContent }) {
  return (
    <section id="cultivation" className="section section--ink home-cult" aria-labelledby="cultivation-title">
      <div className="container home-cult__grid">
        <SurveySheet />

        <div className="home-cult__copy">
          <SectionHeading num="05" eyebrow="Cultivation & production" title={c.cultivationTitle} lede={c.cultivationLede} id="cultivation-title" />
          <div className="prose" data-reveal>
            <Paragraphs text={c.cultivationBody} />
          </div>

          <dl className="home-sheet home-cult__status" data-reveal>
            <div className="home-sheet__row">
              <dt>Operating location</dt>
              <dd>Under evaluation</dd>
            </div>
            <div className="home-sheet__row">
              <dt>Production plans</dt>
              <dd>Under evaluation</dd>
            </div>
            <div className="home-sheet__row">
              <dt>Legislation</dt>
              <dd>Monitoring pending Texas legislation</dd>
            </div>
          </dl>

          <div className="home-cult__foot" data-reveal>
            <StageNotice />
            <Link to="/cultivation" className="link-arrow" viewTransition>
              Cultivation and production plans
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
