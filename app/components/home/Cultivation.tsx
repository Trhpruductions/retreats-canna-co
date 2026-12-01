// Homepage "Cultivation": split media. On one side a sunset sky over the
// mountains with an unplaced pin (no site has been chosen); on the other the
// plain status of location, production and legislation.

import { Link } from "react-router";
import { ArrowRight, MapPin } from "lucide-react";

import { Paragraphs, RichLine, StageNotice } from "~/components/blocks";
import { MountainScene } from "~/components/scene/MountainScene";
import type { HomeContent } from "~/content/home";

export function Cultivation({ c }: { c: HomeContent }) {
  const status = [
    { label: "Operating location", value: "Under evaluation" },
    { label: "Production plans", value: "Under evaluation" },
    { label: "Legislation", value: "Monitoring pending Texas legislation" },
  ];

  return (
    <section id="cultivation" className="section home-grow" aria-labelledby="cultivation-title">
      <div className="container home-grow__grid">
        <div className="home-grow__media" data-reveal="left">
          <MountainScene variant="band" />
          <div className="home-grow__pin" aria-hidden="true">
            <span className="home-grow__ping" />
            <MapPin />
          </div>
          <p className="glass home-grow__tag">
            <span className="mono">Site</span>
            Not chosen yet
          </p>
        </div>

        <div className="home-grow__copy">
          <h2 id="cultivation-title" className="display-m home-grow__title" data-reveal>
            <RichLine text={c.cultivationTitle} />
          </h2>
          <div data-reveal>
            <Paragraphs text={c.cultivationLede} className="lead" />
            <Paragraphs text={c.cultivationBody} className="home-grow__body" />
          </div>

          <dl className="home-grow__status" data-reveal>
            {status.map((row) => (
              <div key={row.label} className="home-grow__row">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>

          <div className="home-grow__foot" data-reveal>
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
