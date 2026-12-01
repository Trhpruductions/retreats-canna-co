// Tasks linked to a record (an inquiry, contact or vendor), with a link that
// starts a new follow-up task already tied to it.

import { Link } from "react-router";
import { Plus } from "lucide-react";

import { EmptyState, Panel } from "~/components/admin/ui";
import { formatDay, TASK_STATUS_LABELS, type TaskStatus } from "~/lib/admin/company";

export type RelatedTask = { id: number; title: string; status: TaskStatus; dueDate: string | null; overdue: boolean };

export function RelatedTasks({ tasks, related, relatedId, suggestedTitle, canWrite }: { tasks: RelatedTask[]; related: "inquiry" | "contact" | "vendor"; relatedId: number; suggestedTitle: string; canWrite: boolean }) {
  const href = `/admin/tasks/new?${new URLSearchParams({ related, relatedId: String(relatedId), title: suggestedTitle })}`;
  return (
    <Panel title="Follow-up tasks" aside={canWrite ? <Link to={href}><Plus aria-hidden="true" className="adm-inline-icon" /> Add task</Link> : undefined}>
      {tasks.length ? (
        <ul className="adm-files">
          {tasks.map((t) => (
            <li key={t.id} className="adm-files__item">
              <Link to={`/admin/tasks/${t.id}`}>{t.title}</Link>
              <span className="adm-sub">{TASK_STATUS_LABELS[t.status]}</span>
              {t.dueDate ? <span className={t.overdue ? "adm-overdue" : "adm-sub"}>due {formatDay(t.dueDate)}</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No tasks for this yet." />
      )}
    </Panel>
  );
}
