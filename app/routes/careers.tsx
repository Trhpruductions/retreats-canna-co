// Careers & Opportunities: states plainly that nothing is open, lists the
// kinds of experience that may matter later, and takes introductions.

import { InquiryForm } from "~/components/InquiryForm";
import type { Route } from "./+types/careers";
import { ClosingCta, PageHero, SectionHeading, StageNotice } from "~/components/blocks";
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

const AREAS = [
  { title: "Cultivation", text: "Experience growing plants at scale, and how that work is planned and run." },
  { title: "Manufacturing", text: "Making and packaging finished goods, from process design to the production floor." },
  { title: "Compliance", text: "Understanding the rules a regulated business works within, and keeping to them." },
  { title: "Quality", text: "Testing, standards and the habits that make a product consistent." },
  { title: "Operations", text: "Logistics, planning and the day-to-day work that keeps a company moving." },
  { title: "Brand", text: "Design, writing and storytelling that carry a brand across many places." },
  { title: "Community", text: "Building and looking after a group of people who care about the same things." },
] as const;

export default function Careers() {
  return (
    <>
      <PageHero
        eyebrow="Careers & opportunities"
        title="Help build *what comes next.*"
        lede="Retreats Canna Co. is early. If you have experience that could matter as the plans develop, we would like to hear from you."
      />

      <section className="section section--ink" aria-labelledby="status-title">
        <div className="container grid-2">
          <div className="careers-status" data-reveal>
            <p className="careers-status__big h-display">No open positions</p>
            <p className="careers-status__brush brush">Open introductions.</p>
          </div>
          <div className="stack">
            <SectionHeading num="01" eyebrow="Where things stand" title="Not hiring *yet*" id="status-title" />
            <p className="lede">
              There are no open positions, and the company is not hiring. We would rather say that plainly than leave you
              guessing.
            </p>
            <p className="muted">
              What we can do is meet people. As plans take shape, relevant experience will matter, and we would like to
              know who is out there. We cannot promise a role or a reply.
            </p>
            <StageNotice />
          </div>
        </div>
      </section>

      <section className="section section--char" aria-labelledby="areas-title">
        <div className="container">
          <SectionHeading
            num="02"
            eyebrow="Experience that may matter"
            title="Where *you might fit*"
            id="areas-title"
            lede="These are areas of experience, not job titles. They describe where contributions may matter as plans develop. None is a vacancy."
          />
          <ol className="careers-areas">
            {AREAS.map((area, i) => (
              <li key={area.title} className="careers-areas__item" data-reveal style={{ "--reveal-i": Math.min(i, 3) } as React.CSSProperties}>
                <span className="careers-areas__num" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="h-card">{area.title}</h3>
                <p className="muted">{area.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="introduce" className="section section--ink" aria-labelledby="intro-title">
        <div className="container container--narrow">
          <SectionHeading
            num="03"
            eyebrow="Introduce yourself"
            title="Tell us *a little about you*"
            id="intro-title"
            lede="Say who you are, what you have worked on and why it might be relevant. Please do not send sensitive personal information or documents. A short message is enough."
          />
          <div className="form-panel">
            <InquiryForm kind="general" defaultInquiryType="careers" />
          </div>
        </div>
      </section>

      <ClosingCta
        title="Not ready *to write?*"
        text="Follow the news and the community, and come back when the time suits you."
        primary={{ label: "Read the latest news", to: "/news" }}
        secondary={{ label: "Visit the community", to: "/community" }}
      />
    </>
  );
}
