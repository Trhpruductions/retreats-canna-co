// Label / value rows with a coloured status dot: what is decided, what is
// not, what exists today. Used in the company pages' hero widgets wherever
// the honest answer is "under evaluation". Styles are in ./company.css.

import "./company.css";

export type StatusEntry = {
  label: string;
  value: string;
  /** "open": hollow amber dot (undecided). "none": grey dot (does not exist). "set": green dot (exists). */
  state?: "open" | "none" | "set";
};

export function StatusList({ entries, className }: { entries: StatusEntry[]; className?: string }) {
  return (
    <dl className={`co-status${className ? ` ${className}` : ""}`}>
      {entries.map((entry) => (
        <div key={entry.label} className={`co-status__row co-status__row--${entry.state ?? "open"}`}>
          <dt className="co-status__label">{entry.label}</dt>
          <dd className="co-status__value">
            <span className="co-status__mark" aria-hidden="true" />
            {entry.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
