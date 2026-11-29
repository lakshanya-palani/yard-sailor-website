import tzLookup from "@photostructure/tz-lookup";
import { useState } from "react";
import { supabase } from "../lib/supabase";
import { Button } from "./ui/Button";
import { FormAlert } from "./ui/FormAlert";

function SaveYardSaleSearch({
  origin,
  locationLabel,
  dateFilter,
  distanceFilter,
  sort,
  customDate,
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSave(event) {
    event.preventDefault();
    if (saving) return;

    setError("");
    setSuccess("");

    if (!origin || !locationLabel) {
      setError("Search for a location before saving.");
      return;
    }

    if (!name.trim() || name.trim().length > 80) {
      setError("Enter a name between 1 and 80 characters.");
      return;
    }

    if (dateFilter === "custom" && !customDate) {
      setError("Please choose a date before saving.");
      return;
    }

    setSaving(true);

    try {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        setError("Please sign in to save searches.");
        return;
      }

      const timeZone = tzLookup(
        Number(origin.latitude),
        Number(origin.longitude)
      );

      console.log("Saved search timezone:", timeZone);
      console.log("Saved search coordinates:", origin);

      const { error: saveError } = await supabase
        .from("saved_searches")
        .insert({
          user_id: user.id,
          name: name.trim(),
          location_label: locationLabel,
          latitude: origin.latitude,
          longitude: origin.longitude,
          date_filter: dateFilter,
          distance_filter: distanceFilter,
          sort_by: sort,
          custom_date: dateFilter === "custom" ? customDate : null,
          time_zone: timeZone,
        });

      if (saveError) throw saveError;

      setSuccess("Your search has been saved successfully.");
      setOpen(false);
      setName("");
    } catch (saveError) {
      console.error("Unable to save yard sale search:", saveError);
      setError("Unable to save your search. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="save-yard-sale-search">
      <Button
        type="button"
        variant="secondary"
        disabled={!origin}
        onClick={() => {
          setOpen(value => !value);
          setError("");
          setSuccess("");
        }}
      >
        {open ? "Cancel" : "Save Search"}
      </Button>

      {open && (
        <form onSubmit={handleSave} className="save-search-form">
          <label htmlFor="saved-search-name">
            Search Name
          </label>

          <input
            id="saved-search-name"
            type="text"
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="e.g. Weekend Yard Sales Near Home"
            maxLength={80}
            required
          />

          <p>
            Location: {locationLabel}
          </p>

          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save My Search"}
          </Button>
        </form>
      )}

      {error && <FormAlert tone="error">{error}</FormAlert>}
      {success && <FormAlert tone="success">{success}</FormAlert>}
    </div>
  );
}

export default SaveYardSaleSearch;
