// /admin/tasks/new and /admin/tasks/<id>: one task, its files, notes and history.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/task-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, EmptyState, Flash, FormMessages, formatDateTime, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { TASK_CATEGORY_LABELS, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "~/lib/admin/company";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { activeTeam, listAttachments, listNotes } from "~/lib/admin/records.server";
import { deleteTask, getTask, saveTask, taskHistory } from "~/lib/admin/tasks.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "tasks.read");
  const team = await activeTeam();
  const canWrite = can(user, "tasks.write");
  if (!params.id) {
    assertCan(user, "tasks.write");
    const url = new URL(request.url);
    // A task can be started from an inquiry, contact or vendor: ?related=inquiry&relatedId=12&title=…
    return {
      task: null,
      history: [],
      notes: [],
      files: [],
      team,
      canWrite,
      me: user.id,
      prefill: {
        title: (url.searchParams.get("title") ?? "").slice(0, 200),
        relatedType: url.searchParams.get("related") ?? "",
        relatedId: url.searchParams.get("relatedId") ?? "",
      },
    };
  }
  const id = idOrNull(params.id);
  const task = id ? await getTask(user, id) : null;
  if (!task || !id) throw data(null, { status: 404 });
  const [history, notes, files] = await Promise.all([taskHistory(user, id), listNotes(user, "task", id), listAttachments(user, "task", id)]);
  return { task, history, notes, files, team, canWrite, me: user.id, prefill: null };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;

  if (id) {
    const shared = await handleRecordIntent(request, user, "task", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/tasks/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteTask(request, user, id);
      return redirect("/admin/tasks?deleted=1");
    }
  }

  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveTask(request, user, id, {
    title: text("title"),
    description: text("description"),
    status: text("status"),
    priority: text("priority"),
    category: text("category"),
    dueDate: text("dueDate"),
    assigneeId: text("assigneeId"),
    relatedType: text("relatedType"),
    relatedId: text("relatedId"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/tasks/${result.id}?saved=1`);
}

export default function TaskEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { task, history, notes, files, team, canWrite, me, prefill } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  const relatedHref =
    task?.relatedType && task.relatedId
      ? task.relatedType === "inquiry"
        ? `/admin/inbox/${task.relatedId}`
        : task.relatedType === "contact"
          ? `/admin/contacts/${task.relatedId}`
          : `/admin/vendors/${task.relatedId}`
      : null;

  return (
    <AdminPage
      title={task ? task.title : "New task"}
      description={
        task ? (
          <>
            {TASK_STATUS_LABELS[task.status]}
            {task.overdue ? <span className="adm-overdue"> · overdue</span> : null}
            {task.relatedLabel && relatedHref ? (
              <>
                {" "}· for <Link to={relatedHref}>{task.relatedLabel}</Link>
              </>
            ) : null}
          </>
        ) : (
          "Write it so future-you knows exactly what “done” means."
        )
      }
      actions={<Link to="/admin/tasks" className="adm-btn adm-btn--quiet">All tasks</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />

      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={task?.updatedAt ?? "new"}>
              {prefill?.relatedType ? (
                <>
                  <input type="hidden" name="relatedType" value={prefill.relatedType} />
                  <input type="hidden" name="relatedId" value={prefill.relatedId} />
                </>
              ) : null}
              <fieldset disabled={!canWrite} className="adm-fieldset">
                <TextField name="title" label="Title" defaultValue={task?.title ?? prefill?.title} errors={errors} required maxLength={200} />
                <TextArea name="description" label="Details" defaultValue={task?.description} errors={errors} rows={5} />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="status" label="Status" defaultValue={task?.status ?? "not_started"} options={options(TASK_STATUS_LABELS)} errors={errors} />
                  <SelectField name="priority" label="Priority" defaultValue={task?.priority ?? "normal"} options={options(TASK_PRIORITY_LABELS)} errors={errors} />
                  <SelectField name="category" label="Category" defaultValue={task?.category ?? "general"} options={options(TASK_CATEGORY_LABELS)} errors={errors} />
                  <TextField name="dueDate" label="Due date" type="date" defaultValue={task?.dueDate ?? ""} errors={errors} />
                </div>
                <SelectField
                  name="assigneeId"
                  label="Assigned to"
                  defaultValue={task ? task.assigneeId : me}
                  options={team.map((t) => ({ value: t.id, label: t.id === me ? `${t.name} (me)` : t.name }))}
                  emptyLabel="Nobody"
                  errors={errors}
                />
              </fieldset>
              {canWrite ? (
                <div className="adm-form__actions">
                  <SaveButton>{task ? "Save task" : "Create task"}</SaveButton>
                </div>
              ) : null}
            </Form>
            {task && canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete task" tone="danger" confirm={`Delete “${task.title}” and its notes and files? This cannot be undone.`} />
              </div>
            ) : null}
          </Panel>
          {task ? <NotesPanel items={notes} canWrite={canWrite} error={errors?.note} /> : null}
        </div>

        {task ? (
          <div className="adm-grid">
            <AttachmentsPanel items={files} canWrite={canWrite} error={errors?.attach} />
            <Panel title="History">
              {history.length ? (
                <ol className="adm-notes">
                  {history.map((h) => (
                    <li key={h.id}>
                      <p className="adm-notes__body">{h.summary}</p>
                      <p className="adm-sub">
                        {h.userName} · <time dateTime={h.createdAt}>{formatDateTime(h.createdAt)}</time>
                      </p>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState title="No history yet." />
              )}
              {task.completedAt ? <p className="adm-sub">Completed {formatDateTime(task.completedAt)}</p> : null}
            </Panel>
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
