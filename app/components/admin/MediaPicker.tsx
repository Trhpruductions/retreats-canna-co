// Lets an editor choose one image from the media library for a product or
// article, or none. Plain radio buttons, so it works without scripts.

import { useId } from "react";
import { Link } from "react-router";

export type PickerImage = { id: number; url: string; filename: string; alt: string };

export function MediaPicker({
  name,
  label,
  images,
  selected,
  error,
}: {
  name: string;
  label: string;
  images: PickerImage[];
  selected: number | null;
  error?: string;
}) {
  const id = useId();
  // Images only: a PDF has no picture to show (its address ends in .pdf).
  const pictures = images.filter((image) => !/\.pdf$/i.test(image.url));
  return (
    <fieldset className="adm-field" aria-describedby={error ? `${id}-error` : `${id}-help`} style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="adm-field__label">{label}</legend>
      <div className="adm-picker">
        <label>
          <input type="radio" name={name} value="" defaultChecked={selected === null} />
          <span>No image</span>
          No image
        </label>
        {pictures.map((image) => (
          <label key={image.id}>
            <input type="radio" name={name} value={image.id} defaultChecked={selected === image.id} />
            <span>
              <img src={image.url} alt="" loading="lazy" />
            </span>
            {image.filename}
          </label>
        ))}
      </div>
      <p className="adm-field__help" id={`${id}-help`}>
        Upload new images in <Link to="/admin/media">Media</Link> first, then choose them here.
      </p>
      {error ? (
        <p className="adm-field__error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

export type PickerDocument = { id: number; url: string; filename: string; size: number };

const sizeText = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** Lets an editor choose one PDF from the media library, or none. Plain radio buttons. */
export function DocumentPicker({
  name,
  label,
  documents,
  selected,
  error,
}: {
  name: string;
  label: string;
  documents: PickerDocument[];
  selected: number | null;
  error?: string;
}) {
  const id = useId();
  return (
    <fieldset className="adm-field" aria-describedby={error ? `${id}-error` : `${id}-help`} style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="adm-field__label">{label}</legend>
      <ul className="adm-docs">
        <li>
          <label className="adm-docs__option">
            <input type="radio" name={name} value="" defaultChecked={selected === null} />
            <span className="adm-docs__name">None</span>
          </label>
        </li>
        {documents.map((doc) => (
          <li key={doc.id}>
            <label className="adm-docs__option">
              <input type="radio" name={name} value={doc.id} defaultChecked={selected === doc.id} />
              <span className="adm-docs__name">{doc.filename}</span>
              <span className="adm-docs__size">{sizeText(doc.size)}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="adm-field__help" id={`${id}-help`}>
        Upload PDF files in <Link to="/admin/media">Media</Link> first, then choose one here.
      </p>
      {error ? (
        <p className="adm-field__error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
