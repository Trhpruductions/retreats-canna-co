// News & Updates: the newest post as a feature, the rest as a colourful card
// grid, with plain-link category filters (no JavaScript needed).

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/news";
import { PageHero } from "~/components/blocks";
import { NewsCategories } from "~/components/news/NewsCategories";
import { NewsCard } from "~/components/news/NewsCard";
import { NewsCover } from "~/components/news/NewsCover";
import { listPublishedNews } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABELS, formatDate, type NewsCategory } from "~/lib/types";

import "~/styles/pages/news.css";

export async function loader({ request }: Route.LoaderArgs) {
  const param = new URL(request.url).searchParams.get("category");
  const category = (NEWS_CATEGORIES as readonly string[]).includes(param ?? "") ? (param as NewsCategory) : null;
  const all = await listPublishedNews();
  const posts = category ? all.filter((p) => p.category === category) : all;
  const counts = Object.fromEntries(NEWS_CATEGORIES.map((c) => [c, all.filter((p) => p.category === c).length])) as Record<NewsCategory, number>;
  return { posts, category, total: all.length, counts, newest: all[0]?.publishedAt ?? null };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/news",
    title: "News & Updates",
    description:
      "Business announcements, website and product development updates, partnerships and community news from Retreats Canna Co.",
  });
}

export default function News({ loaderData }: Route.ComponentProps) {
  const { posts, category, total, counts, newest } = loaderData;
  const [lead, ...rest] = posts;
  const newestPost = lead ?? null;

  return (
    <div className="news-page">
      <PageHero
        eyebrow="News & updates"
        title="What we are *building,* and when."
        lede="Announcements and progress, posted here as they happen, in plain words."
        aside={
          newestPost ? (
            <Link to={`/news/${newestPost.slug}`} className="news-hero-visual" tabIndex={-1} aria-hidden="true">
              <NewsCover post={newestPost} size="lead" />
            </Link>
          ) : undefined
        }
      />

      <section className="section section--tight section--ink news-section" aria-labelledby="news-list-title">
        <div className="container">
          <h2 id="news-list-title" className="visually-hidden">
            All updates
          </h2>

          {total > 0 ? (
            <nav className="news-filter" aria-label="Filter updates by category">
              <Link to="/news" className="news-filter__link" aria-current={category ? undefined : "true"} preventScrollReset>
                All
                <span className="news-filter__count">{total}</span>
              </Link>
              {NEWS_CATEGORIES.filter((c) => counts[c] > 0 || category === c).map((c) => (
                <Link
                  key={c}
                  to={`/news?category=${c}`}
                  className="news-filter__link"
                  aria-current={category === c ? "true" : undefined}
                  preventScrollReset
                >
                  {NEWS_CATEGORY_LABELS[c]}
                  <span className="news-filter__count">{counts[c]}</span>
                </Link>
              ))}
            </nav>
          ) : null}

          {lead ? (
            <article className="news-lead news-lead--text" data-reveal>
              <div className="news-lead__body">
                <p className="news-meta">
                  <span className="news-meta__cat">{NEWS_CATEGORY_LABELS[lead.category]}</span>
                  <time dateTime={lead.publishedAt ?? undefined}>{formatDate(lead.publishedAt)}</time>
                </p>
                <h3 className="display-m news-lead__title">
                  <Link to={`/news/${lead.slug}`}>{lead.title}</Link>
                </h3>
                <p className="news-lead__excerpt">{lead.excerpt}</p>
                <Link to={`/news/${lead.slug}`} className="btn btn--neon">
                  Read the update
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </div>
            </article>
          ) : (
            <div className="news-empty" data-reveal>
              <p className="title">
                {category ? `Nothing posted under "${NEWS_CATEGORY_LABELS[category]}" yet.` : "Nothing has been posted yet."}
              </p>
              <p className="muted">
                {category && total > 0
                  ? "Other categories do have posts. Show everything to see them."
                  : "Updates will appear here as the company has news to share."}
              </p>
              {category ? (
                <Link to="/news" className="btn btn--glass" preventScrollReset>
                  Show all updates
                </Link>
              ) : null}
            </div>
          )}

          {rest.length ? (
            <div className="news-grid" role="list" aria-label="Earlier updates">
              {rest.map((post, i) => (
                <div key={post.id} role="listitem" className="news-grid__cell">
                  <NewsCard post={post} index={i} />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {total > 0 ? (
        <section className="section section--tight section--char" aria-labelledby="news-cats-title">
          <div className="container">
            <h2 id="news-cats-title" className="display-m news-cats-block__title" data-reveal>
              Browse by topic
            </h2>
            <NewsCategories counts={counts} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
