import { useEffect, useRef, useState } from "react";
import { validImages } from "../../lib/listingEditor";

export const MAX_LISTING_PHOTOS = 8;

/** Owns local previews for a single listing form, in the file picker's order. */
export function useListingPhotos(savedUrls = [], onRemoveSaved) {
  const [newPhotos, setNewPhotos] = useState([]);
  const [photoError, setPhotoError] = useState("");
  const selected = useRef([]);
  const uploaded = useRef(new WeakMap());

  useEffect(() => () => {
    for (const photo of selected.current) URL.revokeObjectURL(photo.src);
    selected.current = [];
  }, []);

  function selectPhotos(event) {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = "";
    if (!files.length) return;
    if (!validImages(files)) {
      setPhotoError("Choose JPEG, PNG, or WebP files up to 5 MB each.");
      return;
    }
    const remaining = MAX_LISTING_PHOTOS - savedUrls.length - selected.current.length;
    if (files.length > remaining) {
      if (remaining <= 0) {
        setPhotoError("Remove a photo before adding another.");
      } else {
        setPhotoError(remaining === 1 ? "Choose one more photo." : `Choose up to ${remaining} more photos.`);
      }
      return;
    }

    const photos = files.map(file => ({ key: crypto.randomUUID(), file, src: URL.createObjectURL(file) }));
    selected.current = [...selected.current, ...photos];
    setNewPhotos(selected.current);
    setPhotoError("");
  }

  function removePhoto(index) {
    if (index < savedUrls.length) {
      onRemoveSaved?.(index);
    } else {
      const photo = selected.current[index - savedUrls.length];
      if (!photo) return;
      URL.revokeObjectURL(photo.src);
      selected.current = selected.current.filter(item => item.key !== photo.key);
      setNewPhotos(selected.current);
    }
    setPhotoError("");
  }

  async function uploadPhotos(uploadFile) {
    const urls = [];
    for (const photo of newPhotos) {
      let url = uploaded.current.get(photo);
      if (!url) {
        url = await uploadFile(photo.file);
        uploaded.current.set(photo, url);
      }
      urls.push(url);
    }
    return urls;
  }

  return {
    newPhotos,
    photoError,
    photos: [...savedUrls.map((src, index) => ({ key: `${src}-${index}`, src })), ...newPhotos],
    selectPhotos,
    removePhoto,
    uploadPhotos,
  };
}
