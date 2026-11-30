// /products/<slug>: one published product. Shows its name, category, picture
// (or the drawn empty slot), where it stands in development, its availability
// and its description. No price and no purchase control, and no schema.org
// Product or Offer data: this page describes a plan, it does not sell.

import { data, Link } from "react-router";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/product";
import { ClosingCta, Paragraphs, StageNotice } from "~/components/blocks";
import { ProductImage } from "~/components/catalog/ProductImage";
import { StatusChip } from "~/components/catalog/StageLegend";
import { getPublishedProduct } from "~/lib/data.server";
import { breadcrumbJsonLd, pageMeta, siteUrlFrom } from "~/lib/meta";
import { AVAILABILITY_LABELS, DEV_STATUSES, DEV_STATUS_LABELS, DEV_STATUS_NOTES } from "~/lib/types";

import "~/styles/pages/products.css";

export async function loader({ params }: Route.LoaderArgs) {
  const product = await getPublishedProduct(params.slug);
  if (!product) throw data(null, { status: 404 });
  return { product };
}

export function meta({ matches, loaderData }: Route.MetaArgs) {
  const product = loaderData?.product;
  if (!product) return pageMeta({ matches, path: "/products", title: "Product not found", noindex: true });

  const path = `/products/${product.slug}`;
  return pageMeta({
    matches,
    path,
    title: product.name,
    description: product.summary || undefined,
    image: product.imageUrl,
    imageAlt: product.imageAlt || product.name,
    jsonLd: [
      breadcrumbJsonLd(siteUrlFrom(matches), [
        { name: "Home", path: "/" },
        { name: "Our Products", path: "/products" },
        { name: product.name, path },
      ]),
    ],
  });
}

export default function ProductPage({ loaderData }: Route.ComponentProps) {
  const { product } = loaderData;
  const step = DEV_STATUSES.indexOf(product.devStatus);
  const hasDescription = product.description.trim() !== "";
  const hasMore = product.additionalInfo.trim() !== "";
  const hasBody = hasDescription || hasMore;

  return (
    <>
      <section className="product-head" aria-labelledby="product-title">
        <div className="container">
          <nav className="crumbs" aria-label="Breadcrumb">
            <ol className="crumbs__list">
              <li>
                <Link to="/products" viewTransition>
                  Our products
                </Link>
              </li>
              {product.categoryName && product.categorySlug ? (
                <li>
                  <Link to={{ pathname: "/products", search: `?category=${product.categorySlug}`, hash: "#lineup" }} viewTransition>
                    {product.categoryName}
                  </Link>
                </li>
              ) : null}
              <li aria-current="page">{product.name}</li>
            </ol>
          </nav>

          <div className="product-head__grid">
            <div data-reveal="fade">
              <ProductImage imageUrl={product.imageUrl} imageAlt={product.imageAlt} name={product.name} priority />
            </div>

            <div>
              <p className="eyebrow" data-reveal="fade">
                {product.categoryName ?? "Planned product"}
              </p>
              <h1 id="product-title" className="h-serif h-serif--xl product-head__title" data-reveal>
                {product.name}
              </h1>
              {product.summary ? (
                <p className="lede product-head__summary" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
                  {product.summary}
                </p>
              ) : null}

              <dl className="product-facts" data-reveal style={{ "--reveal-i": 2 } as React.CSSProperties}>
                <div className="product-facts__row">
                  <dt>Development</dt>
                  <dd>
                    <StatusChip status={product.devStatus} />
                    <span className="product-facts__note">{DEV_STATUS_NOTES[product.devStatus]}</span>
                    <ol className="product-track" data-status={product.devStatus} aria-label={`Stage ${step + 1} of ${DEV_STATUSES.length}`}>
                      {DEV_STATUSES.map((status, i) => (
                        <li
                          key={status}
                          className={`product-track__step${i <= step ? " is-done" : ""}${i === step ? " is-current" : ""}`}
                          aria-current={i === step ? "step" : undefined}
                        >
                          <span className="product-track__label">{DEV_STATUS_LABELS[status]}</span>
                          <span className="visually-hidden">
                            {i < step ? " (passed)" : i === step ? " (current stage)" : " (not reached)"}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </dd>
                </div>
                <div className="product-facts__row">
                  <dt>Availability</dt>
                  <dd>
                    <span className="product-facts__value">{AVAILABILITY_LABELS[product.availability]}</span>
                    <span className="product-facts__note">Nothing on this website is for sale.</span>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      <section className={`section section--char product-body${hasBody ? "" : " product-body--solo"}`} aria-label="About this product">
        <div className="container product-body__grid">
          {hasBody ? (
            <div>
              {hasDescription ? (
                <div className="product-body__block" data-reveal>
                  <h2 className="h-label product-body__label">About this product</h2>
                  <div className="prose">
                    <Paragraphs text={product.description} />
                  </div>
                </div>
              ) : null}
              {hasMore ? (
                <div className="product-body__block" data-reveal>
                  <h2 className="h-label product-body__label">Additional information</h2>
                  <div className="prose">
                    <Paragraphs text={product.additionalInfo} />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <aside className="product-body__aside" aria-label="Development notice and next steps" data-reveal>
            <StageNotice />
            <div className="product-body__next">
              <Link to="/products" className="link-arrow" viewTransition>
                <ArrowLeft aria-hidden="true" />
                Back to the catalog
              </Link>
              <Link to="/partnerships#inquiry" className="link-arrow" viewTransition>
                Partner with us on development
                <ArrowUpRight aria-hidden="true" />
              </Link>
            </div>
          </aside>
        </div>
      </section>

      <ClosingCta
        title="See the rest of *the plan.*"
        text="This is one of 42 planned products. The catalog shows where each published product stands."
        primary={{ label: "Back to the catalog", to: "/products" }}
        secondary={{ label: "Start a partnership inquiry", to: "/partnerships#inquiry" }}
      />
    </>
  );
}
