// /admin/settings: public contact details and social links, what the
// dashboard shows, backups, and (owners only) the compliance switches.

import { data, Form, useSearchParams } from "react-router";
import { Download } from "lucide-react";

import type { Route } from "./+types/settings";
import { AdminPage, Checkbox, Flash, FormMessages, Panel, SaveButton, TextField } from "~/components/admin/ui";
import { bool } from "~/lib/admin/forms";
import { can, DASHBOARD_PANELS, enabledPanels } from "~/lib/admin/labels";
import { getSettings, saveComplianceSettings, saveContactSettings, saveDashboardPanels, SOCIAL_FIELDS } from "~/lib/admin/settings.server";
import { actorFrom, assertCan } from "~/lib/auth.server";
import { redirect } from "react-router";

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "settings.manage");
  const settings = await getSettings(user);
  return {
    settings,
    social: SOCIAL_FIELDS,
    panels: enabledPanels(settings),
    canCompliance: can(user, "compliance.manage"),
    canExport: can(user, "export"),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const intent = form.get("intent");
  let result;
  if (intent === "contact") {
    const input: Record<string, string> = {};
    for (const [key, value] of form.entries()) if (typeof value === "string") input[key] = value;
    result = await saveContactSettings(request, user, input);
  } else if (intent === "compliance") {
    result = await saveComplianceSettings(request, user, {
      legalReviewed: bool(form, "legalReviewed"),
      legalConfirmed: bool(form, "legalConfirmed"),
      salesAuthorized: bool(form, "salesAuthorized"),
      salesConfirmed: bool(form, "salesConfirmed"),
    });
  } else if (intent === "dashboard") {
    result = await saveDashboardPanels(request, user, form.getAll("panels").map(String));
  } else {
    return data({ errors: { form: "Unknown request." } as Record<string, string> }, { status: 400 });
  }
  if (!result.ok) return data({ errors: result.errors }, { status: 400 });
  return redirect("/admin/settings?saved=1");
}

export default function SettingsPage({ loaderData, actionData }: Route.ComponentProps) {
  const { settings, social, panels, canCompliance, canExport } = loaderData;
  const [params] = useSearchParams();
  const errors = actionData?.errors;

  return (
    <AdminPage title="Settings">
      <FormMessages errors={errors} saved={params.get("saved") === "1"} />

      <Panel title="Contact details and social links">
        <Form method="post" className="adm-form">
          <input type="hidden" name="intent" value="contact" />
          <TextField
            name="contact_email"
            label="Public contact email"
            type="email"
            defaultValue={settings.contact_email}
            errors={errors}
            help="Shown in the footer and on the Contact page. Leave empty to show none."
          />
          <div className="adm-grid adm-grid--2">
            {social.map((field) => (
              <TextField key={field.key} name={field.key} label={field.label} defaultValue={settings[field.key]} errors={errors} placeholder="https://" />
            ))}
          </div>
          <TextField name="discord_url" label="Community Discord invite" defaultValue={settings.discord_url} errors={errors} placeholder="https://discord.gg/…" />
          <div className="adm-form__actions">
            <SaveButton>Save contact details</SaveButton>
          </div>
        </Form>
      </Panel>

      <Panel title="Dashboard">
        <Form method="post" className="adm-form">
          <input type="hidden" name="intent" value="dashboard" />
          <p className="adm-sub">Choose the panels the dashboard shows. Each person only sees panels their role allows.</p>
          {DASHBOARD_PANELS.map((panel) => (
            <Checkbox key={panel.key} name="panels" value={panel.key} label={panel.label} defaultChecked={panels.includes(panel.key)} />
          ))}
          <div className="adm-form__actions">
            <SaveButton>Save dashboard</SaveButton>
          </div>
        </Form>
      </Panel>

      {canCompliance ? (
        <Panel title="Compliance (owners only)">
          <Flash kind="warn">
            These switches change what the public is told. Turn one on only when it is true, and keep the paperwork that proves it.
            Every change is recorded in the activity log with your name.
          </Flash>
          <Form method="post" className="adm-form">
            <input type="hidden" name="intent" value="compliance" />
            <Checkbox
              name="legalReviewed"
              label="The legal pages have been reviewed"
              defaultChecked={settings.legal_reviewed === "true"}
              help="Removes the “working draft” notice from the Privacy Policy, Terms, Disclaimer, Age Verification and Regulatory Disclosures pages."
            />
            <Checkbox
              name="legalConfirmed"
              label="I confirm a qualified attorney has reviewed the current legal pages."
              errors={errors}
            />
            <hr className="rule-gold" />
            <Checkbox
              name="salesAuthorized"
              label="The business is authorized to offer products"
              defaultChecked={settings.sales_authorized === "true"}
              help="Allows products to be marked “Available”. It does not add any checkout: selling online would need separate work and review. Turning this off sets every product back to Not available."
            />
            <Checkbox
              name="salesConfirmed"
              label="I confirm the business holds every license and approval required to offer these products where they will be offered."
              errors={errors}
            />
            <div className="adm-form__actions">
              <SaveButton>Save compliance settings</SaveButton>
            </div>
          </Form>
        </Panel>
      ) : null}

      {canExport ? (
        <Panel title="Backups">
          <p className="adm-sub" style={{ marginBottom: "0.75rem" }}>
            Download the website's content (products, news, FAQs, page text, settings) as a file. Accounts, inquiries and image files are not included.
          </p>
          <div className="adm-row-actions">
            <a href="/admin/export?type=content" className="adm-btn">
              <Download aria-hidden="true" /> Content backup (JSON)
            </a>
            <a href="/admin/export?type=inquiries" className="adm-btn">
              <Download aria-hidden="true" /> Inquiries (spreadsheet)
            </a>
          </div>
        </Panel>
      ) : null}
    </AdminPage>
  );
}
