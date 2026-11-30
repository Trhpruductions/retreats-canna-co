// Editable page text.
//
// A page lists the pieces of wording an administrator may change (headlines,
// paragraphs, button labels) together with their built-in wording. The page
// reads its text through getPageContent() (lib/content.server.ts), which
// returns the built-in wording unless someone has saved an edit in
// Admin → Website content. The admin editor is drawn from these same lists.
//
//   // app/content/about.ts
//   export const aboutContent = defineContent("about", "About page", {
//     heroTitle: text("Page title", "A company with *a reason to grow.*"),
//     storyBody: longText("Our story", "First paragraph.\n\nSecond paragraph."),
//   });
//
//   // in the route's loader
//   const c = await getPageContent(aboutContent);   →  c.heroTitle, c.storyBody
//
// Conventions for the wording itself:
//   • *asterisks* mark words to emphasise in headings (render with <RichLine>).
//   • A blank line starts a new paragraph (render with <Paragraphs>).

export type ContentField = {
  /** What the administrator sees next to the box. */
  label: string;
  /** The built-in wording. */
  default: string;
  multiline: boolean;
  /** Optional hint under the box. */
  help?: string;
  /** Optional heading the admin editor groups fields under, e.g. "Hero". */
  group?: string;
};

export type ContentDefinition<K extends string = string> = {
  /** Short id used in the database, e.g. "home". Never change it once live. */
  page: string;
  /** Name shown in the admin area, e.g. "Homepage". */
  title: string;
  fields: Record<K, ContentField>;
};

export type ContentValues<D extends ContentDefinition> = D extends ContentDefinition<infer K> ? Record<K, string> : never;

/** One line of text: a headline, label or button. */
export function text(label: string, defaultText: string, options: { help?: string; group?: string } = {}): ContentField {
  return { label, default: defaultText, multiline: false, ...options };
}

/** A paragraph or several. Blank lines separate paragraphs. */
export function longText(label: string, defaultText: string, options: { help?: string; group?: string } = {}): ContentField {
  return { label, default: defaultText, multiline: true, ...options };
}

export function defineContent<K extends string>(
  page: string,
  title: string,
  fields: Record<K, ContentField>,
): ContentDefinition<K> {
  return { page, title, fields };
}

/** The built-in wording of every field. */
export function defaultsOf<K extends string>(definition: ContentDefinition<K>): Record<K, string> {
  const values = {} as Record<K, string>;
  for (const key of Object.keys(definition.fields) as K[]) values[key] = definition.fields[key].default;
  return values;
}

/** Built-in wording with saved edits laid over it. Unknown keys are ignored. */
export function mergeContent<K extends string>(
  definition: ContentDefinition<K>,
  saved: Record<string, string>,
): Record<K, string> {
  const values = defaultsOf(definition);
  for (const key of Object.keys(definition.fields) as K[]) {
    const edit = saved[key];
    if (typeof edit === "string" && edit.trim() !== "") values[key] = edit;
  }
  return values;
}
