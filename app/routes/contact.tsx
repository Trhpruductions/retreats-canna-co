// Contact: five route tiles (three answered by the form on this page, two with
// forms of their own), then the general form with the right inquiry type
// preselected and plain facts about how to reach us.

import { Link } from "react-router";
import { ArrowDown, ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/contact";
import { PageHero } from "~/components/blocks";
import { InquiryForm } from "~/components/InquiryForm";
import { getPublicSettings } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/styles/pages/contact.css";

const PRESELECTABLE = ["general", "media", "collaboration", "careers"] as const;

export async function loader({ request }: Route.LoaderArgs) {
  const type = new URL(request.url).searchParams.get("type") ?? "";
  const defaultInquiryType = (PRESELECTABLE as readonly string[]).includes(type) ? type : "";
  const settings = await getPublicSettings();
  return { defaultInquiryType, contactEmail: settings.contactEmail, social: [{ label: "Discord", url: settings.discordUrl ?? SITE.discord }, ...settings.social] };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/contact",
    title: "Contact",
    description:
      "Reach Retreats Canna Co. about general questions, business partnerships, suppliers, media or collaboration.",
  });
}

type ContactRoute = { id: string; title: string; text: string; to: string; cue: string; tone: "neon" | "magenta" | "lit" | "glass" };

const ROUTES: readonly ContactRoute[] = [
  {
    id: "general",
    title: "General inquiries",
    text: "A question about the company or the website.",
    to: "/contact?type=general#form",
    cue: "Use the form below",
    tone: "neon",
  },
  {
    id: "media",
    title: "Media inquiries",
    text: "Journalists, podcasters and writers covering the industry.",
    to: "/contact?type=media#form",
    cue: "Use the form below",
    tone: "magenta",
  },
  {
    id: "collaboration",
    title: "Collaboration",
    text: "Creators, brands and communities with an idea to build alongside us.",
    to: "/contact?type=collaboration#form",
    cue: "Use the form below",
    tone: "lit",
  },
  {
    id: "partnerships",
    title: "Business partnerships",
    text: "Manufacturers, laboratories and other industry businesses.",
    to: "/partnerships#inquiry",
    cue: "Go to the partnerships form",
    tone: "glass",
  },
  {
    id: "supplier",
    title: "Supplier inquiries",
    text: "Tell us what you supply and how you work.",
    to: "/inquiry/supplier",
    cue: "Go to the supplier form",
    tone: "glass",
  },
];

const TONE_CLASS: Record<ContactRoute["tone"], string> = {
  neon: "contact-card--neon",
  magenta: "contact-card--magenta",
  lit: "tile--lit contact-card--glass",
  glass: "contact-card--glass",
};

export default function Contact({ loaderData }: Route.ComponentProps) {
  const { defaultInquiryType, contactEmail, social } = loaderData;

  return (
    <div className="contact-page">
      <PageHero
        eyebrow="Contact"
        title="Tell us *what you have in mind.*"
        lede="Pick a route, or write to us below. Every message reaches the people building the company."
        aside={
          <ul className="contact-routes" aria-label="Choose a route">
            {ROUTES.map((route, i) => (
              <li key={route.id} className="contact-routes__item" data-reveal style={{ "--reveal-i": Math.min(i, 3) } as React.CSSProperties}>
                <Link to={route.to} className={`tile contact-card ${TONE_CLASS[route.tone]}`}>
                  <span className="contact-card__title">{route.title}</span>
                  <span className="contact-card__cue">
                    <span className="visually-hidden">{route.text} {route.cue}</span>
                    <ArrowUpRight aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        }
      >
        <div className="btn-row btn-row--stack">
          <a href="#form" className="btn btn--neon">
            Write to us
            <ArrowDown aria-hidden="true" />
          </a>
          {contactEmail ? (
            <a href={`mailto:${contactEmail}`} className="contact-hero__email">
              {contactEmail}
            </a>
          ) : null}
        </div>
      </PageHero>

      <section id="form" className="section section--tight section--char" aria-labelledby="form-title">
        <div className="container contact-grid">
          <div className="contact-grid__intro">
            <h2 id="form-title" className="display-m" data-reveal>
              Write to us.
            </h2>
            <p className="lead">Choose the inquiry type that fits. Please do not include sensitive personal details.</p>
            <dl className="contact-facts">
              {contactEmail ? (
                <div>
                  <dt>Email</dt>
                  <dd>
                    <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
                  </dd>
                </div>
              ) : null}
              {social.length ? (
                <div>
                  <dt>Follow</dt>
                  <dd>
                    <ul className="contact-social">
                      {social.map((s) => (
                        <li key={s.url}>
                          <a href={s.url} target="_blank" rel="noopener noreferrer">
                            {s.label}
                            <span className="visually-hidden"> (opens in a new tab)</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>Visits</dt>
                <dd>We are not open to walk-in visits and have no public premises.</dd>
              </div>
              <div>
                <dt>Products</dt>
                <dd>We do not sell products. Nothing here is an offer to sell.</dd>
              </div>
              <div>
                <dt>Quick answer?</dt>
                <dd>
                  <Link to="/faq" viewTransition>
                    Read the FAQ
                  </Link>
                </dd>
              </div>
            </dl>
          </div>

          <div className="form-panel contact-grid__form">
            <InquiryForm key={defaultInquiryType} kind="general" defaultInquiryType={defaultInquiryType} />
          </div>
        </div>
      </section>
    </div>
  );
}
