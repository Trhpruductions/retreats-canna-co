// /compliance: how the company approaches compliance while it is in
// development (Specialization Phase 7). It explains the process the team
// actually runs in the admin (product compliance files, the legal library,
// two locks before anything can be sold) and shows live counts from those
// records. It never says the company or any product is authorized: status is
// stated on /legal/regulatory-disclosures, and nothing here is legal advice.
// Gradient text appears twice only: the page title and "Two locks".

import { Link } from "react-router";
import { ArrowUpRight, BadgeCheck, Eye, FileSearch, Landmark, Lock, Scale, ShieldOff } from "lucide-react";

import type { Route } from "./+types/compliance";
import { ClosingCta, PageHero, StageNotice } from "~/components/blocks";
import { REVIEW_AREA_LABELS, REVIEW_AREAS, type ReviewArea } from "~/lib/admin/product-compliance";
import { getCompliancePublic } from "~/lib/compliance-public.server";
import { salesAuthorized } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/components/company/company.css";
import "~/styles/pages/compliance.css";

export async function loader() {
  const [numbers, sales] = await Promise.all([getCompliancePublic(), salesAuthorized()]);
  return { numbers, salesAuthorized: sales };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/compliance",
    title: "How We Approach Compliance",
    description:
      "How Retreats Canna Co. handles compliance while in development: a compliance file for every planned product, official legal sources only, and two locks before anything could ever be sold.",
  });
}

const PRINCIPLES = [
  {
    icon: Landmark,
    name: "Official sources only",
    text: "Our legal library links to the statute, regulation or agency notice itself, never a blog or a summary site. Every entry shows when it was last checked against that source.",
    tile: "tile--neon span-2",
  },
  {
    icon: FileSearch,
    name: "Evidence before status",
    text: "Nothing is marked verified, approved or complete without the document behind it attached: a certificate of analysis, label artwork, a signed record.",
    tile: "",
  },
  {
    icon: BadgeCheck,
    name: "A named person signs",
    text: "Every approval is recorded with who made it and when. Changing an approved product reopens its review.",
    tile: "",
  },
  {
    icon: Eye,
    name: "Watched, not assumed",
    text: "Official sources are re-checked automatically every day. When one changes, the entry is flagged for re-verification and the products it touches are listed.",
    tile: "tile--sunset",
  },
  {
    icon: Scale,
    name: "Attorney review is separate",
    text: "Our own research is labelled as not reviewed by an attorney until a licensed attorney has actually reviewed it.",
    tile: "",
  },
  {
    icon: ShieldOff,
    name: "No health claims",
    text: "We make no health, medical or therapeutic claims about hemp, cannabis or any planned product, and our product records are written to avoid them.",
    tile: "tile--lit comp-principle--wide",
  },
];

/** What each review needs, in plain words (the admin enforces the exact rule). */
const EVIDENCE: Record<ReviewArea, string> = {
  classification: "What the product is in regulatory terms, and the reasoning behind that, written down.",
  formulation: "Every ingredient listed with the role it plays.",
  sourcing: "The supplier or manufacturer that would make it, chosen and recorded.",
  testing: "A passing lab test with its certificate of analysis attached.",
  labeling: "The label artwork attached and the statements a label must carry written down.",
  legal: "Comes last: only after the other five are approved, with a note saying what was checked and by whom.",
};

function formatDay(day: string | null): string {
  if (!day) return "Not yet";
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export default function Compliance({ loaderData }: Route.ComponentProps) {
  const { numbers: n, salesAuthorized } = loaderData;
  const stats: { label: string; value: string; none?: boolean; lead?: boolean }[] = [
    {
      label: "Planned products with an approved compliance file",
      value: `${n.productsCleared} of ${n.productsPlanned}`,
      none: n.productsCleared === 0,
      lead: true,
    },
    {
      label: "Legal authorities tracked",
      value: n.authorities ? `${n.authorities} across ${n.jurisdictions} ${n.jurisdictions === 1 ? "jurisdiction" : "jurisdictions"}` : "None yet",
      none: n.authorities === 0,
    },
    { label: "Last checked against an official source", value: formatDay(n.lastVerifiedOn), none: !n.lastVerifiedOn },
    { label: "Reviewed by an attorney", value: n.authorities ? `${n.attorneyReviewed} of ${n.authorities}` : "None yet", none: n.attorneyReviewed === 0 },
    { label: "Sources changed, awaiting re-check", value: String(n.needsReverify), none: n.needsReverify === 0 },
    { label: "Company-wide sales switch", value: salesAuthorized ? "On" : "Off: nothing can be sold", none: !salesAuthorized },
  ];

  return (
    <div className="co-page comp-page">
      <PageHero
        title="Compliance before *commerce.*"
        lede="How we handle compliance while the company is in development. Every number on this page is read live from the records our team works in."
      >
        <div className="comp-hero__extra">
          <Link to="/legal/regulatory-disclosures" className="btn btn--glass" viewTransition>
            Our current regulatory status
            <ArrowUpRight aria-hidden="true" />
          </Link>
          <StageNotice />
        </div>
      </PageHero>

      {/* The live record. */}
      <section className="section section--ink" aria-labelledby="comp-record-title">
        <div className="container">
          <header className="co-head">
            <h2 id="comp-record-title" className="display-m" data-reveal>
              The record, as it stands.
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              Counts only, straight from our compliance and legal records. They change when the records do.
            </p>
          </header>
          <dl className="comp-stats">
            {stats.map((s, i) => (
              <div
                key={s.label}
                className={`comp-stat${s.lead ? " comp-stat--lead" : ""}${s.none ? " comp-stat--none" : ""}`}
                data-reveal
                style={{ "--reveal-i": i % 3 } as React.CSSProperties}
              >
                <dt className="comp-stat__label">{s.label}</dt>
                <dd className="comp-stat__value">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Two locks. */}
      <section className="section section--char" aria-labelledby="comp-locks-title">
        <div className="container comp-locks">
          <div>
            <h2 id="comp-locks-title" className="display-m" data-reveal>
              <em>Two locks</em> before anything is sold.
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              The website itself will not show a product as available unless both are open.{" "}
              {n.productsCleared === 0 && !salesAuthorized
                ? "Neither is open today."
                : salesAuthorized
                  ? `The company-wide switch is on; ${n.productsCleared} of ${n.productsPlanned} product files are approved.`
                  : `${n.productsCleared} of ${n.productsPlanned} product files are approved; the company-wide switch is off.`}
            </p>
          </div>
          <ol className="comp-locks__list">
            <li className="tile comp-lock" data-reveal>
              <span className="comp-lock__icon" aria-hidden="true">
                <Lock />
              </span>
              <h3>The product's own file</h3>
              <p>All six reviews below approved for that exact product, legal review last.</p>
            </li>
            <li className="tile comp-lock" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <span className="comp-lock__icon" aria-hidden="true">
                <Lock />
              </span>
              <h3>The company-wide switch</h3>
              <p>Kept off by the owner until the company holds the licences and approvals the law requires.</p>
            </li>
          </ol>
        </div>
      </section>

      {/* The six reviews. */}
      <section className="section section--ink" aria-labelledby="comp-file-title">
        <div className="container">
          <header className="co-head">
            <h2 id="comp-file-title" className="display-m" data-reveal>
              Every product gets a file.
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              Every one of the {SITE.plannedProducts} planned products is checked in six reviews. None can be approved
              without its evidence.
            </p>
          </header>
          <ol className="comp-steps">
            {REVIEW_AREAS.map((area, i) => (
              <li key={area} className="comp-step" data-reveal style={{ "--reveal-i": i % 3 } as React.CSSProperties}>
                <span className="comp-step__num" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3 className="comp-step__name">{REVIEW_AREA_LABELS[area]}</h3>
                  <p className="comp-step__text">{EVIDENCE[area]}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Principles. */}
      <section className="section section--char" aria-labelledby="comp-rules-title">
        <div className="container">
          <header className="co-head">
            <h2 id="comp-rules-title" className="display-m" data-reveal>
              The rules we hold ourselves to.
            </h2>
          </header>
          <ul className="bento comp-principles">
            {PRINCIPLES.map(({ icon: Icon, name, text, tile }, i) => (
              <li key={name} className={`tile comp-principle${tile ? ` ${tile}` : ""}`} data-reveal style={{ "--reveal-i": i % 3 } as React.CSSProperties}>
                <span className="comp-principle__icon" aria-hidden="true">
                  <Icon />
                </span>
                <h3 className="comp-principle__name">{name}</h3>
                <p className="comp-principle__text">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* What this page is not. */}
      <section className="section section--ink" aria-labelledby="comp-not-title">
        <div className="container comp-not">
          <h2 id="comp-not-title" className="comp-not__title" data-reveal>
            What this page is not
          </h2>
          <ul data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
            <li>It is not a statement that the company, or any product, is licensed, approved or authorized. Our status is on the <Link to="/legal/regulatory-disclosures">Regulatory Disclosures</Link> page.</li>
            <li>It is not legal advice and does not describe what any law permits. If you need that, please speak to a qualified attorney.</li>
            <li>It describes the process we follow. Counts above come from our own records and have not been audited by anyone outside the company.</li>
          </ul>
        </div>
      </section>

      <ClosingCta
        title="Labs, manufacturers and compliance pros: talk to us."
        text="Testing laboratories, licensed manufacturers and compliance professionals can reach us through the business inquiry form."
        primary={{ label: "Start a business inquiry", to: "/partnerships#inquiry" }}
        secondary={{ label: "Read our regulatory status", to: "/legal/regulatory-disclosures" }}
      />
    </div>
  );
}
