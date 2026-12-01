import { Emblem, EMBLEM_ALT } from "~/components/Emblem";

/**
 * A short opening on a visitor's first page of a visit: the emblem rises out
 * of the dark, then the curtain lifts (about one second in all).
 *
 * It only plays when a small script in the page head (public/boot.js) has
 * marked this as the first page of the visit and the visitor has not asked
 * for reduced motion. Without scripts, on later pages and for reduced motion,
 * it is never shown. It never blocks clicks once it has faded.
 */
export function BrandIntro() {
  return (
    <div className="intro" aria-hidden="true">
      <div className="intro__mark">
        <Emblem className="intro__emblem" width={420} sizes="(min-width: 700px) 420px, 70vw" alt={EMBLEM_ALT} />
        <span className="intro__rule" />
        <span className="intro__slogan">Find your retreat</span>
      </div>
    </div>
  );
}
