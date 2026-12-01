// The homepage: a colourful hero that lands the brand (the emblem, the
// mottos, one primary action), the moving motto ticker, then the story told
// in short, varied sections, from who we are to get involved. All of its
// headlines and paragraphs are editable in Admin → Website content → Homepage.

import { Fragment } from "react";
import { Link } from "react-router";
import { ArrowDown, ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/home";
import { ClosingCta, Marquee, MOTTOS } from "~/components/blocks";
import { Emblem, EMBLEM_ALT } from "~/components/Emblem";
import { Community } from "~/components/home/Community";
import { ConceptPreview } from "~/components/home/ConceptPreview";
import { Cultivation } from "~/components/home/Cultivation";
import { Development } from "~/components/home/Development";
import { GetInvolved } from "~/components/home/GetInvolved";
import { Partnerships } from "~/components/home/Partnerships";
import { PlannedProducts } from "~/components/home/PlannedProducts";
import { Updates } from "~/components/home/Updates";
import { Vision } from "~/components/home/Vision";
import { Welcome } from "~/components/home/Welcome";
import { MountainScene } from "~/components/scene/MountainScene";
import { homeContent } from "~/content/home";
import { getPageContent } from "~/lib/content.server";
import { getCatalogSummary, listPublishedNews, listPublishedProducts } from "~/lib/data.server";
import { organizationJsonLd, pageMeta, siteUrlFrom, websiteJsonLd } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/styles/pages/home.css";

export async function loader({ request }: Route.LoaderArgs) {
  const [content, summary, products, news] = await Promise.all([
    getPageContent(homeContent, request),
    getCatalogSummary(),
    listPublishedProducts(),
    listPublishedNews(3),
  ]);

  return {
    content,
    summary: { planned: summary.planned, published: summary.published, byStatus: summary.byStatus },
    products: products.map((p) => ({ slug: p.slug, name: p.name, devStatus: p.devStatus })),
    news: news.map((n) => ({
      slug: n.slug,
      title: n.title,
      category: n.category,
      excerpt: n.excerpt,
      publishedAt: n.publishedAt,
    })),
  };
}

export function meta({ matches }: Route.MetaArgs) {
  const siteUrl = siteUrlFrom(matches);
  return pageMeta({
    matches,
    path: "/",
    description: SITE.description,
    jsonLd: [organizationJsonLd(siteUrl), websiteJsonLd(siteUrl)],
  });
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { content: c, summary, products, news } = loaderData;

  return (
    <>
      <section className="home-hero" aria-labelledby="hero-title">
        <MountainScene variant="hero" />
        <div className="home-hero__smoke" aria-hidden="true">
          <span className="home-hero__puff home-hero__puff--magenta" />
          <span className="home-hero__puff home-hero__puff--cyan" />
          <span className="home-hero__puff home-hero__puff--green" />
          <span className="home-hero__puff home-hero__puff--violet" />
        </div>

        <div className="container home-hero__grid">
          <div className="home-hero__mark">
            <span className="home-hero__ring" aria-hidden="true" />
            <Emblem
              className="home-hero__emblem"
              width={720}
              sizes="(min-width: 1100px) 46vw, (min-width: 700px) 64vw, 84vw"
              alt={EMBLEM_ALT}
              priority
            />
          </div>

          <div className="home-hero__copy">
            <p className="home-hero__chip">
              In development · {SITE.minimumAge}+ only
            </p>
            <h1 id="hero-title" className="home-hero__title">
              <span className="home-hero__line">{c.heroLine1}</span>
              <span className="home-hero__line home-hero__line--spray">
                {/* Each sentence stays on one line, so no word is left alone. */}
                {c.heroLine2
                  .split(/(?<=[.!?])\s+/)
                  .filter(Boolean)
                  .map((sentence, i) => (
                    <Fragment key={i}>
                      {i > 0 ? " " : null}
                      <span className="spray home-hero__sentence">{sentence}</span>
                    </Fragment>
                  ))}
              </span>
            </h1>
            <p className="home-hero__lede">{c.heroLede}</p>
            <div className="home-hero__actions">
              <Link to="/products" className="btn btn--neon home-hero__primary" viewTransition>
                See the 51 planned products
                <ArrowUpRight aria-hidden="true" />
              </Link>
              <Link to="/partnerships" className="link-arrow home-hero__secondary" viewTransition>
                Partner with us
                <ArrowUpRight aria-hidden="true" />
              </Link>
            </div>
            <p className="home-hero__note">Nothing is for sale. Every product is planned and in development.</p>
          </div>
        </div>

        <a className="home-hero__scroll" href="#welcome">
          <span className="visually-hidden">Skip to who we are</span>
          <ArrowDown aria-hidden="true" />
        </a>
      </section>

      <Marquee items={MOTTOS} className="home-marquee" />

      <Welcome c={c} />
      <Vision c={c} />
      <PlannedProducts c={c} summary={summary} products={products} />
      <ConceptPreview />
      <Development c={c} />
      <Cultivation c={c} />
      <Partnerships c={c} />
      <Community c={c} />
      <Updates c={c} posts={news} />
      <GetInvolved c={c} />

      <ClosingCta
        eyebrow="Find your retreat."
        title={c.closingTitle}
        text={c.closingText}
        primary={{ label: "Start a conversation", to: "/contact" }}
        secondary={{ label: "Read our story", to: "/about" }}
      />
    </>
  );
}
