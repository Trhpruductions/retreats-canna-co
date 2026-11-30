// News & Updates: the list of published posts, newest first as a lead item,
// with plain-link category filters (no JavaScript needed).

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import type { Route } from "./+types/news";
import { ClosingCta, PageHero, SectionHeading } from "~/components/blocks";
import { NewsCover } from "~/components/news/NewsCover";
import { listPublishedNews } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABELS, formatDate, type NewsCategory, type NewsPost } from "~/lib/types";

import "~/styles/pages/news.css";

export async function loader({ request }: Route.LoaderArgs) {
  const param = new URL(request.url).searchParams.get("category");
  const category = (NEWS_CATEGORIES as readonly string[]).includes(param ?? "") ? (param as NewsCategory) : null;
  const all = await listPublishedNews();
  const posts = category ? all.filter((p) => p.category === category) : all;
  return { posts, category, total: all.length };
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

function PostMeta({ post }: { post: NewsPost }) {
  return (
    <p className="news-meta">
      <span className="news-meta__cat">{NEWS_CATEGORY_LABELS[post.category]}</span>
      <time dateTime={post.publishedAt ?? undefined}>{formatDate(post.publishedAt)}</time>
    </p>
  );
}

export default function News({ loaderData }: Route.ComponentProps) {
  const { posts, category, total } = loaderData;
  const [lead, ...rest] = posts;

  return (
    <>
      <PageHero
        eyebrow="News & updates"
        title="What we are *building,* and when."
        lede="Business announcements, website development, product development news, partnerships, community updates and company milestones. Posted here as they happen, in plain words."
      />

      <section className="section section--ink" aria-labelledby="news-list-title">
        <div className="container">
          <SectionHeading num="01" eyebrow="The latest" title="Posts, *newest first*" id="news-list-title" />

          <nav className="news-filter" aria-label="Filter updates by category">
            <Link to="/news" className="news-filter__link" aria-current={category ? undefined : "true"} preventScrollReset>
              All
            </Link>
            {NEWS_CATEGORIES.map((c) => (
              <Link
                key={c}
                to={`/news?category=${c}`}
                className="news-filter__link"
                aria-current={category === c ? "true" : undefined}
                preventScrollReset
              >
                {NEWS_CATEGORY_LABELS[c]}
              </Link>
            ))}
          </nav>

          {lead ? (
            <article className="news-lead" data-reveal>
              <Link to={`/news/${lead.slug}`} className="news-lead__cover" tabIndex={-1} aria-hidden="true">
                <NewsCover post={lead} size="lead" />
              </Link>
              <div className="news-lead__body">
                <p className="news-lead__flag brush">{category ? "Latest in this category" : "Newest"}</p>
                <PostMeta post={lead} />
                <h3 className="h-serif h-serif--sm news-lead__title">
                  <Link to={`/news/${lead.slug}`}>{lead.title}</Link>
                </h3>
                <p className="news-lead__excerpt">{lead.excerpt}</p>
                <Link to={`/news/${lead.slug}`} className="link-arrow">
                  Read the update
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </div>
            </article>
          ) : (
            <div className="news-empty" data-reveal>
              <p className="h-card">
                {category ? `Nothing posted under "${NEWS_CATEGORY_LABELS[category]}" yet.` : "Nothing has been posted yet."}
              </p>
              <p className="muted">
                {category && total > 0
                  ? "Other categories do have posts. Show everything to see them."
                  : "Updates will appear here as the company has news to share."}
              </p>
              {category ? (
                <Link to="/news" className="link-arrow" preventScrollReset>
                  Show all updates
                </Link>
              ) : null}
            </div>
          )}

          {rest.length ? (
            <ol className="news-list" aria-label="Earlier updates">
              {rest.map((post, i) => (
                <li
                  key={post.id}
                  className="news-item"
                  data-reveal
                  style={{ "--reveal-i": Math.min(i, 4) } as React.CSSProperties}
                >
                  <Link to={`/news/${post.slug}`} className="news-item__cover" tabIndex={-1} aria-hidden="true">
                    <NewsCover post={post} />
                  </Link>
                  <div className="news-item__body">
                    <PostMeta post={post} />
                    <h3 className="h-card news-item__title">
                      <Link to={`/news/${post.slug}`}>{post.title}</Link>
                    </h3>
                    <p className="news-item__excerpt">{post.excerpt}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </section>

      <ClosingCta
        title="Have news or an idea *to share?*"
        text="Tell us who you are and what you are working on. Every message reaches the people building the company."
        primary={{ label: "Get in touch", to: "/contact" }}
        secondary={{ label: "Join the community", to: "/community" }}
      />
    </>
  );
}
