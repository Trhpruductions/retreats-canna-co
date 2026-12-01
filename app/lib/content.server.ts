// Reads a page's editable text: the built-in wording with any edits saved in
// Admin → Website content laid over it. See lib/content.ts for how pages
// declare their text.

import { mergeContent, type ContentDefinition } from "~/lib/content";
import { all } from "~/lib/db.server";
import { previewAllowed } from "~/lib/admin/content-workflow.server";

/**
 * The page's live text. With a request from a signed-in editor asking for
 * ?preview=draft, the unpublished draft is shown instead (visitors never see it).
 */
export async function getPageContent<K extends string>(definition: ContentDefinition<K>, request?: Request): Promise<Record<K, string>> {
  const rows = await all<{ key: string; value: string }>(
    "SELECT key, value FROM content_overrides WHERE page = ?",
    definition.page,
  );
  const values: Record<string, string> = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  if (request && (await previewAllowed(request))) {
    const drafts = await all<{ key: string; value: string }>("SELECT key, value FROM content_drafts WHERE page = ?", definition.page);
    for (const d of drafts) values[d.key] = d.value;
  }
  return mergeContent(definition, values);
}
