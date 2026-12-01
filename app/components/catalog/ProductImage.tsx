// A product's picture, or a glowing stand-in when no picture has been
// uploaded. The empty slot is meant to look deliberate: a tile lit in the
// plot's own colour from the 42-slot grid, with its plot number. Never a
// broken-image box and never a stand-in photo.

import { plotHue } from "./FortyTwoGrid";

import "./catalog.css";

type ProductImageProps = {
  imageUrl: string | null;
  imageAlt: string;
  /** The product name, used as the text alternative when none was written. */
  name: string;
  /** The product's plot number in the 42-slot grid, when it is known. */
  plot?: number;
  /** Set on the main picture of a page so it loads first. */
  priority?: boolean;
  className?: string;
};

export function ProductImage({ imageUrl, imageAlt, name, plot, priority = false, className = "" }: ProductImageProps) {
  if (imageUrl) {
    return (
      <div className={`product-image ${className}`}>
        <img
          src={imageUrl}
          alt={imageAlt.trim() || name}
          width={800}
          height={600}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
        />
      </div>
    );
  }

  const style = plot ? ({ "--h": plotHue(plot - 1) } as React.CSSProperties) : undefined;
  return (
    <div className={`product-image product-image--empty ${className}`} style={style}>
      <svg className="product-image__contours" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1">
        <path d="M-10 236c60-34 104 10 168-6s88-64 150-52 70 34 104 26" opacity="0.5" />
        <path d="M-10 196c66-40 112 8 176-12s84-70 146-56 64 30 100 20" opacity="0.4" />
        <path d="M-10 152c74-44 120 6 184-18s80-74 140-58 60 26 98 14" opacity="0.3" />
      </svg>
      <p className="product-image__label">
        {plot ? <span className="product-image__plot">{String(plot).padStart(2, "0")}</span> : null}
        <span className="product-image__caption">No image yet</span>
      </p>
    </div>
  );
}
