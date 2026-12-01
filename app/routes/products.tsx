// /products: the catalog of planned products. Lead colours green and cyan.
// A hero with the live tally, the living 51-slot grid, the five development
// stages, then the lineup of each product that has been published. It is a
// record of plans, never a shop: no prices and no way to buy anything. Add
// ?category=<slug> to see one category; ?q= searches the published entries
// and ?sort= orders them (both handled in the loader).

import { Link } from "react-router";
import { ArrowDown, ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/products";
import { StageNotice } from "~/components/blocks";
import { LatestUpdate, pickRelatedPost, type LatestPost } from "~/components/company/LatestUpdate";
import { ConceptFigure, ConceptNote } from "~/components/ConceptArt";
import { LaunchSignup } from "~/components/LaunchSignup";
import { CatalogSearch, isCatalogSort, lineupHref } from "~/components/catalog/CatalogSearch";
import { FortyTwoGrid } from "~/components/catalog/FortyTwoGrid";
import { ProductCard } from "~/components/catalog/ProductCard";
import { plotCounts, StageLegend } from "~/components/catalog/StageLegend";
import { getCatalogSummary, listPublishedNews, listPublishedProducts } from "~/lib/data.server";
import { breadcrumbJsonLd, pageMeta, siteUrlFrom } from "~/lib/meta";
import { DEV_STATUSES, formatDate, type CatalogSummary, type Product } from "~/lib/types";

import "~/components/company/company.css";
import "~/styles/pages/products.css";

export async function loader({ request }: Route.LoaderArgs) {
  const [summary, products, news] = await Promise.all([getCatalogSummary(), listPublishedProducts(), listPublishedNews(20)]);
  const params = new URL(request.url).searchParams;
  const wanted = params.get("category");
  const category = summary.categories.find((c) => c.slug === wanted) ?? null;
  const q = (params.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const sortParam = params.get("sort");
  const sort = isCatalogSort(sortParam) ? sortParam : "catalog";

  // The published list is small, so it is filtered and ordered here.
  const inCategory = category ? products.filter((p) => p.categorySlug === category.slug) : products;
  const needle = q.toLowerCase();
  const matches = (p: Product) => [p.name, p.summary, p.format].some((field) => field.toLowerCase().includes(needle));
  const lineup = (needle ? inCategory.filter(matches) : inCategory).slice();
  if (sort === "name") lineup.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  // Furthest along first; the catalog order settles ties (the sort is stable).
  if (sort === "stage") lineup.sort((a, b) => DEV_STATUSES.indexOf(b.devStatus) - DEV_STATUSES.indexOf(a.devStatus));

  // The newest change to any published entry: the catalog's own "last updated".
  const lastChange = products.reduce<string | null>((latest, p) => (!latest || p.updatedAt > latest ? p.updatedAt : latest), null);
  return {
    summary,
    products,
    categorySlug: category?.slug ?? null,
    lineup,
    lineupBefore: inCategory.length,
    q,
    sort,
    lastChange,
    // Only product-development news is linked here; with none, nothing shows.
    related: pickRelatedPost(news, ["product"]),
  };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/products",
    title: "Our Products",
    description:
      "51 planned products, shown as each one is finalised. See where every product stands in development. Nothing is for sale.",
    jsonLd: [
      breadcrumbJsonLd(siteUrlFrom(matches), [
        { name: "Home", path: "/" },
        { name: "Our Products", path: "/products" },
      ]),
    ],
  });
}

type CatalogTallyProps = {
  summary: Pick<CatalogSummary, "planned" | "published">;
  lastChange: string | null;
  related: LatestPost | null;
};

/** The hero's live tile: the real catalog numbers, read on every visit. */
function CatalogTally({ summary, lastChange, related }: CatalogTallyProps) {
  const share = summary.planned > 0 ? summary.published / summary.planned : 0;
  return (
    <div className="catalog-live">
      <p className="mono catalog-live__title">
        Live from the catalog
      </p>
      <dl className="catalog-tally">
        <div className="catalog-tally__item">
          <dt>Planned</dt>
          <dd>{summary.planned}</dd>
        </div>
        <div className="catalog-tally__item">
          <dt>Shown in full</dt>
          <dd>{summary.published}</dd>
        </div>
      </dl>
      <div
        className="catalog-live__meter"
        role="img"
        aria-label={`${summary.published} of ${summary.planned} plots filled`}
        style={{ "--fill": share } as React.CSSProperties}
      >
        <span className="catalog-live__meter-fill" />
      </div>
      <dl className="catalog-live__facts">
        <div className="catalog-live__fact">
          <dt>Last entry change</dt>
          <dd>{lastChange ? <time dateTime={lastChange}>{formatDate(lastChange)}</time> : "No entry published yet"}</dd>
        </div>
        <div className="catalog-live__fact">
          <dt>For sale</dt>
          <dd>Nothing. This is a catalog of plans.</dd>
        </div>
      </dl>
      <LatestUpdate post={related} label="Related product update" />
    </div>
  );
}

export default function Products({ loaderData }: Route.ComponentProps) {
  const { summary, products, categorySlug, lineup, lineupBefore, q, sort, lastChange, related } = loaderData;
  const category = summary.categories.find((c) => c.slug === categorySlug) ?? null;
  const plotOf = new Map(products.map((p, i) => [p.slug, i + 1]));
  const noMatch = q !== "" && lineup.length === 0 && lineupBefore > 0;

  return (
    <>
      <section className="catalog-hero" aria-labelledby="catalog-title">
        <span className="catalog-hero__light" aria-hidden="true" />
        <div className="container catalog-hero__grid">
          <div className="catalog-hero__copy">
            <h1 id="catalog-title" className="display-xl catalog-hero__title">
              <span className="catalog-glow">{summary.planned}</span> planned products.
            </h1>
            <p className="lead catalog-hero__lede">
              A catalog of plans, not a store. Each product appears here once its details are final.
            </p>
            <div className="btn-row btn-row--stack catalog-hero__actions">
              <a href="#plan" className="btn btn--neon">
                See all {summary.planned} plots
                <ArrowDown aria-hidden="true" />
              </a>
              <a href="#lineup" className="btn btn--glass">
                Published lineup
              </a>
            </div>
            <div className="catalog-hero__notice">
              <StageNotice />
            </div>
          </div>
          <CatalogTally summary={summary} lastChange={lastChange} related={related} />
        </div>
      </section>

      <section id="plan" className="catalog-plan" aria-labelledby="plan-title">
        <div className="container">
          <div className="catalog-plan__top">
            <h2 id="plan-title" className="display-m" data-reveal>
              One plot for <span className="catalog-glow">every product.</span>
            </h2>
            <p className="lead">A plot lights up when its product is published. The rest stay numbers until their details are final.</p>
          </div>
          <FortyTwoGrid products={products} total={summary.planned} />
        </div>
      </section>

      <section id="concept" className="section catalog-concept" aria-labelledby="concept-title">
        <div className="container catalog-concept__inner">
          <div className="catalog-plan__top">
            <h2 id="concept-title" className="display-m" data-reveal>
              What it <span className="catalog-glow">could look like.</span>
            </h2>
            <p className="lead">
              Concept art of a possible lineup. It is a picture of the vision, not a product list: the catalog above is
              the only place a product becomes official.
            </p>
          </div>
          <ConceptFigure concept="lineup" sizes="(min-width: 1200px) 1100px, 100vw" />
          <ConceptNote />
        </div>
      </section>

      <section className="catalog-stages" aria-labelledby="stages-title">
        <div className="container">
          <div className="catalog-stages__head">
            <h2 id="stages-title" className="title" data-reveal>
              Five stages, always in this order.
            </h2>
            <p className="catalog-stages__rule">Nothing is shown as available until every requirement has been met.</p>
          </div>
          <div data-reveal>
            <StageLegend variant="full" counts={plotCounts(summary.planned, summary.published, summary.byStatus)} />
          </div>
        </div>
      </section>

      <section id="lineup" className="catalog-lineup" aria-labelledby="lineup-title">
        <div className="container">
          <div className="catalog-lineup__head">
            <h2 id="lineup-title" className="display-m" data-reveal>
              {category ? `${category.name}, as planned.` : "Published so far."}
            </h2>
            <p className="catalog-filter__about">
              {category ? category.description : "Categories come from our own planning. Pick one to filter the lineup."}
            </p>
          </div>

          <nav className="catalog-filter" aria-label="Filter the lineup by category">
            <Link to={lineupHref({ q, sort })} className="tab" aria-current={category ? undefined : "true"} preventScrollReset>
              All
            </Link>
            {summary.categories.map((c) => (
              <Link
                key={c.slug}
                to={lineupHref({ category: c.slug, q, sort })}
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

          {products.length > 0 ? (
            <CatalogSearch
              q={q}
              sort={sort}
              categorySlug={category?.slug ?? null}
              categoryName={category?.name ?? null}
              shown={lineup.length}
              total={lineupBefore}
            />
          ) : null}

          {lineup.length > 0 ? (
            <div className="product-grid">
              {lineup.map((product, i) => (
                <ProductCard key={product.slug} product={product} plot={plotOf.get(product.slug)} index={i} />
              ))}
            </div>
          ) : noMatch ? (
            <div className="catalog-nomatch">
              <p className="catalog-nomatch__mark" aria-hidden="true">
                0
              </p>
              <h3 className="title">No products match “{q}”.</h3>
              <p>
                The search looks at each published entry’s name, format and summary
                {category ? ` in ${category.name}` : ""}. Try a shorter word, or clear the search.
              </p>
              <Link to={lineupHref({ category: category?.slug, sort })} className="btn btn--glass" preventScrollReset>
                Clear the search
              </Link>
            </div>
          ) : (
            <div className="catalog-empty" data-reveal>
              <div className="catalog-empty__plot" aria-hidden="true">
                <span className="catalog-empty__num">{summary.planned}</span>
                <span className="catalog-empty__caption">
                  {products.length === 0 ? "None filled yet" : "None in this category yet"}
                </span>
              </div>
              <div className="catalog-empty__copy">
                <h3 className="title">
                  {category && products.length > 0 ? `Nothing in ${category.name} yet.` : "The lineup will appear here."}
                </h3>
                <p>Each product is added as it is finalised. We would rather show an empty plot than a guess.</p>
                <div className="catalog-empty__invite">
                  <p>
                    <strong>Make products in these categories?</strong> Tell us what you make.
                  </p>
                  <Link to="/partnerships#inquiry" className="btn btn--neon" viewTransition>
                    Tell us what you make
                    <ArrowUpRight aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          )}

          <div className="catalog-launch" data-reveal>
            <LaunchSignup
              placement="products"
              title="Hear when products are ready to be shown."
              text="Pick the topics you care about. We will write only about those."
            />
          </div>
        </div>
      </section>

    </>
  );
}
