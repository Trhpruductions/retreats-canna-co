// The "Search & sharing" panel: the title and description search engines and
// social sites show, and the image used when the page is shared. Empty boxes
// use the page's own text. Posts intent "seo" to the page it is on.

import { useState } from "react";
import { Form } from "react-router";

import { Panel, SelectField, TextField } from "~/components/admin/ui";

export type SeoValues = { title: string; description: string; imageMediaId: number | null; imageAlt: string } | null;

export function SeoPanel({
  seo,
  images,
  canWrite,
  errors,
  fallbackTitle,
  fallbackDescription,
  hidden = {},
}: {
  seo: SeoValues;
  images: { id: number; label: string }[];
  canWrite: boolean;
  errors?: Record<string, string>;
  fallbackTitle: string;
  fallbackDescription: string;
  hidden?: Record<string, string>;
}) {
  const [title, setTitle] = useState(seo?.title ?? "");
  const [description, setDescription] = useState(seo?.description ?? "");
  const shownTitle = title || fallbackTitle;
  const shownDescription = description || fallbackDescription;
  return (
    <Panel title="Search & sharing">
      <Form method="post" className="adm-form">
        <input type="hidden" name="intent" value="seo" />
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <fieldset disabled={!canWrite} className="adm-fieldset">
          <TextField
            name="seoTitle"
            label={`Search title (${title.length}/70)`}
            defaultValue={seo?.title}
            errors={errors}
            help="Leave blank to use the page's own title."
            maxLength={70}
            onChange={(e) => setTitle(e.currentTarget.value)}
          />
          <TextField
            name="seoDescription"
            label={`Search description (${description.length}/200)`}
            defaultValue={seo?.description}
            errors={errors}
            help="One or two sentences. Leave blank to use the page's own summary."
            maxLength={200}
            onChange={(e) => setDescription(e.currentTarget.value)}
          />
          <SelectField
            name="seoImage"
            label="Share image"
            defaultValue={seo?.imageMediaId ?? ""}
            options={images.map((i) => ({ value: i.id, label: i.label }))}
            emptyLabel="The page's own image (or the brand card)"
            errors={errors}
          />
          <TextField name="seoImageAlt" label="Share image description" defaultValue={seo?.imageAlt} errors={errors} maxLength={200} />
        </fieldset>
        <div className="adm-seo-preview" aria-label="How it may look in search results">
          <span className="adm-seo-preview__title">{shownTitle.slice(0, 70)}</span>
          <span className="adm-seo-preview__desc">{shownDescription.slice(0, 200)}</span>
        </div>
        {canWrite ? (
          <div className="adm-form__actions">
            <button type="submit" className="adm-btn">Save search & sharing</button>
          </div>
        ) : null}
      </Form>
    </Panel>
  );
}
