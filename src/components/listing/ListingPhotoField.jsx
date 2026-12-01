import { FormSection } from "../layout/FormLayout";
import { FormAlert } from "../ui/FormAlert";
import { ImageUploader } from "./ImageUploader";
import { MAX_LISTING_PHOTOS } from "./useListingPhotos";

export function ListingPhotoField({ photos, photoError, selectPhotos, removePhoto, required = false }) {
  return (
    <FormSection
      title="Photos"
      aside={<span aria-live="polite">{photos.length} of {MAX_LISTING_PHOTOS}</span>}
      description={required ? "Add at least one photo. The first is the cover." : "The first photo is the cover."}
    >
      <ImageUploader images={photos} max={MAX_LISTING_PHOTOS} onSelect={selectPhotos} onRemove={removePhoto} />
      {photoError && <FormAlert>{photoError}</FormAlert>}
    </FormSection>
  );
}
