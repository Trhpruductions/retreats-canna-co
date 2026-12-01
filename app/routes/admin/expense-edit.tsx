// /admin/expenses/new and /admin/expenses/<id>: one expense, its receipt(s) and notes.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/expense-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Checkbox, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { EXPENSE_CATEGORY_LABELS, EXPENSE_STATUS_LABELS, money, moneyInput, PAYMENT_METHOD_LABELS } from "~/lib/admin/finance";
import { budgetChoices, deleteExpense, getExpense, saveExpense, vendorChoices } from "~/lib/admin/finance.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes, todayInCompanyZone } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export async function loader({ params, context, request }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "finance.read");
  const canWrite = can(user, "finance.write");
  const [vendors, budget] = await Promise.all([vendorChoices(), budgetChoices()]);
  if (!params.id) {
    assertCan(user, "finance.write");
    const url = new URL(request.url);
    return { expense: null, notes: [], files: [], vendors, budget, canWrite, today: todayInCompanyZone(), presetBudget: url.searchParams.get("budget") ?? "" };
  }
  const id = idOrNull(params.id);
  const expense = id ? await getExpense(user, id) : null;
  if (!expense || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "expense", id), listAttachments(user, "expense", id)]);
  return { expense, notes, files, vendors, budget, canWrite, today: todayInCompanyZone(), presetBudget: "" };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "expense", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/expenses/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteExpense(request, user, id);
      return redirect("/admin/expenses?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveExpense(request, user, id, {
    date: text("date"),
    description: text("description"),
    category: text("category"),
    vendorId: text("vendorId"),
    vendorName: text("vendorName"),
    amount: text("amount"),
    paymentMethod: text("paymentMethod"),
    reference: text("reference"),
    status: text("status"),
    reimbursable: form.get("reimbursable") === "on",
    reimbursedOn: text("reimbursedOn"),
    taxNotes: text("taxNotes"),
    asset: text("asset"),
    notes: text("notes"),
    budgetItemId: text("budgetItemId"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  // A new expense opens straight on its page, ready for the receipt.
  return redirect(`/admin/expenses/${result.id}?saved=1${id ? "" : "&receipt=1"}`);
}

export default function ExpenseEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { expense, notes, files, vendors, budget, canWrite, today, presetBudget } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={expense ? expense.description : "New expense"}
      description={expense ? `${money(expense.amountCents)} · ${EXPENSE_STATUS_LABELS[expense.status]} · ${EXPENSE_CATEGORY_LABELS[expense.category]}` : "Record what was spent. Attach the receipt on the next screen."}
      actions={<Link to="/admin/expenses" className="adm-btn adm-btn--quiet">All expenses</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.{params.get("receipt") === "1" ? " Now attach the receipt below." : ""}</Flash> : null}
      {expense && !files.length && (expense.status === "paid" || expense.status === "pending") ? <Flash kind="warn">No receipt attached yet.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={expense?.updatedAt ?? "new"}>
              <fieldset disabled={!canWrite} className="adm-fieldset">
                <div className="adm-grid adm-grid--2">
                  <TextField name="date" label="Transaction date" type="date" defaultValue={expense?.date ?? today} errors={errors} required />
                  <TextField name="amount" label="Amount (USD)" defaultValue={moneyInput(expense?.amountCents)} errors={errors} required help="Like 149.99" />
                </div>
                <TextField name="description" label="Description" defaultValue={expense?.description} errors={errors} required maxLength={300} />
                <div className="adm-grid adm-grid--2">
                  <SelectField name="category" label="Category" defaultValue={expense?.category ?? "other"} options={options(EXPENSE_CATEGORY_LABELS)} errors={errors} />
                  <SelectField name="status" label="Status" defaultValue={expense?.status ?? "paid"} options={options(EXPENSE_STATUS_LABELS)} errors={errors} />
                  <SelectField name="vendorId" label="Vendor" defaultValue={expense?.vendorId ?? ""} options={vendors.map((v) => ({ value: v.id, label: v.label }))} emptyLabel="Not in the vendor list" errors={errors} />
                  <TextField name="vendorName" label="…or vendor name" defaultValue={expense?.vendorId ? "" : expense?.vendorLabel} errors={errors} maxLength={160} />
                  <SelectField name="paymentMethod" label="Payment method" defaultValue={expense?.paymentMethod ?? "card"} options={options(PAYMENT_METHOD_LABELS)} errors={errors} />
                  <TextField name="reference" label="Transaction reference" defaultValue={expense?.reference} errors={errors} maxLength={120} help="Order number, invoice number or bank reference." />
                  <SelectField
                    name="budgetItemId"
                    label="Budget line"
                    defaultValue={expense?.budgetItemId ?? presetBudget}
                    options={budget.map((b) => ({ value: b.id, label: b.label }))}
                    emptyLabel="Not part of the startup budget"
                    errors={errors}
                  />
                  <TextField name="asset" label="Asset (if this bought equipment)" defaultValue={expense?.asset} errors={errors} maxLength={200} />
                </div>
                <Checkbox name="reimbursable" label="Paid personally — the company owes this back" defaultChecked={expense?.reimbursable} errors={errors} />
                <TextField name="reimbursedOn" label="Reimbursed on" type="date" defaultValue={expense?.reimbursedOn ?? ""} errors={errors} help="Leave blank until it has been paid back." />
                <TextArea name="taxNotes" label="Tax notes" defaultValue={expense?.taxNotes} errors={errors} rows={2} />
                <TextArea name="notes" label="Notes" defaultValue={expense?.notes} errors={errors} rows={3} />
              </fieldset>
              {canWrite ? (
                <div className="adm-form__actions">
                  <SaveButton>{expense ? "Save expense" : "Record expense"}</SaveButton>
                </div>
              ) : null}
            </Form>
            {expense && canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete expense" tone="danger" confirm={`Delete "${expense.description}" (${money(expense.amountCents)}) and its receipts? To keep the record, set its status to Void instead.`} />
              </div>
            ) : null}
          </Panel>
          {expense ? <NotesPanel items={notes} canWrite={canWrite} error={errors?.note} /> : null}
        </div>
        {expense ? (
          <div className="adm-grid">
            <AttachmentsPanel items={files} canWrite={canWrite} error={errors?.attach} />
            {expense.budgetItemId ? (
              <Panel title="Budget line">
                <Link to={`/admin/budget/${expense.budgetItemId}`}>{expense.budgetItemName}</Link>
              </Panel>
            ) : null}
            {expense.vendorId ? (
              <Panel title="Vendor">
                <Link to={`/admin/vendors/${expense.vendorId}`}>{expense.vendorLabel}</Link>
              </Panel>
            ) : null}
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
