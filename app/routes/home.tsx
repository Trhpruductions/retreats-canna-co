// The homepage: the hero, then nine numbered sections that introduce the
// company, from "Welcome" to "Get involved". All of its headlines and
// paragraphs are editable in Admin → Website content → Homepage.

import { Link } from "react-router";
import { ArrowDown, ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/home";
import { ClosingCta } from "~/components/blocks";
import { Emblem, EMBLEM_ALT } from "~/components/Emblem";
import { Community } from "~/components/home/Community";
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

export async function loader(_: Route.LoaderArgs) {
  const [content, summary, products, news] = await Promise.all([
    getPageContent(homeContent),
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
      <section className="hero" aria-labelledby="hero-title">
        <MountainScene variant="hero" />

        <div className="container hero__grid">
          <div className="hero__copy">
            <p className="eyebrow hero__eyebrow">
              <span className="hero__eyebrow-name">{SITE.name} · </span>A brand in development
            </p>
            <h1 id="hero-title" className="h-display hero__title">
              <span className="hero__line">{c.heroLine1}</span>
              <span className="hero__line hero__line--gold gold-text">{c.heroLine2}</span>
            </h1>
            <p className="lede hero__lede">{c.heroLede}</p>
            <div className="btn-row btn-row--stack hero__cta">
              <Link to="/#vision" className="btn btn--neon">
                Explore Our Vision
                <ArrowUpRight aria-hidden="true" />
              </Link>
              <Link to="/products" className="btn btn--gold" viewTransition>
                Discover Our Products
              </Link>
            </div>
            <Link to="/partnerships" className="link-arrow hero__partner-link" viewTransition>
              Business Partnerships
              <ArrowUpRight aria-hidden="true" />
            </Link>
            <p className="hero__note">
              For adults {SITE.minimumAge}+. Our products are planned and in development. Nothing is for sale.
            </p>
          </div>

          <div className="hero__mark">
            <span className="hero__halo" aria-hidden="true" />
            <Emblem
              className="hero__emblem"
              width={640}
              sizes="(min-width: 1100px) 42vw, (min-width: 700px) 60vw, 88vw"
              alt={EMBLEM_ALT}
              priority
            />
          </div>
        </div>

        <div className="container hero__foot">
          <dl className="hero__facts">
            <div className="hero__fact">
              <dt>{SITE.plannedProducts}</dt>
              <dd>Planned products</dd>
            </div>
            <div className="hero__fact">
              <dt>One</dt>
              <dd>Vision</dd>
            </div>
            <div className="hero__fact">
              <dt>One</dt>
              <dd>Growing family</dd>
            </div>
          </dl>
          <a className="hero__scroll" href="#welcome">
            <span>Scroll</span>
            <ArrowDown aria-hidden="true" />
          </a>
        </div>
      </section>

      <Welcome c={c} />
      <Vision c={c} />
      <PlannedProducts c={c} summary={summary} products={products} />
      <Development c={c} />
      <Cultivation c={c} />
      <Partnerships c={c} />
      <Community c={c} />
      <Updates c={c} posts={news} />
      <GetInvolved c={c} />

      <ClosingCta
        title={c.closingTitle}
        text={c.closingText}
        primary={{ label: "Start a conversation", to: "/contact" }}
        secondary={{ label: "Read our story", to: "/about" }}
      />
    </>
  );
}
