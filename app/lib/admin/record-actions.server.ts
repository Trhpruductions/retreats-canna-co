// The form intents every company record page shares (attach a file, remove
// one, add a note). A page's action calls handleRecordIntent first; if it
// returns a result, that is the answer, otherwise the page handles the intent.

import type { AdminUser } from "~/lib/auth.server";
import { idOrNull } from "~/lib/admin/forms";
import { MAX_PRIVATE_FILE_BYTES, addNote, attachFile, removeAttachment, type EntityType } from "~/lib/admin/records.server";

export type RecordIntentResult = { handled: true; ok: true } | { handled: true; ok: false; field: "attach" | "note"; error: string } | { handled: false };

/** Reads the form only after checking the declared size, so huge uploads are refused unread. */
export async function readRecordForm(request: Request): Promise<FormData | { tooLarge: true }> {
  const type = request.headers.get("Content-Type") ?? "";
  if (type.startsWith("multipart/form-data")) {
    const length = Number(request.headers.get("Content-Length") ?? "NaN");
    if (!Number.isFinite(length) || length > MAX_PRIVATE_FILE_BYTES + 64 * 1024) return { tooLarge: true };
  }
  return request.formData();
}

export async function handleRecordIntent(request: Request, actor: AdminUser, type: EntityType, id: number, form: FormData): Promise<RecordIntentResult> {
  const intent = form.get("intent");
  if (intent === "attach") {
    const result = await attachFile(request, actor, type, id, form.get("file"));
    return result.ok ? { handled: true, ok: true } : { handled: true, ok: false, field: "attach", error: result.error };
  }
  if (intent === "remove-attachment") {
    const attachmentId = idOrNull(form.get("attachmentId"));
    if (attachmentId) await removeAttachment(request, actor, type, id, attachmentId);
    return { handled: true, ok: true };
  }
  if (intent === "note") {
    const result = await addNote(request, actor, type, id, String(form.get("body") ?? ""));
    return result.ok ? { handled: true, ok: true } : { handled: true, ok: false, field: "note", error: result.error };
  }
  return { handled: false };
}
