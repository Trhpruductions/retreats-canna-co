// /admin/ai: the AI Intelligence Center. Specialist assistants that read the
// records your role may see, cite the Legal Research Center, never change
// anything, and run only within Cloudflare's free daily allowance.

import { data, Form, Link, redirect, useNavigation, useSearchParams } from "react-router";
import { Sparkles } from "lucide-react";
import { useState } from "react";

import type { Route } from "./+types/ai";
import { ActionButton, AdminPage, Badge, EmptyState, Flash, Panel, formatDateTime } from "~/components/admin/ui";
import { AI_MODEL, AI_STATUS_LABELS, ASSISTANTS, assistantFor, DAILY_NEURON_CAP, FREE_NEURONS_PER_DAY } from "~/lib/admin/ai";
import { aiEnabled, ask, draftResearchQuestion, listConversations, setAiEnabled, usageToday } from "~/lib/admin/ai.server";
import { can } from "~/lib/admin/labels";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "content.read");
  const url = new URL(request.url);
  const everyone = url.searchParams.get("all") === "1";
  const [enabled, usage, history] = await Promise.all([aiEnabled(), usageToday(), listConversations(user, everyone)]);
  return {
    assistants: ASSISTANTS.filter((a) => can(user, a.needs)).map((a) => a.key),
    enabled,
    usage,
    history,
    everyone: everyone && can(user, "activity.read"),
    canSeeAll: can(user, "activity.read"),
    canToggle: can(user, "compliance.manage"),
    canDraft: can(user, "operations.write"),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const intent = form.get("intent");
  if (intent === "toggle") {
    await setAiEnabled(request, user, form.get("on") === "true");
    return redirect("/admin/ai");
  }
  if (intent === "draft") {
    const r = await draftResearchQuestion(request, user, Number(form.get("conversationId")));
    if (!r.ok) return data({ error: r.error, result: null, assistant: null, question: "" }, { status: 400 });
    return redirect(`/admin/legal/research/${r.id}?saved=1`);
  }
  const assistant = String(form.get("assistant") ?? "");
  const question = String(form.get("question") ?? "");
  const result = await ask(request, user, assistant, question);
  return data({ error: null, result, assistant, question }, { status: result.status === "refused" ? 400 : 200 });
}

const tone = (s: string) => (s === "answered" ? "green" : s === "no_source" || s === "limit" || s === "disabled" ? "gold" : "red");

export default function Ai({ loaderData: d, actionData }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const busy = useNavigation().state === "submitting";
  const [picked, setPicked] = useState<string>(actionData?.assistant || params.get("assistant") || d.assistants[0] || "");
  const current = assistantFor(picked);
  const result = actionData?.result;
  const pct = Math.min(100, Math.round((d.usage.neurons / d.usage.cap) * 100));
  return (
    <AdminPage
      title="AI Intelligence Center"
      description="Assistants that read the company's own records (only what your role may see), cite the Legal Research Center, and never change anything. They draft; people decide."
      actions={d.canSeeAll ? <Link to={d.everyone ? "/admin/ai" : "/admin/ai?all=1"} className="adm-btn adm-btn--quiet">{d.everyone ? "My questions" : "Everyone's questions"}</Link> : null}
    >
      <Flash kind="warn">
        AI answers can be wrong. They are research aids, not legal, tax or financial advice, and never mean the company may operate or sell. Check every answer against its sources.
      </Flash>
      {actionData?.error ? <Flash kind="error">{actionData.error}</Flash> : null}

      <div className="adm-grid adm-grid--main">
        <Panel title="Ask an assistant">
          {!d.enabled ? <Flash kind="info">The assistants are switched off.</Flash> : null}
          {d.assistants.length ? (
            <Form method="post" className="adm-form">
              <input type="hidden" name="intent" value="ask" />
              <fieldset className="adm-fieldset">
                <legend className="adm-field__label">Assistant</legend>
                <div className="adm-assistants">
                  {d.assistants.map((key) => {
                    const a = assistantFor(key)!;
                    return (
                      <label key={key} className={`adm-assistant${picked === key ? " adm-assistant--on" : ""}`}>
                        <input type="radio" name="assistant" value={key} checked={picked === key} onChange={() => setPicked(key)} />
                        <strong>{a.label}</strong>
                        <span className="adm-sub">{a.description}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <label className="adm-field__label" htmlFor="ai-question">Question</label>
              <textarea id="ai-question" name="question" rows={3} maxLength={1500} className="adm-input" required placeholder={current?.placeholder} defaultValue={actionData?.question ?? ""} />
              <div className="adm-form__actions">
                <button type="submit" className="adm-btn adm-btn--primary" disabled={busy || !d.enabled}>
                  <Sparkles aria-hidden="true" /> {busy ? "Thinking…" : "Ask"}
                </button>
              </div>
            </Form>
          ) : (
            <EmptyState title="No assistant is available to your role." />
          )}

          {result ? (
            <div className="adm-ai-answer" aria-live="polite">
              <p>
                <Badge tone={tone(result.status)}>{AI_STATUS_LABELS[result.status]}</Badge> <span className="adm-sub">{assistantFor(actionData?.assistant ?? "")?.label}</span>
              </p>
              <div className="adm-ai-answer__text">{result.answer}</div>
              {result.citations.length ? (
                <p className="adm-sub">
                  Sources:{" "}
                  {result.citations.map((c, i) => (
                    <span key={c}>
                      {i ? ", " : ""}
                      <Link to={`/admin/legal/authorities/${Number(c.replace("LAW-", ""))}`}>{c}</Link>
                    </span>
                  ))}
                </p>
              ) : null}
              {result.removedCitations.length ? <p className="adm-sub">Removed citations that are not in the library: {result.removedCitations.join(", ")}.</p> : null}
              {result.id && d.canDraft && assistantFor(actionData?.assistant ?? "")?.mustCite && (result.status === "answered" || result.status === "no_source") ? (
                <ActionButton intent="draft" label="Save as a research question (draft)" fields={{ conversationId: result.id }} />
              ) : null}
            </div>
          ) : null}
        </Panel>

        <div className="adm-grid">
          <Panel title="Free allowance today" aside={<Badge tone={pct >= 90 ? "red" : pct >= 60 ? "gold" : "green"}>{pct}%</Badge>}>
            <div className="adm-meter" role="meter" aria-valuemin={0} aria-valuemax={d.usage.cap} aria-valuenow={Math.round(d.usage.neurons)} aria-label="AI use today">
              <span style={{ width: `${pct}%` }} />
            </div>
            <p className="adm-sub">
              About {Math.round(d.usage.neurons).toLocaleString()} of {d.usage.cap.toLocaleString()} Neurons used today ({d.usage.requests} questions). The site stops at {DAILY_NEURON_CAP.toLocaleString()}, below Cloudflare's {FREE_NEURONS_PER_DAY.toLocaleString()} free per day, so it never adds a charge. Resets at midnight UTC.
            </p>
            <p className="adm-sub">Model: {AI_MODEL}</p>
            {d.canToggle ? (
              <ActionButton intent="toggle" label={d.enabled ? "Switch AI off" : "Switch AI on"} fields={{ on: d.enabled ? "false" : "true" }} tone={d.enabled ? "danger" : "default"} confirm={d.enabled ? "Switch the AI assistants off for everyone?" : undefined} />
            ) : null}
          </Panel>
          <Panel title="How it stays safe">
            <ul className="adm-sys-list">
              <li>Sees only records your role may see.</li>
              <li>Cannot change any record; drafts become records only when you press a button.</li>
              <li>Legal answers must cite library entries; made-up citations are removed, and an answer with none is not shown.</li>
              <li>Every question and answer is logged.</li>
            </ul>
          </Panel>
        </div>
      </div>

      <Panel title={d.everyone ? "Everyone's recent questions" : "Your recent questions"}>
        {d.history.length ? (
          <table className="adm-table">
            <thead><tr><th>When</th>{d.everyone ? <th>Who</th> : null}<th>Assistant</th><th>Question</th><th>Result</th></tr></thead>
            <tbody>
              {d.history.map((h) => (
                <tr key={h.id}>
                  <td>{formatDateTime(h.createdAt)}</td>
                  {d.everyone ? <td>{h.userName}</td> : null}
                  <td>{assistantFor(h.assistant)?.label ?? h.assistant}</td>
                  <td>
                    <details>
                      <summary>{h.question.length > 90 ? `${h.question.slice(0, 90)}…` : h.question}</summary>
                      <div className="adm-ai-answer__text">{h.answer}</div>
                      {h.citations.length ? <p className="adm-sub">Sources: {h.citations.join(", ")}</p> : null}
                    </details>
                  </td>
                  <td><Badge tone={tone(h.status)}>{AI_STATUS_LABELS[h.status] ?? h.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState title="No questions yet." />
        )}
      </Panel>
    </AdminPage>
  );
}
