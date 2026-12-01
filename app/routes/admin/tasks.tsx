// /admin/tasks: every company task, with search, filters, sorting and pages.

import { data, Link, redirect, useSearchParams } from "react-router";
import { Plus } from "lucide-react";

import type { Route } from "./+types/tasks";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom, Pager } from "~/components/admin/ListTools";
import { ActionButton, AdminPage, Badge, EmptyState, Flash } from "~/components/admin/ui";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { formatDay, TASK_CATEGORY_LABELS, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, type TaskPriority } from "~/lib/admin/company";
import { activeTeam, pageOf } from "~/lib/admin/records.server";
import { listTasks, setTaskStatus } from "~/lib/admin/tasks.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "tasks.read");
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = {
    q: get("q"),
    status: get("status") || "open",
    priority: get("priority"),
    category: get("category"),
    assignee: get("assignee"),
    due: get("due"),
    sort: get("sort") || "due",
    page: pageOf(url.searchParams.get("page")),
  };
  const [result, team] = await Promise.all([listTasks(user, filter), activeTeam()]);
  return { ...result, filter, team, canWrite: can(user, "tasks.write") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const id = idOrNull(form.get("id"));
  if (form.get("intent") === "status" && id) {
    await setTaskStatus(request, user, id, String(form.get("status") ?? ""));
    return redirect(`/admin/tasks${new URL(request.url).search}`);
  }
  return data({ message: "Unknown request." }, { status: 400 });
}

const priorityTone = (p: TaskPriority) => (p === "urgent" ? "red" : p === "high" ? "gold" : "neutral");

export default function TasksPage({ loaderData }: Route.ComponentProps) {
  const { tasks, total, pages, filter, team, canWrite } = loaderData;
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Tasks"
      description="What needs doing, by when, and by whom. Overdue means past its due date (Central time) and not finished."
      actions={
        canWrite ? (
          <Link to="/admin/tasks/new" className="adm-btn adm-btn--primary">
            <Plus aria-hidden="true" /> New task
          </Link>
        ) : null
      }
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {params.get("deleted") === "1" ? <Flash kind="ok">Task deleted.</Flash> : null}

      <FilterBar reset="/admin/tasks">
        <FilterSearch value={filter.q} />
        <FilterSelect
          name="status"
          label="Status"
          value={filter.status}
          options={[{ value: "open", label: "Open" }, { value: "done", label: "Finished" }, { value: "all", label: "All" }, ...optionsFrom(TASK_STATUS_LABELS)]}
        />
        <FilterSelect name="priority" label="Priority" value={filter.priority} options={optionsFrom(TASK_PRIORITY_LABELS, "Any priority")} />
        <FilterSelect name="category" label="Category" value={filter.category} options={optionsFrom(TASK_CATEGORY_LABELS, "Any category")} />
        <FilterSelect
          name="assignee"
          label="Assigned to"
          value={filter.assignee}
          options={[{ value: "", label: "Anyone" }, { value: "me", label: "Me" }, { value: "none", label: "Nobody" }, ...team.map((t) => ({ value: String(t.id), label: t.name }))]}
        />
        <FilterSelect name="due" label="Due" value={filter.due} options={[{ value: "", label: "Any time" }, { value: "overdue", label: "Overdue" }, { value: "week", label: "Next 7 days" }]} />
        <FilterSelect
          name="sort"
          label="Sort by"
          value={filter.sort}
          options={[{ value: "due", label: "Due date" }, { value: "priority", label: "Priority" }, { value: "updated", label: "Recently changed" }, { value: "created", label: "Newest" }]}
        />
      </FilterBar>

      <p className="adm-sub">{total} {total === 1 ? "task" : "tasks"}</p>
      {tasks.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Task</th>
                <th scope="col">Status</th>
                <th scope="col">Priority</th>
                <th scope="col">Due</th>
                <th scope="col">Assigned</th>
                {canWrite ? <th scope="col"><span className="visually-hidden">Actions</span></th> : null}
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td style={{ overflowWrap: "anywhere" }}>
                    <Link to={`/admin/tasks/${t.id}`}>{t.title}</Link>
                    <span className="adm-sub">
                      {TASK_CATEGORY_LABELS[t.category]}
                      {t.relatedLabel ? ` · ${t.relatedLabel}` : ""}
                    </span>
                  </td>
                  <td>{TASK_STATUS_LABELS[t.status]}</td>
                  <td><Badge tone={priorityTone(t.priority)}>{TASK_PRIORITY_LABELS[t.priority]}</Badge></td>
                  <td>
                    {t.dueDate ? <span className={t.overdue ? "adm-overdue" : undefined}>{formatDay(t.dueDate)}{t.overdue ? " · overdue" : ""}</span> : <span className="adm-sub">—</span>}
                  </td>
                  <td>{t.assigneeName ?? <span className="adm-sub">Nobody</span>}</td>
                  {canWrite ? (
                    <td>
                      {t.status !== "completed" ? (
                        <ActionButton intent="status" label="Mark done" fields={{ id: t.id, status: "completed" }} />
                      ) : (
                        <ActionButton intent="status" label="Reopen" fields={{ id: t.id, status: "in_progress" }} />
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title={filter.q || filter.status !== "open" || filter.due || filter.priority || filter.category || filter.assignee ? "No tasks match these filters." : "No open tasks. Add the first one with “New task”."} />
        </div>
      )}
      <Pager page={filter.page} pages={pages} params={params} />
    </AdminPage>
  );
}
