// Small pieces every admin list page uses: a filter bar that works without
// scripts (a plain GET form), and previous/next page links.

import type { ReactNode } from "react";
import { Form, Link } from "react-router";

export type FilterOption = { value: string; label: string };

export function FilterBar({ children, reset }: { children: ReactNode; reset?: string }) {
  return (
    <Form method="get" className="adm-filters" role="search">
      {children}
      <button type="submit" className="adm-btn">Apply</button>
      {reset ? (
        <Link to={reset} className="adm-btn adm-btn--quiet">
          Clear
        </Link>
      ) : null}
    </Form>
  );
}

export function FilterSelect({ name, label, value, options }: { name: string; label: string; value: string; options: FilterOption[] }) {
  const id = `f-${name}`;
  return (
    <div className="adm-field">
      <label className="adm-field__label" htmlFor={id}>{label}</label>
      <select id={id} name={name} className="adm-input" defaultValue={value}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

export function FilterSearch({ value, label = "Search" }: { value: string; label?: string }) {
  return (
    <div className="adm-field">
      <label className="adm-field__label" htmlFor="f-q">{label}</label>
      <input id="f-q" name="q" type="search" className="adm-input" defaultValue={value} maxLength={100} />
    </div>
  );
}

/** Previous / next links that keep the current filters. */
export function Pager({ page, pages, params }: { page: number; pages: number; params: URLSearchParams }) {
  if (pages <= 1) return null;
  const href = (n: number) => {
    const next = new URLSearchParams(params);
    next.set("page", String(n));
    return `?${next.toString()}`;
  };
  return (
    <nav className="adm-pager" aria-label="Pages">
      {page > 1 ? <Link to={href(page - 1)} className="adm-btn adm-btn--quiet">Previous</Link> : null}
      <span className="adm-sub">Page {page} of {pages}</span>
      {page < pages ? <Link to={href(page + 1)} className="adm-btn adm-btn--quiet">Next</Link> : null}
    </nav>
  );
}

/** "label (value)" options from a label map, with an "All" choice first. */
export function optionsFrom<T extends string>(labels: Record<T, string>, allLabel?: string): FilterOption[] {
  const list = (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
  return allLabel ? [{ value: "", label: allLabel }, ...list] : list;
}
