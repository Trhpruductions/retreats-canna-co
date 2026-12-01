// /admin/documents/new and /admin/documents/<id>: one document, its current
// file, earlier versions, other files and notes.

import { data, Form, Link, redirect, useSearchParams } from "react-router";
import { Download, ExternalLink } from "lucide-react";

import type { Route } from "./+types/document-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Checkbox, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { DOCUMENT_CATEGORY_LABELS, DOCUMENT_STATUS_LABELS } from "~/lib/admin/company";
import { deleteDocument, getDocument, saveDocument } from "~/lib/admin/documents.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "documents.read");
  const canWrite = can(user, "documents.write");
  const canRestrict = can(user, "documents.restricted");
  if (!params.id) {
    assertCan(user, "documents.write");
    return { doc: null, notes: [], files: [], canWrite, canRestrict };
  }
  const id = idOrNull(params.id);
  const doc = id ? await getDocument(user, id) : null;
  if (!doc || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "document", id), listAttachments(user, "document", id)]);
  return { doc, notes, files, canWrite, canRestrict };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { file: "That file is larger than 10 MB.", attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "document", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/documents/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteDocument(request, user, id);
      return redirect("/admin/documents?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveDocument(request, user, id, {
    title: text("title"),
    description: text("description"),
    category: text("category"),
    status: text("status"),
    version: text("version"),
    reviewDate: text("reviewDate"),
    expiryDate: text("expiryDate"),
    restricted: form.get("restricted") === "on",
    file: form.get("file"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/documents/${result.id}?saved=1`);
}

export default function DocumentEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { doc, notes, files, canWrite, canRestrict } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={doc ? doc.title : "Upload a document"}
      description={doc ? `${DOCUMENT_CATEGORY_LABELS[doc.category]} · ${DOCUMENT_STATUS_LABELS[doc.status]}${doc.restricted ? " · restricted (owners only)" : ""}` : "PDFs and images up to 10 MB. Stored privately; never public."}
      actions={<Link to="/admin/documents" className="adm-btn adm-btn--quiet">All documents</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {doc?.expired ? <Flash kind="error">This document passed its expiry date.</Flash> : doc?.reviewDue ? <Flash kind="warn">This document is due for review.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />

      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          {doc?.file ? (
            <Panel title="Current file">
              <p style={{ overflowWrap: "anywhere" }}>{doc.file.filename}{doc.version ? ` · version ${doc.version}` : ""}</p>
              <div className="adm-form__actions">
                <a className="adm-btn" href={`/admin/files/${doc.file.id}`} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" /> Open</a>
                <a className="adm-btn" href={`/admin/files/${doc.file.id}?download=1`}><Download aria-hidden="true" /> Download</a>
              </div>
            </Panel>
          ) : null}
          <Panel title="Details">
            <Form method="post" encType="multipart/form-data" className="adm-form" key={doc?.updatedAt ?? "new"}>
              <fieldset disabled={!canWrite} className="adm-fieldset">
                <TextField name="title" label="Title" defaultValue={doc?.title} errors={errors} required maxLength={200} />
                <TextArea name="description" label="Description" defaultValue={doc?.description} errors={errors} rows={3} />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="category" label="Category" defaultValue={doc?.category ?? "other"} options={options(DOCUMENT_CATEGORY_LABELS)} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={doc?.status ?? "current"} options={options(DOCUMENT_STATUS_LABELS)} errors={errors} />
                  <TextField name="version" label="Version" defaultValue={doc?.version} errors={errors} maxLength={40} help="e.g. 1.0, 2026 draft, signed" />
                  <TextField name="reviewDate" label="Review by" type="date" defaultValue={doc?.reviewDate ?? ""} errors={errors} />
                  <TextField name="expiryDate" label="Expires" type="date" defaultValue={doc?.expiryDate ?? ""} errors={errors} help="For licences, insurance, agreements" />
                </div>
                {canRestrict ? <Checkbox name="restricted" label="Restricted: owners only" defaultChecked={doc?.restricted ?? false} errors={errors} /> : null}
                <div className="adm-field">
                  <label className="adm-field__label" htmlFor="doc-file">{doc ? "Replace the file (the current one is kept as an earlier version)" : "File"}</label>
                  <input id="doc-file" name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp,image/gif,image/avif" required={!doc} />
                  {errors?.file ? <p className="adm-field__error">{errors.file}</p> : null}
                </div>
              </fieldset>
              {canWrite ? <div className="adm-form__actions"><SaveButton>{doc ? "Save document" : "Upload"}</SaveButton></div> : null}
            </Form>
            {doc && canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete document" tone="danger" confirm={`Delete “${doc.title}” and every version of its file? This cannot be undone. Setting the status to Archived keeps it instead.`} />
              </div>
            ) : null}
          </Panel>
        </div>
        {doc ? (
          <div className="adm-grid">
            <AttachmentsPanel items={files} canWrite={canWrite} error={errors?.attach} />
            <NotesPanel items={notes} canWrite={canWrite} error={errors?.note} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
