import { formatDateTime } from "../lib/format";
import { AccountLayout } from '../components/layout/AccountLayout';
import { Button } from '../components/ui/Button';
import { StatusMessage } from '../components/ui/StatusMessage';
import { FormAlert } from '../components/ui/FormAlert';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { rpc, commerceError, money } from '../lib/commerce';
import { manageCheckout, checkoutDestination, PaymentError } from '../lib/payments';
import { useCart } from '../context/CartContext';
import './Commerce.css';
const labels={creating:'Preparing test checkout',open:'Awaiting test payment',paid:'Test payment confirmed',expired:'Checkout expired or cancelled'};
const pendingStates = ['creating', 'open'];
export default function Orders() {
  const {userId}=useCart();
  return <OrdersForUser key={userId ?? 'signed-out'} />;
}
function OrdersForUser() {
  const [orders,setOrders]=useState([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [busy,setBusy]=useState(null);
  const [params]=useSearchParams();const navigate=useNavigate();const {refresh}=useCart();const checked=useRef(null);const version=useRef(0);const active=useRef(false);
  const load=useCallback(async()=>{const current=++version.current;try {const rows=await rpc('list_my_checkout_orders');if(current===version.current){setOrders(rows);setError('');}}catch(e){if(current===version.current)setError(commerceError(e));}finally{if(current===version.current)setLoading(false);}},[]);
  useEffect(()=>{const generation=version;active.current=true;const initial=setTimeout(load,0);const poll=setInterval(()=>{if(document.visibilityState==='visible')load();},5000);return()=>{active.current=false;generation.current++;clearTimeout(initial);clearInterval(poll);};},[load]);
  const act=useCallback(async(id,action)=>{
    setBusy(id);setError('');
    try {const result=await manageCheckout(id,action);if(!active.current)return;if(action==='resume' && result.url)checkoutDestination(result,navigate);await load();if(active.current)await refresh();}
    catch(e){if(active.current)setError(e instanceof PaymentError?e.message:commerceError(e));}finally{if(active.current)setBusy(null);}
  },[load,navigate,refresh]);
  const orderId=params.get('order');
  const checkoutReturn = params.get('checkout');
  const returnedOrder = orders.find(order => order.id === orderId && order.is_buyer);
  const returnedOrderPending = pendingStates.includes(returnedOrder?.state);
  const checkingReturnedPayment = checkoutReturn === 'success' && orderId && (loading || returnedOrderPending);
  const canResumeReturnedCheckout = checkoutReturn === 'cancelled' && returnedOrderPending;
  useEffect(()=>{if(checkoutReturn==='success' && orderId && checked.current!==orderId){checked.current=orderId;act(orderId,'refresh');}},[checkoutReturn,orderId,act]);
  return <AccountLayout title="Your orders" className="commerce-account">
    <Link to="/cart">← Your cart</Link>
    <p><strong>Test mode.</strong> These records represent test payments only. Sellers do not receive payouts and no real delivery is arranged.</p>
    {checkingReturnedPayment && <p role="status">Checking the payment with the server. Returning from Stripe alone does not confirm payment.</p>}
    {canResumeReturnedCheckout && <p role="status">You left Stripe Checkout. Choose Cancel checkout below to release the items, or Resume checkout to continue.</p>}
    {error && <FormAlert onRetry={load} retryLabel="Reload orders">{error}</FormAlert>}
    {loading ? <StatusMessage kind="loading" title="Loading orders…" /> : !error && !orders.length ? <StatusMessage title="No orders yet" action={<Button to="/shop">Explore the shop →</Button>} /> : <div className="order-list">{orders.map(order=><article className="commerce-panel" key={order.id}>
      <h2>{labels[order.state] || 'Checking order'}</h2><p className="commerce-muted">{order.is_buyer?'Your purchase':'Your items sold'} · {formatDateTime(order.created_at)} · Order {order.id}</p>
      <div className="order-items">{order.items.map(item=><div className="cart-item" key={item.product_id}>
        <Link className="cart-cover" to={`/products/${item.product_id}`}>{item.image_url?<img src={item.image_url} alt={item.title}/>:<span>No image</span>}</Link>
        <div><h3><Link to={`/products/${item.product_id}`}>{item.title}</Link></h3><p>{money(item.unit_amount/100)} · Quantity 1</p></div>
      </div>)}</div><p><strong>{order.is_buyer?'Total':'Your items total'}: {money(order.amount_total/100)}</strong></p>
      {order.is_buyer && pendingStates.includes(order.state) && <><p className="commerce-muted">Reservations release after Stripe confirms cancellation or expiration. If payment or cancellation is delayed, use Check payment status.</p><div className="order-actions">
        <Button variant="primary" disabled={!!busy} onClick={()=>act(order.id,'resume')}>Resume checkout</Button>
        <Button variant="secondary" disabled={!!busy} onClick={()=>act(order.id,'cancel')}>Cancel checkout</Button>
        <Button variant="secondary" disabled={!!busy} onClick={()=>act(order.id,'refresh')}>Check payment status</Button>
      </div></>}
      {busy===order.id && <p role="status">Checking with Stripe…</p>}
    </article>)}</div>}
  </AccountLayout>;
}
