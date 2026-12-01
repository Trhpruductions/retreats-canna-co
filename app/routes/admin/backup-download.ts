// POST /admin/backups/download: sends a file. A separate address (no page),
// because a page's form handler cannot answer with a download.
//   intent=download&id=…&password=…  → the stored backup (.json.gz), owners only
//   intent=module&module=…           → one module as readable JSON (no secrets)
// Problems redirect back to /admin/backups with a message.

import { redirect } from "react-router";

import type { Route } from "./+types/backup-download";
import { backupBytes, exportModule, getBackup } from "~/lib/admin/backup.server";
import { idOrNull } from "~/lib/admin/forms";
import { confirmOwnPassword } from "~/lib/admin/people.server";
import { actorFrom, assertCan, recordActivity } from "~/lib/auth.server";

const back = (error: string) => redirect(`/admin/backups?error=${encodeURIComponent(error)}`);

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  assertCan(user, "export");
  const form = await request.formData();
  const intent = form.get("intent");
  const day = new Date().toISOString().slice(0, 10);

  if (intent === "module") {
    const module = String(form.get("module") ?? "");
    const json = await exportModule(request, user, module);
    if (!json) return back("Choose what to export.");
    return new Response(json, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="retreats-${module}-${day}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (intent === "download") {
    if (user.role !== "owner") return back("Only an owner can download backups.");
    const confirmed = await confirmOwnPassword(user, String(form.get("password") ?? ""));
    if (!confirmed.ok) return back(confirmed.message);
    const id = idOrNull(form.get("id"));
    const b = id ? await getBackup(id) : null;
    const bytes = b && id ? await backupBytes(id) : null;
    if (!b || !bytes) return back("That backup no longer exists.");
    await recordActivity(request, user, "downloaded", "backup", String(b.id), `Downloaded backup #${b.id}. The file contains private records and password hashes; keep it safe.`);
    const stamp = b.createdAt.replace(/[:]/g, "").slice(0, 15);
    return new Response(bytes as BodyInit, {
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="retreats-backup-${stamp}-${b.kind}${b.includesFiles ? "-complete" : ""}.json.gz"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return back("Unknown request.");
}

export function loader() {
  return redirect("/admin/backups");
}
