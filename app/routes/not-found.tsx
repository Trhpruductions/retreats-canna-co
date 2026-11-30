import { data, Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/not-found";
import { MountainScene } from "~/components/scene/MountainScene";
import { pageMeta } from "~/lib/meta";

/** Any address the site does not know. Answers with a real 404 status. */
export function loader() {
  return data(null, { status: 404 });
}

export function meta({ matches, location }: Route.MetaArgs) {
  return pageMeta({ matches, path: location.pathname, title: "Page not found", noindex: true });
}

export default function NotFound() {
  return (
    <section className="page-hero">
      <MountainScene variant="band" />
      <div className="container">
        <div className="page-hero__inner">
          <p className="eyebrow">Error 404</p>
          <h1 className="h-serif h-serif--xl page-hero__title">
            This trail <em>ends here.</em>
          </h1>
          <p className="lede page-hero__lede">The page you asked for does not exist, or it has moved.</p>
          <div className="btn-row" style={{ marginTop: "2rem" }}>
            <Link to="/" className="btn btn--neon">
              Back to the homepage
              <ArrowUpRight aria-hidden="true" />
            </Link>
            <Link to="/contact" className="btn btn--ghost">
              Contact us
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
