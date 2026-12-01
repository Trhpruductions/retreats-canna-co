// /admin/inbox: everything sent through the website's forms. Private.

import { Form, Link, useSearchParams } from "react-router";
import { Download } from "lucide-react";

import type { Route } from "./+types/inbox";
import { AdminPage, Badge, EmptyState, Flash, formatDateTime } from "~/components/admin/ui";
import { can, INQUIRY_STATUS_LABELS, INQUIRY_STATUSES } from "~/lib/admin/labels";
import { listInquiries } from "~/lib/admin/inbox.server";
import { actorFrom } from "~/lib/auth.server";
import { INQUIRY_FORMS, INQUIRY_KINDS } from "~/lib/inquiries";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const url = new URL(request.url);
  const filter = {
    kind: url.searchParams.get("kind") ?? "",
    status: url.searchParams.get("status") ?? "",
    q: url.searchParams.get("q")?.trim() ?? "",
    page: Number(url.searchParams.get("page") ?? "1") || 1,
    mine: url.searchParams.get("mine") === "1",
    userId: user.id,
  };
  return { inbox: await listInquiries(user, filter), filter, canExport: can(user, "export") };
}

const tone = (status: string) =>
  status === "new"
    ? "green"
    : status === "contact_required" || status === "in_progress"
      ? "gold"
      : status === "awaiting_response"
        ? "blue"
        : status === "spam"
          ? "red"
          : "neutral";

export default function InboxPage({ loaderData }: Route.ComponentProps) {
  const { inbox, filter, canExport } = loaderData;
  const [params] = useSearchParams();
  const link = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const query = next.toString();
    return query ? `?${query}` : "/admin/inbox";
  };

  return (
    <AdminPage
      title="Inquiries"
      description="Messages from manufacturers, suppliers, investors and visitors. These contain people's contact details: keep them inside the company."
      actions={
        canExport ? (
          <a href="/admin/export?type=inquiries" className="adm-btn">
            <Download aria-hidden="true" /> Download spreadsheet
          </a>
        ) : null
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Inquiry deleted.</Flash> : null}

      <nav className="adm-tabs" aria-label="Filter by type">
        <Link to={link({ kind: "" })} className="adm-tab" aria-current={!filter.kind ? "true" : undefined}>
          All types
        </Link>
        {INQUIRY_KINDS.map((kind) => (
          <Link key={kind} to={link({ kind })} className="adm-tab" aria-current={filter.kind === kind ? "true" : undefined}>
            {INQUIRY_FORMS[kind].label} ({inbox.byKind[kind]})
          </Link>
        ))}
      </nav>
      <nav className="adm-tabs" aria-label="Filter by status">
        <Link to={link({ status: "" })} className="adm-tab" aria-current={!filter.status ? "true" : undefined}>
          Not spam
        </Link>
        {INQUIRY_STATUSES.map((status) => (
          <Link key={status} to={link({ status })} className="adm-tab" aria-current={filter.status === status ? "true" : undefined}>
            {INQUIRY_STATUS_LABELS[status]} ({inbox.byStatus[status]})
          </Link>
        ))}
      </nav>

      <Form method="get" className="adm-filters" role="search">
        {filter.kind ? <input type="hidden" name="kind" value={filter.kind} /> : null}
        {filter.status ? <input type="hidden" name="status" value={filter.status} /> : null}
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="iq">Search</label>
          <input id="iq" name="q" type="search" className="adm-input" defaultValue={filter.q} placeholder="Name, email, company or text" />
        </div>
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="imine">Show</label>
          <select id="imine" name="mine" className="adm-input" defaultValue={filter.mine ? "1" : ""}>
            <option value="">Everyone's</option>
            <option value="1">Assigned to me</option>
          </select>
        </div>
        <button type="submit" className="adm-btn">Search</button>
      </Form>

      {inbox.inquiries.length ? (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">From</th>
                  <th scope="col">Type</th>
                  <th scope="col">Status</th>
                  <th scope="col">Received</th>
                </tr>
              </thead>
              <tbody>
                {inbox.inquiries.map((item) => (
                  <tr key={item.id} data-unread={item.status === "new" ? "true" : "false"}>
                    <td>
                      <Link to={`/admin/inbox/${item.id}`}>{item.company || item.name}</Link>
                      <span className="adm-sub">
                        {item.company ? `${item.name} · ` : ""}
                        {item.email}
                      </span>
                    </td>
                    <td>{INQUIRY_FORMS[item.kind].label}</td>
                    <td>
                      <Badge tone={tone(item.status)}>{INQUIRY_STATUS_LABELS[item.status]}</Badge>
                    </td>
                    <td>{formatDateTime(item.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {inbox.pageCount > 1 ? (
            <nav className="adm-tabs" aria-label="Pages" style={{ marginTop: "1rem" }}>
              {Array.from({ length: inbox.pageCount }, (_, i) => i + 1).map((n) => {
                const next = new URLSearchParams(params);
                next.set("page", String(n));
                return (
                  <Link key={n} to={`?${next}`} className="adm-tab" aria-current={n === inbox.page ? "true" : undefined}>
                    {n}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </>
      ) : (
        <div className="adm-panel">
          <EmptyState title={inbox.total ? "Nothing matches." : "No inquiries yet."}>
            {inbox.total ? <Link to="/admin/inbox">Show everything</Link> : <p>Forms sent from the website will appear here.</p>}
          </EmptyState>
        </div>
      )}
    </AdminPage>
  );
}
