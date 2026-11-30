// Homepage section 03, the signature moment: the number 42 set huge beside
// the planting grid of 42 numbered plots, with the stage legend underneath.

import { Link } from "react-router";
import { ArrowRight } from "lucide-react";

import { Paragraphs, SectionHeading, StageNotice } from "~/components/blocks";
import { FortyTwoGrid } from "~/components/catalog/FortyTwoGrid";
import { plotCounts, StageLegend } from "~/components/catalog/StageLegend";
import { CountUp } from "~/components/motion";
import type { HomeContent } from "~/content/home";
import type { CatalogSummary, Product } from "~/lib/types";

type PlannedProductsProps = {
  c: HomeContent;
  summary: Pick<CatalogSummary, "planned" | "published" | "byStatus">;
  products: Pick<Product, "slug" | "name" | "devStatus">[];
};

export function PlannedProducts({ c, summary, products }: PlannedProductsProps) {
  return (
    <section id="products" className="section section--ink home-42" aria-labelledby="products-title">
      <div className="container">
        <div className="home-42__top">
          <div className="home-42__head">
            <SectionHeading num="03" eyebrow={`${summary.planned} planned products`} title={c.productsTitle} id="products-title" />
            <div data-reveal>
              <Paragraphs text={c.productsLede} className="lede" />
            </div>
          </div>

          <p className="home-42__figure" data-reveal="fade">
            <CountUp to={summary.planned} className="home-42__num" />
            <span className="home-42__caption">
              <span>Planned products</span>
              <span>Plots 01 to {summary.planned}</span>
            </span>
          </p>
        </div>

        <FortyTwoGrid products={products} total={summary.planned} />

        <div className="home-42__foot">
          <div data-reveal>
            <h3 className="home-42__legend-title">How to read a plot</h3>
            <StageLegend counts={plotCounts(summary.planned, summary.published, summary.byStatus)} />
          </div>
          <div className="home-42__aside" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
            <StageNotice />
            <Link to="/products" className="link-arrow" viewTransition>
              See the product catalog
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
