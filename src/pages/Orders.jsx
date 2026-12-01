import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AccountLayout } from '../components/layout/AccountLayout';
import { Button } from '../components/ui/Button';
import { FormAlert } from '../components/ui/FormAlert';
import { Price } from '../components/ui/Price';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusMessage } from '../components/ui/StatusMessage';
import { useCart } from '../context/CartContext';
import { commerceError, rpc } from '../lib/commerce';
import { formatDateTime } from '../lib/format';
import { checkoutDestination, manageCheckout, PaymentError } from '../lib/payments';
import './Commerce.css';

const orderLabels = {
  creating: 'Preparing test checkout',
  open: 'Awaiting test payment',
  paid: 'Test payment confirmed',
  expired: 'Checkout expired or cancelled',
};
const pendingStates = ['creating', 'open'];
const orderActions = [
  { value: 'resume', label: 'Resume checkout', progress: 'Opening checkout…', variant: 'primary' },
  { value: 'cancel', label: 'Cancel checkout', progress: 'Cancelling checkout…', variant: 'secondary' },
  { value: 'refresh', label: 'Check payment status', progress: 'Checking payment…', variant: 'ghost' },
];

function OrdersLoading({ announce }) {
  return (
    <>
      {announce && <p className="sr-only" role="status">Loading orders…</p>}
      <div className="order-list" aria-hidden="true">
        {[0, 1].map(index => (
          <div className="commerce-panel order-panel" key={index}>
            <div className="order-header">
              <div className="commerce-skeleton-lines">
                <Skeleton width={192} height={23} />
                <Skeleton width={124} height={14} />
              </div>
              <div className="order-total"><Skeleton width={44} height={14} /><Skeleton width={72} height={20} /></div>
            </div>
            <div className="order-items">
              <div className="cart-item">
                <Skeleton className="cart-cover" />
                <div className="cart-item__details commerce-skeleton-lines">
                  <Skeleton width="min(100%, 145px)" height={19} />
                  <Skeleton width="min(100%, 64px)" height={16} />
                </div>
              </div>
            </div>
            <Skeleton width={92} height={16} />
          </div>
        ))}
      </div>
    </>
  );
}

export default function Orders() {
  const { userId } = useCart();
  return <OrdersForUser key={userId ?? 'signed-out'} />;
}

function OrdersForUser() {
  const [orders, setOrders] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(null);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { refresh } = useCart();
  const checked = useRef(null);
  const version = useRef(0);
  const active = useRef(false);
  const actionInFlight = useRef(false);

  const load = useCallback(async () => {
    const current = ++version.current;
    try {
      const rows = await rpc('list_my_checkout_orders');
      if (current === version.current) {
        setOrders(rows ?? []);
        setLoadError('');
      }
    } catch (error) {
      if (current === version.current) setLoadError(commerceError(error));
    }
  }, []);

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

  const hasPending = orders?.some(order => pendingStates.includes(order.state));
  useEffect(() => {
    if (!hasPending) return;
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible' && !actionInFlight.current) void load();
    }, 5000);
    return () => clearInterval(poll);
  }, [hasPending, load]);

  const act = useCallback(async (id, action) => {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setBusy({ id, action });
    setActionError('');
    try {
      const result = await manageCheckout(id, action);
      if (!active.current) return;
      if (action === 'resume' && result.url) checkoutDestination(result, navigate);
      await load();
      if (active.current) await refresh();
    } catch (error) {
      if (active.current) setActionError(error instanceof PaymentError ? error.message : commerceError(error));
    } finally {
      actionInFlight.current = false;
      if (active.current) setBusy(null);
    }
  }, [load, navigate, refresh]);

  const orderId = params.get('order');
  const checkoutReturn = params.get('checkout');
  const returnedOrder = orders?.find(order => order.id === orderId && order.is_buyer);
  const returnedOrderPending = pendingStates.includes(returnedOrder?.state);
  const checkingReturnedPayment = checkoutReturn === 'success' && orderId && (!orders || returnedOrderPending);
  const showPaymentStatus = checkingReturnedPayment && !actionError && !loadError;
  const canResumeReturnedCheckout = checkoutReturn === 'cancelled' && returnedOrderPending;

  useEffect(() => {
    if (checkoutReturn === 'success' && orderId && checked.current !== orderId && !actionInFlight.current) {
      checked.current = orderId;
      void act(orderId, 'refresh');
    }
  }, [checkoutReturn, orderId, act, busy]);

  return (
    <AccountLayout title="Your orders" subtitle="Stripe test mode" backTo="/cart" backLabel="Your cart" className="commerce-account orders-page">
      <div className="orders-content">
        {showPaymentStatus && <FormAlert tone="info">Checking your test payment with Stripe.</FormAlert>}
        {canResumeReturnedCheckout && <FormAlert tone="info">Resume checkout below, or cancel it to release the items.</FormAlert>}
        {loadError && <FormAlert title="Unable to load orders" onRetry={load} retryLabel="Reload orders">{loadError}</FormAlert>}
        {actionError && <FormAlert>{actionError}</FormAlert>}
        {!orders && !loadError && <OrdersLoading announce={!showPaymentStatus} />}
        {orders?.length === 0 && !loadError && (
          <StatusMessage title="No orders yet" action={<Button to="/shop">Browse the shop</Button>} />
        )}
        {orders?.length > 0 && (
          <div className="order-list">
            {orders.map(order => (
              <article className="commerce-panel order-panel" key={order.id}>
                <header className="order-header">
                  <div>
                    <h2>{orderLabels[order.state] || 'Checking order'}</h2>
                    <p className="commerce-muted">{order.is_buyer ? 'Purchase' : 'Sale'} · {formatDateTime(order.created_at)}</p>
                  </div>
                  <div className="order-total">
                    <span className="commerce-muted">{order.is_buyer ? 'Total' : 'Your items total'}</span>
                    <Price value={order.amount_total / 100} />
                  </div>
                </header>
                <div className="order-items">
                  {(order.items ?? []).map(item => (
                    <div className="cart-item" key={item.product_id}>
                      <div className="cart-cover" aria-hidden="true">
                        {item.image_url ? <img src={item.image_url} alt="" /> : <span>No image</span>}
                      </div>
                      <div className="cart-item__details">
                        <h3><Link to={`/products/${item.product_id}`}>{item.title}</Link></h3>
                        <Price value={item.unit_amount / 100} />
                      </div>
                    </div>
                  ))}
                </div>
                {order.is_buyer && pendingStates.includes(order.state) && (
                  <div className="order-actions">
                    {orderActions.map(({ value, label, progress, variant }) => {
                      const running = busy?.id === order.id && busy.action === value;
                      return (
                        <Button key={value} variant={variant} disabled={Boolean(busy)} loading={running} onClick={() => act(order.id, value)}>
                          {running ? progress : label}
                        </Button>
                      );
                    })}
                  </div>
                )}
                <details className="order-reference commerce-muted">
                  <summary>Order reference</summary>
                  <code>{order.id}</code>
                </details>
              </article>
            ))}
          </div>
        )}
      </div>
    </AccountLayout>
  );
}
