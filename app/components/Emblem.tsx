// The official Retreats Canna Co. emblem.
//
// These are resized copies of the original artwork (brand/…-original.png),
// made by scripts/brand-assets.py. The artwork is never cropped, recoloured or
// redrawn: every copy is the whole emblem at its original 3:2 proportions.

const WIDTHS = [160, 320, 640, 960, 1536] as const;
const RATIO = 1024 / 1536;

type EmblemProps = {
  /** The widest the emblem is ever drawn, in CSS pixels. Picks the default file. */
  width: number;
  /** Tells the browser how wide the emblem is at each viewport, so it downloads the right file. */
  sizes?: string;
  /**
   * Text alternative. Leave empty when the emblem sits inside a link or next
   * to text that already names the company.
   */
  alt?: string;
  className?: string;
  /** Set on the first, largest emblem of a page so it loads ahead of everything else. */
  priority?: boolean;
};

export function Emblem({ width, sizes, alt = "", className, priority = false }: EmblemProps) {
  const fallback = WIDTHS.find((w) => w >= width * 2) ?? 1536;
  return (
    <img
      className={className}
      src={`/brand/emblem-${fallback}.webp`}
      srcSet={WIDTHS.map((w) => `/brand/emblem-${w}.webp ${w}w`).join(", ")}
      sizes={sizes ?? `${width}px`}
      width={width}
      height={Math.round(width * RATIO)}
      alt={alt}
      decoding={priority ? "sync" : "async"}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      draggable={false}
    />
  );
}

export const EMBLEM_ALT =
  "Retreats Cannabis Co. emblem: a snow-capped mountain and pine forest at sunset inside a gold ring, with the words Find Your Retreat";
