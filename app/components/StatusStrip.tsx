import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import { formatDate } from "~/lib/types";

export type CompanyStatus = {
  /** Products with a published catalog entry. */
  published: number;
  /** Products planned in total (51). */
  planned: number;
  /** The newest published news post, if any. */
  latest: { title: string; slug: string; publishedAt: string | null } | null;
};

/**
 * The company's current state, shown above every page's footer. Every value
 * comes from the database or from facts stated across the site: nothing here
 * is decoration, so it stays true as the company changes.
 */
export function StatusStrip({ status }: { status: CompanyStatus }) {
  const pct = Math.min(100, Math.round((status.published / Math.max(1, status.planned)) * 100));
  return (
    <section className="status" aria-label="Company status">
      <div className="container status__inner">
        <p className="status__live">
          <span className="status__pulse" aria-hidden="true" />
          Development status
        </p>
        <dl className="status__facts">
          <div className="status__fact">
            <dt>Stage</dt>
            <dd>Brand in development</dd>
          </div>
          <div className="status__fact">
            <dt>Catalog</dt>
            <dd>
              <Link to="/products" className="status__link">
                {status.published} of {status.planned} published
              </Link>
              <span className="status__meter" aria-hidden="true">
                <span style={{ width: `${Math.max(pct, 2)}%` }} />
              </span>
            </dd>
          </div>
          <div className="status__fact">
            <dt>Operations</dt>
            <dd>Monitoring pending Texas legislation</dd>
          </div>
          {status.latest ? (
            <div className="status__fact status__fact--latest">
              <dt>Latest update</dt>
              <dd>
                <Link to={`/news/${status.latest.slug}`} className="status__link">
                  {status.latest.title}
                  <ArrowUpRight aria-hidden="true" />
                </Link>
                {status.latest.publishedAt ? (
                  <time className="status__date" dateTime={status.latest.publishedAt}>
                    {formatDate(status.latest.publishedAt)}
                  </time>
                ) : null}
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
    </section>
  );
}
