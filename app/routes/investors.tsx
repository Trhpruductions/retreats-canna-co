// /investors: Investor & Business Inquiries. An invitation to start a
// conversation, never an offer. It says who the page is for, how early the
// company is, what a first conversation covers, and carries the plain notice
// about securities, projections and funds beside the inquiry form.
// Lead colours: sunset and violet. Gradient text appears twice only: the page
// title and "Introduce yourself". The page ends with the inquiry form.

import { Link } from "react-router";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  Minus,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";

import type { Route } from "./+types/investors";
import { PageHero } from "~/components/blocks";
import { StatusList, type StatusEntry } from "~/components/company/StatusList";
import { InquiryForm } from "~/components/InquiryForm";
import { INQUIRY_FORMS } from "~/lib/inquiries";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/components/company/company.css";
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

/** Who the page is for. `tile` picks the bento tile's look. */
const AUDIENCE: { name: string; text: string; tile?: string }[] = [
  {
    name: "Potential investors",
    text: "People and firms who want to understand the company and its direction. An introduction only: nothing is offered for investment on this website.",
    tile: "tile--violet span-2",
  },
  { name: "Strategic partnerships", text: "Businesses whose strengths complement what we are planning." },
  { name: "Business networking", text: "Founders, operators and advisers in and around this industry." },
  { name: "Commercial opportunities", text: "Lawful arrangements that could make sense once the company can enter them." },
  { name: "Industry connections", text: "Introductions to the people a company at this stage should know.", tile: "invest-who--sun" },
];

const EXISTS: StatusEntry[] = [
  { label: "Brand and emblem", value: "In place", state: "set" },
  { label: "Product plan", value: `${SITE.plannedProducts} planned`, state: "set" },
  { label: "Community", value: "The Retreats family", state: "set" },
];

const NOT_YET: StatusEntry[] = [
  { label: "Operating location", value: "Under evaluation", state: "open" },
  { label: "Facilities, licenses, sales", value: "None yet", state: "none" },
  { label: "Financial projections", value: "None", state: "none" },
];

const TALK = [
  { name: "Who you are", text: "Your background, your business and what drew you here." },
  { name: "Where we are", text: "What is decided, what is not, and what the company is waiting on." },
  { name: "Whether to keep talking", text: "If there is a shared reason to continue, we agree how. If not, we say so." },
];

const NOT_COVERED = [
  "Terms, amounts or structures",
  "Valuations or financial projections",
  "Promises of any return",
  "Launch dates or timelines",
];

/** The hero widget: a status page for the company, what exists and what does not. */
function CompanyStatus() {
  return (
    <div className="co-widget invest-status">
      <div className="co-widget__head">
        <p className="co-widget__title">Company status</p>
        <p className="co-pill co-pill--violet co-pill--live">In development</p>
      </div>
      <div className="invest-status__group">
        <p className="invest-status__legend">Exists today</p>
        <StatusList entries={EXISTS} />
      </div>
      <div className="invest-status__group">
        <p className="invest-status__legend">Not yet</p>
        <StatusList entries={NOT_YET} />
      </div>
    </div>
  );
}

export default function Investors() {
  const form = INQUIRY_FORMS.investor;

  return (
    <div className="co-page invest-page">
      <PageHero
        title="A conversation, *not an offer.*"
        lede={`${SITE.name} is early. Potential investors, strategic partners and businesses with a reason to talk: introduce yourself here.`}
        aside={<CompanyStatus />}
      >
        <div className="invest-hero__extra">
          <div className="btn-row btn-row--stack">
            <a href="#inquiry" className="btn btn--neon">
              Start a conversation
              <ArrowDown aria-hidden="true" />
            </a>
            <Link to="/partnerships" className="btn btn--glass" viewTransition>
              Industry partnerships
            </Link>
          </div>
          <p className="invest-hero__note">
            Nothing on this website is an offer to sell or a solicitation to buy securities.
          </p>
        </div>
      </PageHero>

      {/* Who this is for: five tiles. */}
      <section className="section section--ink" aria-labelledby="invest-for-title">
        <div className="container">
          <header className="co-head">
            <h2 id="invest-for-title" className="display-m" data-reveal>
              Who this page is for.
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              If you make, grow, test, pack or move product, start on the{" "}
              <Link to="/partnerships" viewTransition>
                Partnerships page
              </Link>
              .
            </p>
          </header>
          <ul className="bento co-scroller" aria-label="Who this page is for" tabIndex={0}>
            {AUDIENCE.map(({ name, text, tile }, i) => (
              <li
                key={name}
                className={`tile invest-who${tile ? ` ${tile}` : ""}`}
                data-reveal
                style={{ "--reveal-i": i % 3 } as React.CSSProperties}
              >
                <h3 className="invest-who__name">{name}</h3>
                <p className="invest-who__text">{text}</p>
              </li>
            ))}
          </ul>
          <p className="co-swipe" aria-hidden="true">
            Swipe for all five
            <ArrowRight />
          </p>
        </div>
      </section>

      {/* Where the company stands: a full sunset-to-violet band. */}
      <section className="section invest-stand" aria-labelledby="invest-stage-title">
        <div className="container invest-stand__grid">
          <h2 id="invest-stage-title" className="display-l invest-stand__title" data-reveal>
            <span>No projections.</span>
            <span>No promises.</span>
            <span>A conversation.</span>
          </h2>
          <div className="invest-stand__card" data-reveal="right">
            <p>
              {SITE.name} is a hemp and cannabis brand in development, part of the wider Retreats family.
            </p>
            <p>
              The honest answer to most early questions is that it has not been decided yet. We would rather say so
              than fill the gap with numbers.
            </p>
            <div className="invest-stand__wait">
              <span>What the company is waiting on</span>
              <strong>Pending Texas legislation, which we are monitoring.</strong>
            </div>
            <Link to="/cultivation" className="link-arrow" viewTransition>
              How that shapes the plans
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* A first conversation: what it covers, and what it will not. */}
      <section className="section section--ink" aria-labelledby="invest-talk-title">
        <div className="container">
          <header className="co-head">
            <h2 id="invest-talk-title" className="display-m" data-reveal>
              What to expect.
            </h2>
          </header>
          <div className="invest-talk">
            <div className="tile tile--lit invest-talk__panel" data-reveal="left">
              <h3 className="invest-talk__title">What it covers</h3>
              <dl className="invest-covers">
                {TALK.map((item) => (
                  <div key={item.name} className="invest-covers__item">
                    <Check aria-hidden="true" />
                    <dt>{item.name}</dt>
                    <dd>{item.text}</dd>
                  </div>
                ))}
              </dl>
              <a href="#inquiry" className="link-arrow">
                It starts with the inquiry form
                <ArrowDown aria-hidden="true" />
              </a>
            </div>
            <aside className="tile invest-talk__panel" aria-labelledby="invest-not-title" data-reveal="right">
              <h3 id="invest-not-title" className="invest-talk__title">
                What it will not include
              </h3>
              <ul className="invest-not__list">
                {NOT_COVERED.map((item) => (
                  <li key={item}>
                    <Minus aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="invest-not__foot">
                If a conversation ever reached that point, it would continue directly with the company, with the proper
                documents and advisers, and subject to applicable law.
              </p>
            </aside>
          </div>
        </div>
      </section>

      {/* The inquiry: the notice beside the form. */}
      <section id="inquiry" className="section section--char invest-inquiry" aria-labelledby="invest-inquiry-title">
        <div className="container invest-inquiry__grid">
          <div className="invest-inquiry__intro">
            <h2 id="invest-inquiry-title" className="display-m" data-reveal>
              Introduce <em>yourself.</em>
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              Tell us who you are and what you would like to talk about. Please read the notice first.
            </p>
            <div className="invest-notice" role="note" aria-labelledby="invest-notice-title" data-reveal>
              <h3 id="invest-notice-title" className="invest-notice__title">
                <ShieldAlert aria-hidden="true" />
                Important notice
              </h3>
              <ul className="invest-notice__list">
                <li>
                  <strong>This is not an offer.</strong> Nothing on this website is an offer to sell, or a solicitation
                  of an offer to buy, any securities.
                </li>
                <li>
                  <strong>No projections, no promised returns.</strong> The company publishes no financial projections
                  and promises no returns of any kind.
                </li>
                <li>
                  <strong>Any discussion happens directly.</strong> It would take place with the company itself and be
                  subject to applicable law.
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
                This form starts a conversation. It is not an application, a subscription or a commitment. Never send
                money or financial account details through it.
              </span>
            </p>
            <InquiryForm kind="investor" />
          </div>
        </div>
      </section>
    </div>
  );
}
