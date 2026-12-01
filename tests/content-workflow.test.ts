// Phase 6 content workflow: page-text drafts, preview, publish/discard,
// revision history and restore, SEO overrides. Nothing ever publishes by itself.

import { beforeEach, describe, expect, it } from "vitest";

import { aboutContent } from "~/content/about";
import { saveProduct } from "~/lib/admin/catalog.server";
import {
  discardDraft,
  getSeo,
  lastChange,
  listRevisions,
  previewAllowed,
  publishDraft,
  restoreRevision,
  saveSeo,
} from "~/lib/admin/content-workflow.server";
import { deleteNewsPost, getContentForEdit, getNewsAdmin, saveContent, saveNewsPost } from "~/lib/admin/publishing.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import { getPageContent } from "~/lib/content.server";
import { first } from "~/lib/db.server";
import { pageMeta } from "~/lib/meta";
import { freshDatabase, siteRequest } from "./setup-db";

let owner: AdminUser;
let cookie: string;
const req = () => siteRequest("/admin", { method: "POST" });

beforeEach(async () => {
  await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  cookie = setup.cookie.split(";")[0];
  owner = (await getUser(siteRequest("/admin", { cookie })))!;
});

const article = (o: Partial<Parameters<typeof saveNewsPost>[3]> = {}) => ({
  title: "Our first update",
  slug: "",
  category: "business",
  excerpt: "Where things stand.",
  body: "We are building the company carefully, step by step, and will share more soon.",
  coverMediaId: null,
  coverAlt: "",
  status: "published",
  publishedAt: "",
  ...o,
});

describe("page text drafts", () => {
  it("saving changes nothing on the website until it is published", async () => {
    const live = await getPageContent(aboutContent);
    await saveContent(req(), owner, "about", { heroLede: "A brand new line." });
    expect((await getPageContent(aboutContent)).heroLede).toBe(live.heroLede);
    const edit = await getContentForEdit(owner, "about");
    expect(edit?.draft?.changed).toEqual(["heroLede"]);
    expect(edit?.values.heroLede).toBe("A brand new line.");
  });

  it("only signed-in editors see the draft in preview", async () => {
    await saveContent(req(), owner, "about", { heroLede: "Preview me." });
    const anonymous = siteRequest("/about?preview=draft");
    expect(await previewAllowed(anonymous)).toBe(false);
    expect((await getPageContent(aboutContent, anonymous)).heroLede).not.toBe("Preview me.");
    const editor = siteRequest("/about?preview=draft", { cookie });
    expect(await previewAllowed(editor)).toBe(true);
    expect((await getPageContent(aboutContent, editor)).heroLede).toBe("Preview me.");
    // Without ?preview=draft even an editor sees the live text.
    expect((await getPageContent(aboutContent, siteRequest("/about", { cookie }))).heroLede).not.toBe("Preview me.");
  });

  it("publish puts the draft live, keeps a revision, and clears the draft", async () => {
    await saveContent(req(), owner, "about", { heroLede: "Now live." });
    expect((await publishDraft(req(), owner, "about")).ok).toBe(true);
    expect((await getPageContent(aboutContent)).heroLede).toBe("Now live.");
    expect((await getContentForEdit(owner, "about"))?.draft).toBeNull();
    const revs = await listRevisions(owner, "page", "about");
    expect(revs[0].action).toBe("published");
    expect(revs[0].snapshot.heroLede).toBe("Now live.");
    expect((await lastChange("page", "about"))?.userName).toBe("Founder");
  });

  it("discard throws the draft away", async () => {
    await saveContent(req(), owner, "about", { heroLede: "Never mind." });
    await discardDraft(req(), owner, "about");
    expect((await getContentForEdit(owner, "about"))?.draft).toBeNull();
  });

  it("restoring an earlier page version comes back as a draft, not live", async () => {
    await saveContent(req(), owner, "about", { heroLede: "Version one." });
    await publishDraft(req(), owner, "about");
    const v1 = (await listRevisions(owner, "page", "about"))[0];
    await saveContent(req(), owner, "about", { heroLede: "Version two." });
    await publishDraft(req(), owner, "about");
    const r = await restoreRevision(req(), owner, v1.id);
    expect(r.ok).toBe(true);
    expect((await getPageContent(aboutContent)).heroLede).toBe("Version two.");
    expect((await getContentForEdit(owner, "about"))?.values.heroLede).toBe("Version one.");
  });
});

describe("revisions of articles and products", () => {
  it("restore brings old content back but keeps the current published state", async () => {
    const made = await saveNewsPost(req(), owner, null, article({ status: "draft" }));
    if (!made.ok) throw new Error("save");
    const first_ = (await listRevisions(owner, "news", String(made.id)))[0];
    await saveNewsPost(req(), owner, made.id, article({ title: "A better title", status: "published" }));
    await restoreRevision(req(), owner, first_.id);
    const post = await getNewsAdmin(owner, made.id);
    expect(post?.title).toBe("Our first update");
    expect(post?.status).toBe("published");
  });

  it("a deleted article can be restored, and comes back as a draft", async () => {
    const made = await saveNewsPost(req(), owner, null, article());
    if (!made.ok) throw new Error("save");
    await deleteNewsPost(req(), owner, made.id);
    const del = (await listRevisions(owner, "news", String(made.id)))[0];
    expect(del.action).toBe("deleted");
    expect((await restoreRevision(req(), owner, del.id)).ok).toBe(true);
    const post = await getNewsAdmin(owner, made.id);
    expect(post?.title).toBe("Our first update");
    expect(post?.status).toBe("draft");
  });

  it("a deleted product comes back hidden", async () => {
    const made = await saveProduct(req(), owner, null, {
      name: "Test tincture",
      slug: "",
      categoryId: null,
      summary: "A planned product.",
      description: "",
      additionalInfo: "",
      imageMediaId: null,
      imageAlt: "",
      format: "",
      netQuantity: "",
      strainType: "",
      coaMediaId: null,
      coaLabel: "",
      devStatus: "planned",
      availability: "not_available",
      sortOrder: 0,
      published: true,
    } as unknown as Parameters<typeof saveProduct>[3]);
    if (!made.ok) throw new Error(JSON.stringify(made.errors));
    const { deleteProduct } = await import("~/lib/admin/catalog.server");
    await deleteProduct(req(), owner, made.id);
    const del = (await listRevisions(owner, "product", String(made.id)))[0];
    await restoreRevision(req(), owner, del.id);
    const row = await first<{ name: string; published: number }>("SELECT name, published FROM products WHERE id = ?", made.id);
    expect(row).toEqual({ name: "Test tincture", published: 0 });
  });
});

describe("search & sharing", () => {
  it("overrides the page's meta tags, and empty means the built-in text", async () => {
    await saveSeo(req(), owner, "page", "/about", { title: "About Retreats Canna Co.", description: "A brand in development.", imageMediaId: "", imageAlt: "" });
    const seo = await getSeo("page", "/about");
    const tags = pageMeta({ title: "About", description: "Built-in", path: "/about", matches: [{ id: "root", loaderData: { siteUrl: "https://example.com" } }, { id: "routes/site", loaderData: { seo } }] });
    expect(tags).toContainEqual({ name: "description", content: "A brand in development." });
    expect(tags).toContainEqual({ property: "og:title", content: "About Retreats Canna Co." });
    await saveSeo(req(), owner, "page", "/about", { title: "", description: "", imageMediaId: "", imageAlt: "" });
    expect(await getSeo("page", "/about")).toBeNull();
  });

  it("keeps titles short enough for search results", async () => {
    const r = await saveSeo(req(), owner, "page", "/", { title: "x".repeat(71), description: "", imageMediaId: "", imageAlt: "" });
    expect(r.ok).toBe(false);
  });
});
