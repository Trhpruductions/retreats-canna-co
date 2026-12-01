// Homepage "Latest updates": the three newest published posts as cards (a
// swipeable row on phones), or one plain line when nothing is published yet.

import { Link } from "react-router";
import { ArrowRight, ArrowUpRight } from "lucide-react";

import { Paragraphs, RichLine } from "~/components/blocks";
import type { HomeContent } from "~/content/home";
import { formatDate, NEWS_CATEGORY_LABELS, type NewsPost } from "~/lib/types";

export type UpdateItem = Pick<NewsPost, "slug" | "title" | "category" | "excerpt" | "publishedAt">;

export function Updates({ c, posts }: { c: HomeContent; posts: UpdateItem[] }) {
  return (
    <section id="updates" className="section home-news" aria-labelledby="updates-title">
      <div className="container">
        <div className="home-news__head">
          <div>
            <h2 id="updates-title" className="display-m home-news__title" data-reveal>
              <RichLine text={c.updatesTitle} />
            </h2>
            <Paragraphs text={c.updatesLede} className="lead home-news__lede" />
          </div>
          <Link to="/news" className="btn btn--glass btn--sm home-news__all" viewTransition>
            All news
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>

        {posts.length === 0 ? (
          <div className="glass home-news__empty" data-reveal>
            <span className="home-news__pulse" aria-hidden="true" />
            <Paragraphs text={c.updatesEmpty} />
          </div>
        ) : (
          <ol className="home-news__list">
            {posts.map((post, i) => (
              <li key={post.slug} className="tile home-news__card" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <p className="mono home-news__meta">
                  <span className="home-news__cat">{NEWS_CATEGORY_LABELS[post.category]}</span>
                  {post.publishedAt ? <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time> : null}
                </p>
                <h3 className="home-news__card-title">
                  <Link to={`/news/${post.slug}`} className="home-news__link" viewTransition>
                    {post.title}
                  </Link>
                </h3>
                {post.excerpt ? <p className="home-news__excerpt">{post.excerpt}</p> : null}
                <ArrowUpRight className="home-news__arrow" aria-hidden="true" />
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
