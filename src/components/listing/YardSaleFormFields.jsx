import { FormGrid, FormSection } from "../layout/FormLayout";
import { Field } from "../ui/Field";
import { TextArea } from "../ui/TextArea";
import { TextInput } from "../ui/TextInput";
import { DateTimeField } from "../ui/DateField";
import { ListingPhotoField } from "./ListingPhotoField";

/**
 * Field groups shared by Post Yard Sale and Edit Yard Sale. Presentation only.
 * `values`: { title, description, address, startTime, endTime } (datetime-local strings)
 * `onChange(name, value)` uses those same keys; photo props come from useListingPhotos.
 */
export function YardSaleFormFields({ values, onChange, photoField, requirePhoto }) {
  const text = (name) => (event) => onChange(name, event.target.value);
  const title = values.title || "";
  const description = values.description || "";
  return (
    <>
      <ListingPhotoField {...photoField} required={requirePhoto} />

      <FormSection title="Details">
        <Field label="Title" required count={title.length} max={80}>
          <TextInput id="yard-sale-title" name="title" value={title} maxLength={80} onChange={text("title")} placeholder="Neighborhood garage sale" />
        </Field>
        <Field label="Description" required count={description.length} max={1000}>
          <TextArea
            id="yard-sale-description"
            name="description"
            value={description}
            maxLength={1000}
            onChange={text("description")}
            placeholder="What will be for sale?"
          />
        </Field>
      </FormSection>

      <FormSection title="Where and when" description="Times use your device’s time zone.">
        <Field label="Yard sale address" required hint="This address will appear on the listing.">
          <TextInput
            id="yard-sale-address"
            name="address"
            value={values.address || ""}
            maxLength={500}
            onChange={text("address")}
            autoComplete="street-address"
            placeholder="123 Main St, Santa Cruz, CA 95060"
          />
        </Field>
        <FormGrid>
          <Field label="Start" required>
            <DateTimeField id="yard-sale-start" name="startTime" timeLabel="Start time" value={values.startTime || ""} onChange={text("startTime")} />
          </Field>
          <Field label="End" required>
            <DateTimeField id="yard-sale-end" name="endTime" timeLabel="End time" value={values.endTime || ""} onChange={text("endTime")} />
          </Field>
        </FormGrid>
      </FormSection>
    </>
  );
}
