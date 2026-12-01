import { ImagePlus, X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { IconButton } from "../ui/IconButton";
import "./ImageUploader.css";

const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

/**
 * Photo grid for listing forms. The caller manages selection and uploads.
 * `images`: [{ key, src }] in upload order — the first one is the cover.
 * `onSelect` receives the file input's change event; `onRemove` receives the index.
 */
export function ImageUploader({ images, max = 8, onSelect, onRemove, disabled = false, label = "Add photos" }) {
  const gridRef = useRef(null);
  const removalFocus = useRef(null);

  useLayoutEffect(() => {
    const index = removalFocus.current;
    if (index === null) return;
    removalFocus.current = null;
    const buttons = gridRef.current.querySelectorAll(".listing-uploader__remove");
    (buttons[index] || buttons[buttons.length - 1] || gridRef.current.querySelector("input"))?.focus();
  }, [images.length]);

  function removeImage(event, index) {
    if (document.activeElement === event.currentTarget) removalFocus.current = index;
    onRemove(index);
  }

  return (
    <div className="listing-uploader">
      <ul ref={gridRef} className="listing-uploader__grid" aria-label="Listing photos">
        {images.map((image, index) => (
          <li className="listing-uploader__item image-preview" key={image.key}>
            <img src={image.src} alt={`Photo ${index + 1}${index === 0 ? " (cover)" : ""}`} />
            {index === 0 && <span className="listing-uploader__cover" aria-hidden="true">Cover</span>}
            <IconButton
              className="listing-uploader__remove"
              variant="overlay"
              size="sm"
              label={index === 0 ? "Remove cover photo" : `Remove photo ${index + 1}`}
              onClick={(event) => removeImage(event, index)}
              disabled={disabled}
            >
              <X />
            </IconButton>
          </li>
        ))}
        {images.length < max && (
          <li className="listing-uploader__item">
            <label className={["listing-uploader__add", disabled && "is-disabled"].filter(Boolean).join(" ")}>
              <ImagePlus size={28} aria-hidden="true" />
              <span className="listing-uploader__add-label">{label}</span>
              <input
                className="listing-uploader__input"
                type="file"
                accept={IMAGE_ACCEPT}
                multiple
                onChange={onSelect}
                disabled={disabled}
              />
            </label>
          </li>
        )}
      </ul>
    </div>
  );
}
