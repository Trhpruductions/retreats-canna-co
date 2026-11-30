import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { ArrowUpRight, X } from "lucide-react";

import type { Announcement } from "~/lib/types";

/**
 * The current announcement (set in Admin → Announcements), as a small notice
 * pinned to the bottom of the screen.
 *
 * It keeps out of the way: it is not shown on the page it links to, it steps
 * aside while the footer is in view (so it never sits on the emblem there),
 * on phones it is a single line, and once a visitor closes it, that
 * announcement stays closed on their device.
 */
export function AnnouncementBar({ announcement }: { announcement: Announcement }) {
  const { pathname } = useLocation();
  const storageKey = `rcc-announcement-closed-${announcement.id}`;
  const [closed, setClosed] = useState(false);
  const [footerInView, setFooterInView] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(storageKey) === "1") setClosed(true);
    } catch {
      /* storage can be unavailable (private browsing); the notice simply stays */
    }
  }, [storageKey]);

  useEffect(() => {
    const footer = document.querySelector(".ftr");
    if (!footer || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setFooterInView(entry.isIntersecting));
    observer.observe(footer);
    return () => observer.disconnect();
  }, [pathname]);

  // It waits until the visitor starts scrolling, so the first screen of every page stays clear.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 280);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  const link = announcement.linkUrl;
  const internal = link?.startsWith("/") ?? false;
  if (closed || (internal && link === pathname)) return null;

  return (
    <aside
      className="announce"
      aria-label="Announcement"
      data-away={footerInView || !scrolled ? "true" : "false"}
      // While it is out of sight it is also out of reach for keyboards and screen readers.
      inert={footerInView || !scrolled ? true : undefined}
    >
      <p className="announce__text">
        <span className="announce__title">{announcement.title}</span>
        {announcement.message ? <span className="announce__message">{announcement.message}</span> : null}
        {link && announcement.linkLabel ? (
          internal ? (
            <Link to={link} className="announce__link" viewTransition>
              {announcement.linkLabel}
              <ArrowUpRight aria-hidden="true" />
            </Link>
          ) : (
            <a href={link} className="announce__link" target="_blank" rel="noopener noreferrer">
              {announcement.linkLabel}
              <ArrowUpRight aria-hidden="true" />
              <span className="visually-hidden"> (opens in a new tab)</span>
            </a>
          )
        ) : null}
      </p>
      <button
        type="button"
        className="announce__close"
        onClick={() => {
          setClosed(true);
          try {
            localStorage.setItem(storageKey, "1");
          } catch {
            /* ignore */
          }
        }}
      >
        <X aria-hidden="true" />
        <span className="visually-hidden">Close announcement</span>
      </button>
    </aside>
  );
}
