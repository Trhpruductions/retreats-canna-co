// The planting grid: one numbered plot for each of the 42 planned products.
// A plot whose product has been published shows its name, links to its page
// and carries its development-stage colour. The rest stay quiet numbers.
// When the grid scrolls into view the plots light up in sequence.

import { Link } from "react-router";

import { SITE } from "~/lib/site";
import { DEV_STATUS_LABELS, type Product } from "~/lib/types";

import "./catalog.css";

type FortyTwoGridProps = {
  /** Published products, in catalog order. They fill the plots from 01. */
  products: Pick<Product, "slug" | "name" | "devStatus">[];
  /** How many plots to draw. Defaults to the 42 planned products. */
  total?: number;
};

const two = (n: number) => String(n).padStart(2, "0");

export function FortyTwoGrid({ products, total = SITE.plannedProducts }: FortyTwoGridProps) {
  const count = Math.max(total, products.length);
  const shown = products.length;

  return (
    <div className="plots-frame">
      <p className="plots-frame__bar">
        <span>
          Planting grid · Plots 01 to {two(count)}
        </span>
        <span>
          <strong>{shown}</strong> of {count} shown in full
        </span>
      </p>
      <ol className="plots" data-reveal="fade" aria-label={`The ${count} planned products, one plot each`}>
        {Array.from({ length: count }, (_, index) => {
          const product = products[index];
          const style = { "--i": index } as React.CSSProperties;
          const num = two(index + 1);

          if (!product) {
            return (
              <li key={num} className="plot plot--planned" style={style}>
                <span className="plot__body">
                  <span className="plot__num">{num}</span>
                  <span className="visually-hidden">Planned. Details not final.</span>
                </span>
              </li>
            );
          }

          return (
            <li key={num} className="plot plot--published" data-status={product.devStatus} style={style}>
              <Link to={`/products/${product.slug}`} className="plot__body" viewTransition>
                <span className="plot__num" aria-hidden="true">
                  {num}
                </span>
                <span className="plot__name" aria-hidden="true">
                  {product.name}
                </span>
                <span className="visually-hidden">
                  Plot {num}: {product.name}. {DEV_STATUS_LABELS[product.devStatus]}.
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
