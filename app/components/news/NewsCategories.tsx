// The list of news categories as coloured tiles, each a plain link to the
// filtered list. Used to end the news pages.

import { Link } from "react-router";

import { NEWS_CATEGORIES, NEWS_CATEGORY_LABELS, type NewsCategory } from "~/lib/types";

export function NewsCategories({ counts }: { counts: Record<NewsCategory, number> }) {
  const shown = NEWS_CATEGORIES.filter((c) => counts[c] > 0);
  if (!shown.length) return null;
  return (
    <ul className="news-cats">
      {shown.map((c) => (
        <li key={c}>
          <Link to={`/news?category=${c}`} className={`news-cats__tile news-cover--${c}`} viewTransition>
            <span className="news-cats__name">{NEWS_CATEGORY_LABELS[c]}</span>
            <span className="news-cats__count">{counts[c] === 1 ? "1 post" : `${counts[c]} posts`}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
