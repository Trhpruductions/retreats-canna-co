// Homepage "Who we are": one big statement, a short introduction and three
// colour tiles with the plain facts (family, stage, age).

import { Paragraphs, RichLine } from "~/components/blocks";
import type { HomeContent } from "~/content/home";
import { SITE } from "~/lib/site";

export function Welcome({ c }: { c: HomeContent }) {
  const facts = [
    { tone: "violet", big: SITE.sister.name, small: "Part of the family" },
    { tone: "neon", big: "Early days", small: "In development" },
    { tone: "magenta", big: `${SITE.minimumAge}+`, small: "Adults only" },
  ] as const;

  return (
    <section id="welcome" className="section home-who" aria-labelledby="welcome-title">
      <div className="container">
        <h2 id="welcome-title" className="display-l home-who__title" data-reveal>
          <RichLine text={c.welcomeTitle} />
        </h2>

        <div className="home-who__grid">
          <div className="home-who__text" data-reveal>
            <Paragraphs text={c.welcomeLede} className="lead" />
            <Paragraphs text={c.welcomeBody} className="home-who__body" />
          </div>

          <ul className="home-who__facts" aria-label={`${SITE.name} at a glance`}>
            {facts.map((fact, i) => (
              <li
                key={fact.small}
                className={`tile tile--${fact.tone} home-who__fact`}
                data-reveal
                style={{ "--reveal-i": i } as React.CSSProperties}
              >
                <span className="home-who__fact-big">{fact.big}</span>
                <span className="home-who__fact-small">{fact.small}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
