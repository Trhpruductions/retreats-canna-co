// /media/<id>: serves an uploaded image. Images are stored in the database;
// the address is random, so files cannot be guessed or listed.

import type { Route } from "./+types/media";
import { readMediaFile } from "~/lib/admin/media.server";

export async function loader({ params, request }: Route.LoaderArgs) {
  const file = await readMediaFile(params.file ?? "");
  if (!file) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const etag = `"${file.sha256.slice(0, 32)}"`;
  const headers = {
    "Content-Type": file.contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    "Content-Disposition": `inline; filename="${file.filename}"`,
  };
  if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });
  return new Response(file.bytes as Uint8Array<ArrayBuffer>, { headers: { ...headers, "Content-Length": String(file.bytes.length) } });
}
