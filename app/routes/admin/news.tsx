// /admin/news: every article, drafts first.

import { Form, Link, useSearchParams } from "react-router";
import { Plus } from "lucide-react";

import type { Route } from "./+types/news";
import { AdminPage, Badge, EmptyState, Flash, formatDateTime } from "~/components/admin/ui";
import { can } from "~/lib/admin/labels";
import { listNewsAdmin } from "~/lib/admin/publishing.server";
import { actorFrom } from "~/lib/auth.server";
import { NEWS_CATEGORY_LABELS } from "~/lib/types";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const url = new URL(request.url);
  const filter = { q: url.searchParams.get("q")?.trim() ?? "", status: url.searchParams.get("status") ?? "" };
  return { posts: await listNewsAdmin(user, filter), filter, canWrite: can(user, "content.write") };
}

export default function AdminNews({ loaderData }: Route.ComponentProps) {
  const { posts, filter, canWrite } = loaderData;
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="News & updates"
      description="Announcements, development updates and milestones. Drafts are never shown on the website."
      actions={
        canWrite ? (
          <Link to="/admin/news/new" className="adm-btn adm-btn--primary">
            <Plus aria-hidden="true" /> Write an article
          </Link>
        ) : null
      }
    >
      {params.get("deleted") === "1" ? <Flash kind="ok">Article deleted.</Flash> : null}
      <Form method="get" className="adm-filters" role="search">
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="nq">Search</label>
          <input id="nq" name="q" type="search" className="adm-input" defaultValue={filter.q} />
        </div>
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="ns">Status</label>
          <select id="ns" name="status" className="adm-input" defaultValue={filter.status}>
            <option value="">Drafts and published</option>
            <option value="draft">Drafts</option>
            <option value="published">Published</option>
          </select>
        </div>
        <button type="submit" className="adm-btn">Apply</button>
      </Form>
      {posts.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Article</th>
                <th scope="col">Category</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((post) => (
                <tr key={post.id}>
                  <td>
                    <Link to={`/admin/news/${post.id}`}>{post.title}</Link>
                    <span className="adm-sub">{post.excerpt}</span>
                  </td>
                  <td>{NEWS_CATEGORY_LABELS[post.category]}</td>
                  <td>
                    {post.status === "published" ? <Badge tone="green">Published</Badge> : <Badge>Draft</Badge>}
                    {post.publishedAt ? <span className="adm-sub">{formatDateTime(post.publishedAt)}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-panel">
          <EmptyState title="No articles match." />
        </div>
      )}
    </AdminPage>
  );
}
