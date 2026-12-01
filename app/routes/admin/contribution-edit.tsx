// /admin/contributions/new and /admin/contributions/<id>

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/contribution-edit";
import { AttachmentsPanel, NotesPanel } from "~/components/admin/RecordPanels";
import { ActionButton, AdminPage, Checkbox, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { CONTRIBUTION_CLASS_LABELS, money, moneyInput } from "~/lib/admin/finance";
import { deleteContribution, getContribution, saveContribution } from "~/lib/admin/finance.server";
import { idOrNull } from "~/lib/admin/forms";
import { can } from "~/lib/admin/labels";
import { handleRecordIntent, readRecordForm } from "~/lib/admin/record-actions.server";
import { listAttachments, listNotes, todayInCompanyZone } from "~/lib/admin/records.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "finance.read");
  const canWrite = can(user, "finance.write");
  if (!params.id) {
    assertCan(user, "finance.write");
    return { item: null, notes: [], files: [], canWrite, today: todayInCompanyZone(), userName: user.name };
  }
  const id = idOrNull(params.id);
  const item = id ? await getContribution(user, id) : null;
  if (!item || !id) throw data(null, { status: 404 });
  const [notes, files] = await Promise.all([listNotes(user, "contribution", id), listAttachments(user, "contribution", id)]);
  return { item, notes, files, canWrite, today: todayInCompanyZone(), userName: user.name };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await readRecordForm(request);
  if ("tooLarge" in form) return data({ errors: { attach: "That file is larger than 10 MB." } as Record<string, string> }, { status: 413 });
  const id = params.id ? idOrNull(params.id) : null;
  if (id) {
    const shared = await handleRecordIntent(request, user, "contribution", id, form);
    if (shared.handled) {
      if (!shared.ok) return data({ errors: { [shared.field]: shared.error } as Record<string, string> }, { status: 400 });
      return redirect(`/admin/contributions/${id}?saved=1`);
    }
    if (form.get("intent") === "delete") {
      await deleteContribution(request, user, id);
      return redirect("/admin/contributions?deleted=1");
    }
  }
  const text = (k: string) => String(form.get(k) ?? "");
  const result = await saveContribution(request, user, id, {
    date: text("date"),
    contributor: text("contributor"),
    amount: text("amount"),
    classification: text("classification"),
    description: text("description"),
    needsReview: form.get("needsReview") === "on",
    notes: text("notes"),
  });
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect(`/admin/contributions/${result.id}?saved=1`);
}

export default function ContributionEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { item, notes, files, canWrite, today, userName } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  return (
    <AdminPage
      title={item ? `${money(item.amountCents)} from ${item.contributor}` : "New contribution"}
      description={item ? CONTRIBUTION_CLASS_LABELS[item.classification] : "Money you put into the business. Choose what it is, or leave it unclassified and flag it for your accountant."}
      actions={<Link to="/admin/contributions" className="adm-btn adm-btn--quiet">All contributions</Link>}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      <FormMessages errors={errors && !errors.attach && !errors.note ? errors : undefined} />
      <div className="adm-grid adm-grid--main">
        <div className="adm-grid">
          <Panel title="Details">
            <Form method="post" className="adm-form" key={item?.updatedAt ?? "new"}>
              <fieldset disabled={!canWrite} className="adm-fieldset">
                <div className="adm-grid adm-grid--2">
                  <TextField name="date" label="Date" type="date" defaultValue={item?.date ?? today} errors={errors} required />
                  <TextField name="amount" label="Amount (USD)" defaultValue={moneyInput(item?.amountCents)} errors={errors} required />
                  <TextField name="contributor" label="Contributor" defaultValue={item?.contributor ?? userName} errors={errors} required maxLength={120} />
                  <SelectField
                    name="classification"
                    label="What is it"
                    defaultValue={item?.classification ?? "unclassified"}
                    options={Object.entries(CONTRIBUTION_CLASS_LABELS).map(([value, label]) => ({ value, label }))}
                    errors={errors}
                    help="Capital and loans are treated very differently for tax. If unsure, leave it unclassified and flag it."
                  />
                </div>
                <TextField name="description" label="Description" defaultValue={item?.description} errors={errors} maxLength={500} />
                <Checkbox name="needsReview" label="Needs accountant review" defaultChecked={item ? item.needsReview : true} errors={errors} />
                <TextArea name="notes" label="Notes" defaultValue={item?.notes} errors={errors} rows={3} />
              </fieldset>
              {canWrite ? <div className="adm-form__actions"><SaveButton>{item ? "Save" : "Record contribution"}</SaveButton></div> : null}
            </Form>
            {item && canWrite ? (
              <div style={{ marginTop: "1.25rem" }}>
                <ActionButton intent="delete" label="Delete record" tone="danger" confirm={`Delete the ${money(item.amountCents)} record from ${item.contributor} and its documents?`} />
              </div>
            ) : null}
          </Panel>
          {item ? <NotesPanel items={notes} canWrite={canWrite} error={errors?.note} /> : null}
        </div>
        {item ? (
          <div className="adm-grid">
            <AttachmentsPanel items={files} canWrite={canWrite} error={errors?.attach} />
          </div>
        ) : null}
      </div>
    </AdminPage>
  );
}
