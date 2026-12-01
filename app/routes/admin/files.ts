// /admin/files/<id>: download a private company file. Only for someone allowed
// to see a record the file belongs to (checked in readPrivateFileFor). PDFs
// and images open in the browser; nothing on the page can run.

import { data } from "react-router";

import type { Route } from "./+types/files";
import { idOrNull } from "~/lib/admin/forms";
import { readPrivateFileFor } from "~/lib/admin/records.server";
import { actorFrom } from "~/lib/auth.server";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  const id = idOrNull(params.id);
  const file = id ? await readPrivateFileFor(user, id) : null;
  if (!file) throw data(null, { status: 404 });
  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(file.bytes as BodyInit, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.bytes.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${file.filename}"`,
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
