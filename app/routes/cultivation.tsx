// /cultivation: the company's FUTURE plans for cultivation, production,
// manufacturing, facilities, equipment and operational development. Nothing
// on this page describes an operation that exists: it sets out what each area
// will need to answer and what is still undecided.
// Lead colours: green and sunset. Gradient text appears twice only: the page
// title and the "Monitoring first" statement.

import { Link } from "react-router";
import { ArrowRight, ArrowUpRight, Gauge, MapPin, Package, Plus, Recycle, RotateCcw, Sprout, Wrench } from "lucide-react";

import type { Route } from "./+types/cultivation";
import { ClosingCta, PageHero, StageNotice } from "~/components/blocks";
import { LatestUpdate, pickRelatedPost, type LatestPost } from "~/components/company/LatestUpdate";
import { StatusList, type StatusEntry } from "~/components/company/StatusList";
import { listPublishedNews } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/components/company/company.css";
import "~/styles/pages/cultivation.css";

export async function loader(_: Route.LoaderArgs) {
  // Only business or product news belongs beside the plans; nothing otherwise.
  const news = await listPublishedNews(20);
  return { related: pickRelatedPost(news, ["business", "product"]) };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/cultivation",
    title: "Cultivation & Production",
    description:
      "Our future plans for cultivation, production and manufacturing. No facilities exist yet. The operating location and production model are under evaluation.",
  });
}

const FINDER: StatusEntry[] = [
  { label: "Production model", value: "Under evaluation", state: "open" },
  { label: "Facilities", value: "None today", state: "none" },
];

/** Status today. The first entry is the lead tile. */
const STANDING: { label: string; value: string; none?: boolean }[] = [
  { label: "Legislation", value: "Monitoring pending Texas legislation" },
  { label: "Operating location", value: "Under evaluation" },
  { label: "Production model", value: "Under evaluation" },
  { label: "Facilities", value: "None exist today", none: true },
  { label: "Licenses and approvals", value: "None held today", none: true },
  { label: "Products for sale", value: "None", none: true },
];

/** The six areas of the plan. `tile` adds a colour fill, `wide` makes it span the row on desktop. */
const AREAS = [
  {
    name: "Cultivation",
    text: "How the plants behind future products would be grown, or sourced from licensed growers.",
    questions: [
      "Grow ourselves, source from licensed cultivators, or both?",
      "Which growing methods fit the products we plan?",
      "Where would it be permitted?",
    ],
    tile: "tile--neon span-2",
  },
  {
    name: "Production",
    text: "The steps between a harvest and a consistent, tested input.",
    questions: [
      "Which steps would we run, and which would a licensed partner run?",
      "What standards and testing would every lot have to meet?",
    ],
    tile: "",
  },
  {
    name: "Manufacturing",
    text: `Making the finished products. ${SITE.plannedProducts} are planned and none is final.`,
    questions: [
      "In-house, through a licensed manufacturer, or a mix?",
      "Which planned products are practical to make first?",
    ],
    tile: "",
  },
  {
    name: "Facilities",
    text: "No facility exists today. Any site would be planned with qualified professionals.",
    questions: [
      "Where? The operating location is under evaluation.",
      "Lease, build, or work within a partner's licensed space?",
      "What would the site need to meet every requirement?",
    ],
    tile: "tile--sunset",
  },
  {
    name: "Equipment",
    text: "Nothing has been chosen. Equipment follows the model, not the other way round.",
    questions: ["What does the chosen model actually need?", "Buy, lease, or rely on a partner's equipment?"],
    tile: "",
  },
  {
    name: "Operational development",
    text: "The procedures, records, training and compliance systems a regulated business runs on.",
    questions: [
      "Which procedures must exist before anything else can begin?",
      "Which qualified people would we need, and when?",
      "How would we review and improve once operating?",
    ],
    tile: "tile--lit cult-area--wide",
  },
];

const SUSTAIN = [
  { icon: Gauge, name: "Resource awareness", text: "Know what an operation would use, and how to use less, before a model is chosen." },
  { icon: Recycle, name: "Waste reduction", text: "Practical ways to cut waste and choose better materials, packaging included." },
  { icon: RotateCcw, name: "Continuous review", text: "Revisit these questions as plans change. Report progress only with evidence." },
];

const INVITE = [
  { icon: Sprout, name: "Cultivators", text: "How you grow, and what working with a new brand would look like." },
  { icon: Wrench, name: "Equipment suppliers", text: "What you build or supply, and what to understand before choosing." },
  { icon: Package, name: "Agricultural suppliers", text: "The inputs you provide and who relies on them." },
];

/** The hero widget: a site finder with nothing selected, because the location is under evaluation. */
function SiteFinder({ related }: { related: LatestPost | null }) {
  const rings = [1, 0.8, 0.62, 0.45, 0.3];
  return (
    <div className="co-widget cult-finder">
      <div className="co-widget__head">
        <p className="co-widget__title">Site selection</p>
        <p className="co-pill co-pill--sun co-pill--live">Under evaluation</p>
      </div>
      <p className="cult-finder__search">
        <MapPin aria-hidden="true" />
        No operating location chosen
      </p>
      <div className="cult-finder__map" aria-hidden="true">
        <svg viewBox="0 0 400 160" preserveAspectRatio="xMidYMid slice">
          {rings.map((s, i) => (
            <ellipse
              key={s}
              className={`cult-finder__contour${i === 1 ? " cult-finder__contour--lit" : ""}`}
              cx={260 - i * 6}
              cy={96 + i * 3}
              rx={190 * s}
              ry={86 * s}
              transform={`rotate(${-8 + i * 4} 260 96)`}
            />
          ))}
          {rings.slice(2).map((s) => (
            <ellipse key={`k${s}`} className="cult-finder__contour" cx="70" cy="30" rx={110 * s} ry={60 * s} />
          ))}
        </svg>
        <span className="cult-finder__nopin">No pin placed</span>
      </div>
      <StatusList entries={FINDER} />
      <LatestUpdate post={related} />
    </div>
  );
}

export default function Cultivation({ loaderData }: Route.ComponentProps) {
  return (
    <div className="co-page cult-page">
      <PageHero
        title="Where and how is *still open.*"
        lede="How we are thinking about cultivation, production and manufacturing. A plan in outline. None of it exists yet."
        aside={<SiteFinder related={loaderData.related} />}
      >
        <div className="cult-hero__extra">
          <Link to="/partnerships#inquiry" className="btn btn--neon" viewTransition>
            Talk to us early
            <ArrowUpRight aria-hidden="true" />
          </Link>
          <StageNotice />
        </div>
      </PageHero>

      {/* Where things stand: one statement over a grid of status tiles. */}
      <section className="section section--ink" aria-labelledby="cult-stand-title">
        <div className="container">
          <h2 id="cult-stand-title" className="display-m cult-stand__statement" data-reveal>
            Monitoring first. <em>Deciding after.</em>
          </h2>
          <div className="cult-stand__body" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
            <p>
              We are monitoring pending Texas legislation before deciding where and how operations would be
              established. Until then, {SITE.name} has no cultivation, production or manufacturing operation.
            </p>
          </div>
          <dl className="cult-stand__grid">
            {STANDING.map((entry, i) => (
              <div
                key={entry.label}
                className={`cult-stat${i === 0 ? " cult-stat--lead" : ""}${entry.none ? " cult-stat--none" : ""}`}
                data-reveal
                style={{ "--reveal-i": i % 4 } as React.CSSProperties}
              >
                <dt className="cult-stat__label">{entry.label}</dt>
                <dd className="cult-stat__value">{entry.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* The plan in outline: six areas, every one undecided. */}
      <section className="section section--char" aria-labelledby="cult-plan-title">
        <div className="container">
          <header className="co-head">
            <h2 id="cult-plan-title" className="display-m" data-reveal>
              The plan, area by area.
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              Six areas, every one undecided. Each has questions to answer before anything is built, bought or signed.
            </p>
          </header>
          <ul className="bento co-scroller" aria-label="The six areas of the plan">
            {AREAS.map((area, i) => (
              <li
                key={area.name}
                className={`tile cult-area${area.tile ? ` ${area.tile}` : ""}`}
                data-reveal
                style={{ "--reveal-i": i % 3 } as React.CSSProperties}
              >
                <div className="cult-area__top">
                  <h3 className="cult-area__name">{area.name}</h3>
                  <span className="co-pill co-pill--sun">Undecided</span>
                </div>
                <div className="cult-area__body">
                  <p className="cult-area__text">{area.text}</p>
                  <details className="cult-area__qs">
                    <summary>
                      {area.questions.length} open questions
                      <Plus aria-hidden="true" />
                    </summary>
                    <ul>
                      {area.questions.map((q) => (
                        <li key={q}>{q}</li>
                      ))}
                    </ul>
                  </details>
                </div>
              </li>
            ))}
          </ul>
          <p className="co-swipe" aria-hidden="true">
            Swipe for all six
            <ArrowRight />
          </p>
        </div>
      </section>

      {/* Sustainability: a full sunset band. */}
      <section id="sustainability" className="section cult-footprint" aria-labelledby="cult-sustain-title">
        <div className="container cult-footprint__grid">
          <div>
            <h2 id="cult-sustain-title" className="display-l cult-footprint__title" data-reveal>
              Consider the footprint.
            </h2>
            <p className="cult-footprint__lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              As plans develop, we intend to weigh resources, waste and footprint, and let the answers shape the model
              we choose.
            </p>
          </div>
          <div className="cult-footprint__steps">
            <ol className="cult-footprint__steps" aria-label="How we intend to approach the footprint">
              {SUSTAIN.map(({ icon: Icon, name, text }, i) => (
                <li key={name} className="cult-footprint__step" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                  <span className="cult-footprint__icon" aria-hidden="true">
                    <Icon />
                  </span>
                  <h3 className="cult-footprint__name">{name}</h3>
                  <p className="cult-footprint__text">{text}</p>
                </li>
              ))}
            </ol>
            <p className="cult-footprint__note" data-reveal>
              No operation means no results to report. We will not claim an achievement without evidence.
            </p>
          </div>
        </div>
      </section>

      {/* Invite: who should write to us now. */}
      <section className="section section--ink" aria-labelledby="cult-invite-title">
        <div className="container cult-invite">
          <div className="cult-invite__copy">
            <h2 id="cult-invite-title" className="display-m" data-reveal>
              Help us ask better questions.
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              We would rather hear from people who do this work before the plan is fixed.
            </p>
            <Link to="/partnerships#inquiry" className="btn btn--glass" viewTransition data-reveal>
              Send a supplier inquiry
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </div>
          <ul className="cult-invite__list">
            {INVITE.map(({ icon: Icon, name, text }, i) => (
              <li key={name} className="tile cult-invite__item" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <span className="cult-invite__icon" aria-hidden="true">
                  <Icon />
                </span>
                <h3>{name}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <ClosingCta
        title="Grow, supply or build? Talk to us early."
        text="Cultivators, equipment suppliers and agricultural suppliers can start through the business inquiry form."
        primary={{ label: "Start a business inquiry", to: "/partnerships#inquiry" }}
        secondary={{ label: "See the road ahead", to: "/about#roadmap" }}
      />
    </div>
  );
}
