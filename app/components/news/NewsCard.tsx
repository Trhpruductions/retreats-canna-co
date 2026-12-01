// A news item as a card: cover tile, category and date, title, short excerpt.
// The whole card is one link (the title's link stretches over it).

import { Link } from "react-router";

import { NewsCover } from "~/components/news/NewsCover";
import { NEWS_CATEGORY_LABELS, formatDate, type NewsPost } from "~/lib/types";

type NewsCardProps = {
  post: Pick<NewsPost, "slug" | "title" | "excerpt" | "category" | "coverUrl" | "coverAlt" | "publishedAt">;
  index?: number;
  className?: string;
};

export function NewsCard({ post, index = 0, className }: NewsCardProps) {
  return (
    <article
      className={`news-card${className ? ` ${className}` : ""}`}
      data-reveal
      style={{ "--reveal-i": Math.min(index, 4) } as React.CSSProperties}
    >
      <div className="news-card__cover" aria-hidden="true">
        <NewsCover post={post} />
      </div>
      <p className="news-meta">
        <span>{NEWS_CATEGORY_LABELS[post.category]}</span>
        <time dateTime={post.publishedAt ?? undefined}>{formatDate(post.publishedAt)}</time>
      </p>
      <h3 className="title news-card__title">
        <Link to={`/news/${post.slug}`} viewTransition>
          {post.title}
        </Link>
      </h3>
      <p className="news-card__excerpt">{post.excerpt}</p>
    </article>
  );
}
