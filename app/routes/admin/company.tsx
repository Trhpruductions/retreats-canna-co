// /admin/company: the company itself (legal details, owners only to change)
// and its registers: ownership, contracts, insurance, intellectual property,
// people, facilities, production plans and tax filings.

import { data, Form, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/company";
import { AdminPage, Badge, Flash, FormMessages, Panel, SaveButton, SelectField, TextArea, TextField } from "~/components/admin/ui";
import { formatDay } from "~/lib/admin/company";
import { can } from "~/lib/admin/labels";
import { FORMATION_STATUSES, percentLabel, REGISTERS } from "~/lib/admin/registers";
import { getCompanyProfile, listRegister, saveCompanyProfile } from "~/lib/admin/registers.server";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "content.read");
  const profile = await getCompanyProfile(user);
  const registers = [];
  let ownershipBp: number | null = null;
  for (const r of REGISTERS) {
    if (!can(user, r.read)) continue;
    const { rows } = await listRegister(user, r.kind);
    const open = r.statusField ? rows.filter((row) => !["expired", "terminated", "cancelled", "ended", "closed", "abandoned", "done", "paid", "not_required"].includes(String(row[r.statusField]))).length : rows.length;
    registers.push({ kind: r.kind, title: r.title, description: r.description, total: rows.length, open });
    if (r.kind === "ownership") ownershipBp = rows.reduce((n, row) => n + Number(row.percent_bp ?? 0), 0);
  }
  return { profile, registers, ownershipBp, canEditProfile: can(user, "compliance.manage") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const text = (k: string) => String(form.get(k) ?? "");
  const r = await saveCompanyProfile(request, user, Object.fromEntries(["legalName", "entityType", "stateOfFormation", "formationDate", "formationStatus", "registeredAgent", "principalAddress", "fiscalYearEnd", "notes"].map((k) => [k, text(k)])));
  if (!r.ok) return data({ errors: r.errors }, { status: 400 });
  return redirect("/admin/company?saved=1");
}

export default function Company({ loaderData: d, actionData }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const errors = actionData?.errors;
  const p = d.profile;
  return (
    <AdminPage title="Company" description="The company's legal details and its business records. Fill in only real facts; empty is better than a guess.">
      {params.get("saved") === "1" ? <Flash kind="ok">Saved.</Flash> : null}
      <FormMessages errors={errors} />
      <div className="adm-grid adm-grid--main">
        <Panel title="Legal details" aside={<Badge tone={p.formationStatus === "active" || p.formationStatus === "formed" ? "green" : "gold"}>{FORMATION_STATUSES[p.formationStatus] ?? p.formationStatus}</Badge>}>
          <Form method="post" className="adm-form" key={p.updatedAt ?? "new"}>
            <fieldset disabled={!d.canEditProfile} className="adm-fieldset">
              <TextField name="legalName" label="Registered legal name" defaultValue={p.legalName} errors={errors} maxLength={200} help="Exactly as on the formation documents." />
              <div className="adm-grid adm-grid--2">
                <TextField name="entityType" label="Entity type" defaultValue={p.entityType} errors={errors} maxLength={100} help="For example limited liability company." />
                <TextField name="stateOfFormation" label="State of formation" defaultValue={p.stateOfFormation} errors={errors} maxLength={100} />
                <TextField name="formationDate" label="Formation date" type="date" defaultValue={p.formationDate ?? ""} errors={errors} />
                <SelectField name="formationStatus" label="Status" defaultValue={p.formationStatus} options={Object.entries(FORMATION_STATUSES).map(([value, label]) => ({ value, label }))} errors={errors} />
                <TextField name="fiscalYearEnd" label="Fiscal year ends" defaultValue={p.fiscalYearEnd} errors={errors} maxLength={20} help="For example December 31." />
              </div>
              <TextField name="registeredAgent" label="Registered agent" defaultValue={p.registeredAgent} errors={errors} maxLength={300} />
              <TextArea name="principalAddress" label="Principal address" defaultValue={p.principalAddress} errors={errors} rows={2} maxLength={500} />
              <TextArea name="notes" label="Notes" defaultValue={p.notes} errors={errors} rows={3} />
            </fieldset>
            {d.canEditProfile ? <div className="adm-form__actions"><SaveButton>Save legal details</SaveButton></div> : <p className="adm-sub">Only an owner can change these.</p>}
          </Form>
        </Panel>
        <Panel title="Ownership">
          {d.ownershipBp === null ? (
            <p className="adm-sub">Finance access is needed to see ownership.</p>
          ) : (
            <>
              <p className={`adm-count${d.ownershipBp !== 10000 ? " adm-count--gold" : ""}`}>{percentLabel(d.ownershipBp)}</p>
              <p className="adm-sub">{d.ownershipBp === 10000 ? "of the company is recorded." : "of the company is recorded; the total should be 100%."}</p>
              <p><Link to="/admin/company/ownership" className="adm-btn adm-btn--sm">Ownership records</Link></p>
            </>
          )}
          {p.updatedAt ? <p className="adm-sub">Legal details last changed {formatDay(p.updatedAt.slice(0, 10))}.</p> : null}
        </Panel>
      </div>
      <div className="adm-cards">
        {d.registers.filter((r) => r.kind !== "ownership").map((r) => (
          <Link key={r.kind} to={`/admin/company/${r.kind}`} className="adm-card-link">
            <Panel title={r.title} aside={<Badge>{r.total}</Badge>}>
              <p className="adm-sub">{r.description}</p>
              <p className="adm-sub">{r.open} open or current</p>
            </Panel>
          </Link>
        ))}
      </div>
    </AdminPage>
  );
}
