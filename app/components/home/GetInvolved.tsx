// Homepage "Get involved": the launch-list signup beside three colour-filled
// routes into the company (partner, community, updates).

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import { Paragraphs, RichLine } from "~/components/blocks";
import { LaunchSignup } from "~/components/LaunchSignup";
import type { HomeContent } from "~/content/home";

export function GetInvolved({ c }: { c: HomeContent }) {
  const routes = [
    { to: "/partnerships", title: "Partner with us", text: c.involvedPartnerText, tone: "tile--neon" },
    { to: "/community", title: "Join the community", text: c.involvedCommunityText, tone: "tile--violet" },
    { to: "/news", title: "Follow updates", text: c.involvedUpdatesText, tone: "tile--cyan" },
  ];

  return (
    <section id="get-involved" className="section home-join" aria-labelledby="get-involved-title">
      <div className="container">
        <div className="home-join__head">
          <h2 id="get-involved-title" className="display-m" data-reveal>
            <RichLine text={c.involvedTitle} />
          </h2>
          <Paragraphs text={c.involvedLede} className="lead" />
        </div>

        <div className="home-join__grid">
          <div className="home-join__launch" data-reveal>
            <LaunchSignup placement="home" layout="panel" title={c.launchTitle} text={c.launchText} />
          </div>

          <div className="home-join__routes">
            <p className="mono home-join__label">{c.involvedRoutesLabel}</p>
            <ul className="home-join__list">
              {routes.map((route, i) => (
                <li key={route.to} data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                  <Link to={route.to} className={`tile ${route.tone} home-route`} viewTransition>
                    <span className="home-route__title">{route.title}</span>
                    <span className="home-route__text">{route.text}</span>
                    <ArrowUpRight className="home-route__arrow" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
