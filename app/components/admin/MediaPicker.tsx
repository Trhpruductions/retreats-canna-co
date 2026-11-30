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
  return (
    <fieldset className="adm-field" aria-describedby={error ? `${id}-error` : `${id}-help`} style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="adm-field__label">{label}</legend>
      <div className="adm-picker">
        <label>
          <input type="radio" name={name} value="" defaultChecked={selected === null} />
          <span>No image</span>
          No image
        </label>
        {images.map((image) => (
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
