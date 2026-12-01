// One product in the catalog list: picture (or the drawn empty slot), category,
// name, format and net quantity (each only when set), summary, development
// stage and availability. Deliberately no price and
// no purchase control: the catalog shows plans, it does not sell.

import { Link } from "react-router";
import { ArrowRight } from "lucide-react";

import { AVAILABILITY_LABELS, type Product } from "~/lib/types";

import { ProductImage } from "./ProductImage";
import { StatusChip } from "./StageLegend";

export function ProductCard({ product, plot, index = 0 }: { product: Product; plot?: number; index?: number }) {
  return (
    <article className="product-card" data-reveal style={{ "--reveal-i": index % 3 } as React.CSSProperties}>
      <ProductImage imageUrl={product.imageUrl} imageAlt={product.imageAlt} name={product.name} plot={plot} />
      <div className="product-card__body">
        {product.categoryName ? <p className="product-card__category">{product.categoryName}</p> : null}
        <h3 className="h-card product-card__name">
          <Link to={`/products/${product.slug}`} className="product-card__link" viewTransition>
            {product.name}
          </Link>
        </h3>
        {product.format || product.netQuantity ? (
          <ul className="product-card__meta" aria-label="Format and size">
            {product.format ? <li>{product.format}</li> : null}
            {product.netQuantity ? <li>{product.netQuantity}</li> : null}
          </ul>
        ) : null}
        {product.summary ? <p className="product-card__summary">{product.summary}</p> : null}
        <dl className="product-card__facts">
          <div>
            <dt>Development</dt>
            <dd>
              <StatusChip status={product.devStatus} />
            </dd>
          </div>
          <div>
            <dt>Availability</dt>
            <dd className="product-card__availability">{AVAILABILITY_LABELS[product.availability]}</dd>
          </div>
        </dl>
        <p className="product-card__more" aria-hidden="true">
          Read the entry
          <ArrowRight />
        </p>
      </div>
    </article>
  );
}
