// The cover slot of a news item: the uploaded image when there is one,
// otherwise a vivid gradient tile carrying the category and the day, so an
// article without a picture still looks deliberate. Each category has its own
// colour from the emblem's palette (see styles/pages/news.css).

import { NEWS_CATEGORY_LABELS, formatDate, type NewsPost } from "~/lib/types";

type NewsCoverProps = {
  post: Pick<NewsPost, "category" | "coverUrl" | "coverAlt" | "publishedAt">;
  /** Larger type for the lead item and the article header. */
  size?: "card" | "lead";
};

export function NewsCover({ post, size = "card" }: NewsCoverProps) {
  if (post.coverUrl) {
    return (
      <div className={`news-cover news-cover--${size}`}>
        <img className="news-cover__img" src={post.coverUrl} alt={post.coverAlt} loading="lazy" decoding="async" />
      </div>
    );
  }
  const date = new Date(post.publishedAt ?? "");
  const valid = !Number.isNaN(date.getTime());
  const day = valid ? String(date.getUTCDate()) : "";
  const month = valid ? date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) : "";
  return (
    <div className={`news-cover news-cover--${size} news-cover--plain news-cover--${post.category}`} aria-hidden="true">
      <svg className="news-cover__lines" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" fill="none">
        <circle cx="330" cy="70" r="120" />
        <circle cx="330" cy="70" r="80" />
        <circle cx="330" cy="70" r="40" />
        <path d="M-10 200c60-24 100 20 170 6s96-46 160-30 70 36 90 22" />
      </svg>
      <span className="news-cover__cat">{NEWS_CATEGORY_LABELS[post.category]}</span>
      {valid ? (
        <span className="news-cover__date">
          <span className="news-cover__day">{day}</span>
          <span className="news-cover__month">{month}</span>
        </span>
      ) : null}
      <span className="visually-hidden">{formatDate(post.publishedAt)}</span>
    </div>
  );
}
