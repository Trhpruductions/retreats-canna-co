// /admin/seo: search & sharing text for each public page. Articles and
// products have the same panel on their own edit pages.

import { data, Link, redirect, useSearchParams } from "react-router";

import type { Route } from "./+types/seo";
import { SeoPanel } from "~/components/admin/SeoPanel";
import { AdminPage, Badge, Flash } from "~/components/admin/ui";
import { getSeo, saveSeo, SEO_PAGES, seoImageChoices } from "~/lib/admin/content-workflow.server";
import { can } from "~/lib/admin/labels";
import { actorFrom, assertCan } from "~/lib/auth.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "content.read");
  const path = new URL(request.url).searchParams.get("page");
  const pages = await Promise.all(SEO_PAGES.map(async (p) => ({ ...p, seo: await getSeo("page", p.path) })));
  const current = pages.find((p) => p.path === path) ?? null;
  return { pages, current, images: current ? await seoImageChoices() : [], canWrite: can(user, "content.write") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  const form = await request.formData();
  const path = String(form.get("page") ?? "");
  if (!SEO_PAGES.some((p) => p.path === path)) return data({ errors: { form: "Unknown page." } as Record<string, string> }, { status: 400 });
  const text = (k: string) => String(form.get(k) ?? "");
  const r = await saveSeo(request, user, "page", path, { title: text("seoTitle"), description: text("seoDescription"), imageMediaId: text("seoImage"), imageAlt: text("seoImageAlt") });
  if (!r.ok) return data({ errors: r.errors }, { status: 400 });
  return redirect(`/admin/seo?page=${encodeURIComponent(path)}&saved=1`);
}

export default function Seo({ loaderData: d, actionData }: Route.ComponentProps) {
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="Search & sharing"
      description="What Google and social sites show for each page. Leave a box empty to use the page's own wording."
      actions={d.current ? <Link to="/admin/seo" className="adm-btn adm-btn--quiet">All pages</Link> : null}
    >
      {params.get("saved") === "1" ? <Flash kind="ok">Saved. Search engines pick up changes the next time they visit.</Flash> : null}
      {d.current ? (
        <SeoPanel
          seo={d.current.seo}
          images={d.images}
          canWrite={d.canWrite}
          errors={actionData?.errors}
          fallbackTitle={`${d.current.label} | Retreats Canna Co.`}
          fallbackDescription="(the page's built-in description)"
          hidden={{ page: d.current.path }}
        />
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Page</th>
                <th scope="col">Search title</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {d.pages.map((p) => (
                <tr key={p.path}>
                  <td><Link to={`/admin/seo?page=${encodeURIComponent(p.path)}`}>{p.label}</Link><span className="adm-sub">{p.path}</span></td>
                  <td style={{ overflowWrap: "anywhere" }}>{p.seo?.title || <span className="adm-sub">Built-in</span>}</td>
                  <td>{p.seo ? <Badge tone="green">Custom</Badge> : <span className="adm-sub">Built-in</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminPage>
  );
}
