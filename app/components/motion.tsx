import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigation } from "react-router";

/**
 * Turns on section reveals for the whole page.
 *
 * Any element with a `data-reveal` attribute fades and rises into place the
 * first time it scrolls into view. Mark elements in JSX like this:
 *
 *   <div data-reveal>…</div>                     rise (default)
 *   <div data-reveal="fade">…</div>              fade only
 *   <div data-reveal="left"> / "right"           slide in from a side
 *   <li data-reveal style={{ "--reveal-i": 2 }}> stagger: delays by 2 steps
 *
 * Without scripts, and for people who ask for reduced motion, everything is
 * simply visible. Mount once, in the site layout.
 */
export function RevealOnScroll() {
  const location = useLocation();

  useEffect(() => {
    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]:not(.is-visible)"));
    if (!targets.length) return;

    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      targets.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [location.pathname]);

  return null;
}

/**
 * A number that counts up from zero the first time it is seen.
 * Screen readers and reduced-motion visitors get the final number at once.
 */
export function CountUp({
  to,
  duration = 1600,
  className,
}: {
  to: number;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(to);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    setValue(0);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 4);
          setValue(Math.round(to * eased));
          if (t < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [to, duration]);

  return (
    <span ref={ref} className={className}>
      <span aria-hidden="true">{value}</span>
      <span className="visually-hidden">{to}</span>
    </span>
  );
}

/** The thin bar across the top of the window while the next page loads. */
export function NavigationProgress() {
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  return <div className="nav-progress" data-busy={busy ? "true" : "false"} aria-hidden="true" />;
}
