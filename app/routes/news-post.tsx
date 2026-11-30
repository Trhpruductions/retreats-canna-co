// A single news article: header, optional cover, the body, and two more updates.

import { data, Link } from "react-router";
import { ArrowLeft } from "lucide-react";

import type { Route } from "./+types/news-post";
import { ClosingCta, SectionHeading } from "~/components/blocks";
import { ArticleBody } from "~/components/news/ArticleBody";
import { NewsCover } from "~/components/news/NewsCover";
import { MountainScene } from "~/components/scene/MountainScene";
import { getPublishedNewsPost, listPublishedNews } from "~/lib/data.server";
import { breadcrumbJsonLd, pageMeta, siteUrlFrom } from "~/lib/meta";
import { SITE } from "~/lib/site";
import { NEWS_CATEGORY_LABELS, formatDate } from "~/lib/types";

import "~/styles/pages/news.css";

export async function loader({ params }: Route.LoaderArgs) {
  const post = await getPublishedNewsPost(params.slug);
  if (!post) throw data(null, { status: 404 });
  const recent = await listPublishedNews(6);
  const more = recent.filter((p) => p.id !== post.id).slice(0, 2);
  return { post, more };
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

export default function NewsPost({ loaderData }: Route.ComponentProps) {
  const { post, more } = loaderData;

  return (
    <>
      <article aria-labelledby="article-title">
        <header className="news-article__head">
          <MountainScene variant="band" />
          <div className="container">
            <Link to="/news" className="news-article__back" viewTransition>
              <ArrowLeft aria-hidden="true" />
              All news &amp; updates
            </Link>
            <p className="news-meta" style={{ marginTop: "1.5rem" }}>
              <span className="news-meta__cat">{NEWS_CATEGORY_LABELS[post.category]}</span>
              <time dateTime={post.publishedAt ?? undefined}>{formatDate(post.publishedAt)}</time>
              {post.authorName ? <span>By {post.authorName}</span> : null}
            </p>
            <h1 id="article-title" className="h-serif h-serif--xl news-article__title" data-reveal>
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

        <div className="section section--ink">
          <div className="container container--narrow">
            <ArticleBody body={post.body} />
            <p className="news-article__foot">
              <Link to="/news" className="link-arrow" viewTransition>
                <ArrowLeft aria-hidden="true" />
                Back to all updates
              </Link>
            </p>
          </div>
        </div>
      </article>

      {more.length ? (
        <section className="section section--char" aria-labelledby="more-title">
          <div className="container">
            <SectionHeading num="02" eyebrow="Keep reading" title="More *updates*" id="more-title" />
            <ul className="news-more__list">
              {more.map((p) => (
                <li key={p.id} className="news-more__item" data-reveal>
                  <Link to={`/news/${p.slug}`} className="news-more__cover" tabIndex={-1} aria-hidden="true">
                    <NewsCover post={p} />
                  </Link>
                  <p className="news-meta">
                    <span className="news-meta__cat">{NEWS_CATEGORY_LABELS[p.category]}</span>
                    <time dateTime={p.publishedAt ?? undefined}>{formatDate(p.publishedAt)}</time>
                  </p>
                  <h3 className="h-card news-item__title">
                    <Link to={`/news/${p.slug}`}>{p.title}</Link>
                  </h3>
                  <p className="muted">{p.excerpt}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <ClosingCta
        title="Questions about *what you just read?*"
        text="Questions, ideas or a business to introduce: write to us."
        primary={{ label: "Get in touch", to: "/contact" }}
        secondary={{ label: "More news", to: "/news" }}
      />
    </>
  );
}
