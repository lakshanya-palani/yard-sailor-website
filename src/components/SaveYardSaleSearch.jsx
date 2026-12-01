import tzLookup from "@photostructure/tz-lookup";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { authReturnStorage } from "../lib/authFlow";
import { rememberSearchForSignIn } from "../lib/savedSearchReturn";
import { supabase } from "../lib/supabase";
import { hasValidCoordinates } from "../utils/location";
import { Button } from "./ui/Button";
import { Field } from "./ui/Field";
import { FormAlert } from "./ui/FormAlert";
import { TextInput } from "./ui/TextInput";
import "./SaveYardSaleSearch.css";

export default function SaveYardSaleSearch(props) {
  const { user, loading } = useAuth();

  return (
    <SaveSearchForUser key={user?.id ?? "signed-out"} userId={user?.id} authLoading={loading} {...props} />
  );
}

function SaveSearchForUser({ userId, authLoading, origin, locationLabel, dateFilter, distanceFilter, sort, customDate, initiallyOpen = false }) {
  const navigate = useNavigate();
  const formId = useId();
  const triggerRef = useRef(null);
  const nameRef = useRef(null);
  const activeRef = useRef(false);
  const savingRef = useRef(false);
  const [open, setOpen] = useState(initiallyOpen);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const [saved, setSaved] = useState(false);
  const ready = hasValidCoordinates(origin?.latitude, origin?.longitude) && Boolean(locationLabel?.trim());

  useLayoutEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  useLayoutEffect(() => {
    if (open) nameRef.current?.focus();
  }, [open]);

  async function handleSave(event) {
    event.preventDefault();
    if (savingRef.current) return;

    setError("");
    setNameError("");
    setSaved(false);

    const searchName = name.trim();
    if (!searchName || searchName.length > 80) {
      setNameError("Enter a name between 1 and 80 characters.");
      nameRef.current?.focus();
      return;
    }
    if (!ready) {
      setError("Search for a location before saving.");
      return;
    }
    if (dateFilter === "custom" && !customDate) {
      setError("Choose a date before saving.");
      return;
    }

    savingRef.current = true;
    setSaving(true);

    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (!activeRef.current) return;
      if (authError || auth?.user?.id !== userId) {
        setError("Sign in again to save this search.");
        return;
      }

      const latitude = Number(origin.latitude);
      const longitude = Number(origin.longitude);
      const label = Array.from(locationLabel.trim()).slice(0, 200).join("").trimEnd();
      const { error: saveError } = await supabase.from("saved_searches").insert({
        user_id: userId,
        name: searchName,
        location_label: label,
        latitude,
        longitude,
        date_filter: dateFilter,
        distance_filter: distanceFilter,
        sort_by: sort,
        custom_date: dateFilter === "custom" ? customDate : null,
        time_zone: tzLookup(latitude, longitude),
      });
      if (saveError) throw saveError;
      if (!activeRef.current) return;

      setSaved(true);
      setOpen(false);
      setName("");
    } catch {
      if (activeRef.current) setError("Unable to save your search. Try again.");
    } finally {
      savingRef.current = false;
      if (activeRef.current) setSaving(false);
    }
  }

  useLayoutEffect(() => {
    if (saved) triggerRef.current?.focus();
  }, [saved]);

  if (!userId && ready && !authLoading) {
    return (
      <Button variant="secondary" onClick={() => {
        const redirect = rememberSearchForSignIn(authReturnStorage, {
          latitude: Number(origin.latitude),
          longitude: Number(origin.longitude),
          location_label: locationLabel.trim(),
          date_filter: dateFilter,
          distance_filter: distanceFilter,
          sort_by: sort,
          custom_date: dateFilter === "custom" ? customDate : null,
        });
        navigate(`/login?redirect=${encodeURIComponent(redirect)}`);
      }}>
        Sign in to save search
      </Button>
    );
  }

  return (
    <div className="save-yard-sale-search">
      <Button
        ref={triggerRef}
        variant="secondary"
        disabled={saving || authLoading || (!ready && !open)}
        aria-controls={formId}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setError("");
          setNameError("");
          setSaved(false);
        }}
      >
        {open ? "Cancel" : "Save search"}
      </Button>

      <div id={formId} hidden={!open}>
        {open && (
          <form className="save-yard-sale-search__form" onSubmit={handleSave}>
            <Field label="Search name" error={nameError} required>
              <TextInput
                ref={nameRef}
                value={name}
                maxLength={80}
                readOnly={saving}
                onChange={event => { setName(event.target.value); setNameError(""); }}
              />
            </Field>
            {error && <FormAlert>{error}</FormAlert>}
            <Button type="submit" loading={saving}>{saving ? "Saving…" : "Save"}</Button>
          </form>
        )}
      </div>

      {saved && <FormAlert tone="success">Search saved.</FormAlert>}
    </div>
  );
}
