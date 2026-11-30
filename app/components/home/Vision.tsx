// Homepage section 02: the long-term direction, the four things every plan is
// measured against, and the owner's line set large.

import { Paragraphs, RichLine, SectionHeading } from "~/components/blocks";
import type { HomeContent } from "~/content/home";

export function Vision({ c }: { c: HomeContent }) {
  const pillars = [
    { title: c.visionPillar1Title, text: c.visionPillar1Text },
    { title: c.visionPillar2Title, text: c.visionPillar2Text },
    { title: c.visionPillar3Title, text: c.visionPillar3Text },
    { title: c.visionPillar4Title, text: c.visionPillar4Text },
  ];

  return (
    <section id="vision" className="section section--char home-vision" aria-labelledby="vision-title">
      <div className="container">
        <div className="home-vision__grid">
          <div className="home-vision__intro">
            <SectionHeading num="02" eyebrow="Our vision" title={c.visionTitle} lede={c.visionLede} id="vision-title" />
            <div className="prose" data-reveal>
              <Paragraphs text={c.visionBody} />
            </div>
          </div>

          <ol className="home-pillars">
            {pillars.map((pillar, i) => (
              <li key={i} className="home-pillars__item" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <span className="home-pillars__num" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3 className="h-label home-pillars__title">{pillar.title}</h3>
                  <Paragraphs text={pillar.text} className="home-pillars__text" />
                </div>
              </li>
            ))}
          </ol>
        </div>

        <hr className="rule-sunset home-vision__rule" />
        <p className="h-display home-vision__motto" data-reveal>
          <RichLine text={c.visionMotto} />
        </p>
      </div>
    </section>
  );
}
