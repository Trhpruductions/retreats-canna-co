// /about: who Retreats Canna Co. is, why it exists, its mission, values,
// vision and intended roadmap, and how it relates to Retreats.
// Headlines and paragraphs come from app/content/about.ts and can be edited
// in Admin → Website content. The values and roadmap stages live here.
// Lead colours: the full brand spray, with the emblem's sun and forest green.
// Gradient text appears twice only: the page title and the mission statement.

import { Link } from "react-router";
import { ArrowRight, ArrowUpRight, Plus } from "lucide-react";

import type { Route } from "./+types/about";
import { ClosingCta, Marquee, MOTTOS, PageHero, Paragraphs, RichLine } from "~/components/blocks";
import { ExternalLink } from "~/components/company/ExternalLink";
import { ConceptFigure, ConceptNote } from "~/components/ConceptArt";
import { Emblem, EMBLEM_ALT } from "~/components/Emblem";
import { aboutContent } from "~/content/about";
import { getPageContent } from "~/lib/content.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/components/company/company.css";
import "~/styles/pages/about.css";

export async function loader({ request }: Route.LoaderArgs) {
  return { content: await getPageContent(aboutContent, request) };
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

/** The six values, as word-led colour tiles. `tile` picks the fill. */
const VALUES = [
  { name: "Purpose", text: "A clear reason to exist, and decisions that honor it.", tile: "about-value--sun" },
  { name: "Responsibility", text: "Compliance and accountability are the foundation, not an option.", tile: "" },
  { name: "Quality", text: "Careful standards and steady improvement over shortcuts.", tile: "tile--violet" },
  { name: "Transparency", text: "Honest updates on progress, plans and what is still undecided.", tile: "" },
  { name: "Sustainability", text: "Grow people and the business for the long term, with a lighter footprint.", tile: "tile--neon" },
  { name: "Community", text: "Collaboration built on professionalism, respect and shared values.", tile: "tile--magenta" },
] as const;

const STAGES = [
  { name: "Foundation", text: "Validate the jurisdiction, the market and a permitted business model. Form the company properly." },
  { name: "Preparation", text: "Pursue the licenses the work would require. Plan facilities with qualified professionals." },
  { name: "Development", text: "Build the systems and procedures. Launch only when everything required is in place." },
  { name: "Long-term growth", text: "Operate, review and improve. Expand only when ready and authorized." },
];

/** The hero's own element: the official emblem, whole, in a coloured glow. */
function HeroEmblem() {
  return (
    <figure className="about-hero-mark">
      <span className="about-hero-mark__halo" aria-hidden="true" />
      <Emblem
        className="about-hero-mark__emblem"
        width={560}
        sizes="(min-width: 1024px) 34vw, 80vw"
        alt={EMBLEM_ALT}
        priority
      />
    </figure>
  );
}

/** A drawn sunrise over pine ridges: the emblem's sun and forest, for "early". */
function Sunrise() {
  return (
    <div className="about-sunrise" aria-hidden="true">
      <span className="about-sunrise__sun" />
      <svg className="about-sunrise__ridges" viewBox="0 0 400 220" preserveAspectRatio="none">
        <path
          className="about-sunrise__far"
          d="M0,150 L40,120 L70,135 L120,82 L165,128 L210,96 L250,118 L300,70 L345,112 L400,92 L400,220 L0,220 Z"
        />
        <path
          className="about-sunrise__mid"
          d="M0,175 L20,160 L30,166 L45,140 L60,166 L80,150 L95,160 L110,132 L126,162 L150,152 L170,168 L190,146 L206,168 L235,158 L252,138 L270,166 L300,156 L318,134 L336,164 L360,150 L380,162 L400,148 L400,220 L0,220 Z"
        />
        <path
          className="about-sunrise__near"
          d="M0,200 L14,176 L28,200 L40,168 L54,200 L70,184 L84,200 L98,160 L114,200 L140,190 L156,200 L170,172 L186,200 L214,192 L232,200 L246,164 L262,200 L290,188 L306,200 L322,170 L338,200 L362,186 L378,200 L390,174 L400,186 L400,220 L0,220 Z"
        />
      </svg>
    </div>
  );
}

export default function About({ loaderData }: Route.ComponentProps) {
  const c = loaderData.content;

  return (
    <div className="co-page about-page">
      <PageHero title={c.heroTitle} lede={c.heroLede} aside={<HeroEmblem />}>
        <div className="about-hero__actions">
          <Link to="/partnerships" className="btn btn--neon" viewTransition>
            Partner with us
            <ArrowUpRight aria-hidden="true" />
          </Link>
          <a href="#values" className="btn btn--glass">
            What we stand for
          </a>
        </div>
      </PageHero>

      {/* Who we are: copy beside a drawn sunrise in the emblem's colours. */}
      <section className="section section--ink" aria-labelledby="about-who-title">
        <div className="container about-who">
          <div className="about-copy">
            <h2 id="about-who-title" className="display-m" data-reveal>
              <RichLine text={c.whoTitle} />
            </h2>
            <div className="about-copy" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <Paragraphs text={c.whoBody} />
            </div>
          </div>
          <div data-reveal="right">
            <Sunrise />
          </div>
        </div>
      </section>

      <Marquee items={MOTTOS} className="about-marquee" />

      {/* Why: a big line beside two tiles. */}
      <section className="section section--ink" aria-labelledby="about-why-title">
        <div className="container about-why">
          <h2 id="about-why-title" className="display-l about-why__title" data-reveal>
            <RichLine text={c.whyTitle} />
          </h2>
          <div className="about-why__tiles">
            <div className="tile about-why__body" data-reveal>
              <Paragraphs text={c.whyBody} />
            </div>
            <div className="tile tile--aurora about-why__pull" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <p>
                <RichLine text={c.whyPull} />
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Mission: one sentence, set huge in the spray. The page's second gradient. */}
      <section className="section section--char about-mission" aria-labelledby="about-mission-title">
        <div className="container about-mission__inner">
          <h2 id="about-mission-title" className="display-m spray about-mission__statement" data-reveal>
            <span className="visually-hidden">Our mission: </span>
            {c.missionStatement}
          </h2>
          <div className="about-mission__body" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
            <Paragraphs text={c.missionBody} />
          </div>
        </div>
      </section>

      {/* Values: word-led colour tiles. Sideways scroll on phones. */}
      <section id="values" className="section section--ink" aria-labelledby="about-values-title">
        <div className="container">
          <header className="co-head">
            <h2 id="about-values-title" className="display-m" data-reveal>
              <RichLine text={c.valuesTitle} />
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              {c.valuesLede}
            </p>
          </header>
          <ul className="bento co-scroller" aria-label="Our values" tabIndex={0}>
            {VALUES.map(({ name, text, tile }, i) => (
              <li
                key={name}
                className={`tile about-value${tile ? ` ${tile}` : ""}`}
                data-reveal
                style={{ "--reveal-i": i % 3 } as React.CSSProperties}
              >
                <h3 className="about-value__name">{name}</h3>
                <p className="about-value__text">{text}</p>
              </li>
            ))}
          </ul>
          <p className="co-swipe" aria-hidden="true">
            Swipe for all six
            <ArrowRight />
          </p>
        </div>
      </section>

      {/* Vision: the big number. */}
      <section id="vision" className="section section--char" aria-labelledby="about-vision-title">
        <div className="container about-vision">
          <p className="about-vision__figure" data-reveal="left">
            <span className="about-vision__num">{SITE.plannedProducts}</span>
            <span className="about-vision__words">
              <span>planned products.</span>
              <span className="about-vision__sun">One vision.</span>
              <span>One growing family.</span>
            </span>
          </p>
          <div className="about-vision__copy">
            <h2 id="about-vision-title" className="display-m" data-reveal>
              <RichLine text={c.visionTitle} />
            </h2>
            <div className="about-vision__copy" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <Paragraphs text={c.visionBody} />
            </div>
          </div>
        </div>
      </section>

      {/* The brand world, as concept art. */}
      <section id="brand-world" className="section section--ink" aria-labelledby="about-world-title">
        <div className="container about-world">
          <h2 id="about-world-title" className="display-m" data-reveal>
            The brand, <span className="spray">as we imagine it.</span>
          </h2>
          <ConceptFigure concept="world" sizes="(min-width: 1200px) 1100px, 100vw" />
          <ConceptNote />
        </div>
      </section>

      {/* Roadmap: a progress track, sun to green, with every stage ahead. */}
      <section id="roadmap" className="section section--ink" aria-labelledby="about-roadmap-title">
        <div className="container">
          <header className="co-head">
            <h2 id="about-roadmap-title" className="display-m" data-reveal>
              <RichLine text={c.roadmapTitle} />
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              {c.roadmapLede}
            </p>
          </header>
          <div className="about-road">
            <p className="about-road__today">Today</p>
            <ol className="about-road__stages" aria-label="The intended path">
              {STAGES.map((stage, i) => (
                <li key={stage.name} className="about-stage" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                  <p className="about-stage__top">
                    <span className="about-stage__step">Stage {i + 1}</span>
                    <span className="co-pill co-pill--sun">Ahead · no date</span>
                  </p>
                  <h3 className="about-stage__name">{stage.name}</h3>
                  <p className="about-stage__text">{stage.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* The Retreats family: two brands, one community. */}
      <section className="section section--char" aria-labelledby="about-retreats-title">
        <div className="container about-family">
          <div className="about-family__copy">
            <h2 id="about-retreats-title" className="display-m" data-reveal>
              <RichLine text={c.retreatsTitle} />
            </h2>
            <div className="about-family__copy" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <Paragraphs text={c.retreatsBody} />
            </div>
            <ExternalLink href={SITE.sister.url}>Visit the Retreats community</ExternalLink>
          </div>

          <div data-reveal="right">
            <div className="about-family__pair">
              <div className="tile tile--violet about-brand">
                <p className="about-brand__role">The community brand</p>
                <p className="about-brand__name">{SITE.sister.name}</p>
                <ul className="about-brand__focus" aria-label="Retreats focuses on">
                  <li>Community</li>
                  <li>Gaming</li>
                  <li>Streaming</li>
                  <li>Lifestyle</li>
                  <li>Creativity</li>
                </ul>
              </div>
              <span className="about-family__plus" aria-hidden="true">
                <Plus />
              </span>
              <div className="tile tile--neon about-brand">
                <p className="about-brand__role">This company</p>
                <p className="about-brand__name">{SITE.name}</p>
                <ul className="about-brand__focus" aria-label={`${SITE.name} focuses on`}>
                  <li>Hemp and cannabis</li>
                  <li>Product development</li>
                  <li>Wellness-focused</li>
                  <li>Partnerships</li>
                </ul>
              </div>
            </div>
            <p className="about-family__line">
              Retreats Fam. Tree Fam. <span className="brush">One community.</span>
            </p>
          </div>
        </div>
      </section>

      <ClosingCta
        title="Help build it from the ground up."
        text="Manufacturers, suppliers, laboratories and industry people: we are meeting the businesses that could make the plan real."
        primary={{ label: "Partner with us", to: "/partnerships" }}
        secondary={{ label: "Join the community", to: "/community" }}
      />
    </div>
  );
}
