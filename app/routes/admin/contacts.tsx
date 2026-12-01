// /admin/contacts: the private contact book.

import { Link, useSearchParams } from "react-router";
import { Plus } from "lucide-react";

import type { Route } from "./+types/contacts";
import { FilterBar, FilterSearch, FilterSelect, optionsFrom, Pager } from "~/components/admin/ListTools";
import { AdminPage, Badge, EmptyState, Flash } from "~/components/admin/ui";
import { CONTACT_TYPE_LABELS, formatDay, RELATIONSHIP_LABELS } from "~/lib/admin/company";
import { listContacts } from "~/lib/admin/directory.server";
import { can } from "~/lib/admin/labels";
import { pageOf } from "~/lib/admin/records.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const url = new URL(request.url);
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim().slice(0, 100);
  const filter = { q: get("q"), type: get("type"), relationship: get("relationship"), followUp: get("followUp"), page: pageOf(url.searchParams.get("page")) };
  const result = await listContacts(user, filter);
  return { ...result, filter, canWrite: can(user, "contacts.write") };
}

export default function ContactsPage({ loaderData }: Route.ComponentProps) {
  const { contacts, total, pages, filter, canWrite } = loaderData;
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Contacts"
      description="The people and companies the business works with. Private: never shown on the website."
      actions={canWrite ? <Link to="/admin/contacts/new" className="adm-btn adm-btn--primary"><Plus aria-hidden="true" /> New contact</Link> : null}
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Contact deleted.</Flash> : null}
      <FilterBar reset="/admin/contacts">
        <FilterSearch value={filter.q} label="Search name, company, email, phone" />
        <FilterSelect name="type" label="Type" value={filter.type} options={optionsFrom(CONTACT_TYPE_LABELS, "Every type")} />
        <FilterSelect name="relationship" label="Relationship" value={filter.relationship} options={optionsFrom(RELATIONSHIP_LABELS, "Not archived")} />
        <FilterSelect name="followUp" label="Follow-up" value={filter.followUp} options={[{ value: "", label: "Any" }, { value: "due", label: "Due within 7 days" }]} />
      </FilterBar>
      <p className="adm-sub">{total} {total === 1 ? "contact" : "contacts"}</p>
      {contacts.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Type</th>
                <th scope="col">Relationship</th>
                <th scope="col">Email / phone</th>
                <th scope="col">Follow up</th>
              </tr>
            </thead>
            <tbody>
              {contacts.map((c) => (
                <tr key={c.id}>
                  <td style={{ overflowWrap: "anywhere" }}>
                    <Link to={`/admin/contacts/${c.id}`}>{c.name}</Link>
                    {c.organization ? <span className="adm-sub">{c.organization}</span> : null}
                  </td>
                  <td>{CONTACT_TYPE_LABELS[c.contactType]}</td>
                  <td>{c.relationship === "follow_up" ? <Badge tone="gold">{RELATIONSHIP_LABELS[c.relationship]}</Badge> : c.relationship === "active" ? <Badge tone="green">Active</Badge> : <Badge>{RELATIONSHIP_LABELS[c.relationship]}</Badge>}</td>
                  <td style={{ overflowWrap: "anywhere" }}>
                    {c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : null}
                    {c.phone ? <span className="adm-sub">{c.phone}</span> : null}
                  </td>
                  <td>{c.followUpDate ? <span className={c.followUpDue ? "adm-overdue" : undefined}>{formatDay(c.followUpDate)}</span> : <span className="adm-sub">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title={filter.q || filter.type || filter.relationship || filter.followUp ? "No contacts match." : "No contacts yet. Add your attorney, accountant, suppliers and partners here, or make one from an inquiry."} />
        </div>
      )}
      <Pager page={filter.page} pages={pages} params={params} />
    </AdminPage>
  );
}
