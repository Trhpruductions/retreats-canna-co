// Homepage section 09: three clear routes into the company, set like the
// arms of a trail signpost.

import { Link } from "react-router";
import { ArrowRight } from "lucide-react";

import { SectionHeading } from "~/components/blocks";
import type { HomeContent } from "~/content/home";

export function GetInvolved({ c }: { c: HomeContent }) {
  const routes = [
    { to: "/partnerships", title: "Partner with us", text: c.involvedPartnerText },
    { to: "/community", title: "Join the community", text: c.involvedCommunityText },
    { to: "/news", title: "Follow updates", text: c.involvedUpdatesText },
  ];

  return (
    <section id="get-involved" className="section section--ink home-routes" aria-labelledby="get-involved-title">
      <div className="container">
        <SectionHeading num="09" eyebrow="Get involved" title={c.involvedTitle} lede={c.involvedLede} id="get-involved-title" align="center" />

        <ol className="home-signpost">
          {routes.map((route, i) => (
            <li key={route.to} className="home-signpost__arm" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
              <p className="home-signpost__num" aria-hidden="true">
                Route {String(i + 1).padStart(2, "0")}
              </p>
              <h3 className="h-display home-signpost__title">
                <Link to={route.to} className="home-signpost__link" viewTransition>
                  {route.title}
                </Link>
              </h3>
              <p className="home-signpost__text">{route.text}</p>
              <ArrowRight className="home-signpost__arrow" aria-hidden="true" />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
