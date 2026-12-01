import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { supabase } from "../lib/supabase";
import { validateProduct, useUnsavedChanges } from "../lib/listingEditor";
import { uploadImage } from "../lib/uploads";
import { ListingFormLoading, ListingFormPage, ListingFormStatus } from "../components/listing/ListingFormPage";
import { ProductFormFields } from "../components/listing/ProductFormFields";
import { useListingPhotos } from "../components/listing/useListingPhotos";
import { useAsync } from "../hooks/useAsync";

function EditProduct() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  if (loading) return <ListingFormLoading title="Edit item" type="item" />;
  if (!user) return <ListingFormStatus>Please log in to edit this listing.</ListingFormStatus>;
  return <EditProductForm key={`${id}:${user.id}`} id={id} ownerId={user.id} />;
}

function EditProductForm({ id, ownerId }) {
  const navigate = useNavigate();
  const routeIdRef = useRef(id);
  useEffect(() => { routeIdRef.current = id; return () => { routeIdRef.current = null; }; }, [id]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [edits, setEdits] = useState({});
  const savingRef = useRef(false);

  const { data: original, error: loadError, loading, reload } = useAsync(async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (authData.user?.id !== ownerId || routeIdRef.current !== id) return null;
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("id", id)
      .eq("user_id", ownerId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }, [id, ownerId]);

  const form = original && { ...original, ...edits };
  const photoField = useListingPhotos(form?.image_urls || [], (index) => {
    setEdits((current) => ({
      ...current,
      image_urls: (current.image_urls || original.image_urls).filter((_, i) => i !== index),
    }));
  });
  const hasChanges = Object.keys(edits).length > 0 || photoField.newPhotos.length > 0;
  useUnsavedChanges(hasChanges);

  function updateValue(name, value) {
    setEdits((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (savingRef.current || !form || String(form.id) !== String(id)) return;
    if (!hasChanges) {
      navigate("/my-postings");
      return;
    }
    const validation = validateProduct(form);
    if (validation) { setMessage(validation); return; }
    setMessage("");
    savingRef.current = true;
    setSaving(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || authData.user?.id !== ownerId || routeIdRef.current !== id) throw new Error("Your session has changed. Please log in again.");
      const uploadedPhotos = await photoField.uploadPhotos(async (file) => {
        const { data: uploadAuth, error: uploadAuthError } = await supabase.auth.getUser();
        if (uploadAuthError || uploadAuth.user?.id !== ownerId || routeIdRef.current !== id) throw new Error("Your session or listing has changed. Please reopen the editor.");
        return uploadImage(file, "products", ownerId);
      });
      if (routeIdRef.current !== id) return;
      const { data: currentAuth, error: currentAuthError } = await supabase.auth.getUser();
      if (currentAuthError || currentAuth.user?.id !== ownerId || routeIdRef.current !== id) throw new Error("Your session or listing has changed. Please reopen the editor.");
      const fields = {
        title: form.title.trim(), price: Number(form.price), brand: form.brand?.trim() || null,
        category: form.category, condition: form.condition, description: form.description.trim(), pickup: form.pickup,
        shipping: form.shipping, image_urls: [...(form.image_urls || []), ...uploadedPhotos],
      };
      const changedFields = Object.keys(edits);
      if (uploadedPhotos.length && !edits.image_urls) changedFields.push("image_urls");
      const payload = Object.fromEntries(changedFields.map((name) => [name, fields[name]]));
      const { data, error } = await supabase.from("products")
        .update(payload).eq("id", id).eq("user_id", ownerId).select("id").maybeSingle();
      if (routeIdRef.current !== id) return;
      if (error) {
        console.error("Unable to save item:", error);
        setMessage("Unable to save your changes. Try again.");
        return;
      }
      if (!data) throw new Error("This item is unavailable or you no longer have permission to edit it.");
      setEdits({});
      window.dispatchEvent(new Event("yardSailorProductsUpdated"));
      navigate("/my-postings");
    } catch (error) {
      if (routeIdRef.current !== id) return;
      console.error("Unable to update product:", error);
      setMessage(error.message || "Unable to update product. Please try again.");
    } finally {
      savingRef.current = false;
      if (routeIdRef.current === id) setSaving(false);
    }
  }

  if (loading) return <ListingFormLoading title="Edit item" type="item" />;
  if (loadError) {
    return <ListingFormStatus kind="error" onRetry={reload} backTo="/my-postings" backLabel="My postings">Unable to load this item</ListingFormStatus>;
  }
  if (!form || String(form.id) !== String(id)) {
    return <ListingFormStatus backTo="/my-postings" backLabel="My postings">This item is unavailable or you do not have permission to edit it.</ListingFormStatus>;
  }

  return (
    <ListingFormPage
      title="Edit item"
      onSubmit={handleSubmit}
      message={message}
      submitting={saving}
      submitLabel="Save changes"
      submittingLabel="Saving…"
      discardOnCancel={hasChanges && "changes"}
      onCancel={() => navigate("/my-postings")}
    >
      <ProductFormFields
        values={form}
        onChange={updateValue}
        photoField={photoField}
      />
    </ListingFormPage>
  );
}

export default EditProduct;
