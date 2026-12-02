// /admin/legal/research/new and /admin/legal/research/<id>: a legal research
// question and its answer, which must cite library entries.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/research-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Badge, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { JURISDICTION_LABELS } from "~/lib/admin/compliance-center";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { ATTORNEY_STATUS_LABELS, QUESTION_STATUS_LABELS } from "~/lib/admin/legal";
import { deleteQuestion, getQuestion, listAuthorities, saveQuestion } from "~/lib/admin/legal.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "operations.read");
  const canWrite = can(user, "operations.write");
  const library = (await listAuthorities(user)).map((a) => ({ id: a.id, label: `${a.code} ${a.citation}: ${a.title}`, citation: a.citation, attorneyStatus: a.attorneyStatus, reverifyDue: a.reverifyDue }));
  if (!params.id) {
    assertCan(user, "operations.write");
    return { question: null, notes: [], files: [], library, canWrite };
  }
  const id = idOrNull(params.id);
  const question = id ? await getQuestion(user, id) : null;
  if (!question || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "research", id), listAttachments(user, "research", id)]);
  return { question, notes, files, library, canWrite };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "research", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/legal/research/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteQuestion(request, user, id);
      return redirect("/admin/legal?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveQuestion(request, user, id, {
    question: text("question"),
    jurisdiction: text("jurisdiction"),
    status: text("status"),
    answer: text("answer"),
    authorityIds: form.getAll("authorityIds").map(Number),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/legal/research/${result.id}?saved=1`);
}

export default function ResearchEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const { question: q } = d;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  const cited = q ? d.library.filter((l) => q.authorityIds.includes(l.id)) : [];
  return (
    <AdminPage
      title={q ? `${q.code} research question` : "Ask a research question"}
      description={q ? `${JURISDICTION_LABELS[q.jurisdiction]} · ${QUESTION_STATUS_LABELS[q.status]}${q.answeredOn ? ` · answered ${formatDay(q.answeredOn)} by ${q.answeredByName}` : ""}` : "A legal question the company needs answered, and the research behind the answer."}
      actions={<Link to="/admin/legal" className="adm-btn adm-btn--quiet">Legal Research Center</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {q && q.unreviewedCitations ? <Flash kind="warn">{q.unreviewedCitations} of the cited entries have not been reviewed by an attorney. Treat this answer as research only.</Flash> : null}
      <Flash kind="info">An answer must cite library entries. If the library has no source for it, add the authority from its official source first, or mark the question “Needs an attorney”. Research, not legal advice.</Flash>
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Question and answer">
            <Form method="post" className="adm-form" key={q?.updatedAt ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <TextArea name="question" label="Question" defaultValue={q?.question} errors={errors} rows={3} maxLength={2000} required />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="jurisdiction" label="Jurisdiction" defaultValue={q?.jurisdiction ?? "texas"} options={options(JURISDICTION_LABELS)} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={q?.status ?? "open"} options={options(QUESTION_STATUS_LABELS)} errors={errors} />
                </div>
                <TextArea name="answer" label="Answer (research)" defaultValue={q?.answer} errors={errors} rows={8} maxLength={12000} help="What the cited sources say, what is still unclear, and what an attorney must decide." />
                <label className="adm-field__label" htmlFor="question-authorities">Cites these library entries</label>
                <select id="question-authorities" name="authorityIds" multiple size={8} className="adm-input" defaultValue={(q?.authorityIds ?? []).map(String)}>
                  {d.library.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </select>
                {errors?.authorityIds ? <p className="adm-field__error">{errors.authorityIds}</p> : null}
                <p className="adm-sub">Hold Ctrl (or Cmd) to choose several.</p>
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{q ? "Save" : "Log question"}</SaveButton></div> : null}
            </Form>
            {q && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete" tone="danger" confirm={`Delete ${q.code}?`} />
              </div>
            ) : null}
          </Panel>
          {q ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {q ? (
          <div className="adm-grid">
            <Panel title="Sources cited">
              {cited.length ? (
                <ul className="adm-sys-list">
                  {cited.map((c) => (
                    <li key={c.id}>
                      <Link to={`/admin/legal/authorities/${c.id}`}>{c.citation}</Link>{" "}
                      <Badge tone={c.attorneyStatus === "reviewed" ? "green" : "gold"}>{ATTORNEY_STATUS_LABELS[c.attorneyStatus]}</Badge>
                      {c.reverifyDue ? <> <Badge tone="red">Check again</Badge></> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="adm-sub">No sources cited yet.</p>
              )}
            </Panel>
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
