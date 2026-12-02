// /sitemap.xml: every public page, published product and published article,
// for search engines.

import type { Route } from "./+types/sitemap";
import { listPublishedNews, listPublishedProducts } from "~/lib/data.server";
import { publicSiteUrl } from "~/lib/env.server";

const STATIC_PAGES = [
  "/",
  "/about",
  "/products",
  "/cultivation",
  "/compliance",
  "/partnerships",
  "/investors",
  "/community",
  "/news",
  "/careers",
  "/contact",
  "/press",
  "/faq",
  "/legal",
  "/legal/privacy",
  "/legal/terms",
  "/legal/disclaimer",
  "/legal/age-verification",
  "/legal/regulatory-disclosures",
];

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function loader({ request }: Route.LoaderArgs) {
  const site = publicSiteUrl(request);
  const [products, news] = await Promise.all([listPublishedProducts(), listPublishedNews(200)]);
  const entries = [
    ...STATIC_PAGES.map((path) => ({ loc: `${site}${path}`, lastmod: null as string | null })),
    ...products.map((p) => ({ loc: `${site}/products/${p.slug}`, lastmod: p.updatedAt })),
    ...news.map((n) => ({ loc: `${site}/news/${n.slug}`, lastmod: n.updatedAt })),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map((e) => `  <url><loc>${escapeXml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod.slice(0, 10)}</lastmod>` : ""}</url>`)
  .join("\n")}
</urlset>
`;
  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
