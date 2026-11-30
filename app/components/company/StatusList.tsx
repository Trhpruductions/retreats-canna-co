// Label / value pairs set like the legend of a survey sheet: what is decided,
// what is not, what exists today. Used on the company pages wherever the
// honest answer is "under evaluation". Styles are in ./company.css.

import "./company.css";

export type StatusEntry = {
  label: string;
  value: string;
  /** "open" draws a hollow gold marker (undecided), "none" a dim one (does not exist), "set" a neon one. */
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
