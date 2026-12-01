// /admin/products/import: add or update many products from a spreadsheet (CSV).
// Step 1 checks the file and shows what would happen, saving nothing.
// Step 2 imports it, only when the check found no problems.

import { data, Form, Link, redirect, useNavigation } from "react-router";
import { Download } from "lucide-react";

import type { Route } from "./+types/product-import";
import { AdminPage, Badge, Flash, Panel } from "~/components/admin/ui";
import { IMPORT_COLUMNS, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, IMPORT_TEMPLATE } from "~/components/admin/import-columns";
import { checkProductImport, runProductImport, type ImportCheck } from "~/lib/admin/import.server";
import { actorFrom, assertCan } from "~/lib/auth.server";
import { DEV_STATUS_LABELS, DEV_STATUSES, STRAIN_TYPE_LABELS, STRAIN_TYPES } from "~/lib/types";

export function loader({ context }: Route.LoaderArgs) {
  assertCan(actorFrom(context), "content.write");
  return null;
}

type Result = { check: ImportCheck | null; csv: string; fileName: string; error: string | null };

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const fail = (error: string, status = 400) => data<Result>({ check: null, csv: "", fileName: "", error }, { status });

  // Refuse oversized requests before reading them into memory.
  const length = Number(request.headers.get("Content-Length") ?? "NaN");
  if (!Number.isFinite(length)) return fail("The upload did not say how large it is. Try again from the import form.", 411);
  if (length > IMPORT_MAX_BYTES * 2 + 64 * 1024) return fail("That file is larger than 1 MB.", 413);

  const form = await request.formData();
  const intent = form.get("intent");

  if (intent === "import") {
    const csv = typeof form.get("csv") === "string" ? (form.get("csv") as string) : "";
    const { saved, check } = await runProductImport(request, user, csv);
    if (saved > 0) return redirect(`/admin/products?imported=${saved}`);
    return data<Result>({ check, csv, fileName: String(form.get("fileName") ?? ""), error: null }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose a CSV file to check.");
  if (file.size > IMPORT_MAX_BYTES) return fail("That file is larger than 1 MB.", 413);
  const csv = await file.text();
  const check = await checkProductImport(user, csv);
  return data<Result>({ check, csv, fileName: file.name.slice(0, 120), error: null });
}

const COLUMN_HELP: Record<(typeof IMPORT_COLUMNS)[number], string> = {
  name: "Required. Up to 120 characters. The web address is made from it.",
  category: "A category name or its web address. It must already exist; unknown categories are reported, not created.",
  summary: "Up to 300 characters.",
  description: "Up to 6000 characters. A blank line starts a new paragraph.",
  additional_info: "Up to 4000 characters.",
  format: "Up to 60 characters, for example Pre-roll.",
  net_quantity: "Up to 40 characters, for example 1 g.",
  strain_type: `One of ${STRAIN_TYPES.map((t) => STRAIN_TYPE_LABELS[t]).join(", ")}. Empty means not set.`,
  development_status: `One of ${DEV_STATUSES.map((s) => DEV_STATUS_LABELS[s]).join(", ")}. Empty means Planned.`,
  sort_order: "A whole number. Lower numbers come first. Empty means 0.",
  published: "yes or no. Empty means no (hidden).",
};

export default function ProductImport({ actionData }: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";
  const check = actionData?.check ?? null;
  const problemRows = check ? check.rows.filter((r) => r.problems.length).length : 0;

  return (
    <AdminPage
      title="Import products"
      description="Add or update many products at once from a spreadsheet saved as CSV. You see exactly what will happen before anything is saved."
      actions={<Link to="/admin/products" className="adm-btn">Back to products</Link>}
    >
      <Panel title="How it works">
        <ol className="adm-steps">
          <li>First, download the template, fill it in, and save it as CSV (UTF-8) from your spreadsheet program.</li>
          <li>Then choose the file and press Check. Nothing is saved yet.</li>
          <li>Fix anything listed and check again. When there are no problems, press Import.</li>
        </ol>
        <p className="adm-sub" style={{ margin: "0.9rem 0" }}>
          The first row must name the columns. Column order does not matter and capital letters do not matter. At most {IMPORT_MAX_ROWS} products and 1 MB per file.
          A product whose name makes the same web address as an existing product updates that product; columns you leave out of the file are left unchanged.
          Everything else is added as a new, hidden product unless the published column says yes.
          Availability is never imported: new products are Not available and existing products keep their availability.
          Images and lab reports are added in the product editor.
        </p>
        <dl className="adm-cols">
          {IMPORT_COLUMNS.map((column) => (
            <div key={column} style={{ display: "contents" }}>
              <dt>{column}</dt>
              <dd>{COLUMN_HELP[column]}</dd>
            </div>
          ))}
        </dl>
        <div className="adm-form__actions">
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${IMPORT_TEMPLATE}`)}`} className="adm-btn" download="retreats-canna-products-template.csv">
            <Download aria-hidden="true" /> Download template
          </a>
        </div>
      </Panel>

      <Panel title="Step 1: check a file">
        {actionData?.error ? <Flash kind="error">{actionData.error}</Flash> : null}
        <Form method="post" encType="multipart/form-data" className="adm-form">
          <input type="hidden" name="intent" value="check" />
          <div className="adm-field">
            <label className="adm-field__label" htmlFor="import-file">CSV file (required)</label>
            <input id="import-file" type="file" name="file" accept=".csv,text/csv" className="adm-input" required />
          </div>
          <div className="adm-form__actions">
            <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
              {busy ? "Checking…" : "Check file"}
            </button>
          </div>
        </Form>
      </Panel>

      {check ? (
        <Panel title={`Step 2: review${actionData?.fileName ? ` ${actionData.fileName}` : ""}`}>
          {check.fileProblems.length ? (
            <Flash kind="error">
              <strong>This file cannot be imported</strong>
              <ul className="adm-list">
                {check.fileProblems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Flash>
          ) : null}
          {check.notes.length ? (
            <Flash kind="info">
              <ul className="adm-list">
                {check.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </Flash>
          ) : null}
          {check.rows.length ? (
            <>
              <p className="adm-sub" style={{ margin: "0 0 0.75rem" }} role="status">
                {check.rows.length} row{check.rows.length === 1 ? "" : "s"}: {check.newCount} new, {check.updateCount} to update
                {problemRows ? `, ${problemRows} with problems` : ""}. Nothing has been saved.
              </p>
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th scope="col">Row</th>
                      <th scope="col">Name</th>
                      <th scope="col">What will happen</th>
                      <th scope="col">Problems</th>
                    </tr>
                  </thead>
                  <tbody>
                    {check.rows.map((row) => (
                      <tr key={row.line}>
                        <td>
                          <span className="adm-sub">Row </span>
                          {row.line}
                        </td>
                        <td>
                          {row.name || <span className="adm-sub">No name</span>}
                          {row.slug ? <span className="adm-sub">/products/{row.slug}</span> : null}
                        </td>
                        <td>
                          {row.problems.length ? (
                            <Badge tone="red">Will not import</Badge>
                          ) : row.action === "new" ? (
                            <Badge tone="green">New product</Badge>
                          ) : (
                            <Badge tone="gold">Update existing product</Badge>
                          )}
                        </td>
                        <td>
                          {row.problems.length ? (
                            <ul className="adm-problems">
                              {row.problems.map((p) => (
                                <li key={p}>{p}</li>
                              ))}
                            </ul>
                          ) : row.warnings.length ? (
                            <ul className="adm-problems">
                              {row.warnings.map((w) => (
                                <li key={w}>Check wording: {w}</li>
                              ))}
                            </ul>
                          ) : (
                            <span className="adm-sub">None</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {check.ok ? (
            <Form method="post" className="adm-form" style={{ marginTop: "1rem" }}>
              <input type="hidden" name="intent" value="import" />
              <input type="hidden" name="csv" value={actionData?.csv ?? ""} />
              <input type="hidden" name="fileName" value={actionData?.fileName ?? ""} />
              <div className="adm-form__actions">
                <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>
                  {busy ? "Importing…" : `Import ${check.rows.length} product${check.rows.length === 1 ? "" : "s"}`}
                </button>
              </div>
            </Form>
          ) : check.rows.length ? (
            <p className="adm-sub" style={{ marginTop: "1rem" }}>
              Fix the problems in your spreadsheet, then check the file again. Nothing is imported until every row is clean.
            </p>
          ) : null}
        </Panel>
      ) : null}
    </AdminPage>
  );
}
