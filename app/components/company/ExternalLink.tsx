// A link that leaves the site. Opens in a new tab and says so to screen readers.

import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";

import "./company.css";

export function ExternalLink({ href, children, className = "link-arrow" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowUpRight aria-hidden="true" />
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}
