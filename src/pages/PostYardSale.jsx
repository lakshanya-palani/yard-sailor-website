import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { supabase } from "../lib/supabase";
import { geocodeAddress } from "../utils/location";
import { ListingFormLoading, ListingFormPage, ListingFormStatus } from "../components/listing/ListingFormPage";
import { YardSaleFormFields } from "../components/listing/YardSaleFormFields";
import { useListingPhotos } from "../components/listing/useListingPhotos";
import { validateSale, useListingDraft, useUnsavedChanges } from "../lib/listingEditor";
import { uploadImage } from "../lib/uploads";


function PostYardSale() {
  const { user, loading } = useAuth();
  if (loading) return <ListingFormLoading title="Post a yard sale" type="yard-sale" />;
  if (!user) return <ListingFormStatus>Sign in to post a yard sale.</ListingFormStatus>;
  return <PostYardSaleForm key={user.id} ownerId={user.id} />;
}

function PostYardSaleForm({ ownerId }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: "", description: "", address: "", startTime: "", endTime: "" });
  const photoField = useListingPhotos();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const activeRef = useRef(false);
  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);
  const [message, setMessage] = useState("");
  const { ready: draftReady, clear: clearDraft } = useListingDraft("yard-sale", ownerId, form, (saved) => setForm((current) => ({ ...current, ...saved })));
  useUnsavedChanges(Object.values(form).some(Boolean) || photoField.newPhotos.length > 0);

  function updateValue(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current || !draftReady) return;
    const title = form.title.trim(), description = form.description.trim(), address = form.address.trim();
    const validation = validateSale(form) || (photoField.newPhotos.length === 0 ? "Add at least one photo." : "");
    if (validation) { setMessage(validation); return; }
    setMessage("");
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!activeRef.current) return;
      if (authError || authData.user?.id !== ownerId) {
        setMessage("Your session has expired. Please log in again.");
        navigate("/login?redirect=/post-yard-sale", { replace: true });
        return;
      }

      let coordinates;
      try {
        coordinates = await geocodeAddress(address);
      } catch (error) {
        if (!activeRef.current) return;
        console.error("Yard sale address geocoding failed:", error);
        setMessage("We couldn’t find that address. Check the street, city, and ZIP code, then try again.");
        return;
      }

      if (!activeRef.current) return;
      const { latitude, longitude } = coordinates;

      let imageUrls;
      try {
        imageUrls = await photoField.uploadPhotos(async (file) => {
          const { data: uploadAuth, error: uploadAuthError } = await supabase.auth.getUser();
          if (!activeRef.current || uploadAuthError || uploadAuth.user?.id !== ownerId) throw new Error("Your session has changed. Please log in again.");
          return uploadImage(file, "yard-sales", ownerId);
        });
      } catch (error) {
        if (activeRef.current) setMessage(error.message);
        return;
      }

      if (!activeRef.current) return;
      const { data: currentAuth, error: currentAuthError } = await supabase.auth.getUser();
      if (!activeRef.current) return;
      if (currentAuthError || currentAuth.user?.id !== authData.user.id) throw new Error("Your session has changed. Please log in again.");

      const { data, error } = await supabase
        .from("sales")
        .insert({
          host_id: authData.user.id,
          title,
          description,
          address: coordinates.placeName || address,
          location: `POINT(${longitude} ${latitude})`,
          lat: latitude,
          lng: longitude,
          start_time: new Date(form.startTime).toISOString(),
          end_time: new Date(form.endTime).toISOString(),
          status: "upcoming",
          images: imageUrls,
        })
        .select()
        .single();

      if (!activeRef.current) return;
      if (error) {
        console.error("Yard sale insert failed:", error);
        setMessage("Unable to post your yard sale. Try again.");
        return;
      }
      if (!data?.id) throw new Error("The listing could not be confirmed.");
      clearDraft();
      window.dispatchEvent(new CustomEvent("yardSailorYardSalesUpdated", { detail: data }));
      navigate(`/yard-sale/${data.id}`, { state: { confirmation: "Your yard sale was posted." } });
    } catch (error) {
      if (!activeRef.current) return;
      console.error("Unexpected yard sale posting error:", error);
      setMessage("Unable to post your yard sale. Try again.");
    } finally {
      submittingRef.current = false;
      if (activeRef.current) setSubmitting(false);
    }
  }

  return (
    <ListingFormPage
      title="Post a yard sale"
      type="yard-sale"
      onSubmit={handleSubmit}
      loading={!draftReady}
      message={message}
      submitting={submitting}
      submitLabel="Post yard sale"
      submittingLabel="Posting…"
      discardOnCancel={photoField.newPhotos.length > 0 && "photos"}
      onCancel={() => navigate("/")}
    >
      <YardSaleFormFields
        values={form}
        onChange={updateValue}
        photoField={photoField}
        requirePhoto
      />
    </ListingFormPage>
  );
}

export default PostYardSale;
