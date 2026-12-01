// /robots.txt: lets search engines read the public site, keeps them out of the
// admin area and the form endpoints, and points them at the sitemap.

import type { Route } from "./+types/robots";
import { publicSiteUrl } from "~/lib/env.server";

export function loader({ request }: Route.LoaderArgs) {
  const site = publicSiteUrl(request);
  const temporary = new URL(site).hostname.endsWith(".workers.dev");
  // A temporary *.workers.dev address should not compete with the real domain in search results.
  const body = temporary
    ? "User-agent: *\nDisallow: /\n"
    : `User-agent: *
Allow: /
Disallow: /admin
Disallow: /account
Disallow: /inquiry/
Disallow: /age-check
Disallow: /age-restricted
Disallow: /launch-list

Sitemap: ${site}/sitemap.xml
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
