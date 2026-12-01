// Concept art for Retreats Canna Co.: renderings of where the brand could go.
//
// Nothing in these images has been produced, tested or approved, and nothing
// is for sale. Every picture is therefore shown with a visible "concept art"
// label and a caption saying so, and never on its own. The words printed in
// the art (product names, strengths, package text, handles, "shop" buttons)
// are placeholders from the rendering, not claims.
//
// Web copies are made by scripts/concept-assets.py from brand/concepts/.

import "./concept-art.css";

const WIDTHS = [768, 1152, 1536] as const;

export const CONCEPTS = {
  lineup: {
    file: "product-lineup",
    alt: "Concept rendering of a possible Retreats Cannabis Co. product lineup: flower jars and bags, pre-rolls, vape cartridges, concentrates, gummies, chocolates, tinctures, topicals, canned drinks and accessories, all in black packaging with the Retreats emblem.",
    title: "A possible product lineup",
    caption:
      "An early concept of what a full lineup could look like one day. None of these products have been made, tested or approved, and nothing is for sale. Product types, names, strengths and package wording are placeholders, and any of them may change or never be produced.",
  },
  world: {
    file: "brand-world",
    alt: "Concept brand board for Retreats Cannabis Co.: the emblem, brand colours and fonts, an illustrated storefront at night, hoodies, t-shirts, a cap, packaging, business cards and phone and desktop website mock-ups.",
    title: "The brand world, as imagined",
    caption:
      "A concept board for packaging, merch and signage. The storefront is an illustration: there is no store or facility. Merch and packaging are still being designed and none has been produced. Handles, web addresses and labels in the art are placeholders.",
  },
} as const;

export type ConceptKey = keyof typeof CONCEPTS;

export function ConceptFigure({
  concept,
  sizes = "(min-width: 1200px) 1100px, 100vw",
  className = "",
}: {
  concept: ConceptKey;
  sizes?: string;
  className?: string;
}) {
  const c = CONCEPTS[concept];
  const full = `/concepts/${c.file}-1536.webp`;
  return (
    <figure className={`concept ${className}`.trim()} data-reveal>
      <div className="concept__media">
        <a className="concept__frame" href={full} target="_blank" rel="noopener" aria-label={`${c.title}: open the full-size concept image`}>
          <img
            src={`/concepts/${c.file}-1152.webp`}
            srcSet={WIDTHS.map((w) => `/concepts/${c.file}-${w}.webp ${w}w`).join(", ")}
            sizes={sizes}
            width={1536}
            height={1024}
            alt={c.alt}
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        </a>
        <span className="concept__badge mono">Concept art · not produced</span>
      </div>
      <figcaption className="concept__caption">
        <strong className="concept__title">{c.title}</strong>
        <span>{c.caption}</span>
      </figcaption>
    </figure>
  );
}

/** The standing note under any group of concept images. */
export function ConceptNote() {
  return (
    <p className="concept-note">
      Everything shown is still up in the air. Getting any of it produced depends on partners, testing and Texas law,
      and the final products, packaging and merch may look very different.
    </p>
  );
}
