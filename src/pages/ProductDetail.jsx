import ReportSeller from "../components/ReportSeller";
import ReportListing from "../components/ReportListing";
import { fetchProfilesByIds } from "../lib/profiles";
import { useAsync } from "../hooks/useAsync";
import { cancelProductPosting } from "../lib/productActions";
import SaveButton from "../components/SaveButton";
import { startCheckout, checkoutDestination, PaymentError } from "../lib/payments";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams, useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useCart } from "../context/CartContext";
import { useSaved } from "../context/SavedContext";
import { commerceError, isPickupOnly, productLogin, rpc, startConversation } from "../lib/commerce";
import { PAYMENTS_ENABLED } from "../lib/features";
import { Button } from "../components/ui/Button";
import { Price } from "../components/ui/Price";
import { FormAlert } from "../components/ui/FormAlert";
import { StatusMessage } from "../components/ui/StatusMessage";
import { PageShell } from "../components/layout/PageShell";
import { DeliveryTags } from "../components/listing/DeliveryTags";
import { SellerChip } from "../components/listing/SellerChip";
import { ImageGallery } from "../components/listing/ImageGallery";
import { OwnerActions } from "../components/listing/OwnerActions";
import { DetailLayout, DetailLayoutSkeleton } from "../components/listing/DetailLayout";
import { MetaList } from "../components/listing/MetaList";
import { useToast } from "../hooks/useToast";
import { categoryLabel } from "../lib/listingOptions";
import { formatDateTime } from "../lib/format";
import "./ProductDetail.css";

// Sold and in-checkout items stay listed, so a signed-in buyer needs to know
// before choosing Buy now. A failed check leaves the actions on; the server
// still refuses unavailable items.
async function checkoutAvailability(productId) {
  try {
    const [rows, orders] = await Promise.all([
      rpc('review_product_checkout', { p_product_id: productId }),
      rpc('list_my_checkout_orders'),
    ]);
    const mine = state => (orders || []).find(order => order.is_buyer && state.includes(order.state)
      && order.items?.some(item => item.product_id === productId))?.id || null;
    return { available: rows?.[0]?.available !== false, boughtOrderId: mine(['paid']), pendingOrderId: mine(['creating', 'open']) };
  } catch (error) {
    console.error('Unable to check item availability:', error);
    return null;
  }
}

function ProductDetail() {
  const { id } = useParams();
  const { userId } = useCart();
  return <ProductDetailForListing key={`${id}:${userId || "signed-out"}`} id={id} currentUserId={userId} />;
}

function ProductDetailForListing({ id, currentUserId }) {
  const location = useLocation();
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [saveParams] = useSearchParams();
  const { add } = useCart();
  const { ids: savedIds, loading: loadingSaved } = useSaved();
  const [action, setAction] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [actionError, setActionError] = useState("");
  const navigate = useNavigate();
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);
  const { data: listing, loading, error: loadError, reload } = useAsync(async () => {
    const { data: product, error } = await supabase.from("products").select("*").eq("id", id).maybeSingle();
    if (error?.code === "22P02") return null;
    if (error) throw error;
    if (!product) return null;
    const [profiles, purchase] = await Promise.all([
      fetchProfilesByIds([product.user_id]),
      PAYMENTS_ENABLED && currentUserId && product.user_id !== currentUserId ? checkoutAvailability(id) : null,
    ]);
    return { product, seller: profiles[product.user_id] || null, purchase };
  }, [id]);
  const { product = null, seller = null, purchase = null } = listing || {};

  async function purchaseAction(kind) {
    if (action || (kind === "buy" && !PAYMENTS_ENABLED)) return;
    setAction(kind); setFeedback(""); setActionError("");
    try {
      const { data, error } = await supabase.auth.getUser();
      if (!active.current) return;
      if (error && error.name !== "AuthSessionMissingError") throw error;
      const user = data?.user;
      if (!user) { navigate(productLogin(id)); return; }
      if (currentUserId && user.id !== currentUserId) return;
      if (user.id === product.user_id) throw new Error("You cannot buy or message your own listing.");
      if (kind === 'buy') {
        const result = await startCheckout([id], 'buy_now');
        if (active.current) checkoutDestination(result, navigate);
      }
      else if (kind === 'message') {
        const conversation = await startConversation(id);
        if (active.current) navigate(`/messages?conversation=${conversation}`);
      } else {
        const inserted = await add(id);
        if (active.current) setFeedback(inserted ? 'Added to your cart.' : 'This item is already in your cart.');
      }
    } catch (e) { if (active.current) setActionError(e instanceof PaymentError ? e.message : commerceError(e)); }
    finally { if (active.current) setAction(null); }
  }

  // Confirmation happens in <OwnerActions> (shared ConfirmDialog) before this runs.
  async function cancelPosting() {
    if (!active.current || !currentUserId || product.user_id !== currentUserId) {
      return;
    }

    setDeleting(true);
    const { error } = await cancelProductPosting(product.id, currentUserId);
    if (!active.current) return;
    setDeleting(false);

    if (error) {
      console.error("Unable to cancel posting:", error);
      toast.show(error.message, { tone: "error" });
      return;
    }

    toast.show("Your posting was cancelled.", { tone: "success" });
    navigate("/");
  }

  if (loading) {
    return <PageShell className="product-detail-page"><DetailLayoutSkeleton label="Loading item…" /></PageShell>;
  }

  if (loadError) return <PageShell><StatusMessage kind="error" titleAs="h1" title="Unable to load item" onRetry={reload} /></PageShell>;

  if (!product) {
    return (
      <PageShell width="narrow">
        <StatusMessage
          kind="empty"
          titleAs="h1"
          title="Item not found"
          action={<Button variant="secondary" to="/shop">Browse the shop</Button>}
        >
          <p>This listing may have been removed.</p>
        </StatusMessage>
      </PageShell>
    );
  }

  const isOwner = Boolean(currentUserId && product.user_id === currentUserId);
  const pickupOnly = isPickupOnly(product);
  const canBuy = purchase?.available !== false && !pickupOnly;
  const finishingSave = currentUserId && saveParams.get("save") === "1" && !loadingSaved && !savedIds.has(product.id);
  const images = product.image_urls || [];

  return (
    <PageShell className="product-detail-page">
      <DetailLayout media={<ImageGallery images={images} alt={product.title} label="Product images" />}>
        {location.state?.confirmation === "Your listing was posted." && <FormAlert tone="success">Your listing was posted.</FormAlert>}

        <header className="product-detail-heading">
          <h1>{product.title}</h1>
          <Price value={product.price} className="product-detail-price" />
        </header>

        {finishingSave && <p className="product-detail-note">Select Save Item to finish.</p>}
        <SaveButton productId={product.id} title={product.title} detail />

        <MetaList
          items={[
            { label: "Brand", value: product.brand },
            { label: "Condition", value: product.condition || "Not specified" },
            { label: "Category", value: categoryLabel(product.category) },
            { label: "Listed", value: formatDateTime(product.created_at) },
          ]}
        />

        <section className="product-detail-description" aria-labelledby="product-description-heading">
          <h2 id="product-description-heading">Description</h2>
          <p>{product.description}</p>
        </section>

        <DeliveryTags pickup={product.pickup} shipping={product.shipping} />

        <SellerChip className="product-detail-seller" profile={seller} label="Listed by" size={42} />

        {isOwner ? (
          <OwnerActions
            editTo={`/products/${product.id}/edit`}
            onCancel={cancelPosting}
            busy={deleting}
            confirm={{
              title: "Cancel this posting?",
              body: "This removes the listing from Yard Sailor.",
              confirmLabel: "Cancel posting",
            }}
          />
        ) : (
          <div className="product-detail-actions">
            {purchase?.boughtOrderId ? (
              <FormAlert tone="success">You bought this item. <Link to={`/orders?order=${encodeURIComponent(purchase.boughtOrderId)}`}>View your order</Link></FormAlert>
            ) : purchase?.pendingOrderId ? (
              <FormAlert tone="info">Your checkout for this item is still open. <Link to={`/orders?order=${encodeURIComponent(purchase.pendingOrderId)}`}>Resume or cancel it</Link></FormAlert>
            ) : purchase?.available === false ? (
              <FormAlert tone="info">This item has been bought or is in another buyer's checkout.</FormAlert>
            ) : pickupOnly ? (
              <p className="product-detail-note">Pickup only. Message the seller to arrange it.</p>
            ) : PAYMENTS_ENABLED && <>
              <p className="product-detail-note">Checkout is in test mode. No real purchase or seller payout.</p>
              <Button block disabled={!!action} loading={action === 'buy'} onClick={() => purchaseAction('buy')}>{action === 'buy' ? 'Opening…' : 'Buy now'}</Button>
            </>}
            <div className="product-detail-actions__row">
              {canBuy && <Button variant={PAYMENTS_ENABLED ? "secondary" : "primary"} disabled={!!action} loading={action === 'cart'} onClick={() => purchaseAction('cart')}>{action === 'cart' ? 'Adding…' : 'Add to cart'}</Button>}
              <Button variant={pickupOnly ? "primary" : "secondary"} disabled={!!action} loading={action === 'message'} onClick={() => purchaseAction('message')}>{action === 'message' ? 'Opening…' : 'Message seller'}</Button>
            </div>
            {feedback && <FormAlert tone="success">{feedback} <Link to="/cart">View cart</Link></FormAlert>}
            {actionError && <FormAlert tone="error">{actionError}</FormAlert>}
            <div className="product-report-actions">
              <ReportListing listingId={product.id} ownerId={product.user_id} />
              <ReportSeller sellerId={product.user_id} />
            </div>
          </div>
        )}
      </DetailLayout>
    </PageShell>
  );
}

export default ProductDetail;
