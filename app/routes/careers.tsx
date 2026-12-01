// Careers & Opportunities: states plainly that nothing is open (a status tile
// in the hero), groups the kinds of experience that may matter later as colour
// tiles, and takes introductions.

import { ArrowDown } from "lucide-react";

import { InquiryForm } from "~/components/InquiryForm";
import type { Route } from "./+types/careers";
import { PageHero, StageNotice } from "~/components/blocks";
import { pageMeta } from "~/lib/meta";

import "~/styles/pages/careers.css";

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/careers",
    title: "Careers & Opportunities",
    description:
      "Retreats Canna Co. has no open positions and is not hiring, but welcomes introductions from people with relevant experience.",
  });
}

const GROUPS = [
  {
    label: "Growing and making",
    tone: "neon",
    areas: [
      { title: "Cultivation", text: "Growing plants at scale and planning how that work runs." },
      { title: "Manufacturing", text: "Making and packaging finished goods, from process design to the floor." },
      { title: "Quality", text: "Testing, standards and the habits behind consistency." },
    ],
  },
  {
    label: "Running the business",
    tone: "magenta",
    areas: [
      { title: "Compliance", text: "Understanding the rules a regulated business works within." },
      { title: "Operations", text: "Logistics, planning and the daily work that keeps a company moving." },
    ],
  },
  {
    label: "Telling the story",
    tone: "violet",
    areas: [
      { title: "Brand", text: "Design, writing and storytelling that carry a brand." },
      { title: "Community", text: "Building and looking after people who care about the same things." },
    ],
  },
] as const;

export default function Careers() {
  return (
    <div className="careers-page">
      <PageHero
        eyebrow="Careers"
        title="Help build *what comes next.*"
        lede="We are early. If your experience could matter as the plans develop, we would like to hear from you."
        aside={
          <div className="careers-status">
            <p className="careers-status__big">No open positions.</p>
            <p className="careers-status__text">We are not hiring yet. We can meet people, and we cannot promise a role or a reply.</p>
          </div>
        }
      >
        <div className="btn-row btn-row--stack">
          <a href="#introduce" className="btn btn--neon">
            Introduce yourself
            <ArrowDown aria-hidden="true" />
          </a>
        </div>
      </PageHero>

      <section className="section section--tight section--ink" aria-labelledby="areas-title">
        <div className="container">
          <h2 id="areas-title" className="display-m careers-title" data-reveal>
            Where you might fit.
          </h2>
          <p className="careers-sub" data-reveal>
            Areas of experience, not job titles. None is a vacancy.
          </p>
          <div className="careers-groups" role="region" aria-label="Where you might fit" tabIndex={0}>
            {GROUPS.map((group, g) => (
              <section
                key={group.label}
                className={`careers-group careers-group--${group.tone}`}
                aria-label={group.label}
                data-reveal
                style={{ "--reveal-i": g } as React.CSSProperties}
              >
                <h3 className="careers-group__label">{group.label}</h3>
                <dl className="careers-group__list">
                  {group.areas.map((area) => (
                    <div key={area.title} className="careers-area">
                      <dt>{area.title}</dt>
                      <dd>{area.text}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--tight section--char" aria-label="Where things stand">
        <div className="container careers-now">
          <p className="display-m" data-reveal>
            Early on, we would rather <span className="spray">meet people.</span>
          </p>
          <div className="careers-now__text" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
            <p className="lead">As plans take shape, relevant experience will matter. We want to know who is out there.</p>
            <StageNotice />
          </div>
        </div>
      </section>

      <section id="introduce" className="section section--ink" aria-labelledby="intro-title">
        <div className="container container--narrow">
          <div className="careers-form__head">
            <h2 id="intro-title" className="display-m" data-reveal>
              Tell us a little about you.
            </h2>
            <p className="lead" data-reveal>
              Who you are, what you have worked on, why it might matter. A short message is enough. Please do not send
              sensitive personal information or documents.
            </p>
          </div>
          <div className="form-panel">
            <InquiryForm kind="general" defaultInquiryType="careers" />
          </div>
        </div>
      </section>
    </div>
  );
}
