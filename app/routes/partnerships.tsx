// /partnerships: who Retreats Canna Co. wants to connect with, how an inquiry
// is handled, what the company looks for in a partner, and the inquiry forms.
// The site header's "Business Inquiry" button lands on #inquiry here.

import { Link } from "react-router";
import { ArrowDown, ArrowRight, ArrowUpRight, Check } from "lucide-react";

import type { Route } from "./+types/partnerships";
import { ClosingCta, PageHero, SectionHeading } from "~/components/blocks";
import { Ledger, type LedgerItem } from "~/components/company/Ledger";
import { InquiryTabs } from "~/components/InquiryTabs";
import { INQUIRY_FORMS, type InquiryKind } from "~/lib/inquiries";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/styles/pages/partnerships.css";

const FORM_KINDS: InquiryKind[] = ["manufacturer", "supplier", "general"];

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/partnerships",
    title: "Partnerships",
    description:
      "Retreats Canna Co. is a brand in development. We want to meet licensed manufacturers, cultivators, suppliers, laboratories and distributors.",
  });
}

/**
 * A link down to the inquiry forms that also opens the right tab. Without
 * scripts it is a plain link to the form section.
 */
function FormLink({ kind }: { kind: InquiryKind }) {
  return (
    <a
      href="#inquiry"
      className="partners-form-link"
      onClick={() => document.getElementById(`inquiry-tab-${kind}`)?.click()}
    >
      Use the {INQUIRY_FORMS[kind].label.toLowerCase()} form
      <ArrowDown aria-hidden="true" />
    </a>
  );
}

const PARTNERS: (Omit<LedgerItem, "aside"> & { form: InquiryKind })[] = [
  {
    name: "Licensed manufacturers",
    text: "Manufacturers and processors who hold the licenses their work requires. We would talk about what you make, your capabilities, and whether you could one day produce products to our specification.",
    form: "manufacturer",
  },
  {
    name: "Cultivators",
    text: "Growers operating lawfully where they are. A conversation would cover how you grow, the standards you keep, and how a future supply relationship might work.",
    form: "supplier",
  },
  {
    name: "Agricultural suppliers",
    text: "The inputs and equipment that cultivation depends on. Tell us what you supply and what a company at the planning stage should know before it chooses.",
    form: "supplier",
  },
  {
    name: "Packaging companies",
    text: "Packaging is part of the product. We would talk about materials, formats, labeling requirements and what you need from a brand to begin.",
    form: "supplier",
  },
  {
    name: "Testing laboratories",
    text: "Independent laboratories. We want to understand how you work and how results are reported, well before there is a product to test.",
    form: "supplier",
  },
  {
    name: "Distribution partners",
    text: "Licensed distributors and logistics providers. Early conversations are about the regions you cover and what you require from the brands you carry.",
    form: "supplier",
  },
  {
    name: "Industry professionals",
    text: "People with compliance, legal, facility, operations or brand experience in this industry. We are here to learn from those who have done the work.",
    form: "general",
  },
  {
    name: "Other legitimate businesses",
    text: "If your business is lawful and you see a reason to talk that is not on this list, tell us what you have in mind.",
    form: "general",
  },
];

const ROUTE = [
  { stage: "Inputs", who: "Agricultural suppliers" },
  { stage: "Cultivation", who: "Cultivators" },
  { stage: "Manufacturing", who: "Licensed manufacturers" },
  { stage: "Testing", who: "Testing laboratories" },
  { stage: "Packaging", who: "Packaging companies" },
  { stage: "Distribution", who: "Distribution partners" },
];

const STEPS = [
  {
    title: "Send an inquiry",
    text: "Choose the form that fits and tell us who you are, what you do and why you are reaching out. Plain detail helps more than polish.",
  },
  {
    title: "We review it",
    text: "Your inquiry is read by the people building the company. We look at what you do and whether it matches something we are planning.",
  },
  {
    title: "We reply if there is a fit",
    text: "If we see a reason to talk, we reply by email to the address you gave. We cannot promise when, and we may not be able to answer every inquiry.",
  },
];

const FIT = [
  {
    name: "Legitimacy and proper licensing",
    text: "A real, lawfully operating business that holds whatever licenses its own work requires, and can show it.",
  },
  {
    name: "Professional conduct",
    text: "Clear communication, respect, and doing what you said you would do.",
  },
  {
    name: "Alignment with our values",
    text: "Responsibility, quality, transparency and community matter to us. We look for partners who would say the same and mean it.",
  },
  {
    name: "Compliance with applicable law",
    text: "We intend to work only within the law that applies, wherever we end up operating. We expect the same of anyone we work with.",
  },
];

export default function Partnerships() {
  return (
    <>
      <PageHero
        eyebrow="Industry partnerships"
        title="Built with the *right people,* from the start."
        lede={`${SITE.name} is a brand in development with ${SITE.plannedProducts} planned products. We are meeting the businesses that could one day help make them real. If that could be you, tell us what you do.`}
      >
        <div className="btn-row btn-row--stack">
          <a href="#inquiry" className="btn btn--neon">
            Send a business inquiry
            <ArrowDown aria-hidden="true" />
          </a>
          <Link to="/investors" className="btn btn--gold" viewTransition>
            Investor inquiries
          </Link>
        </div>
        <p className="partners-hero__note">
          Three short forms: manufacturers, suppliers and general business. Nothing here is an agreement or a
          commitment by either side.
        </p>
      </PageHero>

      <section className="section section--ink" aria-labelledby="partners-who-title">
        <div className="container">
          <div className="partners-who__grid">
            <div className="partners-who__intro">
              <SectionHeading
                num="01"
                eyebrow="Who we want to meet"
                id="partners-who-title"
                title="Eight kinds of conversation *we are ready to have.*"
              />
              <div className="partners-who__aside" data-reveal>
                <p className="muted">
                  We are not buying, selling or contracting today. We are learning who does this work well, so the
                  right relationships exist when decisions are made.
                </p>
                <a href="#inquiry" className="link-arrow">
                  Go to the inquiry forms
                  <ArrowRight aria-hidden="true" />
                </a>
              </div>
            </div>

            <Ledger items={PARTNERS.map(({ form, ...item }) => ({ ...item, aside: <FormLink kind={form} /> }))} />
          </div>

          <figure className="partners-route" data-reveal aria-labelledby="partners-route-title">
            <div className="partners-route__head">
              <h3 id="partners-route-title" className="h-label partners-route__title">
                The planned route, from field to finished product
              </h3>
              <p className="co-margin-note">Plan only · Not to scale · Under evaluation</p>
            </div>
            <ol className="partners-route__stops">
              {ROUTE.map((stop, i) => (
                <li key={stop.stage} className="partners-route__stop">
                  <span className="partners-route__marker" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <p className="partners-route__stage">{stop.stage}</p>
                  <p className="partners-route__who">{stop.who}</p>
                </li>
              ))}
            </ol>
            <figcaption className="partners-route__foot">
              <p>
                <strong>Along the whole route:</strong> industry professionals and other legitimate businesses whose
                experience applies at more than one stage.
              </p>
              <p>
                This is a simplified picture of the path a product would take. No stage of it exists yet. Which
                stages we would run ourselves and which we would trust to partners has not been decided.
              </p>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="section section--char" aria-labelledby="partners-how-title">
        <div className="container">
          <SectionHeading num="02" eyebrow="How it works" id="partners-how-title" title="Three steps. *No runaround.*" />
          <ol className="partners-steps">
            {STEPS.map((step, i) => (
              <li key={step.title} className="partners-step" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <span className="partners-step__num" aria-hidden="true">
                  {i + 1}
                </span>
                <h3 className="h-card partners-step__title">{step.title}</h3>
                <p className="partners-step__text">{step.text}</p>
              </li>
            ))}
          </ol>
          <p className="lede partners-steps__note" data-reveal>
            A reply is the start of a conversation and nothing more. Anything beyond that would be agreed directly, in
            writing, and only when the company is in a position to agree to it.
          </p>
        </div>
      </section>

      <section className="section section--ink" aria-labelledby="partners-fit-title">
        <div className="container grid-2">
          <div>
            <SectionHeading
              num="03"
              eyebrow="What we look for"
              id="partners-fit-title"
              title="The same standard *we hold ourselves to.*"
              lede="We would rather have a few relationships we can stand behind than a long list we cannot."
            />
            <p className="partners-fit__return" data-reveal>
              <strong>What you can expect from us</strong>
              Honesty about how early we are, plain answers about what is and is not decided, and respect for your
              time.
            </p>
          </div>
          <ul className="partners-fit__list">
            {FIT.map((item, i) => (
              <li key={item.name} className="partners-fit__item" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <Check aria-hidden="true" />
                <h3 className="partners-fit__name">{item.name}</h3>
                <p className="partners-fit__text">{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="inquiry" className="section section--char partners-inquiry" aria-labelledby="partners-inquiry-title">
        <div className="container">
          <div className="partners-inquiry__grid">
            <div className="partners-inquiry__intro">
              <SectionHeading
                num="04"
                eyebrow="Business inquiry"
                id="partners-inquiry-title"
                title="Tell us *what you do.*"
                lede="Pick the form closest to your business. If none fits, use General."
              />
              <dl className="partners-inquiry__which" data-reveal>
                <div>
                  <dt>Manufacturers</dt>
                  <dd>Licensed manufacturers and processors.</dd>
                </div>
                <div>
                  <dt>Suppliers</dt>
                  <dd>Cultivators, agricultural suppliers, packaging companies, laboratories and distributors.</dd>
                </div>
                <div>
                  <dt>General</dt>
                  <dd>Industry professionals and any other legitimate business.</dd>
                </div>
              </dl>
              <div className="partners-inquiry__investors" data-reveal>
                <p>Looking for an investor or strategic conversation instead?</p>
                <Link to="/investors" className="link-arrow" viewTransition>
                  Investor &amp; Business Inquiries
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </div>
            </div>

            <InquiryTabs kinds={FORM_KINDS} />
          </div>
        </div>
      </section>

      <ClosingCta
        title="Good work starts with *a straight conversation.*"
        text="Get to know the company behind the inquiry form: who we are, why we are building, and the path we intend to take."
        primary={{ label: "About the company", to: "/about" }}
        secondary={{ label: "Investor & Business Inquiries", to: "/investors" }}
      />
    </>
  );
}
