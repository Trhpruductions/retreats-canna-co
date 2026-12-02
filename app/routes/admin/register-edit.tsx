// /admin/company/<register>/new and /admin/company/<register>/<id>: one
// record of a company register, with its files and notes.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/register-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Checkbox, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { registerFor, type Field } from "~/lib/admin/registers";
import { deleteRegisterRow, getRegisterRow, recheckRegisterEvidence, refChoices, saveRegisterRow } from "~/lib/admin/registers.server";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes, type EntityType } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

function registerOr404(kind: string) {
  const r = registerFor(kind);
  if (!r) throw data(null, { status: 404 });
  return r;
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const r = registerOr404(params.kind);
  assertCan(user, r.read);
  const canWrite = can(user, r.write);
  const refs = await refChoices(r.fields);
  if (!params.id) {
    assertCan(user, r.write);
    return { kind: r.kind, row: null, notes: [], files: [], refs, canWrite };
  }
  const id = idOrNull(params.id);
  const row = id ? await getRegisterRow(user, r.kind, id) : null;
  if (!row || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, r.entity as EntityType, id), listAttachments(user, r.entity as EntityType, id)]);
  return { kind: r.kind, row, notes, files, refs, canWrite };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const r = registerOr404(params.kind);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, r.entity as EntityType, id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      if (form.get("intent") === "remove-attachment") await recheckRegisterEvidence(request, user, r.kind, id);
      return redirect(`/admin/company/${r.kind}/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteRegisterRow(request, user, r.kind, id);
      return redirect(`/admin/company/${r.kind}?deleted=1`);
    }
  }
  const input = Object.fromEntries(r.fields.map((f) => [f.key, String(form.get(f.key) ?? "")]));
  const result = await saveRegisterRow(request, user, r.kind, id, input);
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/company/${r.kind}/${result.id}?saved=1`);
}

export default function RegisterEdit({ loaderData: d, actionData }: Route.ComponentProps) {
  const r = registerFor(d.kind)!;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  const row = d.row as (Record<string, unknown> & { code: string; updated_at: string }) | null;
  const value = (f: Field): string => {
    const v = row?.[f.key];
    if (v === null || v === undefined) return "";
    if (f.type === "money") return (Number(v) / 100).toFixed(2);
    if (f.type === "percent") return String(Number(v) / 100);
    return String(v);
  };
  const field = (f: Field) => {
    if (f.type === "textarea") return <TextArea key={f.key} name={f.key} label={f.label} defaultValue={value(f)} errors={errors} rows={3} maxLength={f.max} help={f.help} />;
    if (f.type === "bool") return <Checkbox key={f.key} name={f.key} label={f.label} defaultChecked={row?.[f.key] === 1} help={f.help} />;
    if (f.type === "select") {
      const opts = f.key === r.statusField ? r.statuses : (f.options ?? {});
      return <SelectField key={f.key} name={f.key} label={f.label} defaultValue={value(f) || Object.keys(opts)[0]} options={Object.entries(opts).map(([v, label]) => ({ value: v, label }))} errors={errors} help={f.help} />;
    }
    if (f.type === "ref") return <SelectField key={f.key} name={f.key} label={f.label} defaultValue={value(f)} options={d.refs[f.ref!] ?? []} emptyLabel="None" errors={errors} help={f.help} required={f.required} />;
    const type = f.type === "date" ? "date" : "text";
    const help = f.type === "money" ? (f.help ?? "In dollars, for example 1250.00") : f.type === "percent" ? "A percentage, for example 50 or 12.5" : f.help;
    return <TextField key={f.key} name={f.key} label={f.label} type={type} defaultValue={value(f)} errors={errors} maxLength={f.max} required={f.required} help={help} inputMode={f.type === "money" || f.type === "number" || f.type === "percent" ? "decimal" : undefined} />;
  };
  const narrow = r.fields.filter((f) => !f.wide);
  const wide = r.fields.filter((f) => f.wide);
  return (
    <AdminPage
      title={row ? `${row.code} ${String(row[r.titleField] ?? "") || r.singular}` : `New ${r.singular}`}
      description={r.description}
      actions={<Link to={`/admin/company/${r.kind}`} className="adm-btn adm-btn--quiet">All {r.title.toLowerCase()}</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {r.evidence.length ? <Flash kind="info">{r.evidence.map((e) => e.message).join(" ")}</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={row?.updated_at ?? "new"}>
              <fieldset disabled={!d.canWrite} className="adm-fieldset">
                <div className="adm-grid adm-grid--2">{narrow.map(field)}</div>
                {wide.map(field)}
              </fieldset>
              {d.canWrite ? <div className="adm-form__actions"><SaveButton>{row ? "Save" : `Add ${r.singular}`}</SaveButton></div> : null}
            </Form>
            {row && d.canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete" tone="danger" confirm={`Delete ${row.code} and its files?`} />
              </div>
            ) : null}
          </Panel>
          {row ? <NotesPanel items={d.notes} canWrite={d.canWrite} error={errors?.note} /> : null}
        </div>
        {row ? (
          <div className="adm-grid">
            <AttachmentsPanel items={d.files} canWrite={d.canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
