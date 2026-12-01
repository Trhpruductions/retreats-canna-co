// The site map. Every address the website answers is listed here.

import { type RouteConfig, index, layout, prefix, route } from "@react-router/dev/routes";

export default [
  // ── Public website (shared header, footer and age check) ──────────────────
  layout("routes/site.tsx", [
    index("routes/home.tsx"),
    route("about", "routes/about.tsx"),
    route("products", "routes/products.tsx"),
    route("products/:slug", "routes/product.tsx"),
    route("cultivation", "routes/cultivation.tsx"),
    route("partnerships", "routes/partnerships.tsx"),
    route("investors", "routes/investors.tsx"),
    route("community", "routes/community.tsx"),
    route("news", "routes/news.tsx"),
    route("news/:slug", "routes/news-post.tsx"),
    route("careers", "routes/careers.tsx"),
    route("contact", "routes/contact.tsx"),
    route("faq", "routes/faq.tsx"),
    route("inquiry/:kind", "routes/inquiry.tsx"),
    route("press", "routes/press.tsx"),
    route("launch-list", "routes/launch-list.tsx"),
    ...prefix("account", [
      index("routes/account/index.tsx"),
      route("sign-up", "routes/account/sign-up.tsx"),
      route("sign-in", "routes/account/sign-in.tsx"),
      route("sign-out", "routes/account/sign-out.ts"),
      route("verify", "routes/account/verify.tsx"),
      route("forgot", "routes/account/forgot.tsx"),
      route("reset", "routes/account/reset.tsx"),
      route("data", "routes/account/data.ts"),
      route("saved", "routes/account/saved.ts"),
    ]),
    ...prefix("legal", [
      index("routes/legal/index.tsx"),
      route("privacy", "routes/legal/privacy.tsx"),
      route("terms", "routes/legal/terms.tsx"),
      route("disclaimer", "routes/legal/disclaimer.tsx"),
      route("age-verification", "routes/legal/age-verification.tsx"),
      route("regulatory-disclosures", "routes/legal/regulatory-disclosures.tsx"),
    ]),
    route("*", "routes/not-found.tsx"),
  ]),

  // ── Admin area (sign-in required for everything inside the layout) ─────────
  route("admin/login", "routes/admin/login.tsx"),
  route("admin/login/code", "routes/admin/login-code.tsx"),
  route("admin/setup", "routes/admin/setup.tsx"),
  route("admin/logout", "routes/admin/logout.ts"),
  route("admin", "routes/admin/layout.tsx", [
    index("routes/admin/dashboard.tsx"),
    route("products", "routes/admin/products.tsx"),
    route("products/import", "routes/admin/product-import.tsx"),
    route("products/new", "routes/admin/product-edit.tsx", { id: "admin-product-new" }),
    route("products/:id", "routes/admin/product-edit.tsx", { id: "admin-product-edit" }),
    route("categories", "routes/admin/categories.tsx"),
    route("news", "routes/admin/news.tsx"),
    route("news/new", "routes/admin/news-edit.tsx", { id: "admin-news-new" }),
    route("news/:id", "routes/admin/news-edit.tsx", { id: "admin-news-edit" }),
    route("announcements", "routes/admin/announcements.tsx"),
    route("faqs", "routes/admin/faqs.tsx"),
    route("content", "routes/admin/content.tsx", { id: "admin-content" }),
    route("content/:page", "routes/admin/content.tsx", { id: "admin-content-page" }),
    route("inbox", "routes/admin/inbox.tsx"),
    route("inbox/:id", "routes/admin/inbox-item.tsx"),
    route("launch-list", "routes/admin/launch.tsx"),
    route("members", "routes/admin/members.tsx"),
    route("media", "routes/admin/media.tsx"),
    route("users", "routes/admin/users.tsx", { id: "admin-users" }),
    route("users/:id", "routes/admin/users.tsx", { id: "admin-user" }),
    route("account", "routes/admin/account.tsx"),
    route("settings", "routes/admin/settings.tsx"),
    route("activity", "routes/admin/activity.tsx"),
    route("export", "routes/admin/export.ts"),
  ]),

  // ── Files and feeds ───────────────────────────────────────────────────────
  route("media/:file", "routes/media.ts"),
  route("sitemap.xml", "routes/sitemap.ts"),
  route("robots.txt", "routes/robots.ts"),

  // ── Age check ─────────────────────────────────────────────────────────────
  route("age-check", "routes/age-check.ts"),
  route("age-restricted", "routes/age-restricted.tsx"),

  // ── Addresses from the earlier version of the site ────────────────────────
  route("philosophy", "routes/redirects/philosophy.ts"),
  route("company", "routes/redirects/company.ts"),
  route("journal", "routes/redirects/journal.ts"),
  route("sustainability", "routes/redirects/sustainability.ts"),
] satisfies RouteConfig;
