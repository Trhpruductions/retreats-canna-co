// Homepage "Development": the five catalog stages as a lit rail (a swipeable
// row on phones), and the one rule that governs them.

import { Paragraphs, RichLine } from "~/components/blocks";
import type { HomeContent } from "~/content/home";
import { DEV_STATUSES, DEV_STATUS_LABELS, DEV_STATUS_NOTES } from "~/lib/types";

export function Development({ c }: { c: HomeContent }) {
  return (
    <section id="development" className="section home-dev" aria-labelledby="development-title">
      <div className="container">
        <div className="home-dev__head">
          <h2 id="development-title" className="display-m home-dev__title" data-reveal>
            <RichLine text={c.developmentTitle} />
          </h2>
          <div className="home-dev__intro" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
            <Paragraphs text={c.developmentLede} className="lead" />
            <Paragraphs text={c.developmentBody} className="home-dev__body" />
          </div>
        </div>

        <ol className="home-rail" aria-label="The five development stages, in order" tabIndex={0}>
          {DEV_STATUSES.map((status, i) => (
            <li
              key={status}
              className="home-rail__step"
              data-reveal
              style={{ "--n": i, "--reveal-i": i } as React.CSSProperties}
            >
              <span className="home-rail__bar" aria-hidden="true" />
              <p className="mono home-rail__num">
                {i + 1}/{DEV_STATUSES.length}
              </p>
              <h3 className="home-rail__label">{DEV_STATUS_LABELS[status]}</h3>
              <p className="home-rail__note">{DEV_STATUS_NOTES[status]}</p>
            </li>
          ))}
        </ol>

        <p className="title home-dev__rule" data-reveal>
          <RichLine text={c.developmentRule} />
        </p>
      </div>
    </section>
  );
}
