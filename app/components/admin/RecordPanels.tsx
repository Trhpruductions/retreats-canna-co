// Panels every company record page shares: attached files and the dated note
// history. Their forms post an "intent" to the page they sit on; the page's
// action passes those on to handleRecordIntent (lib/admin/record-actions.server.ts).

import { Form } from "react-router";
import { FileText, Image as ImageIcon, Paperclip } from "lucide-react";

import { ActionButton, EmptyState, formatDateTime, Panel } from "~/components/admin/ui";

export type AttachmentView = { attachmentId: number; id: number; filename: string; contentType: string; size: number; createdAt: string };
export type NoteView = { id: number; body: string; userName: string; createdAt: string };

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export function AttachmentsPanel({ items, canWrite, error }: { items: AttachmentView[]; canWrite: boolean; error?: string }) {
  return (
    <Panel title="Files">
      {items.length ? (
        <ul className="adm-files">
          {items.map((f) => (
            <li key={f.attachmentId} className="adm-files__item">
              {f.contentType === "application/pdf" ? <FileText aria-hidden="true" /> : <ImageIcon aria-hidden="true" />}
              <a href={`/admin/files/${f.id}`} target="_blank" rel="noopener">
                {f.filename}
              </a>
              <span className="adm-sub">{sizeText(f.size)}</span>
              <a className="adm-sub" href={`/admin/files/${f.id}?download=1`}>
                Download
              </a>
              {canWrite ? (
                <ActionButton intent="remove-attachment" label="Remove" tone="danger" fields={{ attachmentId: f.attachmentId }} confirm={`Remove “${f.filename}”?`} />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No files attached." />
      )}
      {canWrite ? (
        <Form method="post" encType="multipart/form-data" className="adm-form adm-attach">
          <input type="hidden" name="intent" value="attach" />
          <label className="adm-field__label" htmlFor="attach-file">
            <Paperclip aria-hidden="true" /> Attach a PDF or image (up to 10 MB)
          </label>
          <input id="attach-file" name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp,image/gif,image/avif" required />
          {error ? <p className="adm-field__error">{error}</p> : null}
          <div className="adm-form__actions">
            <button type="submit" className="adm-btn">Upload</button>
          </div>
        </Form>
      ) : null}
    </Panel>
  );
}

export function NotesPanel({ items, canWrite, error, title = "Notes" }: { items: NoteView[]; canWrite: boolean; error?: string; title?: string }) {
  return (
    <Panel title={title}>
      {canWrite ? (
        <Form method="post" className="adm-form">
          <input type="hidden" name="intent" value="note" />
          <label className="adm-field__label" htmlFor="note-body">Add a note</label>
          <textarea id="note-body" name="body" className="adm-input" rows={3} maxLength={4000} required />
          {error ? <p className="adm-field__error">{error}</p> : null}
          <div className="adm-form__actions">
            <button type="submit" className="adm-btn">Add note</button>
          </div>
        </Form>
      ) : null}
      {items.length ? (
        <ol className="adm-notes">
          {items.map((n) => (
            <li key={n.id}>
              <p className="adm-notes__body">{n.body}</p>
              <p className="adm-sub">
                {n.userName} · <time dateTime={n.createdAt}>{formatDateTime(n.createdAt)}</time>
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState title="No notes yet." />
      )}
    </Panel>
  );
}
