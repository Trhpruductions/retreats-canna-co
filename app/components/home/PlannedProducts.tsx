// Homepage "42 planned products", the signature moment: a huge glowing 42
// beside the living grid of 42 plots, with the stage legend underneath.

import { Link } from "react-router";
import { ArrowRight } from "lucide-react";

import { Paragraphs, RichLine, StageNotice } from "~/components/blocks";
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
    <section id="products" className="section home-42" aria-labelledby="products-title">
      <span className="home-42__light" aria-hidden="true" />
      <div className="container home-42__grid">
        <div className="home-42__side">
          <p className="home-42__figure" aria-hidden="true" data-reveal="fade">
            <CountUp to={summary.planned} className="home-42__num" />
          </p>
          <h2 id="products-title" className="title home-42__title" data-reveal>
            <RichLine text={c.productsTitle} />
          </h2>
          <div data-reveal>
            <Paragraphs text={c.productsLede} className="home-42__lede" />
          </div>
        </div>

        <div className="home-42__board" data-reveal="fade">
          <FortyTwoGrid products={products} total={summary.planned} />
        </div>

        <div className="home-42__legend" data-reveal>
          <StageLegend counts={plotCounts(summary.planned, summary.published, summary.byStatus)} />
        </div>

        <div className="home-42__foot" data-reveal>
          <StageNotice />
          <Link to="/products" className="btn btn--glass home-42__cta" viewTransition>
            See the product catalog
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
