// A numbered, hairline-ruled list: the way the company pages set out values,
// partner types and other short "name + explanation" entries without falling
// back on rows of identical cards. Styles are in ./company.css.

import type { ReactNode } from "react";

import "./company.css";

export type LedgerItem = {
  name: string;
  text: string;
  /** Optional extra under the text: a link, a status, a short list. */
  aside?: ReactNode;
};

type LedgerProps = {
  items: LedgerItem[];
  /** Two columns on wide screens. One column otherwise. */
  columns?: 1 | 2;
  /** Heading level of each entry's name. */
  as?: "h3" | "h4";
  /** First number shown. Defaults to 1. */
  start?: number;
  className?: string;
};

export function Ledger({ items, columns = 1, as: Tag = "h3", start = 1, className }: LedgerProps) {
  return (
    <ol className={`co-ledger co-ledger--${columns}${className ? ` ${className}` : ""}`} start={start}>
      {items.map((item, i) => (
        <li key={item.name} className="co-ledger__row" data-reveal style={{ "--reveal-i": i % 4 } as React.CSSProperties}>
          <span className="co-ledger__num" aria-hidden="true">
            {String(start + i).padStart(2, "0")}
          </span>
          <div className="co-ledger__body">
            <Tag className="co-ledger__name">{item.name}</Tag>
            <p className="co-ledger__text">{item.text}</p>
            {item.aside ? <div className="co-ledger__aside">{item.aside}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
