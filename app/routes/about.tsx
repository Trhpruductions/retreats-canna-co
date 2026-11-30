// /about: who Retreats Canna Co. is, why it was established, its mission,
// values, vision and intended roadmap, and how it relates to Retreats.
// Headlines and paragraphs come from app/content/about.ts and can be edited
// in Admin → Website content. The values and roadmap stages live here.

import type { Route } from "./+types/about";
import { ClosingCta, PageHero, Paragraphs, RichLine } from "~/components/blocks";
import { ExternalLink } from "~/components/company/ExternalLink";
import { Ledger, type LedgerItem } from "~/components/company/Ledger";
import { Emblem, EMBLEM_ALT } from "~/components/Emblem";
import { aboutContent } from "~/content/about";
import { getPageContent } from "~/lib/content.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/styles/pages/about.css";

export async function loader(_: Route.LoaderArgs) {
  return { content: await getPageContent(aboutContent) };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/about",
    title: "About Us",
    description:
      "Who Retreats Canna Co. is, why it exists, our mission, values and vision, and the path we intend to take. A brand in development.",
  });
}

const VALUES: LedgerItem[] = [
  { name: "Purpose", text: "Build a business with a clear reason to exist, and make decisions that honor it." },
  {
    name: "Responsibility",
    text: "Treat compliance, accountability and safe, responsible business practices as the foundation, not an option.",
  },
  { name: "Quality", text: "Put thoughtful work, careful standards and continuous improvement ahead of shortcuts." },
  {
    name: "Transparency",
    text: "Communicate honestly about our progress, our plans and what is still being developed.",
  },
  {
    name: "Sustainability",
    text: "Grow the people involved and the business for the long term, and look for practical ways to reduce our footprint as we go.",
  },
  {
    name: "Community",
    text: "Take part, collaborate, and build relationships on professionalism, respect and shared values.",
  },
];

/** The roadmap's four stages. `x` and `y` place each marker on the drawn trail (percent of the figure). */
const STAGES = [
  {
    name: "Foundation",
    text: "Validate the jurisdiction, the market and the business model that would be permitted. Form the company properly.",
    x: 20,
    y: 74,
  },
  {
    name: "Preparation",
    text: "Pursue the licenses the work would require. Plan facilities with qualified professionals.",
    x: 44,
    y: 55,
  },
  {
    name: "Development",
    text: "Build the systems and procedures. Prepare to launch only when everything required is in place.",
    x: 68,
    y: 33,
  },
  {
    name: "Long-term growth",
    text: "Operate, review and improve. Consider expansion only when the business is ready and authorized.",
    x: 92,
    y: 12,
  },
];

/** Section label with its number, as on every other page. */
function Label({ num, children }: { num: string; children: string }) {
  return (
    <p className="eyebrow" data-reveal="fade">
      <span className="eyebrow__num">{num}</span>
      {children}
    </p>
  );
}

export default function About({ loaderData }: Route.ComponentProps) {
  const c = loaderData.content;
  const trail = `M0,91 L6,86 L20,74 L44,55 L68,33 L92,12 L100,6`;

  return (
    <>
      <PageHero eyebrow="About us" title={c.heroTitle} lede={c.heroLede} />

      {/* 01 Who we are: the emblem, hung once, large. */}
      <section className="section section--ink" aria-labelledby="about-who-title">
        <div className="container about-who">
          <figure className="about-who__mark" data-reveal="fade">
            <span className="about-who__halo" aria-hidden="true" />
            <Emblem
              className="about-who__emblem"
              width={560}
              sizes="(min-width: 1000px) 40vw, (min-width: 600px) 60vw, 86vw"
              alt={EMBLEM_ALT}
            />
            <figcaption className="co-margin-note about-who__caption">The official emblem · {SITE.slogan}</figcaption>
          </figure>
          <div className="about-who__copy">
            <Label num="01">Who we are</Label>
            <h2 id="about-who-title" className="h-serif about-heading" data-reveal>
              <RichLine text={c.whoTitle} />
            </h2>
            <div className="prose about-prose" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <Paragraphs text={c.whoBody} />
            </div>
          </div>
        </div>
      </section>

      {/* 02 Why we are building it */}
      <section className="section section--char" aria-labelledby="about-why-title">
        <div className="container about-why">
          <div className="about-why__head">
            <Label num="02">Why we are building it</Label>
            <h2 id="about-why-title" className="h-serif h-serif--xl about-heading" data-reveal>
              <RichLine text={c.whyTitle} />
            </h2>
          </div>
          <div className="about-why__body">
            <div className="prose about-prose" data-reveal>
              <Paragraphs text={c.whyBody} />
            </div>
            <p className="h-serif h-serif--sm about-why__pull" data-reveal>
              <RichLine text={c.whyPull} />
            </p>
          </div>
        </div>
      </section>

      {/* 03 Our mission: one sentence, set large. */}
      <section className="section section--ink about-mission" aria-labelledby="about-mission-title">
        <div className="container about-mission__inner">
          <p className="eyebrow eyebrow--center" data-reveal="fade">
            <span className="eyebrow__num">03</span>
            <span id="about-mission-title" role="heading" aria-level={2}>
              Our mission
            </span>
          </p>
          <hr className="rule-sunset about-mission__rule" />
          <p className="about-mission__statement" data-reveal>
            {c.missionStatement}
          </p>
          <div className="about-mission__body" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
            <Paragraphs text={c.missionBody} />
          </div>
        </div>
      </section>

      {/* 04 Our values */}
      <section id="values" className="section section--char co-anchor" aria-labelledby="about-values-title">
        <div className="container">
          <header className="section-head">
            <Label num="04">Our values</Label>
            <h2 id="about-values-title" className="h-serif section-head__title" data-reveal>
              <RichLine text={c.valuesTitle} />
            </h2>
            <p className="lede section-head__lede" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              {c.valuesLede}
            </p>
          </header>
          <Ledger items={VALUES} columns={2} />
        </div>
      </section>

      {/* 05 Our vision */}
      <section id="vision" className="section section--ink co-anchor" aria-labelledby="about-vision-title">
        <div className="container about-vision">
          <div className="about-vision__copy">
            <Label num="05">Our vision</Label>
            <h2 id="about-vision-title" className="h-serif about-heading" data-reveal>
              <RichLine text={c.visionTitle} />
            </h2>
            <div className="prose about-prose" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <Paragraphs text={c.visionBody} />
            </div>
          </div>
          <p className="h-display about-vision__line" data-reveal="right">
            <span className="about-vision__num">{SITE.plannedProducts}</span>
            <span>planned products.</span>
            <span className="gold-text">One vision.</span>
            <span>One growing family.</span>
          </p>
        </div>
      </section>

      {/* 06 Roadmap: four stages drawn as a climb. */}
      <section id="roadmap" className="section section--char co-anchor" aria-labelledby="about-roadmap-title">
        <div className="container">
          <header className="section-head">
            <Label num="06">The road ahead</Label>
            <h2 id="about-roadmap-title" className="h-serif section-head__title" data-reveal>
              <RichLine text={c.roadmapTitle} />
            </h2>
            <p className="lede section-head__lede" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              {c.roadmapLede}
            </p>
          </header>

          <div className="about-trail" data-reveal="fade">
            <div className="about-trail__map" aria-hidden="true">
              <svg className="about-trail__svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="about-trail-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#e0b955" stopOpacity="0.14" />
                    <stop offset="1" stopColor="#e0b955" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={`${trail} L100,100 L0,100 Z`} fill="url(#about-trail-fill)" />
                <path className="about-trail__line" d={trail} fill="none" vectorEffect="non-scaling-stroke" />
              </svg>
              <span className="about-trail__today">
                <span className="about-trail__today-dot" />
                <span className="brush about-trail__today-label">Today</span>
              </span>
              {STAGES.map((stage, i) => (
                <span
                  key={stage.name}
                  className="about-trail__marker"
                  style={{ left: `${stage.x}%`, top: `${stage.y}%` }}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
              ))}
              <span className="co-margin-note about-trail__legend">Intended path · No dates · Not to scale</span>
            </div>

            <ol className="about-trail__stages">
              {STAGES.map((stage, i) => (
                <li key={stage.name} className="about-trail__stage">
                  <span className="about-trail__num" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <p className="co-margin-note">Stage {["one", "two", "three", "four"][i]} · Ahead</p>
                  <h3 className="h-card about-trail__name">{stage.name}</h3>
                  <p className="about-trail__text">{stage.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* 07 Our connection to Retreats */}
      <section className="section section--ink" aria-labelledby="about-retreats-title">
        <div className="container about-family">
          <div className="about-family__copy">
            <Label num="07">Our connection to Retreats</Label>
            <h2 id="about-retreats-title" className="h-serif about-heading" data-reveal>
              <RichLine text={c.retreatsTitle} />
            </h2>
            <div className="prose about-prose" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <Paragraphs text={c.retreatsBody} />
            </div>
            <div className="about-family__link" data-reveal style={{ "--reveal-i": 2 } as React.CSSProperties}>
              <ExternalLink href={SITE.sister.url}>Visit the Retreats community</ExternalLink>
            </div>
          </div>

          <div className="about-family__pair" data-reveal="right">
            <div className="about-family__brand">
              <p className="co-margin-note">The community brand</p>
              <p className="h-label about-family__name">{SITE.sister.name}</p>
              <ul className="about-family__focus">
                <li>Community</li>
                <li>Gaming and streaming</li>
                <li>Entertainment and lifestyle</li>
                <li>Creativity and collaboration</li>
              </ul>
            </div>
            <p className="about-family__join" aria-hidden="true">
              <span />
            </p>
            <div className="about-family__brand about-family__brand--here">
              <p className="co-margin-note">This company</p>
              <p className="h-label about-family__name">{SITE.name}</p>
              <ul className="about-family__focus">
                <li>Hemp and cannabis industry</li>
                <li>Product development</li>
                <li>Wellness-focused offerings</li>
                <li>Partnerships and industry networking</li>
              </ul>
            </div>
            <p className="about-family__line">
              Retreats Fam. Tree Fam. <span className="brush">One community.</span>
            </p>
          </div>
        </div>
      </section>

      <ClosingCta
        title="Want to be part of *what comes next?*"
        text="We are meeting the people and businesses who could help build this. If that is you, start a conversation."
        primary={{ label: "Partner with us", to: "/partnerships" }}
        secondary={{ label: "Join the community", to: "/community" }}
      />
    </>
  );
}
