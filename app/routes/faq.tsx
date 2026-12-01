// Frequently asked questions as a native details/summary accordion (works
// without JavaScript), with matching FAQPage structured data. Calm, one accent.

import { useEffect } from "react";
import { Link } from "react-router";

import type { Route } from "./+types/faq";
import { PageHero, Paragraphs, StageNotice } from "~/components/blocks";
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

/** Opens the question a link points at, since a closed details element hides its target. */
function openQuestion(id: string) {
  const el = document.getElementById(id);
  if (el instanceof HTMLDetailsElement) el.open = true;
}

export default function Faq({ loaderData }: Route.ComponentProps) {
  const { faqs } = loaderData;

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) openQuestion(id);
  }, []);

  return (
    <div className="faq-page">
      <PageHero
        eyebrow="FAQ"
        title="Straight *answers.*"
        lede="What we are, what is planned, and what has not been decided yet."
      />

      <section className="section section--tight section--ink" aria-labelledby="faq-title">
        <div className="container faq-wrap">
          <h2 id="faq-title" className="visually-hidden">
            Questions and answers
          </h2>
          {faqs.length ? (
            <div id="faq-questions" className="faq-list" data-reveal>
              {faqs.map((faq) => (
                <details key={faq.id} id={`faq-${faq.id}`} className="faq-item">
                  <summary className="faq-item__q">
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
            <p className="lead">No questions have been published yet. You can always write to us.</p>
          )}
          <div className="faq-note">
            <StageNotice />
          </div>
          <div className="faq-more" data-reveal>
            <h2 className="title">Not covered here? Write to us.</h2>
            <Link to="/contact" className="btn btn--neon" viewTransition>
              Ask us directly
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
