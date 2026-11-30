// Homepage section 08: the three newest published news posts as a dated
// ledger, or a plain line when nothing has been published yet.

import { Link } from "react-router";
import { ArrowRight } from "lucide-react";

import { Paragraphs, SectionHeading } from "~/components/blocks";
import type { HomeContent } from "~/content/home";
import { formatDate, NEWS_CATEGORY_LABELS, type NewsPost } from "~/lib/types";

export type UpdateItem = Pick<NewsPost, "slug" | "title" | "category" | "excerpt" | "publishedAt">;

export function Updates({ c, posts }: { c: HomeContent; posts: UpdateItem[] }) {
  return (
    <section id="updates" className="section section--char home-news" aria-labelledby="updates-title">
      <div className="container">
        <div className="home-news__top">
          <SectionHeading num="08" eyebrow="Latest updates" title={c.updatesTitle} lede={c.updatesLede} id="updates-title" />
          <Link to="/news" className="link-arrow home-news__all" viewTransition data-reveal="fade">
            All news and updates
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>

        {posts.length === 0 ? (
          <div className="home-news__empty" data-reveal>
            <Paragraphs text={c.updatesEmpty} className="lede" />
          </div>
        ) : (
          <ol className="home-ledger">
            {posts.map((post, i) => (
              <li key={post.slug} className="home-ledger__row" data-reveal style={{ "--reveal-i": i } as React.CSSProperties}>
                <p className="home-ledger__meta">
                  {post.publishedAt ? <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time> : null}
                  <span className="home-ledger__category">{NEWS_CATEGORY_LABELS[post.category]}</span>
                </p>
                <div className="home-ledger__main">
                  <h3 className="h-card home-ledger__title">
                    <Link to={`/news/${post.slug}`} className="home-ledger__link" viewTransition>
                      {post.title}
                    </Link>
                  </h3>
                  {post.excerpt ? <p className="home-ledger__excerpt">{post.excerpt}</p> : null}
                </div>
                <ArrowRight className="home-ledger__arrow" aria-hidden="true" />
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
