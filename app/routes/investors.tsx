// /investors: Investor & Business Inquiries. An invitation to start a
// conversation, never an offer. It says who the page is for, how early the
// company is, what a first conversation covers, and carries the plain notice
// about securities, projections and funds beside the inquiry form.

import { Link } from "react-router";
import { ArrowDown, ArrowUpRight, Minus, ShieldAlert, TriangleAlert } from "lucide-react";

import type { Route } from "./+types/investors";
import { ClosingCta, PageHero, SectionHeading } from "~/components/blocks";
import { Ledger, type LedgerItem } from "~/components/company/Ledger";
import { StatusList, type StatusEntry } from "~/components/company/StatusList";
import { InquiryForm } from "~/components/InquiryForm";
import { INQUIRY_FORMS } from "~/lib/inquiries";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/styles/pages/investors.css";

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/investors",
    title: "Investor & Business Inquiries",
    description:
      "Start a conversation with Retreats Canna Co. about strategic partnerships and business opportunities. An invitation to talk, not an offer of securities.",
  });
}

const AUDIENCE: LedgerItem[] = [
  {
    name: "Strategic partnerships",
    text: "Businesses whose strengths complement what we are planning, and who see a reason to build something together over time.",
  },
  {
    name: "Potential investors",
    text: "People and firms who want to understand the company and its direction. This is an introduction only. Nothing is being offered for investment on this website.",
  },
  {
    name: "Business networking",
    text: "Founders, operators and advisers in and around this industry who would like to know each other.",
  },
  {
    name: "Commercial opportunities",
    text: "Proposals for lawful commercial arrangements that could make sense once the company is in a position to enter them.",
  },
  {
    name: "Industry connections",
    text: "Introductions to the people and organizations a company at this stage should know.",
  },
];

const EXISTS: StatusEntry[] = [
  { label: "Brand", value: "A name, an identity and an official emblem", state: "set" },
  { label: "Product plan", value: `${SITE.plannedProducts} planned products, none final`, state: "set" },
  { label: "Community", value: "Part of the wider Retreats family", state: "set" },
];

const NOT_YET: StatusEntry[] = [
  { label: "Operating location", value: "Under evaluation", state: "open" },
  { label: "Facilities", value: "None exist", state: "none" },
  { label: "Licenses and approvals", value: "None held", state: "none" },
  { label: "Products for sale", value: "None", state: "none" },
  { label: "Financial projections", value: "None published", state: "none" },
];

const TALK: LedgerItem[] = [
  { name: "Who you are", text: "Your background, your business and what drew you to this company." },
  {
    name: "Where we are",
    text: "What has been decided, what has not, and what the company is waiting on before it decides.",
  },
  {
    name: "Whether to keep talking",
    text: "If there is a shared reason to continue, we agree how. If there is not, we say so.",
  },
];

const NOT_COVERED = [
  "Terms, amounts or structures",
  "Valuations or financial projections",
  "Promises of any return",
  "Launch dates or timelines",
];

export default function Investors() {
  const form = INQUIRY_FORMS.investor;

  return (
    <>
      <PageHero
        eyebrow="Investor & business inquiries"
        title="A conversation, *not an offer.*"
        lede={`${SITE.name} is early. If you are a potential investor, a strategic partner or a business with a reason to talk, this is where to introduce yourself.`}
      >
        <div className="btn-row btn-row--stack">
          <a href="#inquiry" className="btn btn--neon">
            Start a conversation
            <ArrowDown aria-hidden="true" />
          </a>
          <Link to="/partnerships" className="btn btn--ghost" viewTransition>
            Industry partnerships
          </Link>
        </div>
        <p className="invest-hero__note">
          Nothing on this website is an offer to sell or a solicitation to buy securities.
        </p>
      </PageHero>

      <section className="section section--ink" aria-labelledby="invest-for-title">
        <div className="container invest-for">
          <div className="invest-for__intro">
            <SectionHeading
              num="01"
              eyebrow="Who this is for"
              id="invest-for-title"
              title="Five reasons *to get in touch.*"
              lede="If you make, grow, test, pack or move product, the Partnerships page is the better place to start."
            />
          </div>
          <Ledger items={AUDIENCE} />
        </div>
      </section>

      <section className="section section--char" aria-labelledby="invest-stage-title">
        <div className="container">
          <p className="eyebrow" data-reveal="fade">
            <span className="eyebrow__num">02</span>
            Where the company stands
          </p>
          <h2 id="invest-stage-title" className="h-display invest-plain" data-reveal>
            <span className="invest-plain__dim">No projections.</span>
            <span className="invest-plain__dim">No promises.</span>
            <span className="gold-text">A conversation.</span>
          </h2>

          <div className="invest-stage">
            <div className="invest-stage__body" data-reveal>
              <p>
                {SITE.name} is a hemp and cannabis brand in development, part of the wider Retreats family. We are
                monitoring pending Texas legislation before deciding where and how the company would operate.
              </p>
              <p>
                So the honest answer to most early questions is that it has not been decided yet. We would rather tell
                you that than fill the gap with numbers.
              </p>
            </div>
            <div className="invest-stage__lists">
              <div data-reveal>
                <p className="co-margin-note invest-stage__legend">What exists today</p>
                <StatusList entries={EXISTS} />
              </div>
              <div data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
                <p className="co-margin-note invest-stage__legend">What does not exist yet</p>
                <StatusList entries={NOT_YET} />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--ink" aria-labelledby="invest-talk-title">
        <div className="container">
          <SectionHeading
            num="03"
            eyebrow="A first conversation"
            id="invest-talk-title"
            title="What we would *actually talk about.*"
          />
          <div className="invest-talk">
            <Ledger items={TALK} />
            <aside className="invest-talk__not" aria-labelledby="invest-not-title" data-reveal="right">
              <h3 id="invest-not-title" className="h-label">
                What it will not include
              </h3>
              <ul className="invest-talk__not-list">
                {NOT_COVERED.map((item) => (
                  <li key={item}>
                    <Minus aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="invest-talk__not-foot">
                If a conversation ever reached that point, it would continue directly with the company, with the
                proper documents and advisers, and subject to applicable law.
              </p>
            </aside>
          </div>
        </div>
      </section>

      <section id="inquiry" className="section section--char invest-inquiry" aria-labelledby="invest-inquiry-title">
        <div className="container">
          <div className="invest-inquiry__grid">
            <div className="invest-inquiry__intro">
              <SectionHeading
                num="04"
                eyebrow="Investor inquiry"
                id="invest-inquiry-title"
                title="Introduce *yourself.*"
                lede="Tell us who you are and what you would like to talk about. Please read the notice first."
              />
              <div className="invest-notice" role="note" aria-labelledby="invest-notice-title" data-reveal>
                <h3 id="invest-notice-title" className="invest-notice__title">
                  <ShieldAlert aria-hidden="true" />
                  Important notice
                </h3>
                <ul className="invest-notice__list">
                  <li>
                    <strong>This is not an offer.</strong> Nothing on this website is an offer to sell, or a
                    solicitation of an offer to buy, any securities.
                  </li>
                  <li>
                    <strong>No projections, no promised returns.</strong> The company publishes no financial
                    projections and promises no returns of any kind.
                  </li>
                  <li>
                    <strong>Any discussion happens directly.</strong> It would take place with the company itself and
                    would be subject to applicable law.
                  </li>
                  <li>
                    <strong>Do not send funds.</strong> Do not include bank, card or other financial account details in
                    this form.
                  </li>
                </ul>
              </div>
              <div className="invest-inquiry__other" data-reveal>
                <p>Manufacturer, supplier, laboratory or distributor?</p>
                <Link to="/partnerships#inquiry" className="link-arrow" viewTransition>
                  Use the business inquiry forms
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="form-panel">
              <h3 className="h-card form-panel__title">{form.title}</h3>
              <p className="form-panel__intro">{form.intro}</p>
              <p className="invest-form__reminder">
                <TriangleAlert aria-hidden="true" />
                <span>
                  This form starts a conversation. It is not an application, a subscription or a commitment. Never
                  send money or financial account details through it.
                </span>
              </p>
              <InquiryForm kind="investor" />
            </div>
          </div>
        </div>
      </section>

      <ClosingCta
        title="Prefer to start with *the company itself?*"
        text="Read who we are, what we value and the path we intend to take before you decide whether to write."
        primary={{ label: "About the company", to: "/about" }}
        secondary={{ label: "Industry partnerships", to: "/partnerships" }}
      />
    </>
  );
}
