// /products/<slug>: one published product, lit green and cyan like the
// catalog. Shows its name, category, picture
// (or the drawn empty slot), where it stands in development, its format, net
// quantity, strain type and lab report (each only when the owner has set it),
// its availability and its description. No price and no purchase control, and no schema.org
// Product or Offer data: this page describes a plan, it does not sell.

import { data, Form, Link } from "react-router";
import { ArrowLeft, ArrowUpRight, Bookmark, BookmarkCheck, FileText } from "lucide-react";

import type { Route } from "./+types/product";
import { Paragraphs, StageNotice } from "~/components/blocks";
import { ProductImage } from "~/components/catalog/ProductImage";
import { StatusChip } from "~/components/catalog/StageLegend";
import { getPublishedProduct, listPublishedProducts, getProductForPreview } from "~/lib/data.server";
import { getSeo, previewAllowed } from "~/lib/admin/content-workflow.server";
import { getMember, savedProductSlugs } from "~/lib/members.server";
import { breadcrumbJsonLd, pageMeta, siteUrlFrom } from "~/lib/meta";
import { SITE } from "~/lib/site";
import {
  AVAILABILITY_LABELS,
  DEV_STATUSES,
  DEV_STATUS_LABELS,
  DEV_STATUS_NOTES,
  formatDate,
  STRAIN_TYPE_LABELS,
} from "~/lib/types";

import "~/components/company/company.css";
import "~/styles/pages/products.css";

export async function loader({ params, request }: Route.LoaderArgs) {
  const [published, all, member] = await Promise.all([getPublishedProduct(params.slug), listPublishedProducts(), getMember(request)]);
  // Editors can preview a hidden product with ?preview=draft.
  const product = published ?? ((await previewAllowed(request)) ? await getProductForPreview(params.slug) : null);
  if (!product) throw data(null, { status: 404 });
  const seo = await getSeo("product", String(product.id));
  // The plot this product fills on the catalog's 51-plot grid (catalog order, from 01).
  const plot = all.findIndex((p) => p.slug === product.slug) + 1;
  const saved = member ? (await savedProductSlugs(member.id)).includes(product.slug) : false;
  return { product, plot, planned: Math.max(SITE.plannedProducts, all.length), saved, seo };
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
  const { product, plot, planned, saved } = loaderData;
  const step = DEV_STATUSES.indexOf(product.devStatus);
  const hasDescription = product.description.trim() !== "";
  const hasMore = product.additionalInfo.trim() !== "";
  const hasBody = hasDescription || hasMore;
  // "Not applicable" is a choice the owner made, not a fact worth a row of its own.
  const strain = product.strainType && product.strainType !== "not_applicable" ? STRAIN_TYPE_LABELS[product.strainType] : "";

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
              <ProductImage
                imageUrl={product.imageUrl}
                imageAlt={product.imageAlt}
                name={product.name}
                plot={plot > 0 ? plot : undefined}
                priority
                className="product-head__image"
              />
            </div>

            <div>
              <p className="mono product-head__cat" data-reveal="fade">
                {product.categoryName ?? "Planned product"}
              </p>
              <h1 id="product-title" className="display-l product-head__title" data-reveal>
                {product.name}
              </h1>
              {product.summary ? (
                <p className="lede product-head__summary" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
                  {product.summary}
                </p>
              ) : null}

              {/* Keep it in your account. Signed-out visitors are asked to sign in first. */}
              <Form method="post" action="/account/saved" className="product-save">
                <input type="hidden" name="slug" value={product.slug} />
                <input type="hidden" name="saved" value={saved ? "0" : "1"} />
                <input type="hidden" name="back" value={`/products/${product.slug}`} />
                <button type="submit" className="btn btn--glass btn--sm" aria-pressed={saved}>
                  {saved ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
                  {saved ? "Saved to your account" : "Save"}
                </button>
              </Form>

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
                {product.format ? (
                  <div className="product-facts__row">
                    <dt>Format</dt>
                    <dd>
                      <span className="product-facts__value">{product.format}</span>
                    </dd>
                  </div>
                ) : null}
                {product.netQuantity ? (
                  <div className="product-facts__row">
                    <dt>Net quantity</dt>
                    <dd>
                      <span className="product-facts__value product-facts__value--plain">{product.netQuantity}</span>
                    </dd>
                  </div>
                ) : null}
                {strain ? (
                  <div className="product-facts__row">
                    <dt>Strain type</dt>
                    <dd>
                      <span className="product-facts__value">{strain}</span>
                    </dd>
                  </div>
                ) : null}
                {product.coaUrl ? (
                  <div className="product-facts__row">
                    <dt>Lab results</dt>
                    <dd className="product-coa">
                      {product.coaLabel ? <span className="product-coa__label">{product.coaLabel}</span> : null}
                      <a href={product.coaUrl} className="product-coa__link" target="_blank" rel="noopener noreferrer">
                        <FileText aria-hidden="true" />
                        View lab report (PDF)
                        <span className="visually-hidden"> (opens in a new tab)</span>
                      </a>
                    </dd>
                  </div>
                ) : null}
                {plot > 0 ? (
                  <div className="product-facts__row">
                    <dt>Plot</dt>
                    <dd>
                      <span className="product-facts__value">
                        {String(plot).padStart(2, "0")} of {planned}
                      </span>
                      <Link to="/products" className="product-facts__note co-inline-link" viewTransition>
                        See it on the 51-slot grid
                      </Link>
                    </dd>
                  </div>
                ) : null}
                <div className="product-facts__row">
                  <dt>Entry updated</dt>
                  <dd>
                    <span className="product-facts__value">
                      <time dateTime={product.updatedAt}>{formatDate(product.updatedAt)}</time>
                    </span>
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

      <section className={`product-body${hasBody ? "" : " product-body--solo"}`} aria-label="About this product">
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
    </>
  );
}
