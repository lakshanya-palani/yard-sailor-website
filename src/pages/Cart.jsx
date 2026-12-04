import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AccountLayout } from '../components/layout/AccountLayout';
import { Button } from '../components/ui/Button';
import { FormAlert } from '../components/ui/FormAlert';
import { Price } from '../components/ui/Price';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusMessage } from '../components/ui/StatusMessage';
import { useCart } from '../context/CartContext';
import { commerceError, isPickupOnly, rpc, startConversation } from '../lib/commerce';
import { supabase } from '../lib/supabase';
import { PAYMENTS_ENABLED } from '../lib/features';
import { checkoutDestination, PaymentError, startCheckout } from '../lib/payments';
import './Commerce.css';

const cartLayout = `cart-layout${PAYMENTS_ENABLED ? ' cart-layout--checkout' : ''}`;

// Pickup-only items stay in the cart but are left out of checkout. If the lookup
// fails, nothing is left out.
async function pickupOnlyIds(ids) {
  if (!PAYMENTS_ENABLED || !ids.length) return new Set();
  try {
    const { data, error } = await supabase.from('products').select('id, pickup, shipping').in('id', ids);
    if (error) throw error;
    return new Set(data.filter(isPickupOnly).map(row => row.id));
  } catch (error) {
    console.error('Unable to check delivery options:', error);
    return new Set();
  }
}

function CartLoading({ checkout, productId }) {
  return (
    <>
      <p className="sr-only" role="status">Loading your items…</p>
      <div className={cartLayout} aria-hidden="true">
        <div className="cart-items">
          {Array.from({ length: productId ? 1 : 2 }, (_, index) => (
            <div className="cart-item commerce-panel" key={index}>
              <Skeleton className="cart-cover" />
              <div className="cart-item__details commerce-skeleton-lines">
                <Skeleton width="min(100%, 210px)" height={22} />
                <Skeleton width="min(72px, 60%)" height={18} />
                <Skeleton width="min(100%, 150px)" height={14} />
                {PAYMENTS_ENABLED && !productId && <Skeleton width="min(100%, 138px)" height={20} />}
              </div>
              <div className="cart-item__actions">
                <Skeleton className="commerce-skeleton-action" width={132} />
                {!checkout && <Skeleton className="commerce-skeleton-action" width={72} />}
              </div>
            </div>
          ))}
        </div>
        {PAYMENTS_ENABLED && (
          <div className="commerce-panel cart-summary">
            <Skeleton width="min(100%, 148px)" height={24} />
            <div className="cart-subtotal"><Skeleton width={78} height={19} /><Skeleton width={64} height={19} /></div>
            <Skeleton width="86%" height={16} />
            <Skeleton className="commerce-skeleton-action" />
          </div>
        )}
      </div>
    </>
  );
}

export default function Cart({ checkout = false }) {
  const { userId } = useCart();
  const [params] = useSearchParams();
  const productId = checkout ? params.get('product') : null;

  return <CartForUser key={JSON.stringify([userId, checkout, productId])} checkout={checkout} productId={productId} />;
}

function CartForUser({ checkout, productId }) {
  const { remove } = useCart();
  const [items, setItems] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(null);
  const [selection, setSelection] = useState(null);
  const version = useRef(0);
  const active = useRef(false);
  const actionInFlight = useRef(false);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    const current = ++version.current;
    setLoadError('');
    try {
      const rows = await rpc('review_product_checkout', { p_product_id: productId || null }) ?? [];
      const pickupOnly = await pickupOnlyIds(rows.map(row => row.product_id));
      if (current === version.current) setItems(rows.map(row => ({ ...row, pickup_only: pickupOnly.has(row.product_id) })));
    } catch (error) {
      if (current === version.current) setLoadError(commerceError(error));
    }
  }, [productId]);

  useEffect(() => {
    const generation = version;
    active.current = true;
    const initial = setTimeout(load, 0);
    window.addEventListener('focus', load);
    return () => {
      active.current = false;
      generation.current++;
      clearTimeout(initial);
      window.removeEventListener('focus', load);
    };
  }, [load]);

  const available = items?.filter(item => item.available && !item.pickup_only) ?? [];
  const selected = PAYMENTS_ENABLED ? available.filter(item => selection === null || selection.includes(item.product_id)) : [];

  async function act(action, product) {
    if (actionInFlight.current) return;
    if (action === 'checkout' && (!PAYMENTS_ENABLED || !selected.length)) return;

    actionInFlight.current = true;
    setBusy({ action, product });
    setActionError('');

    try {
      if (action === 'remove') {
        await remove(product);
        if (active.current) {
          // Discard any in-flight refresh that could restore the removed item.
          version.current++;
          setItems(current => current.filter(item => item.product_id !== product));
        }
      } else if (action === 'message') {
        const id = await startConversation(product);
        if (active.current) navigate(`/messages?conversation=${id}`);
      } else if (action === 'checkout') {
        const result = await startCheckout(selected.map(item => item.product_id), productId ? 'buy_now' : 'cart');
        if (active.current) checkoutDestination(result, navigate);
      }
    } catch (error) {
      if (active.current) setActionError(error instanceof PaymentError ? error.message : commerceError(error));
    } finally {
      actionInFlight.current = false;
      if (active.current) setBusy(null);
    }
  }

  function toggle(product) {
    setSelection(current => {
      const ids = current ?? available.map(item => item.product_id);
      return ids.includes(product) ? ids.filter(id => id !== product) : [...ids, product];
    });
  }

  const empty = items?.length === 0;

  return (
    <AccountLayout
      title={checkout ? 'Review your items' : 'Your cart'}
      backTo={checkout ? '/cart' : empty ? undefined : '/shop'}
      backLabel={checkout ? 'Your cart' : 'Continue shopping'}
      className="commerce-account cart-page"
    >
      <div className="cart-content">
        {loadError && <FormAlert title="Unable to load cart" onRetry={load}>{loadError}</FormAlert>}
        {actionError && <FormAlert>{actionError}</FormAlert>}
        {!items && !loadError && <CartLoading checkout={checkout} productId={productId} />}
        {empty && !loadError && (
          <StatusMessage
            title={checkout ? 'No items to review' : 'Your cart is empty'}
            action={<Button to="/shop">Browse the shop</Button>}
          />
        )}
        {items?.length > 0 && (
          <div className={cartLayout}>
            <div className="cart-items">
              {items.map(item => {
                const product = item.product_id;
                const title = item.title || 'Listing unavailable';
                const opening = busy?.product === product && busy.action === 'message';
                const removing = busy?.product === product && busy.action === 'remove';
                return (
                  <article className="cart-item commerce-panel" key={product}>
                    {item.available ? (
                      <Link className="cart-cover" to={`/products/${product}`} tabIndex={-1} aria-label={title}>
                        {item.image_url ? <img src={item.image_url} alt="" /> : <span>No image</span>}
                      </Link>
                    ) : (
                      <div className="cart-cover" aria-hidden="true">
                        {item.image_url ? <img src={item.image_url} alt="" /> : <span>No image</span>}
                      </div>
                    )}
                    <div className="cart-item__details">
                      <h2>{item.available ? <Link to={`/products/${product}`}>{title}</Link> : title}</h2>
                      {item.available && <Price value={item.price} />}
                      {!item.available && item.title && <p className="commerce-muted">Listing unavailable</p>}
                      {item.seller_name && <p className="commerce-muted">Listed by {item.seller_name}</p>}
                      {item.available && item.pickup_only && <p className="commerce-muted">Pickup only. Message the seller to arrange it.</p>}
                      {PAYMENTS_ENABLED && item.available && !item.pickup_only && !productId && (
                        <label className="cart-select">
                          <input type="checkbox" checked={selected.includes(item)} onChange={() => toggle(product)} disabled={Boolean(busy)} />
                          Include <span className="sr-only">{title} </span>in checkout
                        </label>
                      )}
                    </div>
                    <div className="cart-item__actions">
                      {item.available && (
                        <Button variant="secondary" disabled={Boolean(busy)} loading={opening} onClick={() => act('message', product)}>
                          {opening ? 'Opening messages…' : 'Message seller'}
                        </Button>
                      )}
                      {!checkout && (
                        <Button variant="ghost" disabled={Boolean(busy)} loading={removing}
                          aria-label={removing ? undefined : `Remove ${title} from cart`} onClick={() => act('remove', product)}>
                          {removing ? 'Removing…' : 'Remove'}
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            {PAYMENTS_ENABLED && (
              <aside className="commerce-panel cart-summary" aria-label="Checkout summary">
                <h2>Test checkout</h2>
                <p className="cart-subtotal"><span>Subtotal</span><Price value={selected.reduce((sum, item) => sum + Number(item.price), 0)} /></p>
                <p className="commerce-muted">Use a Stripe test card. Stripe won’t charge you.</p>
                {!selected.length && <p>{available.length ? 'Select an item to continue.' : 'No items are available for checkout.'}</p>}
                <Button block disabled={Boolean(busy) || !selected.length} loading={busy?.action === 'checkout'} onClick={() => act('checkout')}>
                  {busy?.action === 'checkout' ? 'Opening Stripe…' : 'Continue to test checkout'}
                </Button>
              </aside>
            )}
          </div>
        )}
      </div>
    </AccountLayout>
  );
}
