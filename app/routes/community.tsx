// Community: the Retreats Fam and Tree Fam identity, announcements, community
// updates, Discord access, social links and honest ways to take part today.

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/community";
import { ClosingCta, PageHero, SectionHeading } from "~/components/blocks";
import { NewsCover } from "~/components/news/NewsCover";
import { listActiveAnnouncements, listPublishedNews, getPublicSettings } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";
import { NEWS_CATEGORY_LABELS, formatDate } from "~/lib/types";

import "~/styles/pages/news.css";
import "~/styles/pages/community.css";

const DEFAULT_DISCORD = "https://retreatscommunity.com/discord";

export async function loader() {
  const [settings, announcements, news] = await Promise.all([
    getPublicSettings(),
    listActiveAnnouncements(),
    listPublishedNews(20),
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

const WAYS = [
  { title: "Follow the updates", text: "News is posted on this site as decisions are made. Reading it is the simplest way to stay close." },
  { title: "Join the Discord", text: "Say hello to the people already here, in the Retreats community's own space." },
  { title: "Share your feedback", text: "Tell us what you would like to see from a company like this, through the contact form." },
  { title: "Introduce a business", text: "Know a manufacturer, supplier or laboratory that fits? Point them to us." },
] as const;

export default function Community({ loaderData }: Route.ComponentProps) {
  const { discordUrl, social, announcements, updates, updatesHeading } = loaderData;

  // Section numbers follow whichever sections are actually shown.
  let n = 1;
  const num = () => String(n++).padStart(2, "0");

  return (
    <>
      <PageHero
        eyebrow="Community"
        title="Retreats Fam. Tree Fam. *One community.*"
        lede="The people around Retreats Canna Co. are the reason it exists. This page is where they, and you, can follow along and take part."
      />

      <section className="section section--ink community-intro" aria-labelledby="intro-title">
        <div className="container">
          <div className="community-mark" aria-hidden="true">
            <span className="community-mark__line community-mark__line--a h-display" data-reveal="left">
              Retreats Fam
            </span>
            <span className="community-mark__amp brush" data-reveal="fade">
              &amp;
            </span>
            <span className="community-mark__line community-mark__line--b h-display" data-reveal="right">
              Tree Fam
            </span>
          </div>
          <div className="community-intro__copy">
            <SectionHeading
              num={num()}
              eyebrow="Who we are"
              title="A *family* before a company"
              id="intro-title"
              lede={`${SITE.name} is part of the Retreats family: a community that gathers around gaming, streaming, creativity and each other. Retreats Fam and Tree Fam are two names for the same family.`}
            />
            <p className="community-intro__note">
              Everything we share here is made for adults {SITE.minimumAge}+. It is about people and what we are building
              together, not an invitation to use any product.
            </p>
            <External href={SITE.sister.url} className="link-arrow">
              Visit the wider Retreats community
              <ArrowUpRight aria-hidden="true" />
            </External>
          </div>
        </div>
      </section>

      {announcements.length ? (
        <section className="section section--char" aria-labelledby="announce-title">
          <div className="container">
            <SectionHeading num={num()} eyebrow="Announcements" title="Worth *knowing now*" id="announce-title" />
            <ul className="community-announce">
              {announcements.map((a, i) => (
                <li key={a.id} className="community-announce__item" data-reveal style={{ "--reveal-i": Math.min(i, 3) } as React.CSSProperties}>
                  <h3 className="h-card">{a.title}</h3>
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
        <section className="section section--ink" aria-labelledby="updates-title">
          <div className="container">
            <SectionHeading num={num()} eyebrow="From the company" title={updatesHeading} id="updates-title" />
            <ul className="community-updates">
              {updates.map((post, i) => (
                <li key={post.id} className="community-updates__item" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                  <Link to={`/news/${post.slug}`} className="community-updates__cover" tabIndex={-1} aria-hidden="true">
                    <NewsCover post={post} />
                  </Link>
                  <p className="community-updates__meta">
                    <span>{NEWS_CATEGORY_LABELS[post.category]}</span>
                    <time dateTime={post.publishedAt ?? undefined}>{formatDate(post.publishedAt)}</time>
                  </p>
                  <h3 className="h-card">
                    <Link to={`/news/${post.slug}`}>{post.title}</Link>
                  </h3>
                  <p className="muted">{post.excerpt}</p>
                </li>
              ))}
            </ul>
            <p className="community-updates__all">
              <Link to="/news" className="link-arrow" viewTransition>
                All news and updates
                <ArrowUpRight aria-hidden="true" />
              </Link>
            </p>
          </div>
        </section>
      ) : null}

      <section className="section section--char" aria-labelledby="discord-title">
        <div className="container grid-2 grid-2--even community-discord">
          <SectionHeading
            num={num()}
            eyebrow="Discord"
            title="Come and *say hello*"
            id="discord-title"
            lede="Join the Retreats community on Discord to follow along and talk with the family."
          />
          <div className="community-discord__action">
            <p className="brush community-discord__brush">Find Your Retreat.</p>
            <External href={discordUrl} className="btn btn--neon">
              Join the Discord
              <ArrowUpRight aria-hidden="true" />
            </External>
            <p className="small dim">Opens in a new tab. For adults {SITE.minimumAge}+.</p>
          </div>
        </div>
      </section>

      {social.length ? (
        <section className="section section--ink community-social" aria-labelledby="social-title">
          <div className="container">
            <SectionHeading num={num()} eyebrow="Social media" title="Follow *along*" id="social-title" />
            <ul className="community-social__list">
              {social.map((s) => (
                <li key={s.url}>
                  <External href={s.url} className="community-social__link">
                    <span>{s.label}</span>
                    <ArrowUpRight aria-hidden="true" />
                  </External>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section className="section section--ink" aria-labelledby="involved-title">
        <div className="container">
          <SectionHeading
            num={num()}
            eyebrow="Get involved"
            title="Ways to *take part* today"
            id="involved-title"
            lede="The company is early, so the ways in are simple. These are all real and open now."
          />
          <ol className="community-ways">
            {WAYS.map((way, i) => (
              <li key={way.title} className="community-ways__item" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <span className="community-ways__num" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="h-card">{way.title}</h3>
                <p className="muted">{way.text}</p>
              </li>
            ))}
          </ol>
          <div className="btn-row btn-row--stack community-ways__cta">
            <Link to="/contact" className="btn btn--gold" viewTransition>
              Share your feedback
            </Link>
            <Link to="/partnerships" className="btn btn--ghost" viewTransition>
              Introduce a business
            </Link>
          </div>
        </div>
      </section>

      <ClosingCta
        title="One vision. *One growing family.*"
        text="Stay close while the plans take shape."
        primary={{ label: "Read the latest news", to: "/news" }}
        secondary={{ label: "Contact us", to: "/contact" }}
      />
    </>
  );
}
