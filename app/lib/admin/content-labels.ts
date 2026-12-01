// Labels for the content workflow, safe to use in the browser.

export type RevisionType = "page" | "news" | "product" | "faq" | "announcement" | "seo";
export const REVISION_TYPE_LABELS: Record<RevisionType, string> = {
  page: "Page text",
  news: "Article",
  product: "Product",
  faq: "FAQ",
  announcement: "Announcement",
  seo: "SEO & sharing",
};
export type RevisionAction = "created" | "saved" | "published" | "hidden" | "deleted" | "restored" | "draft";
export type Revision = { id: number; type: RevisionType; key: string; action: RevisionAction; title: string; snapshot: Record<string, unknown>; userName: string; createdAt: string };
