// Search and sort for the catalog lineup. A plain GET form, so it works with
// or without scripts: it reloads /products with ?q=, ?sort= and the current
// ?category=, and the loader does the filtering on the published list.

import { Form, Link } from "react-router";
import { Search } from "lucide-react";

export const CATALOG_SORTS = [
  { value: "catalog", label: "Catalog order" },
  { value: "name", label: "Name A–Z" },
  { value: "stage", label: "Development stage" },
] as const;

export type CatalogSort = (typeof CATALOG_SORTS)[number]["value"];

export function isCatalogSort(value: unknown): value is CatalogSort {
  return CATALOG_SORTS.some((s) => s.value === value);
}

/** The /products address for a lineup view, always landing on the lineup. */
export function lineupHref({ category, q, sort }: { category?: string | null; q?: string; sort?: CatalogSort }) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (q) params.set("q", q);
  if (sort && sort !== "catalog") params.set("sort", sort);
  const search = params.toString();
  return { pathname: "/products", search: search ? `?${search}` : "", hash: "#lineup" };
}

type CatalogSearchProps = {
  q: string;
  sort: CatalogSort;
  categorySlug: string | null;
  categoryName: string | null;
  /** How many entries are shown, and how many there were before the search. */
  shown: number;
  total: number;
};

export function CatalogSearch({ q, sort, categorySlug, categoryName, shown, total }: CatalogSearchProps) {
  const where = categoryName ? ` in ${categoryName}` : "";
  return (
    <Form method="get" action="/products#lineup" className="catalog-search" role="search" aria-label="Search the lineup" preventScrollReset>
      {categorySlug ? <input type="hidden" name="category" value={categorySlug} /> : null}
      <div className="catalog-search__field">
        <label className="catalog-search__label" htmlFor="catalog-q">
          Search the lineup
        </label>
        <div className="catalog-search__box">
          <Search aria-hidden="true" />
          <input
            id="catalog-q"
            className="field__input"
            type="search"
            name="q"
            defaultValue={q}
            maxLength={80}
            placeholder="Name, format or summary"
            autoComplete="off"
            key={q}
          />
        </div>
      </div>
      <div className="catalog-search__field">
        <label className="catalog-search__label" htmlFor="catalog-sort">
          Sort by
        </label>
        <select id="catalog-sort" className="field__input" name="sort" defaultValue={sort} key={sort}>
          {CATALOG_SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="catalog-search__actions">
        <button type="submit" className="btn btn--gold">
          Show results
        </button>
        {q ? (
          <Link to={lineupHref({ category: categorySlug, sort })} className="catalog-search__clear" preventScrollReset>
            Clear search
          </Link>
        ) : null}
      </div>
      {q ? (
        <p className="catalog-search__status" role="status">
          <strong>
            {shown} of {total}
          </strong>{" "}
          published {total === 1 ? "entry" : "entries"}
          {where} {shown === 1 ? "matches" : "match"} “{q}”.
        </p>
      ) : null}
    </Form>
  );
}
