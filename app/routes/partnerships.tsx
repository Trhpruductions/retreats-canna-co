// /partnerships: who Retreats Canna Co. wants to connect with, the planned
// route from field to finished product, how an inquiry is handled, what the
// company looks for in a partner, and the inquiry forms.
// The site header's "Business Inquiry" button lands on #inquiry here.
// Lead colours: cyan and green. Gradient text appears twice only: the page
// title and "Tell us what you do". The page ends with the forms.

import { Link } from "react-router";
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  Factory,
  FlaskConical,
  Package,
  Sprout,
  Tractor,
  Truck,
  type LucideIcon,
} from "lucide-react";

import type { Route } from "./+types/partnerships";
import { PageHero } from "~/components/blocks";
import { LatestUpdate, pickRelatedPost, type LatestPost } from "~/components/company/LatestUpdate";
import { InquiryTabs } from "~/components/InquiryTabs";
import { listPublishedNews } from "~/lib/data.server";
import { INQUIRY_FORMS, type InquiryKind } from "~/lib/inquiries";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/components/company/company.css";
import "~/styles/pages/partnerships.css";

const FORM_KINDS: InquiryKind[] = ["manufacturer", "supplier", "general"];

export async function loader(_: Route.LoaderArgs) {
  // Only partnership or business news belongs beside the forms; nothing otherwise.
  const news = await listPublishedNews(20);
  return { related: pickRelatedPost(news, ["partnership", "business"]) };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/partnerships",
    title: "Partnerships",
    description:
      "Retreats Canna Co. is a brand in development. We want to meet licensed manufacturers, cultivators, suppliers, laboratories and distributors.",
  });
}

/** Opens the inquiry tab for a form. The link itself scrolls to the forms. */
function openInquiryTab(kind: InquiryKind) {
  document.getElementById(`inquiry-tab-${kind}`)?.click();
}

/** The hero's three routes: which business uses which form. */
const PICKS: { kind: InquiryKind; who: string }[] = [
  { kind: "manufacturer", who: "You make or process product" },
  { kind: "supplier", who: "You grow, supply, package, test or distribute" },
  { kind: "general", who: "Industry professionals and other lawful businesses" },
];

/**
 * The hero's own element: "which form fits", as three outline pill links.
 * Each jumps to the forms and opens the matching tab.
 */
function FormPicker({ related }: { related: LatestPost | null }) {
  return (
    <nav className="partners-picker" aria-labelledby="partners-picker-title">
      <p id="partners-picker-title" className="partners-picker__title">
        Which form fits?
      </p>
      <ul className="partners-picker__options">
        {PICKS.map(({ kind, who }) => (
          <li key={kind}>
            <a href="#inquiry" className="partners-option" onClick={() => openInquiryTab(kind)}>
              <span className="partners-option__name">{INQUIRY_FORMS[kind].title}</span>
              <span className="partners-option__who">{who}</span>
              <ArrowDown aria-hidden="true" />
            </a>
          </li>
        ))}
        <li>
          <Link to="/investors" className="partners-option partners-option--away" viewTransition>
            <span className="partners-option__name">Investor inquiry</span>
            <span className="partners-option__who">On its own page</span>
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </li>
      </ul>
      <LatestUpdate post={related} />
    </nav>
  );
}

const PARTNERS: { name: string; text: string; form: InquiryKind }[] = [
  { name: "Licensed manufacturers", text: "What you make, your capabilities, and whether you could one day produce to our specification.", form: "manufacturer" },
  { name: "Cultivators", text: "Growers operating lawfully where they are: how you grow and the standards you keep.", form: "supplier" },
  { name: "Agricultural suppliers", text: "The inputs and equipment cultivation depends on, and what to know before choosing.", form: "supplier" },
  { name: "Packaging companies", text: "Materials, formats, labeling requirements and what you need from a brand to begin.", form: "supplier" },
  { name: "Testing laboratories", text: "How you work and report results, well before there is a product to test.", form: "supplier" },
  { name: "Distribution partners", text: "Licensed distributors and logistics providers: the regions you cover and what you require.", form: "supplier" },
  { name: "Industry professionals", text: "Compliance, legal, facility, operations or brand experience. We are here to learn.", form: "general" },
  { name: "Other legitimate businesses", text: "A lawful business with a reason to talk that is not on this list.", form: "general" },
];

const ROUTE: { stage: string; who: string; icon: LucideIcon }[] = [
  { stage: "Inputs", who: "Agricultural suppliers", icon: Tractor },
  { stage: "Cultivation", who: "Cultivators", icon: Sprout },
  { stage: "Manufacturing", who: "Licensed manufacturers", icon: Factory },
  { stage: "Testing", who: "Testing laboratories", icon: FlaskConical },
  { stage: "Packaging", who: "Packaging companies", icon: Package },
  { stage: "Distribution", who: "Distribution partners", icon: Truck },
];

const STEPS = [
  { title: "Send an inquiry", text: "Pick the form that fits. Tell us who you are, what you do and why you are reaching out." },
  { title: "We review it", text: "The people building the company read it and look for a match with what we are planning." },
  { title: "We reply if there is a fit", text: "By email, to the address you gave. We cannot promise when, or answer every inquiry." },
];

const FIT = [
  { name: "Legitimacy and proper licensing", text: "A lawfully operating business with whatever licenses its own work requires." },
  { name: "Professional conduct", text: "Clear communication, respect, and doing what you said you would do." },
  { name: "Alignment with our values", text: "Responsibility, quality, transparency and community, meant and not just said." },
  { name: "Compliance with applicable law", text: "We intend to work only within the law that applies, and expect the same of partners." },
];

export default function Partnerships({ loaderData }: Route.ComponentProps) {
  return (
    <div className="co-page partners-page">
      <PageHero
        title="Built with the *right people.*"
        lede={`${SITE.plannedProducts} planned products, and the businesses that could one day help make them real. Tell us what you do.`}
        aside={<FormPicker related={loaderData.related} />}
      >
        <div className="partners-hero__extra">
          <div className="btn-row btn-row--stack">
            <a href="#inquiry" className="btn btn--neon">
              Send a business inquiry
              <ArrowDown aria-hidden="true" />
            </a>
            <Link to="/investors" className="btn btn--glass" viewTransition>
              Investor inquiries
            </Link>
          </div>
          <p className="partners-hero__note">Nothing here is an agreement or a commitment by either side.</p>
        </div>
      </PageHero>

      {/* Who we want to meet: a two-column list, each entry pointing at its form. */}
      <section className="section section--ink" aria-labelledby="partners-who-title">
        <div className="container">
          <header className="co-head">
            <h2 id="partners-who-title" className="display-m" data-reveal>
              Who we want to meet.
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              We are not buying, selling or contracting today. We are learning who does this work well.
            </p>
          </header>
          <ul className="partners-types" aria-label="Who we want to meet">
            {PARTNERS.map(({ name, text, form }, i) => (
              <li key={name} className="partners-type" data-reveal style={{ "--reveal-i": i % 2 } as React.CSSProperties}>
                <h3 className="partners-type__name">{name}</h3>
                <p className="partners-type__text">{text}</p>
                <a href="#inquiry" className="partners-type__link" onClick={() => openInquiryTab(form)}>
                  {INQUIRY_FORMS[form].label} form
                  <ArrowDown aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>

          <figure className="glass partners-route" data-reveal aria-labelledby="partners-route-title">
            <div className="partners-route__head">
              <h3 id="partners-route-title" className="partners-route__title">
                Field to finished product
              </h3>
              <p className="partners-route__chips">
                <span className="co-pill co-pill--cyan">Plan only</span>
                <span className="co-pill co-pill--sun">Under evaluation</span>
              </p>
            </div>
            <ol className="partners-route__stops">
              {ROUTE.map(({ stage, who, icon: Icon }) => (
                <li key={stage} className="partners-stop">
                  <span className="partners-stop__dot" aria-hidden="true">
                    <Icon />
                  </span>
                  <p className="partners-stop__stage">{stage}</p>
                  <p className="partners-stop__who">{who}</p>
                </li>
              ))}
            </ol>
            <figcaption className="partners-route__foot">
              <strong>No stage of this exists yet.</strong> Which stages we would run ourselves and which we would trust
              to partners has not been decided. Industry professionals can help at every stage.
            </figcaption>
          </figure>
        </div>
      </section>

      {/* How it works: three big steps. */}
      <section className="section section--char" aria-labelledby="partners-how-title">
        <div className="container">
          <header className="co-head">
            <h2 id="partners-how-title" className="display-m" data-reveal>
              How an inquiry works.
            </h2>
          </header>
          <ol className="partners-steps">
            {STEPS.map((step, i) => (
              <li key={step.title} className="partners-step" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <span className="partners-step__num" aria-hidden="true">
                  {i + 1}
                </span>
                <h3 className="partners-step__title">{step.title}</h3>
                <p className="partners-step__text">{step.text}</p>
              </li>
            ))}
          </ol>
          <p className="partners-steps__note" data-reveal>
            <strong>A reply starts a conversation, nothing more.</strong> Anything beyond that would be agreed directly,
            in writing, and only when the company is in a position to agree to it.
          </p>
        </div>
      </section>

      {/* What we look for: a cyan promise tile beside a checklist. */}
      <section className="section section--ink" aria-labelledby="partners-fit-title">
        <div className="container partners-fit">
          <div className="tile tile--cyan partners-fit__promise" data-reveal="left">
            <h2 id="partners-fit-title" className="display-m">
              The standard we hold ourselves to.
            </h2>
            <div>
              <p className="partners-fit__promise-label">What you can expect from us</p>
              <p className="partners-fit__promise-text">
                Honesty about how early we are, plain answers about what is decided, and respect for your time.
              </p>
            </div>
          </div>
          <ul className="partners-fit__list" aria-label="What we look for in a partner">
            {FIT.map((item, i) => (
              <li key={item.name} className="tile partners-fit__item" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <Check aria-hidden="true" />
                <h3 className="partners-fit__name">{item.name}</h3>
                <p className="partners-fit__text">{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* The inquiry forms. */}
      <section id="inquiry" className="section section--char partners-inquiry" aria-labelledby="partners-inquiry-title">
        <div className="container partners-inquiry__grid">
          <div className="partners-inquiry__intro">
            <h2 id="partners-inquiry-title" className="display-m" data-reveal>
              Tell us <em>what you do.</em>
            </h2>
            <p className="lead" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              Pick the form closest to your business. If none fits, use General.
            </p>
            <dl className="partners-which" data-reveal>
              <div>
                <dt>Manufacturers</dt>
                <dd>Licensed manufacturers and processors.</dd>
              </div>
              <div>
                <dt>Suppliers</dt>
                <dd>Cultivators, agricultural suppliers, packaging, laboratories and distributors.</dd>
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
      </section>
    </div>
  );
}
