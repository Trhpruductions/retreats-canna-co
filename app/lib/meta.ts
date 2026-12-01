// Builds the <head> tags for a page: title, description, canonical link and
// the cards shown when the page is shared (Open Graph and X / Twitter).

import type { MetaDescriptor } from "react-router";

import { SITE } from "~/lib/site";

type PageMetaInput = {
  /** Page title without the site name. Leave out on the homepage. */
  title?: string;
  description?: string;
  /** Path of this page, starting with "/". */
  path: string;
  /** Share image: a path on this site or a full address. Defaults to the brand card. */
  image?: string | null;
  imageAlt?: string;
  type?: "website" | "article";
  /** Keeps a page out of search results (admin, thank-you pages). */
  noindex?: boolean;
  /** Route matches from the meta() arguments; the site address is read from the root. */
  matches: ReadonlyArray<{ id: string; loaderData?: unknown } | undefined>;
  /** Extra structured data (schema.org) objects for this page. */
  jsonLd?: Record<string, unknown>[];
};

// The version tag makes social sites fetch the card again after it changes (51 planned products, 2026-12-01).
const DEFAULT_IMAGE = "/brand/share-card.png?v=51";
const DEFAULT_IMAGE_ALT =
  "The Retreats Cannabis Co. emblem beside the words Find Your Retreat: 51 planned products, one vision, one growing family";

export function siteUrlFrom(matches: PageMetaInput["matches"]): string {
  const root = matches.find((m) => m?.id === "root");
  const data = root?.loaderData as { siteUrl?: string } | undefined;
  return data?.siteUrl ?? "";
}

export function absoluteUrl(siteUrl: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${siteUrl}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

/** Search & sharing text an editor set for this page (Admin → SEO & sharing), from any route's loader data. */
type SeoOverride = { title?: string; description?: string; imageUrl?: string | null; imageAlt?: string } | null | undefined;
function seoOverride(matches: PageMetaInput["matches"]): SeoOverride {
  for (let i = matches.length - 1; i >= 0; i--) {
    const data = matches[i]?.loaderData as { seo?: SeoOverride } | undefined;
    if (data?.seo) return data.seo;
  }
  return null;
}

export function pageMeta(baseInput: PageMetaInput): MetaDescriptor[] {
  const seo = seoOverride(baseInput.matches);
  const input: PageMetaInput = seo
    ? {
        ...baseInput,
        title: seo.title || baseInput.title,
        description: seo.description || baseInput.description,
        image: seo.imageUrl || baseInput.image,
        imageAlt: seo.imageUrl ? seo.imageAlt || baseInput.imageAlt : baseInput.imageAlt,
      }
    : baseInput;
  const siteUrl = siteUrlFrom(input.matches);
  const fullTitle = input.title ? `${input.title} | ${SITE.name}` : `${SITE.name} | ${SITE.slogan}`;
  const description = input.description ?? SITE.description;
  const url = absoluteUrl(siteUrl, input.path);
  const image = absoluteUrl(siteUrl, input.image || DEFAULT_IMAGE);
  const imageAlt = input.image ? (input.imageAlt ?? input.title ?? SITE.name) : DEFAULT_IMAGE_ALT;

  const tags: MetaDescriptor[] = [
    { title: fullTitle },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: url },
    { property: "og:site_name", content: SITE.name },
    { property: "og:type", content: input.type ?? "website" },
    { property: "og:title", content: input.title ?? `${SITE.name} | ${SITE.slogan}` },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:image", content: image },
    { property: "og:image:alt", content: imageAlt },
    { property: "og:locale", content: "en_US" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: input.title ?? `${SITE.name} | ${SITE.slogan}` },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: image },
    { name: "twitter:image:alt", content: imageAlt },
  ];

  if (!input.image) {
    tags.push({ property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" });
  }
  if (input.noindex) tags.push({ name: "robots", content: "noindex, nofollow" });
  for (const data of input.jsonLd ?? []) tags.push({ "script:ld+json": data });

  return tags;
}

/** schema.org description of the company, for the homepage. */
export function organizationJsonLd(siteUrl: string, sameAs: string[] = []) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE.name,
    alternateName: "Retreats Cannabis Co.",
    slogan: SITE.slogan,
    url: siteUrl,
    logo: absoluteUrl(siteUrl, "/brand/icon-512.png"),
    description: SITE.description,
    parentOrganization: { "@type": "Organization", name: SITE.sister.name, url: SITE.sister.url },
    ...(sameAs.length ? { sameAs } : {}),
  };
}

export function websiteJsonLd(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE.name,
    url: siteUrl,
  };
}

export function breadcrumbJsonLd(siteUrl: string, trail: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(siteUrl, item.path),
    })),
  };
}
