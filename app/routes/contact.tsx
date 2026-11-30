// Contact: five routes for five kinds of inquiry, then the general form with
// the right inquiry type preselected, then plain facts about how to reach us.

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/contact";
import { ClosingCta, PageHero, RichLine, SectionHeading } from "~/components/blocks";
import { InquiryForm } from "~/components/InquiryForm";
import { getPublicSettings } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";

import "~/styles/pages/contact.css";

const PRESELECTABLE = ["general", "media", "collaboration", "careers"] as const;

export async function loader({ request }: Route.LoaderArgs) {
  const type = new URL(request.url).searchParams.get("type") ?? "";
  const defaultInquiryType = (PRESELECTABLE as readonly string[]).includes(type) ? type : "";
  const settings = await getPublicSettings();
  return { defaultInquiryType, contactEmail: settings.contactEmail, social: settings.social };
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

const ROUTES = [
  {
    num: "01",
    title: "General inquiries",
    text: "A question about the company, the website or anything not covered below.",
    to: "/contact?type=general#form",
    cue: "Use the form on this page",
  },
  {
    num: "02",
    title: "Business partnerships",
    text: "Manufacturers, laboratories and other industry businesses that want to talk about working together.",
    to: "/partnerships#inquiry",
    cue: "Go to the partnerships form",
  },
  {
    num: "03",
    title: "Supplier inquiries",
    text: "Tell us what you supply and how you work, so we can understand where you might fit.",
    to: "/inquiry/supplier",
    cue: "Go to the supplier form",
  },
  {
    num: "04",
    title: "Media inquiries",
    text: "Questions from journalists, podcasters, writers and anyone covering the industry.",
    to: "/contact?type=media#form",
    cue: "Use the form on this page",
  },
  {
    num: "05",
    title: "Collaboration requests",
    text: "Creators, brands and communities with an idea they would like to build alongside us.",
    to: "/contact?type=collaboration#form",
    cue: "Use the form on this page",
  },
] as const;

export default function Contact({ loaderData }: Route.ComponentProps) {
  const { defaultInquiryType, contactEmail, social } = loaderData;

  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Tell us who you are *and what you have in mind.*"
        lede="Pick the route that fits, or use the form below. Every message reaches the people building the company."
      />

      <section className="section section--ink" aria-labelledby="routes-title">
        <div className="container">
          <SectionHeading num="01" eyebrow="Choose a route" title="Five ways *in*" id="routes-title" />
          <ol className="contact-routes">
            {ROUTES.map((route, i) => (
              <li key={route.num} data-reveal style={{ "--reveal-i": Math.min(i, 3) } as React.CSSProperties}>
                <Link to={route.to} className="contact-route">
                  <span className="contact-route__num" aria-hidden="true">
                    {route.num}
                  </span>
                  <span className="contact-route__body">
                    <span className="h-card contact-route__title">{route.title}</span>
                    <span className="contact-route__text">{route.text}</span>
                  </span>
                  <span className="contact-route__cue">
                    {route.cue}
                    <ArrowUpRight aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="form" className="section section--char" aria-labelledby="form-title">
        <div className="container contact-grid">
          <div className="contact-grid__intro">
            <SectionHeading
              num="02"
              eyebrow="Write to us"
              title="The *general* form"
              id="form-title"
              lede="Choose the inquiry type that fits best. Please do not include sensitive personal details."
            />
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
            </dl>
          </div>

          <div className="form-panel contact-grid__form">
            <InquiryForm key={defaultInquiryType} kind="general" defaultInquiryType={defaultInquiryType} />
          </div>
        </div>
      </section>

      <section className="section section--ink contact-faq" aria-labelledby="faq-nudge">
        <div className="container contact-faq__inner">
          <h2 id="faq-nudge" className="h-serif h-serif--sm">
            <RichLine text="Looking for a *quick answer?*" />
          </h2>
          <Link to="/faq" className="link-arrow" viewTransition>
            Read the FAQ
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      </section>

      <ClosingCta
        title="One vision. *One growing family.*"
        text="We are early, and we would rather start the right conversations now."
        primary={{ label: "Business partnerships", to: "/partnerships" }}
        secondary={{ label: "Join the community", to: "/community" }}
      />
    </>
  );
}
