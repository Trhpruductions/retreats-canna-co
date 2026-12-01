// /admin/budget/new and /admin/budget/<id>: one budget line, its supporting
// documents (quotes), the expenses recorded against it, and notes.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/budget-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Checkbox, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { BUDGET_CATEGORY_LABELS, BUDGET_STAGE_LABELS, EXPENSE_STATUS_LABELS, money, moneyInput, PRIORITY_LABELS } from "~/lib/admin/finance";
import { deleteBudgetItem, expensesForBudgetItem, getBudgetItem, saveBudgetItem, vendorChoices } from "~/lib/admin/finance.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "finance.read");
  const canWrite = can(user, "finance.write");
  const vendors = await vendorChoices();
  if (!params.id) {
    assertCan(user, "finance.write");
    return { item: null, notes: [], files: [], expenses: [], vendors, canWrite };
  }
  const id = idOrNull(params.id);
  const item = id ? await getBudgetItem(user, id) : null;
  if (!item || !id) throw data(null, { status: 404 });
  const [notes, files, expenses] = await Promise.all([listNotes(user, "budget_item", id), listAttachments(user, "budget_item", id), expensesForBudgetItem(user, id)]);
  return { item, notes, files, expenses, vendors, canWrite };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "budget_item", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/budget/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteBudgetItem(request, user, id);
      return redirect("/admin/budget?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveBudgetItem(request, user, id, {
    name: text("name"),
    category: text("category"),
    vendorId: text("vendorId"),
    vendorName: text("vendorName"),
    planned: text("planned"),
    stage: text("stage"),
    priority: text("priority"),
    verified: form.get("verified") === "on",
    source: text("source"),
    notes: text("notes"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/budget/${result.id}?saved=1`);
}

export default function BudgetEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { item, notes, files, expenses, vendors, canWrite } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={item ? item.name : "New budget line"}
      description={item ? `${money(item.plannedCents)} planned · ${BUDGET_STAGE_LABELS[item.stage]}${item.verified ? " · verified" : " · not verified"}` : "A planned cost. Mark it verified only once quotes or receipts back it up."}
      actions={<Link to="/admin/budget" className="adm-btn adm-btn--quiet">Whole budget</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      {item && !item.verified && item.stage !== "cancelled" ? <Flash kind="warn">This figure is not verified. Attach the quote or receipts, record the expenses against it, then tick “Verified”.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={item?.updatedAt ?? "new"}>
              <fieldset disabled={!canWrite} className="adm-fieldset">
                <TextField name="name" label="Budget line" defaultValue={item?.name} errors={errors} required maxLength={200} />
                <div className="adm-grid adm-grid--2">
                  <TextField name="planned" label="Planned amount (USD)" defaultValue={moneyInput(item?.plannedCents)} errors={errors} help="Leave blank if not known yet." />
                  <SelectField name="stage" label="How firm is it" defaultValue={item?.stage ?? "estimated"} options={options(BUDGET_STAGE_LABELS)} errors={errors} />
                  <SelectField name="category" label="Category" defaultValue={item?.category ?? "other"} options={options(BUDGET_CATEGORY_LABELS)} errors={errors} />
                  <SelectField name="priority" label="Priority" defaultValue={item?.priority ?? "normal"} options={options(PRIORITY_LABELS)} errors={errors} />
                  <SelectField name="vendorId" label="Vendor" defaultValue={item?.vendorId ?? ""} options={vendors.map((v) => ({ value: v.id, label: v.label }))} emptyLabel="Not in the vendor list" errors={errors} />
                  <TextField name="vendorName" label="…or vendor name" defaultValue={item?.vendorId ? "" : item?.vendorLabel} errors={errors} maxLength={160} />
                </div>
                <Checkbox name="verified" label="Verified against quotes or receipts" defaultChecked={item?.verified} errors={errors} />
                <TextField name="source" label="Where the figure comes from" defaultValue={item?.source} errors={errors} maxLength={500} />
                <TextArea name="notes" label="Notes" defaultValue={item?.notes} errors={errors} rows={3} />
              </fieldset>
              {canWrite ? <div className="adm-form__actions"><SaveButton>{item ? "Save budget line" : "Add budget line"}</SaveButton></div> : null}
            </Form>
            {item && canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete budget line" tone="danger" confirm={`Delete "${item.name}"? Expenses recorded against it are kept. Setting the stage to Cancelled keeps the record instead.`} />
              </div>
            ) : null}
          </Panel>
          {item ? <NotesPanel items={notes} canWrite={canWrite} error={errors?.note} /> : null}
        </div>
        {item ? (
          <div className="adm-grid">
            <Panel
              title="Actual spending"
              aside={canWrite ? <Link to={`/admin/expenses/new?budget=${item.id}`} className="adm-btn adm-btn--sm">Record an expense</Link> : null}
            >
              <ul className="adm-sys-list">
                <li>Planned: {money(item.plannedCents)}</li>
                <li>Recorded actual: {money(item.actualCents)} (paid {money(item.paidCents)})</li>
                <li className={item.varianceCents > 0 ? "adm-overdue" : undefined}>
                  Variance: {item.varianceCents > 0 ? `${money(item.varianceCents)} over` : item.varianceCents < 0 ? `${money(-item.varianceCents)} under` : "on budget"}
                </li>
              </ul>
              {expenses.length ? (
                <ul className="adm-sys-list" style={{ marginTop: "0.75rem" }}>
                  {expenses.map((e) => (
                    <li key={e.id}>
                      <Link to={`/admin/expenses/${e.id}`}>{e.description}</Link> · {money(e.amountCents)} · {formatDay(e.date)} · {EXPENSE_STATUS_LABELS[e.status]}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="adm-sub">No expenses recorded against this line yet.</p>
              )}
            </Panel>
            <AttachmentsPanel items={files} canWrite={canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
