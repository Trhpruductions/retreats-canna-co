// Community: the Retreats Fam and Tree Fam identity, the mottos, announcements,
// community updates, Discord and social links, and honest ways to take part.

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/community";
import { Marquee, MOTTOS, PageHero } from "~/components/blocks";
import { Emblem, EMBLEM_ALT } from "~/components/Emblem";
import { NewsCard } from "~/components/news/NewsCard";
import { listActiveAnnouncements, listPublishedNews, getPublicSettings } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";

import "~/styles/pages/news.css";
import "~/styles/pages/community.css";

const DEFAULT_DISCORD = "https://retreatscommunity.com/discord";

export async function loader() {
  const [settings, announcements, news] = await Promise.all([
    getPublicSettings(),
    listActiveAnnouncements(),
    listPublishedNews(100),
  ]);
  const communityPosts = news.filter((p) => p.category === "community").slice(0, 3);
  const updates = communityPosts.length ? communityPosts : news.slice(0, 3);
  return {
    discordUrl: settings.discordUrl || DEFAULT_DISCORD,
    social: settings.social,
    announcements,
    updates,
    updatesHeading: communityPosts.length ? "Community updates" : "Latest updates",
  };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/community",
    title: "Community",
    description: "Retreats Fam and Tree Fam: one community, connected to the wider Retreats community. Follow along and take part.",
  });
}

function External({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

type Way = { title: string; text: string; cue: string; to: string; external?: boolean };

// Every way in is a real, open destination, so each one is a link.
const WAYS: readonly Way[] = [
  { title: "Follow the updates", text: "News is posted here as decisions are made.", cue: "Read the news", to: "/news" },
  { title: "Join the Discord", text: "Say hello to the people already here.", cue: "Open Discord", to: "", external: true },
  { title: "Share your feedback", text: "Tell us what you want to see from a company like this.", cue: "Write to us", to: "/contact?type=general#form" },
  { title: "Introduce a business", text: "Know a manufacturer, supplier or lab that fits? Point them our way.", cue: "Partnerships", to: "/partnerships" },
];

function WayBody({ way }: { way: Way }) {
  return (
    <>
      <span className="community-way__title">{way.title}</span>
      <span className="community-way__text">{way.text}</span>
      <span className="community-way__cue">
        {way.cue}
        <ArrowUpRight aria-hidden="true" />
      </span>
    </>
  );
}

export default function Community({ loaderData }: Route.ComponentProps) {
  const { discordUrl, social, announcements, updates, updatesHeading } = loaderData;

  return (
    <div className="community-page">
      <PageHero
        eyebrow="Community"
        title="Retreats Fam. Tree Fam. *One community.*"
        lede="The people around Retreats Canna Co. are the reason it exists. Follow along and take part."
        aside={
          <div className="community-hero__emblem">
            <Emblem width={480} sizes="(min-width: 1024px) 480px, 90vw" alt={EMBLEM_ALT} />
          </div>
        }
      >
        <div className="btn-row btn-row--stack">
          <External href={discordUrl} className="btn btn--neon">
            Join the Discord
            <ArrowUpRight aria-hidden="true" />
          </External>
          <Link to="/news" className="btn btn--glass" viewTransition>
            Read the news
          </Link>
        </div>
      </PageHero>

      <Marquee items={MOTTOS} />

      <section className="community-mottos section--ink" aria-labelledby="family-title">
        <div className="container">
          <div className="community-mottos__head">
            <h2 id="family-title" className="display-m" data-reveal>
              A family before a company.
            </h2>
            <p className="community-mottos__note" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              {SITE.name} is part of the Retreats family. Retreats Fam and Tree Fam are two names for the same people.
              Made for adults {SITE.minimumAge}+.
            </p>
          </div>
          <ul className="community-motto-row" aria-label="What we stand for" tabIndex={0}>
            <li className="community-motto tile--magenta" data-reveal>
              <span className="community-motto__text">Find your retreat.</span>
            </li>
            <li className="community-motto tile--violet" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              <span className="community-motto__text">
                <span>One vision.</span> <span>One growing family.</span>
              </span>
            </li>
            <li className="community-motto tile--neon" data-reveal style={{ "--reveal-i": 2 } as React.CSSProperties}>
              <span className="community-motto__text">Patience now. Purpose always.</span>
            </li>
            <li className="community-motto tile--cyan" data-reveal style={{ "--reveal-i": 3 } as React.CSSProperties}>
              <span className="community-motto__plan">
                <span className="community-motto__big">{SITE.plannedProducts}</span>
                <span className="community-motto__text"> planned products.</span>
              </span>
            </li>
          </ul>
        </div>
      </section>

      {announcements.length ? (
        <section className="section section--tight section--char" aria-labelledby="announce-title">
          <div className="container">
            <h2 id="announce-title" className="display-m community-block-title" data-reveal>
              Worth knowing now.
            </h2>
            <ul className="community-announce">
              {announcements.map((a, i) => (
                <li key={a.id} className="community-announce__item" data-reveal style={{ "--reveal-i": Math.min(i, 3) } as React.CSSProperties}>
                  <h3 className="title">{a.title}</h3>
                  <p className="muted">{a.message}</p>
                  {a.linkUrl ? (
                    a.linkUrl.startsWith("/") ? (
                      <Link to={a.linkUrl} className="link-arrow" viewTransition>
                        {a.linkLabel || "Read more"}
                        <ArrowUpRight aria-hidden="true" />
                      </Link>
                    ) : (
                      <External href={a.linkUrl} className="link-arrow">
                        {a.linkLabel || "Read more"}
                        <ArrowUpRight aria-hidden="true" />
                      </External>
                    )
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {updates.length ? (
        <section className="section section--tight section--ink news-page" aria-labelledby="updates-title">
          <div className="container">
            <h2 id="updates-title" className="display-m community-block-title" data-reveal>
              {updatesHeading}
            </h2>
            <div className="community-updates" role="list">
              {updates.map((post, i) => (
                <div key={post.id} role="listitem">
                  <NewsCard post={post} index={i} />
                </div>
              ))}
            </div>
            <p className="community-updates__all">
              <Link to="/news" className="link-arrow" viewTransition>
                All news and updates
                <ArrowUpRight aria-hidden="true" />
              </Link>
            </p>
          </div>
        </section>
      ) : null}

      <section className="section section--tight section--ink" aria-labelledby="involved-title">
        <div className="container">
          <h2 id="involved-title" className="display-m community-block-title" data-reveal>
            Ways to take part.
          </h2>
          <ul className="community-ways">
            {WAYS.map((way, i) => (
              <li key={way.title} data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                {way.external ? (
                  <External href={discordUrl} className="community-way">
                    <WayBody way={way} />
                  </External>
                ) : (
                  <Link to={way.to} className="community-way" viewTransition>
                    <WayBody way={way} />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--tight section--char community-connect" aria-labelledby="connect-title">
        <div className="container">
          <h2 id="connect-title" className="display-m community-block-title" data-reveal>
            Come and say hello.
          </h2>
          <div className="bento">
            <div className="tile tile--violet span-2 community-tile community-tile--wide" data-reveal>
              <span className="community-tile__name">Discord</span>
              <div>
                <p className="community-tile__text">Join the Retreats community to follow along and talk with the family.</p>
                <p className="community-fine" style={{ color: "rgba(255,255,255,0.85)" }}>
                  Opens in a new tab. For adults {SITE.minimumAge}+.
                </p>
              </div>
              <External href={discordUrl} className="btn community-discord-btn">
                Join the Discord
                <ArrowUpRight aria-hidden="true" />
              </External>
            </div>
            <External href={SITE.sister.url} className="tile tile--magenta community-tile community-tile--wide">
              <span className="community-tile__name">Retreats</span>
              <span className="community-tile__text">The wider community: gaming, streaming and lifestyle.</span>
              <span className="community-tile__row">
                <span className="h-label">Visit the wider community</span>
                <ArrowUpRight aria-hidden="true" />
              </span>
            </External>
          </div>
          {social.length ? (
            <div className="community-follow">
            <p className="community-follow__label">Follow Retreats Canna Co.</p>
            <ul className="community-socials" aria-label="Social media">
              {social.map((s) => (
                <li key={s.url}>
                  <External href={s.url} className="btn btn--glass">
                    {s.label}
                    <ArrowUpRight aria-hidden="true" />
                  </External>
                </li>
              ))}
            </ul>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
