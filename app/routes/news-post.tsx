// A single news article: header, optional cover, the body, and two more updates.

import { data, Link } from "react-router";
import { ArrowLeft } from "lucide-react";

import type { Route } from "./+types/news-post";
import { NewsCategories } from "~/components/news/NewsCategories";
import { ArticleBody } from "~/components/news/ArticleBody";
import { NewsCard } from "~/components/news/NewsCard";
import { NewsCover } from "~/components/news/NewsCover";
import { getNewsPostForPreview, getPublishedNewsPost, listPublishedNews } from "~/lib/data.server";
import { getSeo, previewAllowed } from "~/lib/admin/content-workflow.server";
import { breadcrumbJsonLd, pageMeta, siteUrlFrom } from "~/lib/meta";
import { SITE } from "~/lib/site";
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABELS, formatDate, type NewsCategory } from "~/lib/types";

import "~/styles/pages/news.css";

export async function loader({ params, request }: Route.LoaderArgs) {
  // Editors can preview a draft or scheduled article with ?preview=draft.
  const post = (await getPublishedNewsPost(params.slug)) ?? ((await previewAllowed(request)) ? await getNewsPostForPreview(params.slug) : null);
  if (!post) throw data(null, { status: 404 });
  const seo = await getSeo("news", String(post.id));
  const all = await listPublishedNews(100);
  const more = all.filter((p) => p.id !== post.id).slice(0, 2);
  const hasSameCategory = all.some((p) => p.id !== post.id && p.category === post.category);
  const categoryCounts = Object.fromEntries(
    NEWS_CATEGORIES.map((c) => [c, all.filter((p) => p.category === c).length]),
  ) as Record<NewsCategory, number>;
  return { post, more, hasSameCategory, categoryCounts, seo };
}

export function meta({ matches, loaderData }: Route.MetaArgs) {
  if (!loaderData) return pageMeta({ matches, path: "/news", title: "News" });
  const { post } = loaderData;
  const siteUrl = siteUrlFrom(matches);
  const path = `/news/${post.slug}`;
  return pageMeta({
    matches,
    path,
    title: post.title,
    description: post.excerpt,
    type: "article",
    image: post.coverUrl,
    imageAlt: post.coverAlt || post.title,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "NewsArticle",
        headline: post.title,
        description: post.excerpt,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        ...(post.authorName ? { author: { "@type": "Person", name: post.authorName } } : {}),
        publisher: { "@type": "Organization", name: SITE.name },
        mainEntityOfPage: `${siteUrl}${path}`,
      },
      breadcrumbJsonLd(siteUrl, [
        { name: "Home", path: "/" },
        { name: "News & Updates", path: "/news" },
        { name: post.title, path },
      ]),
    ],
  });
}

/** Whole minutes to read the body at an easy pace. */
function readingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export default function NewsPost({ loaderData }: Route.ComponentProps) {
  const { post, more, hasSameCategory, categoryCounts } = loaderData;
  const minutes = readingMinutes(post.body);
  const edited = post.updatedAt.slice(0, 10) > (post.publishedAt ?? "").slice(0, 10);

  return (
    <div className="news-page">
      <article aria-labelledby="article-title">
        <header className="news-article__head">
          <div className="container">
            <Link to="/news" className="news-article__back" viewTransition>
              <ArrowLeft aria-hidden="true" />
              All news &amp; updates
            </Link>
            <p className="news-meta news-article__meta">
              <Link to={`/news?category=${post.category}`} className="news-meta__cat news-article__cat">
                {NEWS_CATEGORY_LABELS[post.category]}
              </Link>
              <time dateTime={post.publishedAt ?? undefined}>{formatDate(post.publishedAt)}</time>
              {edited ? (
                <span>
                  Updated <time dateTime={post.updatedAt}>{formatDate(post.updatedAt)}</time>
                </span>
              ) : null}
              <span>{minutes} min read</span>
              {post.authorName ? <span>By {post.authorName}</span> : null}
            </p>
            <h1 id="article-title" className="display-l news-article__title" data-reveal>
              {post.title}
            </h1>
            <p className="lede news-article__excerpt" data-reveal style={{ "--reveal-i": 1 } as React.CSSProperties}>
              {post.excerpt}
            </p>
            {post.coverUrl ? (
              <div className="news-article__cover">
                <NewsCover post={post} size="lead" />
              </div>
            ) : null}
          </div>
        </header>

        <div className="section section--tight section--ink">
          <div className="container container--narrow">
            <ArticleBody body={post.body} />
            <p className="news-article__foot">
              <Link to="/news" className="link-arrow" viewTransition>
                <ArrowLeft aria-hidden="true" />
                Back to all updates
              </Link>
              {hasSameCategory ? (
                <Link to={`/news?category=${post.category}`} className="link-arrow" viewTransition>
                  More in {NEWS_CATEGORY_LABELS[post.category]}
                </Link>
              ) : null}
            </p>
          </div>
        </div>
      </article>

      {more.length ? (
        <section className="section section--char" aria-labelledby="more-title">
          <div className="container">
            <h2 id="more-title" className="display-m news-more__title">
              More updates
            </h2>
            <div className="news-more__list" role="list">
              {more.map((p, i) => (
                <div key={p.id} role="listitem">
                  <NewsCard post={p} index={i} />
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {categoryCounts ? (
        <section className="section section--tight section--ink" aria-labelledby="cats-title">
          <div className="container">
            <h2 id="cats-title" className="display-m news-more__title">
              Browse by topic
            </h2>
            <NewsCategories counts={categoryCounts} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
