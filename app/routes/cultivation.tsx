// /cultivation: the company's FUTURE plans for cultivation, production,
// manufacturing, facilities, equipment and operational development. Nothing
// on this page describes an operation that exists: it sets out what each area
// will need to answer and what is still undecided.

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/cultivation";
import { ClosingCta, PageHero, SectionHeading, StageNotice } from "~/components/blocks";
import { Ledger } from "~/components/company/Ledger";
import { StatusList, type StatusEntry } from "~/components/company/StatusList";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/styles/pages/cultivation.css";

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/cultivation",
    title: "Cultivation & Production",
    description:
      "Our future plans for cultivation, production and manufacturing. No facilities exist yet. The operating location and production model are under evaluation.",
  });
}

const STANDING: StatusEntry[] = [
  { label: "Legislation", value: "Monitoring pending Texas legislation", state: "open" },
  { label: "Operating location", value: "Under evaluation", state: "open" },
  { label: "Production model", value: "Under evaluation", state: "open" },
  { label: "Facilities", value: "None exist today", state: "none" },
  { label: "Licenses and approvals", value: "None held today", state: "none" },
  { label: "Products for sale", value: "None", state: "none" },
];

/** The six areas of the plan. `x` and `y` place each one's pin on the survey sheet (viewBox 600 × 460). */
const AREAS = [
  {
    name: "Cultivation",
    text: "How the plants behind future products would be grown, or sourced from growers who are licensed to grow them.",
    questions: [
      "Grow ourselves, source from licensed cultivators, or both?",
      "Which growing methods fit the products we plan?",
      "Where would it be permitted?",
    ],
    x: 118,
    y: 338,
  },
  {
    name: "Production",
    text: "The steps between a harvest and a consistent, tested input that a product can be made from.",
    questions: [
      "Which steps would we run, and which would a licensed partner run?",
      "What standards and testing would every lot have to meet?",
    ],
    x: 212,
    y: 222,
  },
  {
    name: "Manufacturing",
    text: `Making the finished products. ${SITE.plannedProducts} are planned and none is final.`,
    questions: [
      "In-house, through a licensed manufacturer, or a mix of the two?",
      "Which planned products are practical to make first?",
    ],
    x: 338,
    y: 318,
  },
  {
    name: "Facilities",
    text: "No facility exists today. Any site would be planned with qualified professionals before a decision is made.",
    questions: [
      "Where? The operating location is under evaluation.",
      "Lease, build, or work within a partner's licensed space?",
      "What would the site have to provide to meet every requirement?",
    ],
    x: 300,
    y: 150,
  },
  {
    name: "Equipment",
    text: "No equipment has been chosen. Equipment follows the model, not the other way round.",
    questions: ["What does the chosen model actually need?", "Buy, lease, or rely on a partner's equipment?"],
    x: 452,
    y: 244,
  },
  {
    name: "Operational development",
    text: "The procedures, records, training and compliance systems that a regulated business runs on.",
    questions: [
      "Which procedures must exist before anything else can begin?",
      "Which qualified people would we need, and when?",
      "How would we review and improve once operating?",
    ],
    x: 486,
    y: 104,
  },
];

const SUSTAIN = [
  {
    name: "Resource awareness",
    text: "Understand what an operation would use, and look for sensible ways to use less, before a model is chosen.",
  },
  {
    name: "Waste reduction",
    text: "Consider practical ways to reduce waste and to make better material choices, packaging included.",
  },
  {
    name: "Continuous review",
    text: "Revisit these questions as plans develop, and report progress only when there is evidence behind it.",
  },
];

const INVITE = [
  { name: "Cultivators", text: "Tell us how you grow and what working with a new brand would look like." },
  {
    name: "Equipment suppliers",
    text: "Tell us what you build or supply, and what we should understand before choosing a model.",
  },
  {
    name: "Agricultural suppliers",
    text: "Tell us about the inputs you provide and who relies on them.",
  },
];

/** One closed contour line. Scaled copies of it make the hill on the survey sheet. */
const CONTOUR =
  "M-190,10 C-200,-70 -120,-150 -30,-160 C60,-172 170,-130 195,-40 C215,40 150,120 60,150 C-30,180 -175,110 -190,10 Z";

function SurveySheet() {
  const hill = [1.12, 0.94, 0.77, 0.61, 0.45, 0.3, 0.16];
  const knoll = [0.42, 0.29, 0.17, 0.07];
  const traverse = AREAS.map((a) => `${a.x},${a.y}`).join(" ");

  return (
    <figure className="cult-survey" data-reveal="fade">
      <svg className="cult-survey__svg" viewBox="0 0 600 460" aria-hidden="true">
        {[100, 200, 300, 400, 500].map((x) => (
          <line key={`v${x}`} className="cult-survey__grid" x1={x} y1="0" x2={x} y2="460" />
        ))}
        {[92, 184, 276, 368].map((y) => (
          <line key={`h${y}`} className="cult-survey__grid" x1="0" y1={y} x2="600" y2={y} />
        ))}

        {hill.map((s, i) => (
          <path
            key={`hill${s}`}
            className={`cult-survey__contour${i % 3 === 0 ? " cult-survey__contour--index" : ""}`}
            d={CONTOUR}
            transform={`translate(${262 + i * 5} ${238 - i * 4}) rotate(${i * 7}) scale(${s})`}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {knoll.map((s, i) => (
          <path
            key={`knoll${s}`}
            className={`cult-survey__contour${i === 0 ? " cult-survey__contour--index" : ""}`}
            d={CONTOUR}
            transform={`translate(${492 - i * 3} ${106 + i * 2}) rotate(${150 + i * 11}) scale(${s})`}
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {/* North arrow and a scale bar with no scale: the sheet is unfinished on purpose. */}
        <path className="cult-survey__mark" d="M556,412 L556,372 M548,384 L556,372 L564,384" />
        <path className="cult-survey__mark" d="M36,424 L36,416 M36,420 L156,420 M156,424 L156,416 M96,423 L96,417" />

        <polyline className="cult-survey__traverse" points={traverse} />
        {AREAS.map((area, i) => (
          <g key={area.name} className="cult-survey__pin" transform={`translate(${area.x} ${area.y})`}>
            <circle r="17" />
            <text>{String(i + 1).padStart(2, "0")}</text>
          </g>
        ))}
      </svg>
      <figcaption className="cult-survey__caption co-margin-note">
        <span>
          <strong>Survey sheet:</strong> open questions
        </span>
        <span>Location: not decided · Not to scale</span>
      </figcaption>
    </figure>
  );
}

export default function Cultivation() {
  return (
    <>
      <PageHero
        eyebrow="Cultivation & production"
        title="Where and how is *still an open question.*"
        lede="This page sets out how we are thinking about cultivation, production and manufacturing. It is a plan in outline. None of it exists yet."
      >
        <div className="cult-hero__notice">
          <StageNotice />
        </div>
      </PageHero>

      <section className="section section--ink" aria-labelledby="cult-stand-title">
        <div className="container cult-stand">
          <div>
            <p className="eyebrow" data-reveal="fade">
              <span className="eyebrow__num">01</span>
              Where things stand
            </p>
            <h2 id="cult-stand-title" className="h-serif cult-stand__statement" data-reveal>
              We are monitoring pending Texas legislation <em>before deciding where and how</em> operations will be
              established.
            </h2>
            <div className="cult-stand__body" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <p>
                That decision shapes everything else on this page, so we are not making it early. The final operating
                location and the production plans are under evaluation.
              </p>
              <p>
                Until they are settled, {SITE.name} has no cultivation, production or manufacturing operation of any
                kind, and does not claim to.
              </p>
            </div>
          </div>
          <div data-reveal="right">
            <p className="co-margin-note cult-stand__legend">Status today</p>
            <StatusList entries={STANDING} />
          </div>
        </div>
      </section>

      <section className="section section--char" aria-labelledby="cult-plan-title">
        <div className="container">
          <SectionHeading
            num="02"
            eyebrow="The plan in outline"
            id="cult-plan-title"
            title="Six areas. *Every one still open.*"
            lede="For each area, this is what the plan will have to answer before anything is built, bought or signed. These are questions, not capabilities."
          />
          <div className="cult-plan">
            <div className="cult-plan__sheet">
              <SurveySheet />
            </div>
            <ol className="cult-areas">
              {AREAS.map((area, i) => (
                <li key={area.name} className="cult-area" data-reveal style={{ "--reveal-i": i % 3 } as React.CSSProperties}>
                  <span className="cult-area__num" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="cult-area__head">
                    <h3 className="h-card">{area.name}</h3>
                    <span className="chip chip--gold">Undecided</span>
                  </div>
                  <div className="cult-area__body">
                    <p className="cult-area__text">{area.text}</p>
                    <p className="co-margin-note cult-area__label">What it will need to answer</p>
                    <ul className="cult-area__questions">
                      {area.questions.map((q) => (
                        <li key={q}>{q}</li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section id="sustainability" className="section section--ink co-anchor" aria-labelledby="cult-sustain-title">
        <div className="container cult-sustain">
          <p className="h-display cult-sustain__line" data-reveal="left" aria-hidden="true">
            <span>Consider</span>
            <span className="gold-text">the footprint.</span>
          </p>
          <div>
            <p className="eyebrow" data-reveal="fade">
              <span className="eyebrow__num">03</span>
              Sustainability
            </p>
            <h2 id="cult-sustain-title" className="h-serif cult-stand__statement" data-reveal>
              Think beyond <em>the next milestone.</em>
            </h2>
            <div className="cult-sustain__body" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <p>
                As plans develop, we intend to evaluate how an operation would use resources, what waste it would
                create and what footprint it would leave, and to let those answers inform the model we choose.
              </p>
              <p>
                We have no operation, so we have no results to report. We will not claim an achievement before there is
                evidence to support it.
              </p>
            </div>
            <Ledger items={SUSTAIN} className="cult-sustain__list" />
          </div>
        </div>
      </section>

      <section className="section section--char" aria-labelledby="cult-invite-title">
        <div className="container">
          <SectionHeading
            num="04"
            eyebrow="If this is your field"
            id="cult-invite-title"
            title="Help us ask *better questions.*"
            lede="We would rather hear from people who do this work before the plan is fixed than after."
          />
          <ul className="cult-invite__grid">
            {INVITE.map((item, i) => (
              <li key={item.name} className="cult-invite__item" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <h3 className="h-label">{item.name}</h3>
                <p>{item.text}</p>
              </li>
            ))}
          </ul>
          <div className="cult-invite__action" data-reveal>
            <Link to="/partnerships#inquiry" className="btn btn--gold" viewTransition>
              Send a supplier inquiry
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <ClosingCta
        title="Grow, supply or build? *Talk to us early.*"
        text="Cultivators, equipment suppliers and agricultural suppliers are welcome to start a conversation through the business inquiry form."
        primary={{ label: "Start a business inquiry", to: "/partnerships#inquiry" }}
        secondary={{ label: "See the road ahead", to: "/about#roadmap" }}
      />
    </>
  );
}
