// /admin/calendar/new and /admin/calendar/<id>: one calendar event.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/event-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { deleteEvent, getEvent, saveEvent } from "~/lib/admin/calendar.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { EVENT_CATEGORY_LABELS, RECURRENCE_LABELS } from "~/lib/admin/operations";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes, todayInCompanyZone } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "tasks.read");
  const canWrite = can(user, "tasks.write");
  if (!params.id) {
    assertCan(user, "tasks.write");
    return { event: null, notes: [], files: [], canWrite, today: todayInCompanyZone() };
  }
  const id = idOrNull(params.id);
  const event = id ? await getEvent(user, id) : null;
  if (!event || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "event", id), listAttachments(user, "event", id)]);
  return { event, notes, files, canWrite, today: todayInCompanyZone() };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "event", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/calendar/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteEvent(request, user, id);
      return redirect("/admin/calendar");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveEvent(request, user, id, {
    title: text("title"),
    category: text("category"),
    date: text("date"),
    time: text("time"),
    endDate: text("endDate"),
    recurrence: text("recurrence"),
    repeatUntil: text("repeatUntil"),
    location: text("location"),
    notes: text("notes"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/calendar/${result.id}?saved=1`);
}

export default function EventEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { event } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={event ? event.title : "New calendar event"}
      description={event ? `${EVENT_CATEGORY_LABELS[event.category]} · ${RECURRENCE_LABELS[event.recurrence]}` : "A meeting, deadline, renewal or anything else to remember."}
      actions={<Link to={`/admin/calendar${event ? `?date=${event.date}` : ""}`} className="adm-btn adm-btn--quiet">Calendar</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={event?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextField name="title" label="Title" defaultValue={event?.title} errors={errors} required maxLength={200} />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="category" label="Category" defaultValue={event?.category ?? "meeting"} options={options(EVENT_CATEGORY_LABELS)} errors={errors} />
                  <TextField name="date" label="Date" type="date" defaultValue={event?.date ?? d.today} errors={errors} required />
                  <TextField name="time" label="Time (optional)" type="time" defaultValue={event?.time ?? ""} errors={errors} help="Leave blank for all day." />
                  <TextField name="endDate" label="Ends (optional)" type="date" defaultValue={event?.endDate ?? ""} errors={errors} />
                  <SelectField name="recurrence" label="Repeats" defaultValue={event?.recurrence ?? "none"} options={options(RECURRENCE_LABELS)} errors={errors} />
                  <TextField name="repeatUntil" label="Repeat until (optional)" type="date" defaultValue={event?.repeatUntil ?? ""} errors={errors} />
                </div>
                <TextField name="location" label="Location" defaultValue={event?.location} errors={errors} maxLength={200} />
                <TextArea name="notes" label="Notes" defaultValue={event?.notes} errors={errors} rows={3} />
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{event ? "Save event" : "Add to calendar"}</SaveButton></div> : null}
            </Form>
            {event && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete event" tone="danger" confirm={`Remove "${event.title}" from the calendar${event.recurrence !== "none" ? " (every repeat)" : ""}?`} />
              </div>
            ) : null}
          </Panel>
          {event ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {event ? <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} /> : null}
      </div>
    </AdminPage>
  );
}
