// Reads a page's editable text: the built-in wording with any edits saved in
// Admin → Website content laid over it. See lib/content.ts for how pages
// declare their text.

import { mergeContent, type ContentDefinition } from "~/lib/content";
import { all } from "~/lib/db.server";

export async function getPageContent<K extends string>(definition: ContentDefinition<K>): Promise<Record<K, string>> {
  const rows = await all<{ key: string; value: string }>(
    "SELECT key, value FROM content_overrides WHERE page = ?",
    definition.page,
  );
  return mergeContent(definition, Object.fromEntries(rows.map((row) => [row.key, row.value])));
}
