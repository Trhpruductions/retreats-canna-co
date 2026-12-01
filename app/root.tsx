import { useEffect } from "react";
import { isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";

import type { Route } from "./+types/root";
import { Emblem, EMBLEM_ALT } from "~/components/Emblem";
import { installClientErrorReporting, reportClientError } from "~/lib/client-errors";
import { publicSiteUrl } from "~/lib/env.server";
import { SITE } from "~/lib/site";

// Typefaces are served from this site (no third-party font requests).
import "@fontsource-variable/bricolage-grotesque/index.css";
import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist-mono/wght.css";
import "@fontsource/permanent-marker/latin-400.css";
import "@fontsource/bebas-neue/latin-400.css";

import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/site.css";
import "./styles/blocks.css";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico", sizes: "any" },
  { rel: "icon", type: "image/png", sizes: "32x32", href: "/brand/favicon-32.png" },
  { rel: "apple-touch-icon", href: "/brand/apple-touch-icon.png" },
  { rel: "manifest", href: "/site.webmanifest" },
];

/** Every page can read the site's public address from here (share cards, canonical links). */
export function loader({ request }: Route.LoaderArgs) {
  return { siteUrl: publicSiteUrl(request) };
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#050506" />
        <meta name="color-scheme" content="dark" />
        <Meta />
        <Links />
        {/* Marks that scripts run and plays the first-visit intro (public/boot.js). A file, not an
            inline script, so the security policy can refuse every inline script it did not stamp. */}
        <script src="/boot.js" />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  useEffect(() => installClientErrorReporting(), []);
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let text = "The page could not be shown. Please try again in a moment.";
  let detail: string | undefined;

  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      title = "Page not found";
      text = "That page does not exist, or it has moved.";
    } else if (error.status === 403) {
      title = "Not allowed";
      text = "You do not have permission to see this page.";
    }
  } else if (import.meta.env.DEV && error instanceof Error) {
    detail = error.stack ?? error.message;
  }

  useEffect(() => {
    // Page crashes are reported (404s and 403s are ordinary answers, not crashes).
    if (isRouteErrorResponse(error) && error.status < 500) return;
    const err = error instanceof Error ? error : new Error(isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : String(error));
    reportClientError({ kind: "react", message: err.message, stack: err.stack });
  }, [error]);

  return (
    <main className="error-page">
      <title>{`${title} | ${SITE.name}`}</title>
      <Emblem className="error-page__emblem" width={280} alt={EMBLEM_ALT} priority />
      <p className="eyebrow eyebrow--plain eyebrow--center">{SITE.name}</p>
      <h1 className="h-serif">{title}</h1>
      <p className="lede">{text}</p>
      <Link to="/" className="btn btn--neon" reloadDocument>
        Back to the homepage
      </Link>
      {detail ? <pre className="error-page__detail">{detail}</pre> : null}
    </main>
  );
}
