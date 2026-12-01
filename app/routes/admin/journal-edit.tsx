// /admin/journal/new and /admin/journal/<id>: one journal entry, its files and notes.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/journal-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { JOURNAL_CATEGORY_LABELS, JOURNAL_VISIBILITY_LABELS } from "~/lib/admin/company";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { deleteJournalEntry, getJournalEntry, journalToday, saveJournalEntry, setJournalArchived } from "~/lib/admin/journal.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "journal.read");
  const canWrite = can(user, "journal.write");
  const canRestrict = can(user, "documents.restricted");
  if (!params.id) {
    assertCan(user, "journal.write");
    return { entry: null, notes: [], files: [], canWrite, canRestrict, today: journalToday() };
  }
  const id = idOrNull(params.id);
  const entry = id ? await getJournalEntry(user, id) : null;
  if (!entry || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "journal", id), listAttachments(user, "journal", id)]);
  return { entry, notes, files, canWrite, canRestrict, today: journalToday() };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "journal", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/journal/${id}?saved=1`);
    }
    const intent = form.get("intent");
    if (intent === "archive" || intent === "restore") {
      await setJournalArchived(request, user, id, intent === "archive");
      return redirect(`/admin/journal/${id}?saved=1`);
    }
    if (intent === "delete") {
      await deleteJournalEntry(request, user, id);
      return redirect("/admin/journal?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveJournalEntry(request, user, id, {
    entryDate: text("entryDate"),
    title: text("title"),
    category: text("category"),
    body: text("body"),
    tags: text("tags"),
    visibility: text("visibility"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/journal/${result.id}?saved=1`);
}

export default function JournalEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { entry, notes, files, canWrite, canRestrict, today } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={entry ? entry.title : "New journal entry"}
      description={entry ? `${JOURNAL_CATEGORY_LABELS[entry.category]}${entry.archived ? " · archived" : ""}${entry.authorName ? ` · written by ${entry.authorName}` : ""}` : "What happened, and why it matters."}
      actions={<Link to="/admin/journal" className="adm-btn adm-btn--quiet">Whole journal</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Entry">
            <Form method="post" className="adm-form" key={entry?.updatedAt ?? "new"}>
              <fieldset disabled={!canWrite} className="adm-fieldset">
                <div className="adm-grid adm-grid--2">
                  <TextField name="entryDate" label="Date" type="date" defaultValue={entry?.entryDate ?? today} errors={errors} required />
                  <SelectField name="category" label="Category" defaultValue={entry?.category ?? "milestone"} options={options(JOURNAL_CATEGORY_LABELS)} errors={errors} />
                </div>
                <TextField name="title" label="Title" defaultValue={entry?.title} errors={errors} required maxLength={200} />
                <TextArea name="body" label="What happened" defaultValue={entry?.body} errors={errors} rows={10} />
                <TextField name="tags" label="Tags" defaultValue={entry?.tags.join(", ")} errors={errors} help="Separate with commas, e.g. website, legal, 2026 launch." maxLength={400} />
                {canRestrict ? (
                  <SelectField name="visibility" label="Who can read it" defaultValue={entry?.visibility ?? "team"} options={options(JOURNAL_VISIBILITY_LABELS)} errors={errors} />
                ) : null}
              </fieldset>
              {canWrite ? <div className="adm-form__actions"><SaveButton>{entry ? "Save entry" : "Add to journal"}</SaveButton></div> : null}
            </Form>
            {entry && canWrite ? (
              <div className="adm-form__actions" style={{ marginTop: "1.25rem" }}>
                <ActionButton intent={entry.archived ? "restore" : "archive"} label={entry.archived ? "Restore" : "Archive"} />
                <ActionButton intent="delete" label="Delete" tone="danger" confirm={`Delete “${entry.title}” permanently? Archiving keeps it out of the way instead.`} />
              </div>
            ) : null}
          </Panel>
        </div>
        {entry ? (
          <div className="adm-grid">
            <AttachmentsPanel items={files} canWrite={canWrite} error={errors?.attach} />
            <NotesPanel items={notes} canWrite={canWrite} error={errors?.note} title="Follow-up notes" />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
