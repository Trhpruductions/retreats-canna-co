// Homepage "Vision": a bento of the long-term goal (on the aurora fill) and
// the four things every plan is measured against, then the owner's motto set
// as one huge line.

import { Paragraphs, RichLine } from "~/components/blocks";
import type { HomeContent } from "~/content/home";

export function Vision({ c }: { c: HomeContent }) {
  const pillars = [
    { title: c.visionPillar1Title, text: c.visionPillar1Text, tone: "home-pillar--magenta" },
    { title: c.visionPillar2Title, text: c.visionPillar2Text, tone: "home-pillar--green" },
    { title: c.visionPillar3Title, text: c.visionPillar3Text, tone: "tile--cyan" },
    { title: c.visionPillar4Title, text: c.visionPillar4Text, tone: "home-pillar--violet" },
  ];

  return (
    <>
      <section id="vision" className="section home-vision" aria-labelledby="vision-title">
        <div className="container">
          <div className="home-vision__bento">
            <div className="tile tile--aurora home-vision__lead" data-reveal>
              <span className="home-vision__smoke" aria-hidden="true" />
              <h2 id="vision-title" className="display-m home-vision__title">
                <RichLine text={c.visionTitle} />
              </h2>
              <Paragraphs text={c.visionLede} className="home-vision__lede" />
              <Paragraphs text={c.visionBody} className="home-vision__body" />
            </div>

            <ul className="home-vision__pillars" aria-label="What every plan is measured against" tabIndex={0}>
              {pillars.map(({ title, text, tone }, i) => (
                <li
                  key={i}
                  className={`tile home-pillar ${tone}`}
                  data-reveal
                  style={{ "--reveal-i": i + 1 } as React.CSSProperties}
                >
                  <h3 className="home-pillar__title">{title}</h3>
                  <Paragraphs text={text} className="home-pillar__text" />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="home-motto" aria-label="Our motto">
        <span className="home-motto__glow" aria-hidden="true" />
        <p className="display-xl home-motto__line container" data-reveal>
          <RichLine text={c.visionMotto} />
        </p>
      </section>
    </>
  );
}
