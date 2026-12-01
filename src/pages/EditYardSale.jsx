import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { supabase } from "../lib/supabase";
import { geocodeAddress } from "../utils/location";
import { validateSale, useUnsavedChanges } from "../lib/listingEditor";
import { uploadImage } from "../lib/uploads";
import { ListingFormLoading, ListingFormPage, ListingFormStatus } from "../components/listing/ListingFormPage";
import { YardSaleFormFields } from "../components/listing/YardSaleFormFields";
import { useListingPhotos } from "../components/listing/useListingPhotos";
import { useAsync } from "../hooks/useAsync";

// YardSaleFormFields uses the create form's keys; this page stores the database columns.
const FIELD_COLUMNS = { startTime: "start_time", endTime: "end_time" };

function toLocalInput(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function EditYardSale() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  if (loading) return <ListingFormLoading title="Edit yard sale" type="yard-sale" />;
  if (!user) return <ListingFormStatus>Please log in to edit this listing.</ListingFormStatus>;
  return <EditYardSaleForm key={`${id}:${user.id}`} id={id} ownerId={user.id} />;
}

function EditYardSaleForm({ id, ownerId }) {
  const navigate = useNavigate();
  const routeIdRef = useRef(id);
  useEffect(() => { routeIdRef.current = id; return () => { routeIdRef.current = null; }; }, [id]);
  const [edits, setEdits] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const savingRef = useRef(false);
  const { data: original, error: loadError, loading, reload } = useAsync(async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (authData.user?.id !== ownerId || routeIdRef.current !== id) return null;
    const { data, error } = await supabase
      .from("sales")
      .select("*")
      .eq("id", id)
      .eq("host_id", ownerId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }, [id, ownerId]);
  const form = original && { ...original, ...edits };
  const photoField = useListingPhotos(form?.images || [], (index) => {
    setEdits((current) => ({
      ...current,
      images: (current.images || original.images).filter((_, i) => i !== index),
    }));
  });
  const hasChanges = Object.keys(edits).length > 0 || photoField.newPhotos.length > 0;
  useUnsavedChanges(hasChanges);

  function updateValue(name, value) {
    setEdits((current) => ({ ...current, [FIELD_COLUMNS[name] || name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (savingRef.current || !form || String(form.id) !== String(id)) return;
    if (!hasChanges) {
      navigate("/my-yard-sales");
      return;
    }
    const validation = validateSale(form);
    if (validation) { setMessage(validation); return; }
    setMessage("");
    savingRef.current = true;
    setSaving(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || authData.user?.id !== ownerId || routeIdRef.current !== id) throw new Error("Your session has changed. Please log in again.");
      const address = form.address.trim();
      const payload = { ...edits };
      if (edits.title !== undefined) payload.title = edits.title.trim();
      if (edits.description !== undefined) payload.description = edits.description.trim();
      if (edits.start_time !== undefined) payload.start_time = new Date(edits.start_time).toISOString();
      if (edits.end_time !== undefined) payload.end_time = new Date(edits.end_time).toISOString();
      if (edits.address !== undefined && address === (original.address || "").trim()) delete payload.address;
      if (payload.address !== undefined) {
        try {
          const { latitude, longitude } = await geocodeAddress(address);
          Object.assign(payload, { address, lat: latitude, lng: longitude, location: `POINT(${longitude} ${latitude})` });
        } catch (error) {
          if (routeIdRef.current !== id) return;
          console.error("Yard sale address geocoding failed:", error);
          setMessage("We couldn’t find that address. Check the street, city, and ZIP code, then try again.");
          return;
        }
      }
      if (routeIdRef.current !== id) return;
      const uploadedPhotos = await photoField.uploadPhotos(async (file) => {
        const { data: uploadAuth, error: uploadAuthError } = await supabase.auth.getUser();
        if (uploadAuthError || uploadAuth.user?.id !== ownerId || routeIdRef.current !== id) throw new Error("Your session or listing has changed. Please reopen the editor.");
        return uploadImage(file, "yard-sales", ownerId);
      });
      if (routeIdRef.current !== id) return;
      const { data: currentAuth, error: currentAuthError } = await supabase.auth.getUser();
      if (currentAuthError || currentAuth.user?.id !== ownerId || routeIdRef.current !== id) throw new Error("Your session or listing has changed. Please reopen the editor.");
      if (edits.images || uploadedPhotos.length) payload.images = [...(form.images || []), ...uploadedPhotos];
      if (!Object.keys(payload).length) {
        navigate("/my-yard-sales");
        return;
      }
      const { data, error } = await supabase
        .from("sales")
        .update(payload)
        .eq("id", id)
        .eq("host_id", ownerId)
        .select("id")
        .maybeSingle();
      if (routeIdRef.current !== id) return;
      if (error) {
        console.error("Unable to save yard sale:", error);
        setMessage("Unable to save your changes. Try again.");
        return;
      }
      if (!data) throw new Error("This yard sale is unavailable or you no longer have permission to edit it.");
      setEdits({});
      window.dispatchEvent(new Event("yardSailorYardSalesUpdated"));
      navigate("/my-yard-sales");
    } catch (error) {
      if (routeIdRef.current !== id) return;
      console.error("Unable to update yard sale:", error);
      setMessage(error.message || "Unable to update yard sale. Please try again.");
    } finally {
      savingRef.current = false;
      if (routeIdRef.current === id) setSaving(false);
    }
  }

  if (loading) return <ListingFormLoading title="Edit yard sale" type="yard-sale" />;
  if (loadError) {
    return <ListingFormStatus kind="error" onRetry={reload} backTo="/my-yard-sales" backLabel="My yard sales">Unable to load this yard sale</ListingFormStatus>;
  }
  if (!form || String(form.id) !== String(id)) {
    return <ListingFormStatus backTo="/my-yard-sales" backLabel="My yard sales">This yard sale is unavailable or you do not have permission to edit it.</ListingFormStatus>;
  }

  return (
    <ListingFormPage
      title="Edit yard sale"
      onSubmit={handleSubmit}
      message={message}
      submitting={saving}
      submitLabel="Save changes"
      submittingLabel="Saving…"
      discardOnCancel={hasChanges && "changes"}
      onCancel={() => navigate("/my-yard-sales")}
    >
      <YardSaleFormFields
        values={{
          title: form.title,
          description: form.description,
          address: form.address,
          startTime: edits.start_time ?? toLocalInput(original.start_time),
          endTime: edits.end_time ?? toLocalInput(original.end_time),
        }}
        onChange={updateValue}
        photoField={photoField}
      />
    </ListingFormPage>
  );
}

export default EditYardSale;
