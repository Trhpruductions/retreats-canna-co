// The cover slot of a news item: the uploaded image when there is one,
// otherwise a drawn typographic panel carrying the category and date, so an
// article without a picture still looks deliberate.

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
  const day = valid ? String(date.getUTCDate()).padStart(2, "0") : "";
  const month = valid ? date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) : "";
  return (
    <div className={`news-cover news-cover--${size} news-cover--plain`} aria-hidden="true">
      <svg className="news-cover__lines" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" fill="none">
        <path d="M-10 170c60-24 100 20 170 6s96-46 160-30 70 36 90 22" />
        <path d="M-10 196c70-28 108 24 180 8s90-52 152-36 78 40 98 26" />
        <path d="M-10 222c78-32 116 28 190 10s86-58 144-42 86 44 106 30" />
        <ellipse cx="310" cy="96" rx="46" ry="22" />
        <ellipse cx="310" cy="96" rx="22" ry="9" />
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
