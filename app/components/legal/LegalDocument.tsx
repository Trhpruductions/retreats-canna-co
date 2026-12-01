// The shared layout for the five legal documents: the page header with the
// draft banner, the "last updated" line, a contents list (a sideways row of
// pills on phones, sticky on wide screens), the numbered sections (the
// documents refer to each other's sections by number), links to the other
// documents and the closing band. Styles live in styles/pages/legal.css.

import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowRight, FileWarning } from "lucide-react";

import { PageHero } from "~/components/blocks";
import { LEGAL_DOCS, legalDoc, type LegalDocSlug } from "~/components/legal/documents";
import { LEGAL_FACTS } from "~/content/legal-facts";
import { formatDate } from "~/lib/types";

export type LegalSectionSpec = {
  /** Anchor for the section, used in the address bar and the contents list. */
  id: string;
  title: string;
  content: ReactNode;
};

type LegalDocumentProps = {
  slug: LegalDocSlug;
  /** Title with *asterisks* around the words to emphasise. Defaults to the document title. */
  heroTitle?: string;
  lede: string;
  legalReviewed: boolean;
  /** A short opening paragraph or two before section 01. */
  intro?: ReactNode;
  sections: LegalSectionSpec[];
};

const pad = (n: number) => String(n).padStart(2, "0");

export function LegalDocument({ slug, heroTitle, lede, legalReviewed, intro, sections }: LegalDocumentProps) {
  const doc = legalDoc(slug);
  const activeId = useActiveSection(sections.map((s) => s.id));

  return (
    <div className="legal-page">
      <PageHero eyebrow="Legal" title={heroTitle ?? doc.title} lede={lede}>
        {legalReviewed ? null : <DraftBanner />}
      </PageHero>

      <section className="section section--ink legal-body" aria-label={`${doc.title}, full text`}>
        <div className="container legal-layout">
          <aside className="legal-aside">
            <p className="legal-updated">
              <span className="legal-updated__label">Last updated</span>{" "}
              <time dateTime={LEGAL_FACTS.lastUpdated}>{formatDate(LEGAL_FACTS.lastUpdated)}</time>
            </p>
            <nav className="legal-toc" aria-labelledby={`${slug}-toc-title`}>
              <p id={`${slug}-toc-title`} className="legal-toc__title">
                On this page
              </p>
              <ol className="legal-toc__list">
                {sections.map((section, i) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="legal-toc__link"
                      aria-current={activeId === section.id ? "location" : undefined}
                    >
                      <span className="legal-toc__num" aria-hidden="true">
                        {pad(i + 1)}
                      </span>
                      <span>{section.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>

          <article className="prose legal-prose">
            {intro ? <div className="legal-intro">{intro}</div> : null}
            {sections.map((section, i) => (
              <section key={section.id} id={section.id} className="legal-section" aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`} className="legal-section__title">
                  <span className="legal-section__num">{pad(i + 1)}</span>
                  <span>{section.title}</span>
                </h2>
                {section.content}
              </section>
            ))}
          </article>
        </div>
      </section>

      <OtherLegalDocs current={slug} />

      <section className="section section--tight section--ink legal-contact" aria-label="Questions">
        <div className="container legal-contact__inner">
          <p className="title">Questions about these documents?</p>
          <Link to="/contact" className="btn btn--neon" viewTransition>
            Contact us
          </Link>
        </div>
      </section>
    </div>
  );
}

/** Shown at the top of every document until the attorney review is recorded. */
export function DraftBanner() {
  return (
    <div className="legal-draft" role="note" aria-label="Draft notice">
      <FileWarning className="legal-draft__icon" aria-hidden="true" />
      <div>
        <p className="legal-draft__label">Working draft</p>
        <p className="legal-draft__text">
          <strong>This document has not yet been reviewed by a qualified attorney.</strong> We publish it now so you can
          see how this website currently operates. Its wording may change after review.
        </p>
      </div>
    </div>
  );
}

/**
 * A fact only the owner or their attorney can supply (from content/legal-facts).
 * When it has been filled in, `present` is shown; until then, a plain sentence
 * saying it will be stated before the document takes effect.
 */
export function LegalFact({
  value,
  present,
  missing,
}: {
  value: string | null;
  present: (value: string) => ReactNode;
  missing: string;
}) {
  if (value) return <p>{present(value)}</p>;
  return <p className="legal-pending">{missing}</p>;
}

/** Links to the four documents other than the current one. */
function OtherLegalDocs({ current }: { current: LegalDocSlug }) {
  const others = LEGAL_DOCS.filter((d) => d.slug !== current);
  return (
    <nav className="section section--char section--tight legal-others" aria-labelledby="legal-others-title">
      <div className="container">
        <h2 id="legal-others-title" className="display-m legal-others__heading">
          Other documents
        </h2>
        <ul className="legal-others__list">
          {others.map((doc) => (
            <li key={doc.slug}>
              <Link to={doc.path} className="legal-others__link" viewTransition>
                <span className="legal-others__title">{doc.title}</span>
                <span className="legal-others__summary">{doc.summary}</span>
                <ArrowRight className="legal-others__arrow" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

/**
 * Which section is currently being read, so the contents list can mark it.
 * Without scripts nothing is marked and the list still works as plain links.
 */
function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join("|");

  useEffect(() => {
    const elements = key
      .split("|")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (!elements.length) return;

    // The current section is the last one whose top has passed 30% of the
    // window height. Above the first section, none is marked.
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = window.innerHeight * 0.3;
      let current: string | null = null;
      for (const el of elements) if (el.getBoundingClientRect().top <= line) current = el.id;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key]);

  return active;
}
