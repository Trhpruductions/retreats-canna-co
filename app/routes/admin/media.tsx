// /admin/media: uploaded images. Upload, describe, sort by kind, delete.

import { data, Form, Link, redirect, useNavigation, useSearchParams } from "react-router";
import { FileText } from "lucide-react";

import type { Route } from "./+types/media";
import { ActionButton, AdminPage, Badge, EmptyState, Flash, FormMessages, Panel, SelectField, TextField } from "~/components/admin/ui";
import { idOrNull, str } from "~/lib/admin/forms";
import { can, MAX_UPLOAD_BYTES, MEDIA_KIND_LABELS, MEDIA_KINDS } from "~/lib/admin/labels";
import { deleteMedia, listMedia, updateMedia, uploadMedia } from "~/lib/admin/media.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const kind = new URL(request.url).searchParams.get("kind") ?? "";
  return { items: await listMedia(user, kind), kind, canWrite: can(user, "content.write") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  // Refuse oversized uploads before reading them into memory.
  // A request that does not say its size up front is refused too: it could be
  // any size, and reading it to find out is exactly what this check avoids.
  const length = Number(request.headers.get("Content-Length") ?? "NaN");
  if (!Number.isFinite(length)) {
    return data({ errors: { file: "The upload did not say how large it is. Try again from the upload form." } as Record<string, string> }, { status: 411 });
  }
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) {
    return data({ errors: { file: "That file is larger than the 5 MB limit." } as Record<string, string> }, { status: 413 });
  }
  const form = await request.formData();
  const intent = form.get("intent");
  const id = idOrNull(form.get("id"));
  if (intent === "delete" && id) {
    await deleteMedia(request, user, id);
    return redirect("/admin/media?deleted=1");
  }
  if (intent === "update" && id) {
    const result = await updateMedia(request, user, id, { kind: str(form, "kind"), alt: str(form, "alt") });
    if (!result.ok) return data({ errors: result.errors }, { status: 400 });
    return redirect("/admin/media?saved=1");
  }
  const result = await uploadMedia(request, user, form.get("file"), { kind: str(form, "kind"), alt: str(form, "alt") });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect("/admin/media?uploaded=1");
}

const kb = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);

export default function Media({ loaderData, actionData }: Route.ComponentProps) {
  const { items, kind, canWrite } = loaderData;
  const [params] = useSearchParams();
  const busy = useNavigation().state === "submitting";
  const errors = actionData?.errors;

  return (
    <AdminPage
      title="Media"
      description="Logo copies, product images, backgrounds, graphics and PDF documents such as lab reports. PNG, JPEG, WebP, GIF, AVIF or PDF, up to 5 MB. The official emblem files used by the website itself are kept in the code and are not changed here."
    >
      {params.get("uploaded") === "1" ? <Flash kind="ok">File uploaded.</Flash> : null}
      {params.get("deleted") === "1" ? <Flash kind="ok">File deleted.</Flash> : null}
      <FormMessages errors={errors} saved={params.get("saved") === "1"} />

      {canWrite ? (
        <Panel title="Upload a file">
          <Form method="post" encType="multipart/form-data" className="adm-form">
            <input type="hidden" name="intent" value="upload" />
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="upload-file">Image or PDF file (required)</label>
              <input id="upload-file" type="file" name="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif,application/pdf,.pdf" className="adm-input" required />
              <p className="adm-field__help">PDFs are for documents such as lab reports. They are shown as a document, not a picture.</p>
              {errors?.file ? <p className="adm-field__error">{errors.file}</p> : null}
            </div>
            <div className="adm-grid adm-grid--2">
              <SelectField name="kind" label="Kind" defaultValue="product" options={MEDIA_KINDS.map((k) => ({ value: k, label: MEDIA_KIND_LABELS[k] }))} errors={errors} />
              <TextField name="alt" label="Description" errors={errors} maxLength={200} help="What the image shows, or what the document is." />
            </div>
            <div className="adm-form__actions">
              <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
                {busy ? "Uploading…" : "Upload"}
              </button>
            </div>
          </Form>
        </Panel>
      ) : null}

      <nav className="adm-tabs" aria-label="Filter by kind">
        <Link to="/admin/media" className="adm-tab" aria-current={!kind ? "true" : undefined}>All</Link>
        {MEDIA_KINDS.map((k) => (
          <Link key={k} to={`?kind=${k}`} className="adm-tab" aria-current={kind === k ? "true" : undefined}>
            {MEDIA_KIND_LABELS[k]}
          </Link>
        ))}
      </nav>

      {items.length ? (
        <ul className="adm-media" style={{ listStyle: "none", padding: 0 }}>
          {items.map((item) => (
            <li key={item.id} className="adm-media__item">
              {item.contentType === "application/pdf" ? (
                <div className="adm-media__thumb adm-media__thumb--doc">
                  <FileText aria-hidden="true" />
                  <span className="adm-media__doctype">PDF document</span>
                </div>
              ) : (
                <div className="adm-media__thumb">
                  <img src={item.url} alt={item.alt} loading="lazy" />
                </div>
              )}
              <div className="adm-media__meta">
                <strong style={{ color: "var(--text)" }}>{item.filename}</strong>
                <br />
                {item.width && item.height ? `${item.width} × ${item.height} · ` : ""}
                {kb(item.size)} · <a href={item.url} target="_blank" rel="noopener noreferrer">{item.contentType === "application/pdf" ? "Open PDF" : "Open"}<span className="visually-hidden"> (opens in a new tab)</span></a>
                {item.usedBy.length ? (
                  <>
                    <br />
                    {item.usedBy.map((u) => (
                      <Badge key={u} tone="blue">{u}</Badge>
                    ))}
                  </>
                ) : null}
              </div>
              {canWrite ? (
                <>
                  <Form method="post" className="adm-form">
                    <input type="hidden" name="intent" value="update" />
                    <input type="hidden" name="id" value={item.id} />
                    <SelectField name="kind" label="Kind" defaultValue={item.kind} options={MEDIA_KINDS.map((k) => ({ value: k, label: MEDIA_KIND_LABELS[k] }))} />
                    <TextField name="alt" label="Description" defaultValue={item.alt} maxLength={200} />
                    <button type="submit" className="adm-btn adm-btn--sm">Save details</button>
                  </Form>
                  <ActionButton
                    intent="delete"
                    label="Delete"
                    tone="danger"
                    fields={{ id: item.id }}
                    confirm={item.usedBy.length ? `This file is in use (${item.usedBy.join(", ")}). Delete it anyway? Those places will show no image.` : "Delete this file permanently?"}
                  />
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="adm-panel">
          <EmptyState title="No files here yet." />
        </div>
      )}
    </AdminPage>
  );
}
