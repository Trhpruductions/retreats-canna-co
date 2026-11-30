// Homepage section 04: the five catalog stages drawn as a climb, from a line
// on the plan to cleared for publication, and the rule that governs them.

import { Paragraphs, RichLine, SectionHeading } from "~/components/blocks";
import type { HomeContent } from "~/content/home";
import { DEV_STATUSES, DEV_STATUS_LABELS, DEV_STATUS_NOTES } from "~/lib/types";

export function Development({ c }: { c: HomeContent }) {
  return (
    <section id="development" className="section section--char home-dev" aria-labelledby="development-title">
      <div className="container">
        <div className="home-dev__top">
          <SectionHeading num="04" eyebrow="Product development" title={c.developmentTitle} lede={c.developmentLede} id="development-title" />
          <div className="prose home-dev__body" data-reveal>
            <Paragraphs text={c.developmentBody} />
          </div>
        </div>

        <ol className="home-climb" aria-label="The five development stages, in order">
          {DEV_STATUSES.map((status, i) => (
            <li
              key={status}
              className="home-climb__step"
              data-status={status}
              data-reveal
              style={{ "--n": i, "--reveal-i": i } as React.CSSProperties}
            >
              <span className="home-climb__node" aria-hidden="true" />
              <p className="home-climb__num">
                Stage <span>{String(i + 1).padStart(2, "0")}</span>
              </p>
              <h3 className="h-label home-climb__label">{DEV_STATUS_LABELS[status]}</h3>
              <p className="home-climb__note">{DEV_STATUS_NOTES[status]}</p>
            </li>
          ))}
        </ol>

        <p className="h-serif h-serif--sm home-dev__rule" data-reveal>
          <RichLine text={c.developmentRule} />
        </p>
      </div>
    </section>
  );
}
