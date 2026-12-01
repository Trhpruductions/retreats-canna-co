// Admin: uploaded images (logo copies, product images, backgrounds, graphics).
//
// Only real raster images are accepted: the file's own leading bytes must
// match an allowed format, whatever its name or declared type says. SVG is
// refused on purpose (an SVG can carry scripts). Files are stored in the
// database in pieces of up to 1 MB and served from /media/<id>, a random id
// that cannot be guessed or listed.

import { tooLong, type FormErrors, type SaveResult } from "~/lib/admin/forms";
import { assertCan, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, database, first, nowIso, run } from "~/lib/db.server";
import { randomToken, sha256Hex } from "~/lib/security.server";

import { MAX_UPLOAD_BYTES, MEDIA_KIND_LABELS, MEDIA_KINDS, type MediaKind } from "~/lib/admin/labels";

export { MAX_UPLOAD_BYTES, MEDIA_KIND_LABELS, MEDIA_KINDS };
export type { MediaKind };
const CHUNK_BYTES = 1024 * 1024;

export type MediaItem = {
  id: number;
  publicId: string;
  url: string;
  filename: string;
  contentType: string;
  size: number;
  width: number | null;
  height: number | null;
  kind: MediaKind;
  alt: string;
  createdAt: string;
  /** Where the image is in use, e.g. "Product: …". */
  usedBy: string[];
};

type MediaRow = {
  id: number;
  public_id: string;
  filename: string;
  content_type: string;
  size: number;
  width: number | null;
  height: number | null;
  kind: MediaKind;
  alt: string;
  created_at: string;
};

const toMedia = (row: MediaRow, usedBy: string[] = []): MediaItem => ({
  id: row.id,
  publicId: row.public_id,
  url: `/media/${row.public_id}`,
  filename: row.filename,
  contentType: row.content_type,
  size: row.size,
  width: row.width,
  height: row.height,
  kind: row.kind,
  alt: row.alt,
  createdAt: row.created_at,
  usedBy,
});

const MEDIA_COLUMNS = "id, public_id, filename, content_type, size, width, height, kind, alt, created_at";

export async function listMedia(actor: AdminUser, kind?: string): Promise<MediaItem[]> {
  assertCan(actor, "content.read");
  const filtered = kind && (MEDIA_KINDS as readonly string[]).includes(kind);
  const [rows, products, posts, reports] = await Promise.all([
    all<MediaRow>(
      `SELECT ${MEDIA_COLUMNS} FROM media ${filtered ? "WHERE kind = ?" : ""} ORDER BY created_at DESC, id DESC`,
      ...(filtered ? [kind] : []),
    ),
    all<{ media_id: number; name: string }>(
      "SELECT image_media_id AS media_id, name FROM products WHERE image_media_id IS NOT NULL",
    ),
    all<{ media_id: number; title: string }>(
      "SELECT cover_media_id AS media_id, title FROM news_posts WHERE cover_media_id IS NOT NULL",
    ),
    all<{ media_id: number; name: string }>(
      "SELECT coa_media_id AS media_id, name FROM products WHERE coa_media_id IS NOT NULL",
    ),
  ]);
  const usage = new Map<number, string[]>();
  for (const p of products) usage.set(p.media_id, [...(usage.get(p.media_id) ?? []), `Product: ${p.name}`]);
  for (const n of posts) usage.set(n.media_id, [...(usage.get(n.media_id) ?? []), `Article: ${n.title}`]);
  for (const r of reports) usage.set(r.media_id, [...(usage.get(r.media_id) ?? []), `Lab report: ${r.name}`]);
  return rows.map((row) => toMedia(row, usage.get(row.id) ?? []));
}

// ── Recognising image files by their contents ────────────────────────────────

type Sniffed = { contentType: string; extension: string; width: number | null; height: number | null };

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

/** Identifies PNG, JPEG, WebP, GIF and AVIF from their leading bytes and reads their pixel size. */
export function sniffImage(bytes: Uint8Array): Sniffed | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // PNG
  if (bytes.length > 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    return { contentType: "image/png", extension: "png", width: view.getUint32(16), height: view.getUint32(20) };
  }

  // GIF
  if (bytes.length > 10 && (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a")) {
    return { contentType: "image/gif", extension: "gif", width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }

  // JPEG: walk the segments to the frame header that holds the size.
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      const length = view.getUint16(offset + 2);
      const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) {
        return { contentType: "image/jpeg", extension: "jpg", width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
      }
      offset += 2 + length;
    }
    return { contentType: "image/jpeg", extension: "jpg", width: null, height: null };
  }

  // WebP
  if (bytes.length > 30 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    const format = ascii(bytes, 12, 4);
    let width: number | null = null;
    let height: number | null = null;
    if (format === "VP8X") {
      width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    } else if (format === "VP8 ") {
      width = view.getUint16(26, true) & 0x3fff;
      height = view.getUint16(28, true) & 0x3fff;
    } else if (format === "VP8L") {
      const bits = view.getUint32(21, true);
      width = (bits & 0x3fff) + 1;
      height = ((bits >> 14) & 0x3fff) + 1;
    }
    return { contentType: "image/webp", extension: "webp", width, height };
  }

  // AVIF
  if (bytes.length > 12 && ascii(bytes, 4, 4) === "ftyp" && ["avif", "avis"].includes(ascii(bytes, 8, 4))) {
    return { contentType: "image/avif", extension: "avif", width: null, height: null };
  }

  return null;
}

/** True when the bytes are a PDF document (used for lab reports). */
export function isPdf(bytes: Uint8Array): boolean {
  return bytes.length > 8 && ascii(bytes, 0, 5) === "%PDF-";
}

function safeFilename(name: string, extension: string): string {
  const base = name
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .toLowerCase();
  return `${base || "image"}.${extension}`;
}

// ── Upload, edit, delete ─────────────────────────────────────────────────────

export async function uploadMedia(
  request: Request,
  actor: AdminUser,
  file: unknown,
  inputArg: { kind: string; alt: string },
): Promise<SaveResult<{ id: number; item: MediaItem }>> {
  let input = inputArg;
  assertCan(actor, "content.write");
  const errors: FormErrors = {};
  if (!(file instanceof File) || file.size === 0) return { ok: false, errors: { file: "Choose an image file to upload." } };
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, errors: { file: `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.` } };
  }
  if (!(MEDIA_KINDS as readonly string[]).includes(input.kind)) errors.kind = "Choose what kind of image this is.";
  tooLong(errors, "alt", "Description", input.alt, 200);

  const bytes = new Uint8Array(await file.arrayBuffer());
  // PDFs are accepted for lab reports (certificates of analysis) and filed under "other".
  const pdf = isPdf(bytes);
  if (pdf) input = { ...input, kind: "other" };
  const sniffed: Sniffed | null = pdf
    ? { contentType: "application/pdf", extension: "pdf", width: null, height: null }
    : sniffImage(bytes);
  if (!sniffed) errors.file = "That file is not a PNG, JPEG, WebP, GIF or AVIF image, or a PDF.";
  else if ((sniffed.width ?? 1) > 8000 || (sniffed.height ?? 1) > 8000) errors.file = "That image is larger than 8000 pixels on a side.";
  if (Object.keys(errors).length || !sniffed) return { ok: false, errors };

  const db = await database();
  const publicId = `${randomToken(12)}.${sniffed.extension}`;
  const now = nowIso();
  const filename = safeFilename(file.name, sniffed.extension);
  const inserted = await db
    .prepare(
      `INSERT INTO media (public_id, filename, content_type, size, width, height, kind, alt, sha256, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(publicId, filename, sniffed.contentType, bytes.length, sniffed.width, sniffed.height, input.kind, input.alt, await sha256Hex(bytes), actor.id, now)
    .run();
  const id = Number(inserted.meta.last_row_id);

  try {
    for (let seq = 0, offset = 0; offset < bytes.length; seq += 1, offset += CHUNK_BYTES) {
      const piece = bytes.slice(offset, offset + CHUNK_BYTES);
      await db.prepare("INSERT INTO media_chunks (media_id, seq, data) VALUES (?, ?, ?)").bind(id, seq, piece).run();
    }
  } catch (error) {
    await db.prepare("DELETE FROM media WHERE id = ?").bind(id).run();
    console.error("upload could not be stored", error);
    return { ok: false, errors: { file: "The image could not be stored. Please try again." } };
  }

  await recordActivity(request, actor, "uploaded", "media", String(id), `Uploaded image “${filename}” (${MEDIA_KIND_LABELS[input.kind as MediaKind]}).`);
  const row = await first<MediaRow>(`SELECT ${MEDIA_COLUMNS} FROM media WHERE id = ?`, id);
  return { ok: true, id, item: toMedia(row as MediaRow) };
}

export async function updateMedia(
  request: Request,
  actor: AdminUser,
  id: number,
  input: { kind: string; alt: string },
): Promise<SaveResult> {
  assertCan(actor, "content.write");
  const errors: FormErrors = {};
  if (!(MEDIA_KINDS as readonly string[]).includes(input.kind)) errors.kind = "Choose what kind of image this is.";
  tooLong(errors, "alt", "Description", input.alt, 200);
  if (Object.keys(errors).length) return { ok: false, errors };
  const result = await run("UPDATE media SET kind = ?, alt = ? WHERE id = ?", input.kind, input.alt, id);
  if (!result.changes) return { ok: false, errors: { form: "This image no longer exists." } };
  await recordActivity(request, actor, "updated", "media", String(id), `Updated the details of image #${id}.`);
  return { ok: true, id };
}

/** Deletes an image. Anything that used it simply shows no image. */
export async function deleteMedia(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "content.write");
  const row = await first<{ filename: string }>("SELECT filename FROM media WHERE id = ?", id);
  if (!row) return false;
  await run("DELETE FROM media WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "media", String(id), `Deleted image “${row.filename}”.`);
  return true;
}

// ── Serving ──────────────────────────────────────────────────────────────────

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) return Uint8Array.from(value as number[]);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return new Uint8Array();
}

export type StoredFile = { contentType: string; filename: string; bytes: Uint8Array; sha256: string };

/** The stored file behind /media/<publicId>, or null. Public: anyone with the address may read it. */
export async function readMediaFile(publicId: string): Promise<StoredFile | null> {
  if (!/^[A-Za-z0-9_-]{8,40}\.(png|jpg|webp|gif|avif|pdf)$/.test(publicId)) return null;
  const row = await first<{ id: number; content_type: string; filename: string; size: number; sha256: string }>(
    "SELECT id, content_type, filename, size, sha256 FROM media WHERE public_id = ?",
    publicId,
  );
  if (!row) return null;
  const chunks = await all<{ data: unknown }>("SELECT data FROM media_chunks WHERE media_id = ? ORDER BY seq", row.id);
  const bytes = new Uint8Array(row.size);
  let offset = 0;
  for (const chunk of chunks) {
    const piece = toBytes(chunk.data);
    if (offset + piece.length > bytes.length) return null;
    bytes.set(piece, offset);
    offset += piece.length;
  }
  if (offset !== row.size) return null;
  return { contentType: row.content_type, filename: row.filename, bytes, sha256: row.sha256 };
}
