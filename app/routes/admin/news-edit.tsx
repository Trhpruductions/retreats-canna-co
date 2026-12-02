// /admin/news/new and /admin/news/:id: write or edit one article.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/news-edit";
import { MediaPicker } from "~/components/admin/MediaPicker";
import { ActionButton, AdminPage, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField, toDateTimeLocal } from "~/components/admin/ui";
import { complianceWarnings, idOrNull, str } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { listMedia } from "~/lib/admin/media.server";
import { deleteNewsPost, getNewsAdmin, saveNewsPost } from "~/lib/admin/publishing.server";
import { actorFrom, assertCan } from "~/lib/auth.server";
import { SeoPanel } from "~/components/admin/SeoPanel";
import { getSeo, lastChange, saveSeo } from "~/lib/admin/content-workflow.server";
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABELS } from "~/lib/types";

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const isNew = params.id === undefined;
  // Only people who can publish may open an empty "new" form.
  if (isNew) assertCan(user, "content.write");
  const id = isNew ? null : idOrNull(params.id);
  const post = id ? await getNewsAdmin(user, id) : null;
  if (!isNew && !post) throw data(null, { status: 404 });
  const media = await listMedia(user);
  const [seo, last] = post ? await Promise.all([getSeo("news", String(post.id)), lastChange("news", String(post.id))]) : [null, null];
  return {
    post,
    seo,
    last,
    seoImages: media.filter((m) => m.contentType.startsWith("image/")).map((m) => ({ id: m.id, label: m.filename })),
    images: media.map((m) => ({ id: m.id, url: m.url, filename: m.filename, alt: m.alt })),
    canWrite: can(user, "content.write"),
    warnings: post ? complianceWarnings(post.title, post.excerpt, post.body) : [],
  };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const id = params.id === undefined ? null : idOrNull(params.id);
  const form = await request.formData();
  if (form.get("intent") === "delete" && id) {
    await deleteNewsPost(request, user, id);
    return redirect("/admin/news?deleted=1");
  }
  if (form.get("intent") === "seo" && id) {
    const r = await saveSeo(request, user, "news", String(id), {
      title: str(form, "seoTitle"),
      description: str(form, "seoDescription"),
      imageMediaId: str(form, "seoImage"),
      imageAlt: str(form, "seoImageAlt"),
    });
    if (!r.ok) return data({ errors: r.errors }, { status: 400 });
    return redirect(`/admin/news/${id}?saved=1`);
  }
  const publishedAt = str(form, "publishedAt");
  const result = await saveNewsPost(request, user, id, {
    title: str(form, "title"),
    slug: str(form, "slug"),
    category: str(form, "category"),
    excerpt: str(form, "excerpt"),
    body: str(form, "body"),
    coverMediaId: idOrNull(form.get("coverMediaId")),
    coverAlt: str(form, "coverAlt"),
    status: form.get("intent") === "publish" ? "published" : form.get("intent") === "unpublish" ? "draft" : str(form, "status"),
    publishedAt: publishedAt ? `${publishedAt}:00Z` : "",
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/news/${result.id}?saved=1`);
}

export default function NewsEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { post, images, canWrite, warnings, seo, last, seoImages } = loaderData;
  const errors = actionData?.errors;
  const [params] = useSearchParams();
  const published = post?.status === "published";

  return (
    <AdminPage
      title={post ? post.title : "Write an article"}
      description={
        post ? (
          <>
            {published ? (
              <a href={`/news/${post.slug}`} target="_blank" rel="noopener noreferrer">
                View on the website<span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            ) : (
              <>
                Draft: not shown on the website until published.{" "}
                <a href={`/news/${post.slug}?preview=draft`} target="_blank" rel="noopener noreferrer">Preview</a>
              </>
            )}
            {" · "}
            <Link to={`/admin/history?type=news&key=${post.id}`}>History</Link>
            {last ? ` · last ${last.action} by ${last.userName}, ${new Date(last.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}` : ""}
          </>
        ) : (
          "Draft: not shown on the website until published."
        )
      }
      actions={<Link to="/admin/news" className="adm-btn">Back to news</Link>}
    >
      <FormMessages errors={errors} warnings={warnings} saved={params.get("saved") === "1"} />
      <Form method="post" className="adm-grid adm-grid--main">
        <input type="hidden" name="status" value={post?.status ?? "draft"} />
        <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <Panel title="Article">
            <div className="adm-form">
              <TextField name="title" label="Title" defaultValue={post?.title} errors={errors} required maxLength={160} />
              <TextArea name="excerpt" label="Summary" rows={2} defaultValue={post?.excerpt} errors={errors} maxLength={320} help="Shown in lists and when the article is shared." />
              <TextArea
                name="body"
                label="Article text"
                rows={16}
                defaultValue={post?.body}
                errors={errors}
                help="A blank line starts a new paragraph. Start a line with “## ” for a sub-heading and with “- ” for a bullet point."
              />
            </div>
          </Panel>
          <Panel title="Cover image">
            <div className="adm-form">
              <MediaPicker name="coverMediaId" label="Cover image (optional)" images={images} selected={post?.coverMediaId ?? null} error={errors?.coverMediaId} />
              <TextField name="coverAlt" label="Image description" defaultValue={post?.coverAlt} errors={errors} maxLength={200} />
            </div>
          </Panel>
        </fieldset>
        <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <Panel title="Publishing">
            <div className="adm-form">
              <SelectField
                name="category"
                label="Category"
                defaultValue={post?.category ?? "business"}
                options={NEWS_CATEGORIES.map((c) => ({ value: c, label: NEWS_CATEGORY_LABELS[c] }))}
                errors={errors}
              />
              <TextField name="slug" label="Web address" defaultValue={post?.slug} errors={errors} help="Leave empty to make one from the title." />
              <TextField
                name="publishedAt"
                label="Publication date (UTC)"
                type="datetime-local"
                defaultValue={toDateTimeLocal(post?.publishedAt)}
                errors={errors}
                help="Optional. Empty means “now” when you publish. A future date keeps it off the website until then."
              />
              {canWrite ? (
                <div className="adm-form__actions">
                  <SaveButton name="intent" value="save">{published ? "Save changes" : "Save draft"}</SaveButton>
                  {published ? (
                    <button type="submit" name="intent" value="unpublish" className="adm-btn">Move back to drafts</button>
                  ) : (
                    <button type="submit" name="intent" value="publish" className="adm-btn adm-btn--primary">Publish</button>
                  )}
                </div>
              ) : null}
            </div>
          </Panel>
        </fieldset>
      </Form>
      {post ? (
        <SeoPanel
          seo={seo}
          images={seoImages}
          canWrite={canWrite}
          errors={errors}
          fallbackTitle={post.title}
          fallbackDescription={post.excerpt || "(the article summary)"}
        />
      ) : null}
      {post && canWrite ? (
        <Panel title="Delete">
          <ActionButton intent="delete" label="Delete this article" tone="danger" confirm={`Delete “${post.title}” permanently? This cannot be undone.`} />
        </Panel>
      ) : null}
    </AdminPage>
  );
}
