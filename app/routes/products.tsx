// /products: the catalog of planned products. It shows the 42-plot planting
// grid, explains the five development stages, and lists each product that has
// been published. It is a record of plans, never a shop: no prices and no way
// to buy anything. Add ?category=<slug> to see one category.

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/products";
import { ClosingCta, PageHero, SectionHeading, StageNotice } from "~/components/blocks";
import { FortyTwoGrid } from "~/components/catalog/FortyTwoGrid";
import { ProductCard } from "~/components/catalog/ProductCard";
import { plotCounts, StageLegend } from "~/components/catalog/StageLegend";
import { getCatalogSummary, listPublishedProducts } from "~/lib/data.server";
import { breadcrumbJsonLd, pageMeta, siteUrlFrom } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/styles/pages/products.css";

export async function loader({ request }: Route.LoaderArgs) {
  const [summary, products] = await Promise.all([getCatalogSummary(), listPublishedProducts()]);
  const wanted = new URL(request.url).searchParams.get("category");
  const category = summary.categories.find((c) => c.slug === wanted) ?? null;
  return { summary, products, categorySlug: category?.slug ?? null };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/products",
    title: "Our Products",
    description:
      "42 planned products, shown as each one is finalised. See where every product stands in development. Nothing is for sale.",
    jsonLd: [
      breadcrumbJsonLd(siteUrlFrom(matches), [
        { name: "Home", path: "/" },
        { name: "Our Products", path: "/products" },
      ]),
    ],
  });
}

export default function Products({ loaderData }: Route.ComponentProps) {
  const { summary, products, categorySlug } = loaderData;
  const category = summary.categories.find((c) => c.slug === categorySlug) ?? null;
  const plotOf = new Map(products.map((p, i) => [p.slug, i + 1]));
  const visible = category ? products.filter((p) => p.categorySlug === category.slug) : products;

  return (
    <>
      <PageHero
        eyebrow="Our products"
        title={`${summary.planned} planned products, *shown as each one is finalised.*`}
        lede="This is a catalog of plans, not a store. A product appears here once its details are final, with its development stage stated plainly."
      >
        <StageNotice />
      </PageHero>

      <section className="section section--ink catalog-plan" aria-labelledby="plan-title">
        <div className="container">
          <div className="catalog-plan__top">
            <SectionHeading
              num="01"
              eyebrow="The plan"
              title="One plot for *every planned product.*"
              lede="Each numbered square is one product on our plan. A plot fills in when its product is published here. The rest stay numbers, because their details are not final."
              id="plan-title"
            />
            <dl className="catalog-tally" data-reveal>
              <div className="catalog-tally__item">
                <dt>Planned</dt>
                <dd>{summary.planned}</dd>
              </div>
              <div className="catalog-tally__item">
                <dt>Shown in full</dt>
                <dd>{summary.published}</dd>
              </div>
            </dl>
          </div>

          <FortyTwoGrid products={products} total={summary.planned} />
        </div>
      </section>

      <section className="section section--tight section--char" aria-labelledby="stages-title">
        <div className="container">
          <SectionHeading
            num="02"
            eyebrow="Reading the catalog"
            title="Five stages, *always in this order.*"
            lede="Every entry carries one of these five labels. No product is shown as available until every requirement to offer it has been met."
            id="stages-title"
          />
          <div data-reveal>
            <StageLegend variant="full" counts={plotCounts(summary.planned, summary.published, summary.byStatus)} />
          </div>
        </div>
      </section>

      <section id="lineup" className="section section--ink" aria-labelledby="lineup-title">
        <div className="container">
          <SectionHeading
            num="03"
            eyebrow="The lineup"
            title={category ? `${category.name}, *as planned.*` : "What has been *published so far.*"}
            id="lineup-title"
          />

          <nav className="tabs catalog-filter" aria-label="Filter the lineup by category">
            <Link to={{ pathname: "/products", hash: "#lineup" }} className="tab" aria-current={category ? undefined : "true"} preventScrollReset>
              All
            </Link>
            {summary.categories.map((c) => (
              <Link
                key={c.slug}
                to={{ pathname: "/products", search: `?category=${c.slug}`, hash: "#lineup" }}
                className="tab"
                aria-current={c.slug === category?.slug ? "true" : undefined}
                preventScrollReset
              >
                {c.name}
                {c.productCount > 0 ? (
                  <span className="catalog-filter__count">
                    {c.productCount}
                    <span className="visually-hidden"> published</span>
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
          <p className="catalog-filter__about">
            {category
              ? category.description
              : "The categories come from our own planning. Choose one to see what has been published in it."}
          </p>

          {visible.length > 0 ? (
            <div className="product-grid">
              {visible.map((product, i) => (
                <ProductCard key={product.slug} product={product} plot={plotOf.get(product.slug)} index={i} />
              ))}
            </div>
          ) : (
            <div className="catalog-empty" data-reveal>
              <div className="catalog-empty__plot" aria-hidden="true">
                <span className="catalog-empty__num">{summary.planned}</span>
                <span className="catalog-empty__caption">
                  Plots 01 to {summary.planned}
                  <br />
                  {products.length === 0 ? "None filled yet" : "None in this category yet"}
                </span>
              </div>
              <div className="catalog-empty__copy">
                <h3 className="h-serif h-serif--sm">
                  {category && products.length > 0 ? (
                    <>
                      Nothing in {category.name} <em>has been published yet.</em>
                    </>
                  ) : (
                    <>
                      The lineup <em>will appear here.</em>
                    </>
                  )}
                </h3>
                <p>
                  Each product is added to this page as it is finalised. Nothing is listed yet because nothing is final
                  yet. We would rather show an empty plot than a guess.
                </p>
                <div className="catalog-empty__invite">
                  <p>
                    <strong>Do you manufacture products in these categories?</strong> Tell us what you make. We are
                    looking for the people who could help bring this lineup to life.
                  </p>
                  <Link to="/partnerships#inquiry" className="btn btn--gold" viewTransition>
                    Tell us what you make
                    <ArrowUpRight aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      <ClosingCta
        title="Help us *fill the plots.*"
        text={`Manufacturers, suppliers and laboratories: ${SITE.name} is building its network now. Start with a short note about what you do.`}
        primary={{ label: "Start a partnership inquiry", to: "/partnerships#inquiry" }}
        secondary={{ label: "Follow our updates", to: "/news" }}
      />
    </>
  );
}
