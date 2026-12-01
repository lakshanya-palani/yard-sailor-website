// Synthetic account and database transport with local photo blobs.
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, Link, useLocation } from 'react-router-dom';
import { useAsync } from '../src/hooks/useAsync';
import RouteErrorBoundary from '../src/components/RouteErrorBoundary';
import RouteAccessibility from '../src/components/RouteAccessibility';
import { AccountLayout } from '../src/components/layout/AccountLayout';
import { PageSkeleton } from '../src/components/layout/PageSkeleton';
import { supabase } from '../src/lib/supabase';
import { ToastProvider } from '../src/components/ui/Toast';
import { ConfirmProvider } from '../src/components/ui/ConfirmDialog';
import { OwnerActions } from '../src/components/listing/OwnerActions';
import { CartProvider } from '../src/context/CartContext';
import { SavedProvider } from '../src/context/SavedContext';
import ProductDetail from '../src/pages/ProductDetail';
import SaleDetail from '../src/pages/SaleDetail';
import EditProduct from '../src/pages/EditProduct';
import EditYardSale from '../src/pages/EditYardSale';
import Login from '../src/pages/Login';
import HelpSupport from '../src/pages/HelpSupport';
import Contact from '../src/pages/Contact';
import Products from '../src/components/Products';
import { ListingSkeletonGroup } from '../src/components/listing/ListingSkeleton';
import '../src/pages/HomePage.css';
import '../src/styles/tokens.css';
import '../src/styles/base.css';

const report = document.querySelector('#report');
const root = createRoot(document.querySelector('#test-root'));
const lines = [];
const check = (ok, label) => { if (!ok) throw new Error(label); lines.push(`PASS ${label}`); report.textContent = lines.join('\n'); };
const wait = async predicate => { for (let i = 0; i < 200; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw new Error('Timed out waiting for fixture'); };
const settle = () => new Promise(resolve => setTimeout(resolve, 60));
let api;
export function AsyncProbe({ load, requestKey = 'one' }) {
  api = useAsync(load, [requestKey]);
  return <p>{api.loading ? 'Pending' : api.error ? 'Failed' : api.data}</p>;
}
const pending = [];
const load = () => new Promise((resolve, reject) => pending.push({ resolve, reject }));
function mountProbe(key = 'one') { root.render(<StrictMode><AsyncProbe load={load} requestKey={key} /></StrictMode>); }
let session = { user: { id: 'fixture-buyer' } }, authChanged, productReads = 0;
supabase.auth.getSession = async () => ({ data: { session } });
supabase.auth.getUser = async () => ({ data: { user: session?.user ?? null } });
supabase.auth.onAuthStateChange = callback => { authChanged = callback; return { data: { subscription: { unsubscribe() {} } } }; };
supabase.auth.signInWithPassword = async () => {
  session = { user: { id: 'fixture-buyer' } };
  authChanged('SIGNED_IN', session);
  return { data: { user: session.user }, error: null };
};
supabase.channel = () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return channel;
};
supabase.removeChannel = async () => 'ok';
Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined });
let delayedProduct, delayedMessage, profileError = false, missing = false, listingTransportError = false;
const reportWrites = [];
supabase.from = table => {
  if (table === 'listing_reports') return {
    insert: payload => new Promise(finish => reportWrites.push({ payload, finish })),
  };
  let id, profileIds = [], queryLimit;
  const query = {
    select: () => query,
    eq: (key, value) => { if (key === 'id') id = value; return query; },
    order: () => query,
    limit: count => { queryLimit = count; return query; },
    in: (_column, values) => { profileIds = values; return query; },
    then: resolve => resolve(table === 'profiles' ? { data: profileError ? null : profileIds.map(id => ({ id, username: 'Fixture seller' })), error: profileError ? new Error('Synthetic profile failure') : null } : table === 'products' && queryLimit ? (productReads++, { data: [{ id: 'home', title: 'Homepage find', description: 'A useful description of this find.', user_id: 'fixture-owner', price: 12, pickup: true }], error: null }) : { data: [], count: 0, error: null }),
    maybeSingle: async () => {
      if (table === 'profiles') return { data: { username: 'Fixture seller' }, error: null };
      if (id === 'slow') return new Promise(resolve => { delayedProduct = resolve; });
      if (id === 'invalid-id') return { data: null, error: { code: '22P02' } };
      if (id === 'retry-fixture' && listingTransportError) return { data: null, error: { code: '57014' } };
      if (id === 'missing' || missing) return { data: null, error: null };
      const photos = id === 'photo-fixture' ? ['/images/logo_bubble_green.webp?fixture=1', '/images/logo_bubble_green.webp?fixture=2'] : [];
      return { data: { id, title: `${table} ${id}`, user_id: 'fixture-owner', host_id: 'fixture-owner', description: 'Fixture description', price: 12, category: 'furniture', condition: 'Good', pickup: true, images: photos, image_urls: photos, start_time: '2099-01-01T10:00:00Z', end_time: '2099-01-01T12:00:00Z' }, error: null };
    },
  };
  return query;
};
supabase.rpc = async name => name === 'open_product_conversation' ? new Promise(resolve => { delayedMessage = resolve; }) : { data: [], error: null };
export function Providers({ children }) { return <ToastProvider><ConfirmProvider><CartProvider><SavedProvider>{children}</SavedProvider></CartProvider></ConfirmProvider></ToastProvider>; }
function mountDetail(Page, path) {
  root.render(<MemoryRouter key={`${Page.name}:${path}`} initialEntries={[path]}><Providers><Link to="/listing/missing">Missing listing</Link><Routes><Route path="/listing/:id" element={<Page />} /></Routes></Providers></MemoryRouter>);
}

export function LocationFixture() {
  const { pathname, search, hash } = useLocation();
  return <output id="fixture-location">{pathname}{search}{hash}</output>;
}

let cancellations = 0;
export function ConfirmationFixture({ show }) {
  return <ConfirmProvider>{show && <OwnerActions onCancel={() => { cancellations++; }} confirm={{ title: 'Cancel fixture?', confirmLabel: 'Confirm cancellation' }} />}</ConfirmProvider>;
}

try {
  mountProbe(); await wait(() => pending.length === 1);
  api.reload(); await wait(() => pending.length === 2);
  pending[1].resolve('Newest'); await wait(() => document.querySelector('#test-root').textContent === 'Newest');
  pending[0].resolve('Stale'); await settle();
  check(api.data === 'Newest', 'StrictMode and overlapping reloads accept only the newest response');
  mountProbe('two'); await wait(() => pending.length === 3);
  pending[2].reject(new Error('Synthetic failure')); await wait(() => api.error);
  check(api.data === 'Newest' && !api.loading, 'a failed refresh retains prior data and exposes the error');
  api.reload(); await wait(() => pending.length === 4); pending[3].resolve('Recovered'); await wait(() => api.data === 'Recovered');
  check(!api.error, 'retry clears the error and replaces prior data');
  api.reload(); await wait(() => pending.length === 5);
  root.render(null); await settle(); pending[4].resolve('After unmount'); await settle();
  check(!document.querySelector('#test-root').textContent, 'pending responses do not render after unmount');

  for (const Page of [ProductDetail, SaleDetail]) {
    delayedProduct = null; mountDetail(Page, '/listing/slow'); await wait(() => delayedProduct);
    check(Boolean(document.querySelector('.listing-detail__media .ui-skeleton'))
      && Boolean(document.querySelector('.listing-detail__panel .ui-skeleton'))
      && document.querySelectorAll('#test-root [role="status"]').length === 1,
      `${Page.name}: first load preserves the gallery and panel layout with one status`);
    document.querySelector('#test-root a').click(); await wait(() => document.querySelector('#test-root').textContent.includes('not found'));
    delayedProduct({ data: { id: 'slow', title: 'Stale listing', user_id: 'fixture-owner', host_id: 'fixture-owner' }, error: null }); await settle();
    check(!document.querySelector('#test-root').textContent.includes('Stale listing'), `${Page.name}: late response cannot replace a different route`);

    mountDetail(Page, '/listing/invalid-id');
    await wait(() => document.querySelector('#test-root h1')?.textContent.includes('not found'));
    check(Boolean(document.querySelector('#test-root a.ui-btn')), `${Page.name}: malformed listing IDs offer a browsing link`);

    listingTransportError = true;
    mountDetail(Page, '/listing/retry-fixture');
    await wait(() => document.querySelector('#test-root [role="alert"] button'));
    listingTransportError = false;
    document.querySelector('#test-root [role="alert"] button').click();
    await wait(() => document.querySelector('#test-root h1')?.textContent.includes('retry-fixture'));
    check(true, `${Page.name}: ordinary read failures still offer retry and recover`);
  }

  mountDetail(ProductDetail, '/listing/fast');
  await wait(() => document.querySelector('#test-root h1')?.textContent === 'products fast'
    && document.querySelector('#test-root').textContent.includes('Fixture seller'));
  check(true, 'product detail maps the batched public seller profile');
  const messageButton = [...document.querySelectorAll('#test-root button')].find(button => button.textContent === 'Message Seller');
  messageButton.click(); await wait(() => delayedMessage);
  document.querySelector('#test-root a').click(); await wait(() => document.querySelector('#test-root').textContent.includes('not found'));
  delayedMessage({ data: 'departed-conversation', error: null }); await settle();
  check(document.querySelector('#test-root').textContent.includes('not found'), 'a delayed message action cannot navigate away from the next listing');
  profileError = true; mountDetail(ProductDetail, '/listing/profile-error');
  await wait(() => document.querySelector('#test-root').textContent.includes('Yard Sailor seller'));
  check(document.querySelector('#test-root').textContent.includes('products profile-error'), 'a seller-profile failure still renders the product with its fallback seller');
  profileError = false;

  mountDetail(ProductDetail, '/listing/photo-fixture');
  await wait(() => document.querySelector('.listing-gallery__image'));
  document.querySelector('.listing-gallery__image').dispatchEvent(new Event('error'));
  await wait(() => document.querySelector('.listing-gallery__frame--empty')?.textContent.includes('Photo unavailable'));
  document.querySelector('.listing-gallery [aria-label="Next image"]').click();
  await wait(() => document.querySelector('.listing-gallery__image')?.alt.includes('image 2 of 2'));
  check(true, 'a failed gallery photo has a fallback and visitors can move to the next photo');

  const reportPath = '/products/report-fixture?from=shop#description';
  const listingReportTrigger = () => [...document.querySelectorAll('.report-dialog-trigger')]
    .find(button => button.textContent === 'Report listing');
  const mountReportPage = key => root.render(
    <MemoryRouter key={key} initialEntries={[reportPath]}>
      <Providers>
        <LocationFixture />
        <Routes>
          <Route path="/products/:id" element={<ProductDetail />} />
          <Route path="/login" element={<Login />} />
        </Routes>
      </Providers>
    </MemoryRouter>,
  );
  session = null;
  authChanged('SIGNED_OUT', null);
  mountReportPage('report');
  await wait(() => document.querySelector('#fixture-location')?.textContent === reportPath && listingReportTrigger());
  listingReportTrigger().click();
  const signIn = document.querySelector('.report-dialog[open] a');
  check(new URL(signIn.href).searchParams.get('redirect') === reportPath, 'the report sign-in link preserves the full listing path');
  signIn.click();
  await wait(() => document.querySelector('.auth-form'));
  const loginForm = document.querySelector('.auth-form');
  loginForm.elements.email.value = 'report-fixture@example.test';
  loginForm.elements.password.value = 'fixture-password';
  loginForm.requestSubmit();
  await wait(() => document.querySelector('#fixture-location')?.textContent === reportPath && listingReportTrigger());
  check(document.querySelector('#fixture-location').textContent === reportPath, 'signing in from the report returns to the intended listing');

  listingReportTrigger().click();
  const reportForm = document.querySelector('.report-dialog[open] form');
  const reason = reportForm.querySelector('select');
  reportForm.requestSubmit();
  await settle();
  check(reason.required && reason.value === '' && !reason.validity.valid && reportWrites.length === 0,
    'the report cannot be submitted without choosing a reason');
  reason.value = 'misleading';
  reason.dispatchEvent(new Event('change', { bubbles: true }));
  await settle();
  reportForm.requestSubmit();
  reportForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await wait(() => reportWrites.length > 0);
  reportForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  check(reportWrites.length === 1 && reportForm.querySelector('button[type="submit"]').disabled,
    'repeated submits while a report is in flight produce one insert');
  const { payload, finish } = reportWrites[0];
  check(payload.listing_id === 'report-fixture' && payload.listing_type === 'product'
    && payload.reporter_id === 'fixture-buyer' && payload.reason === 'misleading',
    'the report insert includes the selected reason and intended listing');
  finish({ error: null });
  await wait(() => document.querySelector('.ui-toast')?.textContent.includes('Report sent.'));
  check(!document.querySelector('.report-dialog[open]'), 'successful reports close the dialog and show confirmation');

  mountReportPage('return-to-report');
  await wait(listingReportTrigger);
  listingReportTrigger().click();
  const duplicateForm = document.querySelector('.report-dialog[open] form');
  const duplicateReason = duplicateForm.querySelector('select');
  duplicateReason.value = 'misleading';
  duplicateReason.dispatchEvent(new Event('change', { bubbles: true }));
  await settle();
  duplicateForm.requestSubmit();
  await wait(() => reportWrites.length === 2);
  reportWrites[1].finish({ error: { code: '23505' } });
  await wait(() => document.querySelector('.ui-toast')?.textContent.includes('You already reported this.'));
  const completedTrigger = [...document.querySelectorAll('.report-dialog-trigger')]
    .find(button => button.textContent === 'Report listing (sent)');
  completedTrigger.click();
  check(completedTrigger.getAttribute('aria-disabled') === 'true' && !document.querySelector('.report-dialog[open]')
    && reportWrites.length === 2, 'reopening an already-reported listing leaves the report completed without another retry');

  const originalCreate = URL.createObjectURL.bind(URL), originalRevoke = URL.revokeObjectURL.bind(URL);
  const created = [], revoked = [];
  URL.createObjectURL = blob => { const url = originalCreate(blob); created.push(url); return url; };
  URL.revokeObjectURL = url => { revoked.push(url); originalRevoke(url); };
  for (const Page of [EditProduct, EditYardSale]) {
    missing = false; delayedProduct = null;
    root.render(<MemoryRouter key={Page.name} initialEntries={['/listing/slow']}>
      <ConfirmProvider>
        <Routes><Route path="/listing/:id" element={<Page />} /><Route path="*" element={<p>Returned to listings</p>} /></Routes>
      </ConfirmProvider>
    </MemoryRouter>);
    await wait(() => delayedProduct);
    const loadingFrame = document.querySelector('.listing-form');
    check(loadingFrame?.querySelector('.form-skeleton .ui-skeleton')
      && loadingFrame.querySelectorAll('[role=status]').length === 1
      && !loadingFrame.querySelector('input, select, textarea, button'),
    `${Page.name}: loading uses the form frame and exposes one status with no controls`);
    delayedProduct({ data: {
      id: 'slow', title: 'Fixture listing', user_id: 'fixture-buyer', host_id: 'fixture-buyer',
      description: 'Fixture description', price: 12, category: 'furniture', condition: 'Good', pickup: true,
      images: [], image_urls: [], start_time: '2099-01-01T10:00:00Z', end_time: '2099-01-01T12:00:00Z',
    }, error: null });
    await wait(() => document.querySelector('input[type=file]'));
    const files = new DataTransfer(); files.items.add(new File(['synthetic'], 'fixture.png', { type: 'image/png' }));
    const input = document.querySelector('input[type=file]'); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(() => document.querySelector('.image-preview'));
    const preview = created.at(-1);
    const buttons = [...document.querySelectorAll('.listing-form form button')];
    buttons.find(button => button.textContent === 'Cancel').click();
    await wait(() => document.querySelector('dialog')?.open);
    check(document.querySelector('dialog button[value=confirm]')?.textContent === 'Discard changes',
      `${Page.name}: cancelling prompts before discarding unsaved edits`);
    document.querySelector('dialog button[value=confirm]').click();
    await wait(() => document.querySelector('#test-root')?.textContent.includes('Returned to listings'));
    check(revoked.includes(preview), `${Page.name}: leaving the editor releases its photo preview`);
  }
  URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke;
  root.render(<main className="home-page"><ListingSkeletonGroup className="products-grid" count={5} /></main>);
  await wait(() => document.querySelectorAll('.listing-skeleton').length === 5);
  const expectedPreviews = innerWidth <= 480 ? 1 : innerWidth <= 640 ? 2 : innerWidth <= 900 ? 3 : innerWidth <= 1024 ? 4 : 5;
  const visibleSkeletons = [...document.querySelectorAll('.listing-skeleton')].filter(element => getComputedStyle(element).display !== 'none');
  const columns = getComputedStyle(document.querySelector('.products-grid')).gridTemplateColumns.split(' ').length;
  check(visibleSkeletons.length === expectedPreviews && columns === expectedPreviews, 'homepage loading skeletons stay visible in one responsive preview row');

  root.render(<MemoryRouter><Providers><Products previewLimit={5} /></Providers></MemoryRouter>);
  await wait(() => document.querySelector('#test-root').textContent.includes('A useful description of this find.'));
  check(!document.querySelector('.listing-owner-actions'), 'homepage cards preserve descriptions and hide other sellers’ cancellation controls');
  const readsBeforeSwitch = productReads;
  session = { user: { id: 'fixture-owner' } }; authChanged('SIGNED_IN', session);
  await wait(() => document.querySelector('.listing-owner-actions'));
  session = { user: { id: 'another-buyer' } }; authChanged('SIGNED_IN', session);
  await wait(() => !document.querySelector('.listing-owner-actions'));
  check(productReads === readsBeforeSwitch, 'homepage ownership controls follow account switches without requiring a product refresh');

  root.render(<ConfirmationFixture show />);
  await wait(() => document.querySelector('.listing-owner-actions button'));
  document.querySelector('.listing-owner-actions button').click();
  await wait(() => document.querySelector('dialog')?.open);
  root.render(<ConfirmationFixture show={false} />); await settle();
  document.querySelector('dialog button[value=confirm]').click(); await settle();
  check(cancellations === 0, 'confirming after the owner action unmounts cannot cancel a departed listing');
  root.render(<ConfirmationFixture show />); await wait(() => document.querySelector('.listing-owner-actions button'));
  document.querySelector('.listing-owner-actions button').click(); await wait(() => document.querySelector('dialog')?.open);
  document.querySelector('dialog button[value=confirm]').click(); await wait(() => cancellations === 1);
  check(cancellations === 1, 'a mounted owner action cancels once after confirmation');

  const UnavailablePage = lazy(() => Promise.reject(new Error('Synthetic page module download failure')));
  root.render(
    <MemoryRouter key="route-recovery" initialEntries={['/unavailable']}>
      <Link id="fixture-other-page" to="/working">Open another page</Link>
      <RouteErrorBoundary>
        <Suspense fallback={<p>Loading fixture…</p>}>
          <Routes>
            <Route path="/unavailable" element={<UnavailablePage />} />
            <Route path="/working" element={<main><h1>Working account page</h1></main>} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </MemoryRouter>
  );
  await wait(() => document.querySelector('#test-root main [role=alert]'));
  check(document.querySelector('#test-root main button')?.textContent === 'Reload page',
    'a failed page download leaves a usable reload control');
  document.querySelector('#fixture-other-page').click();
  await wait(() => document.querySelector('#test-root h1')?.textContent === 'Working account page');
  check(!document.querySelector('#test-root main [role=alert]'), 'navigation recovers after a failed page download');

  const accountPath = '/my-postings?filter=active#listings';
  const supportPage = () => document.querySelector('#main-content h1');
  const backButton = () => document.querySelector('#main-content button.ui-page-header__back');
  root.render(
    <MemoryRouter key="help-navigation" initialEntries={[accountPath]}>
      <RouteAccessibility />
      <LocationFixture />
      <Routes>
        <Route path="/my-postings" element={<AccountLayout title="Fixture listings" />} />
        <Route path="/help" element={<HelpSupport />} />
        <Route path="/contact" element={<Contact />} />
      </Routes>
    </MemoryRouter>
  );
  await wait(() => supportPage()?.textContent === 'Fixture listings');
  document.querySelector('nav a[href="/help"]').click();
  await wait(() => supportPage()?.textContent === 'Help & Support');
  document.querySelector('main a[href="/contact"]').click();
  await wait(() => supportPage()?.textContent === 'Contact us');
  check(backButton()?.textContent === 'Back to help', 'Contact opened from Help has a visible return');
  backButton().click();
  await wait(() => supportPage()?.textContent === 'Help & Support');
  backButton().click();
  await wait(() => supportPage()?.textContent === 'Fixture listings');
  check(document.querySelector('#fixture-location').textContent === accountPath,
    'Help and Contact return to the exact initiating location');

  root.render(<MemoryRouter key="help-direct"><HelpSupport /></MemoryRouter>);
  await wait(() => supportPage()?.textContent === 'Help & Support');
  const directReturn = document.querySelector('main a.ui-page-header__back');
  check(['/', '/settings'].includes(directReturn?.getAttribute('href')),
    'Help opened directly has an in-app return destination');

  root.render(<MemoryRouter key="page-loading"><RouteAccessibility /><PageSkeleton /></MemoryRouter>);
  await wait(() => document.querySelector('#main-content .ui-skeleton'));
  document.querySelector('.skip-link').click();
  check(document.activeElement === document.querySelector('#main-content')
    && document.querySelectorAll('main [role=status]').length === 1,
  'route loading has a working skip target and one accessible announcement');

  document.title = 'UI consolidation checks passed'; report.textContent += `\n${lines.length} checks passed using synthetic transport only.`;
} catch (error) {
  report.textContent += `\nFAIL ${error.message}`; document.title = 'UI consolidation checks failed';
}
