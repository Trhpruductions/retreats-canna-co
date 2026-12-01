// "Continue with Discord / Google" links. Plain links (not forms): the start
// route redirects to the provider, which a form's action rule would block.

import type { ReactNode } from "react";

export type SocialProvider = "discord" | "google";

const LABELS: Record<SocialProvider, string> = { discord: "Discord", google: "Google" };

function Mark({ provider }: { provider: SocialProvider }) {
  return provider === "discord" ? (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 0 13.6.3 18.1a19.9 19.9 0 0 0 6 3l1.3-2.1a12.9 12.9 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.7-3.6-13.7ZM8.7 15.4c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Zm6.6 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Z" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h6a5.1 5.1 0 0 1-2.2 3.4v2.8h3.6c2.1-2 3.2-4.9 3.2-8.2Z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.4-2.7l-3.6-2.8c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.6H2v2.9A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.7 14c-.2-.7-.4-1.4-.4-2s.1-1.4.4-2V7.1H2a11 11 0 0 0 0 9.8L5.7 14Z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.1A11 11 0 0 0 2 7.1L5.7 10c.9-2.6 3.4-4.6 6.3-4.6Z" />
    </svg>
  );
}

/** A row of provider buttons. `href(p)` builds each start link. */
export function SocialButtons({
  providers,
  href,
  verb = "Continue with",
  className = "social",
  children,
}: {
  providers: readonly SocialProvider[];
  href: (provider: SocialProvider) => string;
  verb?: string;
  className?: string;
  children?: ReactNode;
}) {
  if (!providers.length) return null;
  return (
    <div className={className}>
      {children}
      {providers.map((p) => (
        <a key={p} href={href(p)} className={`${className}__btn ${className}__btn--${p}`} rel="nofollow">
          <Mark provider={p} />
          <span>
            {verb} {LABELS[p]}
          </span>
        </a>
      ))}
    </div>
  );
}
