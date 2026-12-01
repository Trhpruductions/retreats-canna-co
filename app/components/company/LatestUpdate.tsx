// "Related update": the newest published news post in the categories that
// belong to a page (business news on Investors, product news on Products),
// linked from that page's hero aside. The site-wide status strip already
// shows the newest post of any kind, so this line appears only when a post
// genuinely related to the page exists; otherwise it renders nothing.
// Styles are in ./company.css.

import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";

import { formatDate, type NewsCategory, type NewsPost } from "~/lib/types";

import "./company.css";

/** The few fields of a news post this line needs. Pick them in the loader. */
export type LatestPost = Pick<NewsPost, "slug" | "title" | "publishedAt">;

/**
 * In a loader: the newest post (posts arrive newest first) whose category is
 * one of `categories`, trimmed to what the page needs, or null when none is.
 */
export function pickRelatedPost(posts: NewsPost[], categories: NewsCategory[]): LatestPost | null {
  const post = posts.find((p) => categories.includes(p.category));
  return post ? { slug: post.slug, title: post.title, publishedAt: post.publishedAt } : null;
}

export function LatestUpdate({
  post,
  label = "Related update",
  className,
}: {
  post: LatestPost | null;
  label?: string;
  className?: string;
}) {
  if (!post) return null;
  return (
    <div className={`co-latest${className ? ` ${className}` : ""}`}>
      <p className="co-latest__label">
        <span>{label}</span>
        {post.publishedAt ? <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time> : null}
      </p>
      <Link to={`/news/${post.slug}`} className="co-latest__link" viewTransition>
        {post.title}
        <ArrowUpRight aria-hidden="true" />
      </Link>
    </div>
  );
}
