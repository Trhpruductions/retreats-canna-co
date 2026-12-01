// /press: the press kit. Lead colours magenta and cyan. Approved
// descriptions of the company in two lengths (with copy buttons), the true
// key facts, the official emblem files, the brand colours and typefaces,
// simple rules for using the emblem, and the way to send a media inquiry.
// No invented coverage, quotes, people or dates.

import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowDown, ArrowUpRight, Ban, CircleCheck, Copy, Download } from "lucide-react";

import type { Route } from "./+types/press";
import { breadcrumbJsonLd, pageMeta, siteUrlFrom } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/styles/pages/press.css";

const MEDIA_INQUIRY = "/contact?type=media#form";

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/press",
    title: "Press Kit",
    description: `Approved descriptions, key facts, the official emblem files, brand colours and typefaces for ${SITE.name}, with a route for media inquiries.`,
    jsonLd: [
      breadcrumbJsonLd(siteUrlFrom(matches), [
        { name: "Home", path: "/" },
        { name: "Press Kit", path: "/press" },
      ]),
    ],
  });
}

// ── The approved descriptions ────────────────────────────────────────────────

const SHORT_COPY = `${SITE.name} is a hemp and cannabis brand in development, part of the Retreats family. It is planning ${SITE.plannedProducts} products and building industry connections.`;

const LONG_COPY = `${SITE.name} is a hemp and cannabis brand in development and part of the Retreats family, a community built around gaming, streaming, entertainment and lifestyle. The company is planning ${SITE.plannedProducts} products with a wellness-focused direction. Its final operating location and production plans are under evaluation while it monitors pending Texas legislation, and nothing is for sale. It is inviting conversations with manufacturers, suppliers and laboratories, alongside its community, Retreats Fam and Tree Fam.`;

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** One approved description with a Copy button. The text stays selectable without scripts. */
function CopyBlock({ name, text, long = false }: { name: string; text: string; long?: boolean }) {
  const uid = useId();
  const textRef = useRef<HTMLParagraphElement>(null);
  const [hydrated, setHydrated] = useState(false);
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");

  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    if (state !== "copied") return;
    const timer = window.setTimeout(() => setState("idle"), 4000);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      // Without clipboard access, select the text so one key press copies it.
      const node = textRef.current;
      const selection = window.getSelection();
      if (node && selection) {
        const range = document.createRange();
        range.selectNodeContents(node);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setState("manual");
    }
  }

  return (
    <div className={`press-copy__item${long ? " press-copy__item--long" : ""}`} data-reveal>
      <div className="press-copy__head">
        <h3 id={`${uid}-name`} className="press-copy__name">
          {name}
        </h3>
        <p className="mono press-copy__count">{wordCount(text)} words</p>
      </div>
      <p ref={textRef} className="press-copy__text">
        {text}
      </p>
      <div className="press-copy__bar">
        {hydrated ? (
          <button type="button" className="btn btn--glass btn--sm press-copy__btn" onClick={copy} aria-describedby={`${uid}-name`}>
            {state === "copied" ? <CircleCheck aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {state === "copied" ? "Copied" : "Copy"}
          </button>
        ) : null}
        <p className={`press-copy__note${state === "copied" ? " press-copy__note--ok" : ""}`} role="status">
          {state === "copied"
            ? "Copied to your clipboard."
            : state === "manual"
              ? "The text is selected. Press Ctrl+C (or Cmd+C on a Mac) to copy it."
              : hydrated
                ? ""
                : "Select the text to copy it."}
        </p>
      </div>
    </div>
  );
}

// ── The kit's contents ───────────────────────────────────────────────────────

const KIT_INDEX = [
  { href: "#about-copy", what: "Descriptions", detail: "2 lengths" },
  { href: "#facts", what: "Key facts", detail: "What is true today" },
  { href: "#emblem", what: "Emblem files", detail: "PNG · WebP" },
  { href: "#colour-type", what: "Colour and type", detail: "8 colours · 4 faces" },
  { href: "#logo-use", what: "Using the emblem", detail: "Do and do not" },
];

function KitIndex() {
  return (
    <nav className="glass press-kit" aria-label="In this press kit">
      <p className="mono press-kit__title">In this kit</p>
      <ol className="press-kit__list">
        {KIT_INDEX.map((item) => (
          <li key={item.href} className="press-kit__item">
            <a href={item.href}>
              <span className="press-kit__what">{item.what}</span>
              <span className="press-kit__detail">{item.detail}</span>
              <ArrowDown className="press-kit__arrow" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

// ── Files, colours, type, rules ──────────────────────────────────────────────

const FILES = [
  {
    href: "/brand/retreats-canna-co-emblem.png",
    name: "Official emblem",
    spec: "PNG, transparent, 1536×1024",
    preview: "/brand/emblem-640.webp",
    alt: "The Retreats Canna Co. emblem",
    w: 640,
    h: 427,
  },
  {
    href: "/brand/emblem-1536.webp",
    name: "Emblem, web",
    spec: "WebP, transparent, 1536×1024",
    preview: "/brand/emblem-640.webp",
    alt: "The Retreats Canna Co. emblem, web version",
    w: 640,
    h: 427,
  },
  {
    href: "/brand/icon-512.png",
    name: "Square icon",
    spec: "PNG, 512×512, for avatars",
    preview: "/brand/icon-512.png",
    alt: "The square Retreats Canna Co. icon",
    w: 512,
    h: 512,
  },
  {
    href: "/brand/share-card.png",
    name: "Social card",
    spec: "PNG, 1200×630, shown when shared",
    preview: "/brand/share-card.png",
    alt: "The Retreats Canna Co. social sharing card",
    w: 1200,
    h: 630,
  },
];

/** The palette, sampled from the emblem. `ink` is the text colour that reads on the swatch. */
const COLOURS = [
  { name: "Neon green", hex: "#00e676", fill: "var(--green)", ink: "dark", role: "The main action, and the number 51." },
  { name: "Magenta", hex: "#ff2d95", fill: "var(--magenta)", ink: "dark", role: "Spray colour: glows and colour tiles." },
  { name: "Violet", hex: "#7c3aed", fill: "var(--violet)", ink: "light", role: "Spray colour: glows and colour tiles." },
  { name: "Cyan", hex: "#00bbff", fill: "var(--cyan)", ink: "dark", role: "Spray colour: glows and colour tiles." },
  { name: "Sun", hex: "#ffd700", fill: "var(--sun)", ink: "dark", role: "The sunset in the emblem's sky." },
  { name: "Ember", hex: "#ff8a00", fill: "var(--ember)", ink: "dark", role: "The sunset in the emblem's sky." },
  { name: "Gold", hex: "#E9C46A", fill: "var(--gold)", ink: "dark", role: "Small echoes of the emblem's ring." },
  { name: "Black", hex: "#050506", fill: "var(--bg)", ink: "light", role: "The canvas. Colour reads as neon on it." },
] as const;

const TYPEFACES = [
  { name: "Bricolage Grotesque", role: "Display: headlines and big numbers", cls: "display", sample: "Find your retreat." },
  { name: "Geist", role: "Body text", cls: "body", sample: "Retreats Fam. Tree Fam. One community." },
  { name: "Geist Mono", role: "Data: counts, dates, statuses", cls: "mono", sample: "51 planned products" },
  { name: "Permanent Marker", role: "A brush signature, once per page", cls: "brush", sample: "Find your retreat." },
];

const DO_RULES = [
  { lead: "Show the whole emblem.", text: "The mountain, the forest, the sunset, the wordmark and the gold ring, together." },
  { lead: "Use a dark, plain background.", text: "Black shows it as it was drawn." },
  { lead: "Keep clear space on every side.", text: "Nothing should touch or crowd the gold ring." },
  { lead: "Resize it in proportion.", text: "Scale the file as it is, from one of the downloads above." },
];

const DONT_RULES = [
  { lead: "Do not crop it.", text: "No cut-off edges and no partial badge." },
  { lead: "Do not recolour it.", text: "No tints, filters, outlines or single-colour versions." },
  { lead: "Do not rotate or stretch it.", text: "It stands upright at its own proportions." },
  { lead: "Do not add effects to the artwork itself.", text: "No shadows, bevels, outlines or text on it. A soft colour glow behind it is fine." },
  { lead: "Do not place it on busy backgrounds.", text: "No photos or patterns behind it." },
];

const FOCUS = [
  "Hemp and cannabis industry",
  "Product development",
  "Wellness-focused offerings",
  "Business operations",
  "Partnerships",
  "Industry networking",
];

export default function Press() {
  return (
    <>
      <section className="press-hero" aria-labelledby="press-title">
        <span className="press-hero__light" aria-hidden="true" />
        <div className="container press-hero__grid">
          <div className="press-hero__copy">
            <h1 id="press-title" className="display-xl press-hero__title">
              Press <span className="spray">kit.</span>
            </h1>
            <p className="lead press-hero__lede">
              Approved words, true facts and the official emblem files. Missing something? Ask us.
            </p>
            <div className="btn-row btn-row--stack">
              <Link to={MEDIA_INQUIRY} className="btn btn--neon" viewTransition>
                Send a media inquiry
                <ArrowUpRight aria-hidden="true" />
              </Link>
              <a href="#emblem" className="btn btn--glass">
                Emblem files
              </a>
            </div>
          </div>
          <KitIndex />
        </div>
      </section>

      <section id="about-copy" className="press-section" aria-labelledby="about-copy-title">
        <div className="container">
          <div className="press-head">
            <h2 id="about-copy-title" className="display-m" data-reveal>
              Describe us in our own words.
            </h2>
            <p className="lead">Use either as written. If you shorten one, keep the words “in development”.</p>
          </div>
          <div className="press-copy">
            <CopyBlock name="Short" text={SHORT_COPY} />
            <CopyBlock name="Long" text={LONG_COPY} long />
          </div>
        </div>
      </section>

      <section id="facts" className="press-section press-section--band" aria-labelledby="facts-title">
        <div className="container">
          <h2 id="facts-title" className="title press-facts__title" data-reveal>
            What is true today.
          </h2>
          <dl className="press-facts">
            <div className="tile tile--neon press-fact press-fact--big" data-reveal>
              <dt>Planned products</dt>
              <dd>{SITE.plannedProducts}</dd>
            </div>
            <div className="tile press-fact" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <dt>Name</dt>
              <dd>{SITE.name}</dd>
            </div>
            <div className="tile press-fact" data-reveal style={{ "--reveal-i": 2 } as React.CSSProperties}>
              <dt>Slogan</dt>
              <dd>{SITE.slogan}</dd>
            </div>
            <div className="tile tile--magenta press-fact" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <dt>Stage</dt>
              <dd>Brand in development. Nothing is for sale.</dd>
            </div>
            <div className="tile press-fact" data-reveal style={{ "--reveal-i": 2 } as React.CSSProperties}>
              <dt>Community</dt>
              <dd>{SITE.community}</dd>
            </div>
            <div className="tile press-fact press-fact--pair" data-reveal style={{ "--reveal-i": 3 } as React.CSSProperties}>
              <dt>Family</dt>
              <dd>
                Part of the Retreats family.{" "}
                <a href={SITE.sister.url} className="press-fact__link" target="_blank" rel="noopener noreferrer">
                  retreatscommunity.com
                  <span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              </dd>
            </div>
            <div className="tile tile--cyan press-fact" data-reveal style={{ "--reveal-i": 2 } as React.CSSProperties}>
              <dt>Operating location</dt>
              <dd>Under evaluation. We are monitoring pending Texas legislation.</dd>
            </div>
            <div className="tile press-fact press-fact--wide" data-reveal style={{ "--reveal-i": 3 } as React.CSSProperties}>
              <dt>Focus</dt>
              <dd>
                <ul className="press-fact__focus" aria-label="Focus areas">
                  {FOCUS.map((area) => (
                    <li key={area} className="chip chip--plain">
                      {area}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section id="emblem" className="press-section" aria-labelledby="emblem-title">
        <div className="container">
          <div className="press-head">
            <h2 id="emblem-title" className="display-m" data-reveal>
              One official mark, shown whole.
            </h2>
            <p className="lead">These are the only approved files. Download one and use it as it is.</p>
          </div>

          <figure className="press-stage" data-reveal="fade">
            <div className="press-stage__frame">
              <img
                src="/brand/emblem-1536.webp"
                srcSet="/brand/emblem-960.webp 960w, /brand/emblem-1536.webp 1536w"
                sizes="(min-width: 900px) 44rem, 90vw"
                alt="The Retreats Canna Co. emblem: a round badge with a snow-capped mountain, pine forest and sunset, the brand name in white brush lettering, inside a gold ring"
                width={1536}
                height={1024}
                loading="lazy"
                decoding="async"
              />
            </div>
            <figcaption className="mono press-stage__caption">The dotted line marks the clear space. Keep it empty.</figcaption>
          </figure>

          <ul className="press-files">
            {FILES.map((file, i) => (
              <li key={file.href} className="press-file" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <div className="press-file__preview">
                  <img src={file.preview} alt={file.alt} width={file.w} height={file.h} loading="lazy" decoding="async" />
                </div>
                <div className="press-file__body">
                  <h3 className="press-file__name">{file.name}</h3>
                  <p className="mono press-file__spec">{file.spec}</p>
                  <a href={file.href} download className="btn btn--glass btn--sm press-file__link">
                    <Download aria-hidden="true" />
                    Download
                    <span className="visually-hidden"> {file.name}</span>
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="colour-type" className="press-section press-section--band" aria-labelledby="colour-type-title">
        <div className="container">
          <div className="press-head">
            <h2 id="colour-type-title" className="display-m" data-reveal>
              Neon on <span className="spray">black.</span>
            </h2>
            <p className="lead">The palette comes straight from the emblem. Black stays the canvas so the colour reads as light.</p>
          </div>

          <ul className="press-colours">
            {COLOURS.map((c, i) => (
              <li
                key={c.name}
                className={`press-swatch press-swatch--${c.ink}`}
                style={{ "--swatch": c.fill, "--reveal-i": i % 4 } as React.CSSProperties}
                data-reveal
              >
                <span className="press-swatch__name">{c.name}</span>
                <span className="mono press-swatch__hex">{c.hex}</span>
                <span className="press-swatch__role">{c.role}</span>
              </li>
            ))}
          </ul>

          <div className="press-gradients" data-reveal>
            <div className="press-gradient press-gradient--spray">
              <span className="press-gradient__name">Spray</span>
              <span className="mono">Magenta · Violet · Cyan · Green</span>
            </div>
            <div className="press-gradient press-gradient--sunset">
              <span className="press-gradient__name">Sunset</span>
              <span className="mono">Sun · Ember · Magenta · Violet</span>
            </div>
          </div>

          <ul className="press-type" aria-label="Typefaces">
            {TYPEFACES.map((t) => (
              <li key={t.name} className="press-type__row" data-reveal>
                <p className="press-type__name">
                  {t.name}
                  <span className="press-type__role">{t.role}</span>
                </p>
                <p className={`press-type__sample press-type__sample--${t.cls}`} aria-hidden="true">
                  {t.sample}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="logo-use" className="press-section" aria-labelledby="logo-use-title">
        <div className="container">
          <h2 id="logo-use-title" className="display-m press-rules__heading" data-reveal>
            Keep the emblem whole.
          </h2>
          <div className="press-rules">
            <div className="press-rules__col press-rules__col--do" data-reveal>
              <h3 className="press-rules__title">
                <CircleCheck aria-hidden="true" />
                Do
              </h3>
              <ul className="press-rules__list">
                {DO_RULES.map((r) => (
                  <li key={r.lead}>
                    <strong>{r.lead}</strong> {r.text}
                  </li>
                ))}
              </ul>
            </div>
            <div className="press-rules__col press-rules__col--dont" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <h3 className="press-rules__title">
                <Ban aria-hidden="true" />
                Do not
              </h3>
              <ul className="press-rules__list">
                {DONT_RULES.map((r) => (
                  <li key={r.lead}>
                    <strong>{r.lead}</strong> {r.text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="press-rules__foot">
            Need another format, or unsure a use is right? <Link to={MEDIA_INQUIRY}>Send a media inquiry</Link> and say what you
            are working on.
          </p>
        </div>
      </section>

      <section className="press-inquiry" aria-labelledby="press-inquiry-title">
        <div className="container">
          <div className="press-inquiry__panel" data-reveal>
            <div>
              <h2 id="press-inquiry-title" className="display-m">
                Writing about us?
              </h2>
              <p className="lead press-inquiry__text">
                Media inquiries go through our contact form. Tell us who you write for and what you need.
              </p>
            </div>
            <div className="btn-row btn-row--stack press-inquiry__actions">
              <Link to={MEDIA_INQUIRY} className="btn btn--neon" viewTransition>
                Send a media inquiry
                <ArrowUpRight aria-hidden="true" />
              </Link>
              <Link to="/news" className="btn btn--glass" viewTransition>
                Read our updates
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
