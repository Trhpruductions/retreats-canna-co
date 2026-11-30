// Frequently asked questions as a native details/summary accordion (works
// without JavaScript), with matching FAQPage structured data.

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/faq";
import { ClosingCta, PageHero, Paragraphs, RichLine, StageNotice } from "~/components/blocks";
import { listPublishedFaqs } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";

import "~/styles/pages/faq.css";

export async function loader() {
  return { faqs: await listPublishedFaqs() };
}

export function meta({ matches, loaderData }: Route.MetaArgs) {
  const faqs = loaderData?.faqs ?? [];
  return pageMeta({
    matches,
    path: "/faq",
    title: "Frequently Asked Questions",
    description: "Plain answers about Retreats Canna Co.: what we are building, what is planned and what is not yet decided.",
    jsonLd: faqs.length
      ? [
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqs.map((f) => ({
              "@type": "Question",
              name: f.question,
              acceptedAnswer: { "@type": "Answer", text: f.answer },
            })),
          },
        ]
      : [],
  });
}

export default function Faq({ loaderData }: Route.ComponentProps) {
  const { faqs } = loaderData;

  return (
    <>
      <PageHero
        eyebrow="FAQ"
        title="Straight answers, *early as we are.*"
        lede="What Retreats Canna Co. is, what is planned and what has not been decided yet."
      />

      <section className="section section--ink" aria-labelledby="faq-title">
        <div className="container faq-layout">
          <aside className="faq-aside">
            <h2 id="faq-title" className="visually-hidden">
              Questions and answers
            </h2>
            <span className="faq-aside__mark h-display" aria-hidden="true">
              ?
            </span>
            <p className="faq-aside__text">
              Something missing? <Link to="/contact">Ask us directly</Link> and we will answer plainly.
            </p>
            <StageNotice />
          </aside>

          {faqs.length ? (
            <div className="faq-list" data-reveal>
              {faqs.map((faq, i) => (
                <details key={faq.id} className="faq-item">
                  <summary className="faq-item__q">
                    <span className="faq-item__num" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="faq-item__text">{faq.question}</span>
                    <span className="faq-item__icon" aria-hidden="true" />
                  </summary>
                  <div className="faq-item__a">
                    <Paragraphs text={faq.answer} />
                  </div>
                </details>
              ))}
            </div>
          ) : (
            <p className="lede">No questions have been published yet. You can always write to us.</p>
          )}
        </div>
      </section>

      <section className="section section--char faq-more" aria-labelledby="faq-more-title">
        <div className="container faq-more__inner">
          <h2 id="faq-more-title" className="h-serif h-serif--sm">
            <RichLine text="Not covered *here?*" />
          </h2>
          <Link to="/contact" className="link-arrow" viewTransition>
            Contact us
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      </section>

      <ClosingCta
        title="Find your retreat, *one step at a time.*"
        primary={{ label: "Join the community", to: "/community" }}
        secondary={{ label: "Read the news", to: "/news" }}
      />
    </>
  );
}
