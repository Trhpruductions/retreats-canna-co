// The five development stages, in order, as a legend for the planting grid
// and the catalog. Also exports the small pieces that show one stage: the
// five-tick meter and the status chip.

import { DEV_STATUSES, DEV_STATUS_LABELS, DEV_STATUS_NOTES, type DevStatus } from "~/lib/types";

import "./catalog.css";

/** Five ticks, filled up to the given stage. Decorative: the label says it in words. */
export function StageMeter({ status }: { status: DevStatus }) {
  const step = DEV_STATUSES.indexOf(status) + 1;
  return (
    <span className="stage-meter" data-status={status} aria-hidden="true">
      {DEV_STATUSES.map((s, i) => (
        <span key={s} className={i < step ? "is-on" : undefined} />
      ))}
    </span>
  );
}

/** A chip naming a product's development stage. */
export function StatusChip({ status }: { status: DevStatus }) {
  return (
    <span className="chip status-chip" data-status={status}>
      {DEV_STATUS_LABELS[status]}
    </span>
  );
}

type StageLegendProps = {
  /** "compact": label and count. "full": label, count and the one-line note. */
  variant?: "compact" | "full";
  /** How many plots are at each stage. Leave out to hide the counts. */
  counts?: Record<DevStatus, number>;
  label?: string;
};

export function StageLegend({ variant = "compact", counts, label = "The five development stages" }: StageLegendProps) {
  return (
    <ol className={`stage-legend stage-legend--${variant}`} aria-label={label}>
      {DEV_STATUSES.map((status) => (
        <li key={status} className="stage-legend__item" data-status={status}>
          <StageMeter status={status} />
          <span className="stage-legend__label">{DEV_STATUS_LABELS[status]}</span>
          {counts ? (
            <span className="stage-legend__count">
              {counts[status]}
              <span className="visually-hidden"> {counts[status] === 1 ? "plot" : "plots"}</span>
            </span>
          ) : null}
          {variant === "full" ? <span className="stage-legend__note">{DEV_STATUS_NOTES[status]}</span> : null}
        </li>
      ))}
    </ol>
  );
}

/**
 * Plots per stage for the legend: every plot without a published entry counts
 * as planned, on top of any published product that is itself still "planned".
 */
export function plotCounts(planned: number, published: number, byStatus: Record<DevStatus, number>): Record<DevStatus, number> {
  return { ...byStatus, planned: byStatus.planned + Math.max(0, planned - published) };
}
