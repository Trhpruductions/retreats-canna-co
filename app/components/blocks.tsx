// Shared building blocks for public pages: the header band on inner pages,
// section headings, the closing call to action, and small text helpers.
// Their styles are in styles/base.css and styles/blocks.css.

import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowUpRight, Info } from "lucide-react";

import { MountainScene } from "~/components/scene/MountainScene";
import { SITE } from "~/lib/site";

/**
 * A line of text where *asterisks* mark the words to emphasise. In headings
 * the emphasised words turn gold (and italic in serif headings).
 *
 *   <RichLine text="Building the roots *before the branches.*" />
 */
export function RichLine({ text }: { text: string }) {
  const parts = text.split(/(\*[^*]+\*)/g).filter(Boolean);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("*") && part.endsWith("*") ? <em key={i}>{part.slice(1, -1)}</em> : <Fragment key={i}>{part}</Fragment>,
      )}
    </>
  );
}

/** Text with blank lines between paragraphs, rendered as real paragraphs. */
export function Paragraphs({ text, className }: { text: string; className?: string }) {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <>
      {paragraphs.map((p, i) => (
        <p key={i} className={className}>
          {p}
        </p>
      ))}
    </>
  );
}

type PageHeroProps = {
  /** Kept for compatibility; page headers no longer show a kicker label. */
  eyebrow?: string;
  /** The page's main heading. Use *asterisks* around words to emphasise. */
  title: string;
  lede?: string;
  /** Anything to show under the lede: buttons, a notice, chips. */
  children?: ReactNode;
  /**
   * Something that belongs to this page alone, shown beside the title on wide
   * screens and under it on phones: a status ledger, an index, a drawn figure.
   */
  aside?: ReactNode;
};

/** The header band at the top of every inner page, with the mountain scene behind it. */
export function PageHero({ title, lede, children, aside }: PageHeroProps) {
  return (
    <section className={`page-hero${aside ? " page-hero--split" : ""}`}>
      <MountainScene variant="band" />
      <div className="container page-hero__grid">
        <div className="page-hero__inner">
          <h1 className="display-l page-hero__title" data-reveal>
            <RichLine text={title} />
          </h1>
          {lede ? (
            <p className="lede page-hero__lede" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              {lede}
            </p>
          ) : null}
          {children ? (
            <div className="page-hero__extra" data-reveal style={{ "--reveal-i": 2 } as React.CSSProperties}>
              {children}
            </div>
          ) : null}
        </div>
        {aside ? (
          <div className="page-hero__aside" data-reveal="right" style={{ "--reveal-i": 2 } as React.CSSProperties}>
            {aside}
          </div>
        ) : null}
      </div>
    </section>
  );
}

type SectionHeadingProps = {
  /** Two-digit section number shown before the label, e.g. "02". Optional. */
  num?: string;
  eyebrow: string;
  /** Use *asterisks* around words to emphasise. */
  title: string;
  lede?: string;
  align?: "left" | "center";
  /** Heading level for the title. Defaults to h2. */
  as?: "h2" | "h3";
  id?: string;
};

/** Label, serif heading and optional intro that open a section. */
export function SectionHeading({ num, eyebrow, title, lede, align = "left", as: Tag = "h2", id }: SectionHeadingProps) {
  return (
    <header className={`section-head section-head--${align}`}>
      <p className={`eyebrow${align === "center" ? " eyebrow--center" : ""}`} data-reveal="fade">
        {num ? <span className="eyebrow__num">{num}</span> : null}
        {eyebrow}
      </p>
      <Tag id={id} className="h-serif section-head__title" data-reveal>
        <RichLine text={title} />
      </Tag>
      {lede ? (
        <p className="lede section-head__lede" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
          {lede}
        </p>
      ) : null}
    </header>
  );
}

type CtaLink = { label: string; to: string };

type ClosingCtaProps = {
  eyebrow?: string;
  title: string;
  text?: string;
  primary: CtaLink;
  secondary?: CtaLink;
};

/** The band that closes a page and points to the next step. */
export function ClosingCta({ eyebrow, title, text, primary, secondary }: ClosingCtaProps) {
  return (
    <section className="closing">
      <div className="container">
        <div className="closing__panel" data-reveal>
          <span className="closing__smoke" aria-hidden="true" />
          {eyebrow ? <p className="closing__eyebrow">{eyebrow}</p> : null}
          <h2 className="display-l closing__title">
            <RichLine text={title} />
          </h2>
          {text ? <p className="closing__text">{text}</p> : null}
          <div className="btn-row btn-row--stack closing__actions">
            <Link to={primary.to} className="btn closing__primary" viewTransition>
              {primary.label}
              <ArrowUpRight aria-hidden="true" />
            </Link>
            {secondary ? (
              <Link to={secondary.to} className="btn closing__secondary" viewTransition>
                {secondary.label}
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * A moving line of the brand's mottos. Pauses on hover; with reduced motion
 * it simply sits still. Decorative repeats are hidden from screen readers.
 */
export function Marquee({ items, className }: { items: readonly string[]; className?: string }) {
  return (
    <div className={`marquee${className ? ` ${className}` : ""}`}>
      <p className="visually-hidden">{items.join(" ")}</p>
      <div className="marquee__track" aria-hidden="true">
        {[0, 1].map((copy) => (
          <div key={copy} className="marquee__group">
            {items.map((item, i) => (
              <span key={`${copy}-${i}`} className="marquee__item">
                {item}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The brand's mottos, as the owner states them. */
export const MOTTOS = [
  "Find your retreat.",
  "42 planned products.",
  "One vision.",
  "One growing family.",
  "Retreats Fam. Tree Fam.",
  "Patience now. Purpose always.",
] as const;

/**
 * The standard note that the company is still in development. Use it wherever
 * a page talks about products, facilities or operations, so nobody reads a
 * plan as something that already exists.
 */
export function StageNotice({ children }: { children?: ReactNode }) {
  return (
    <p className="notice" role="note">
      <Info aria-hidden="true" />
      <span>
        {children ?? (
          <>
            <strong>{SITE.name} is a brand in development.</strong> Everything described here is a plan. We do not
            currently operate facilities, hold the approvals this work would need, or offer any product for sale.
          </>
        )}
      </span>
    </p>
  );
}
