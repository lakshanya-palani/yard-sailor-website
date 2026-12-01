import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { supabase } from "../lib/supabase";
import { ListingFormLoading, ListingFormPage, ListingFormStatus } from "../components/listing/ListingFormPage";
import { ProductFormFields } from "../components/listing/ProductFormFields";
import { useListingPhotos } from "../components/listing/useListingPhotos";
import { validateProduct, useListingDraft, useUnsavedChanges } from "../lib/listingEditor";
import { uploadImage } from "../lib/uploads";

const EMPTY_ITEM = { title: "", price: "", brand: "", category: "", condition: "", description: "", pickup: true, shipping: false };

function PostSale() {
  const { user, loading } = useAuth();
  if (loading) return <ListingFormLoading title="Post an item" type="item" />;
  if (!user) return <ListingFormStatus>Please log in to post a listing.</ListingFormStatus>;
  return <PostSaleForm key={user.id} ownerId={user.id} />;
}

function PostSaleForm({ ownerId }) {
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY_ITEM);
  const photoField = useListingPhotos();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const activeRef = useRef(false);
  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);
  const [message, setMessage] = useState("");
  const { ready: draftReady, clear: clearDraft } = useListingDraft("product", ownerId, form, (saved) => {
    const restored = Object.entries(EMPTY_ITEM).map(([name, value]) => [name, saved?.[name] ?? value]);
    setForm(Object.fromEntries(restored));
  });
  useUnsavedChanges(Object.entries(EMPTY_ITEM).some(([name, value]) => form[name] !== value) || photoField.newPhotos.length > 0);
  const updateValue = (name, value) => setForm(current => ({ ...current, [name]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (submittingRef.current || !draftReady) return;
    const { title, price, brand, category, condition, description, pickup, shipping } = form;
    const validation = validateProduct(form) || (photoField.newPhotos.length === 0 ? "Add at least one photo." : "");
    if (validation) { setMessage(validation); return; }
    setMessage("");
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (!activeRef.current) return;
      if (userError || user?.id !== ownerId) {
        console.error("Unable to verify sale owner:", userError);
        setMessage("Your session has expired. Please log in again.");
        navigate("/login?redirect=/post-sale", { replace: true });
        return;
      }

      let imageUrls;
      try {
        imageUrls = await photoField.uploadPhotos(async (file) => {
          const { data: uploadAuth, error: uploadAuthError } = await supabase.auth.getUser();
          if (!activeRef.current || uploadAuthError || uploadAuth.user?.id !== ownerId) throw new Error("Your session has changed. Please log in again.");
          return uploadImage(file, "products", ownerId);
        });
      } catch (error) {
        if (activeRef.current) setMessage(error.message);
        return;
      }

      if (!activeRef.current) return;
      const { data: currentAuth, error: currentAuthError } = await supabase.auth.getUser();
      if (!activeRef.current) return;
      if (currentAuthError || currentAuth.user?.id !== user.id) throw new Error("Your session has changed. Please log in again.");

      const { data: insertedProduct, error: insertError } = await supabase
        .from("products")
        .insert({
          user_id: user.id,
          title: title.trim(),
          price: Number(price),
          brand: brand.trim() || null,
          category,
          condition,
          description: description.trim(),
          pickup,
          shipping,
          image_urls: imageUrls,
        })
        .select()
        .single();

      if (!activeRef.current) return;
      if (insertError) {
        console.error("Product insert failed:", insertError);
        setMessage("Unable to post your item. Try again.");
        return;
      }
      if (!insertedProduct?.id) throw new Error("The listing could not be confirmed.");
      clearDraft();
      window.dispatchEvent(
        new CustomEvent("yardSailorProductsUpdated", {
          detail: insertedProduct,
        })
      );
      navigate(`/products/${insertedProduct.id}`, { state: { confirmation: "Your listing was posted." } });
    } catch (error) {
      if (!activeRef.current) return;
      console.error("Unexpected error while posting sale:", error);
      setMessage("Unable to post your item. Try again.");
    } finally {
      submittingRef.current = false;
      if (activeRef.current) setSubmitting(false);
    }
  };

  return (
    <ListingFormPage
      title="Post an item"
      type="item"
      onSubmit={handleSubmit}
      loading={!draftReady}
      message={message}
      submitting={submitting}
      submitLabel="Post item"
      submittingLabel="Posting…"
      discardOnCancel={photoField.newPhotos.length > 0 && "photos"}
      onCancel={() => navigate("/")}
    >
      <ProductFormFields
        values={form}
        onChange={updateValue}
        photoField={photoField}
        requirePhoto
      />
    </ListingFormPage>
  );
}

export default PostSale;
