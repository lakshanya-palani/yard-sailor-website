// Synthetic transport only: no live auth, RPC, channel, or payment requests.
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { supabase } from '../src/lib/supabase';
import { CartProvider } from '../src/context/CartContext';
import Orders from '../src/pages/Orders';
import Cart from '../src/pages/Cart';
import Messages from '../src/pages/Messages';
import Profile from '../src/pages/Profile';
import AccountSettings from '../src/pages/AccountSettings';

const report = document.querySelector('#report');
const root = createRoot(document.querySelector('#test-root'));
const lines = [];
const check = (condition, label) => { if (!condition) throw new Error(label); lines.push(`PASS ${label}`); report.textContent = lines.join('\n'); };
const wait = async predicate => { for (let i = 0; i < 200; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw new Error('Timed out waiting for fixture'); };
const settle = () => new Promise(resolve => setTimeout(resolve, 70));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
let subscriber, account = 'A', pendingRead, pendingAction, delayRead = false, accessedDestination = 0, pathname = '';
let delaySettingsRead = false, pendingSettingsRead;
let messageMode = false, newMessage = false, historyAReads = 0, listReads = 0, marks = 0, lateMessageCallback, messageAuthHeader;
let holdHistory = false, pendingHistory;
let messageFeed;
let avatarUploads = 0;
const profileWrites = [];
const session = id => ({ access_token: `fixture-${id}-access`, user: { id, email: `${id}@example.test` } });
const profile = id => ({ username: `Seller_${id}`, avatar_url: '' });
supabase.auth.getSession = async () => ({ data: { session: session(account) } });
supabase.auth.getUser = async () => {
  const response = { data: { user: { ...session(account).user, identities: [{ provider: 'email' }] } }, error: null };
  if (!delaySettingsRead) return response;
  pendingSettingsRead = deferred();
  await pendingSettingsRead.promise;
  return response;
};
supabase.auth.updateUser = async () => ({ data: null, error: { code: 'reauthentication_needed' } });
supabase.auth.reauthenticate = async () => ({ error: null });
supabase.auth.onAuthStateChange = callback => { subscriber = callback; return { data: { subscription: { unsubscribe() {} } } }; };
supabase.from = table => {
  if (table === 'profiles') return {
    select: columns => columns === 'id'
      ? { ilike: () => ({ neq: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }
      : { eq: (_column, owner) => ({ maybeSingle: async () => {
        if (delayRead && owner === 'A') { pendingRead = deferred(); return pendingRead.promise; }
        return { data: profile(owner), error: null };
      } }) },
    upsert: (values) => ({ select: () => ({ single: () => {
      profileWrites.push(values);
      pendingAction = deferred();
      return pendingAction.promise;
    } }) }),
  };
  if (table === 'messages' && messageMode) return {
    select: () => {
      let id, filter, ascending;
      const query = {
        eq: (_key, value) => { id = value; return query; },
        or: value => { filter = value; return query; },
        order: (_key, options) => { ascending = options.ascending; return query; },
        limit: async limit => {
          if (id === 'conversation-A') historyAReads++;
          if (id === 'conversation-A' && holdHistory) { pendingHistory = deferred(); return pendingHistory.promise; }
          if (id === 'conversation-A' && messageFeed) {
            const cursorId = filter?.match(/,id\.(?:gt|lt)\.([\da-f-]+)\)$/)?.[1];
            const rows = cursorId
              ? messageFeed.filter(message => ascending ? message.id > cursorId : message.id < cursorId)
              : messageFeed;
            return { data: (ascending ? rows : [...rows].reverse()).slice(0, limit), error: null };
          }
          return { data: id === 'conversation-A' && newMessage ? [{id:'unseen',conversation_id:id,sender_id:'other',body:'Unseen',created_at:'2026-01-01T12:00:00Z'}] : [], error:null };
        },
      };
      return query;
    },
    insert: () => ({ setHeader: (header, value) => {
      if (header === 'Authorization') messageAuthHeader = value;
      pendingAction = deferred();
      return pendingAction.promise;
    } }),
  };
  if (table !== 'cart_items') throw new Error(`Unexpected table: ${table}`);
  return { select: () => ({ eq: async () => ({ count: 0, error: null }) }) };
};
supabase.channel = name => { const channel = { on: (_event, filter, callback) => { if (messageMode && name.endsWith('conversation-A') && filter.table === 'messages') lateMessageCallback = callback; return channel; }, subscribe: () => channel }; return channel; };
supabase.removeChannel = () => {};
const order = id => ({ id: `order-${id}`, state: 'open', is_buyer: true, created_at: '2026-01-01T12:00:00Z', amount_total: 1000, items: [{ product_id: `item-${id}`, title: `Order item ${id}`, unit_amount: 1000 }] });
const item = id => ({ product_id: `item-${id}`, title: `Cart item ${id}`, price: 10, available: true, seller_name: 'Fixture seller' });
const conversation = id => ({ id: `conversation-${id}`, other_name: `Contact ${id}`, last_body: `Message ${id}` });
supabase.rpc = async name => {
  const requestAccount = account;
  if (messageMode && name === 'mark_product_conversation_read') { marks++; return { data:null, error:null }; }
  if (messageMode && name === 'list_product_conversations') { listReads++; return { data:[conversation('A'),conversation('B')], error:null }; }
  if (name === 'open_product_conversation') { pendingAction = deferred(); return pendingAction.promise; }
  const data = name === 'list_my_checkout_orders' ? [order(requestAccount)] : name === 'review_product_checkout' ? [item(requestAccount)] : name === 'list_product_conversations' ? [conversation(requestAccount)] : null;
  if (!data) throw new Error(`Unexpected RPC: ${name}`);
  if (delayRead && requestAccount === 'A') { pendingRead = deferred(); return pendingRead.promise; }
  return { data, error: null };
};
Object.defineProperty(supabase, 'functions', { configurable: true, value: { invoke: async (_name, options) => {
  if (options?.headers?.['x-upload-kind'] === 'avatars') avatarUploads++;
  pendingAction = deferred();
  return pendingAction.promise;
} } });
export function CheckoutFixture() { return <Cart checkout />; }
export function ProfileSetupFixture() { return <Profile setup />; }
export function LocationProbe() { pathname = useLocation().pathname; return null; }
function mount(Page, path = '/') { root.render(<MemoryRouter key={path} initialEntries={[path]}><CartProvider><LocationProbe /><Page /></CartProvider></MemoryRouter>); }
function switchAccount(id) { account = id; subscriber('SIGNED_IN', session(id)); }
const content = () => document.querySelector('#test-root').textContent;
const click = text => { const button = [...document.querySelectorAll('#test-root button')].find(node => node.textContent.includes(text)); if (!button) throw new Error(`Button missing: ${text}`); button.click(); };
const loadingStatuses = () => [...document.querySelectorAll('#test-root [role="status"]')]
  .filter(status => status.textContent.trim().startsWith('Loading'));

try {
  delayRead = true; mount(Orders, '/orders');
  await wait(() => pendingRead && subscriber);
  check(Boolean(document.querySelector('.order-panel .cart-cover.ui-skeleton'))
    && loadingStatuses().length === 1, 'first-load orders show order-shaped placeholders and one status');
  switchAccount('B');
  await wait(() => content().includes('Order item B'));
  pendingRead.resolve({ data: [order('A')], error: null });
  await settle();
  check(content().includes('Order item B') && !content().includes('Order item A'), 'late orders response cannot appear under the next account');

  delayRead = false; pendingAction = null; switchAccount('A');
  await wait(() => content().includes('Order item A'));
  delayRead = true; pendingRead = null;
  window.dispatchEvent(new Event('focus'));
  await wait(() => pendingRead);
  check(content().includes('Order item A') && loadingStatuses().length === 0,
    'refreshing orders retains the loaded order cards');
  delayRead = false;
  pendingRead.resolve({ data: [order('A')], error: null });
  click('Resume checkout'); await wait(() => pendingAction);
  switchAccount('B'); await wait(() => content().includes('Order item B'));
  pendingAction.resolve({ data: { get url() { accessedDestination++; return ''; } }, error: null });
  await settle();
  check(accessedDestination === 0 && pathname === '/orders' && !content().includes('Order item A'), 'late checkout action cannot redirect or replace the next account');

  switchAccount('A'); delayRead = true; pendingRead = null; mount(CheckoutFixture, '/checkout');
  await wait(() => pendingRead);
  switchAccount('B'); await wait(() => content().includes('Cart item B'));
  pendingRead.resolve({ data: [item('A')], error: null }); await settle();
  check(content().includes('Cart item B') && !content().includes('Cart item A'), 'late cart response cannot appear under the next account');
  delayRead = false; pendingAction = null; switchAccount('A'); await wait(() => content().includes('Cart item A'));
  click('Message Seller'); await wait(() => pendingAction);
  switchAccount('B'); await wait(() => content().includes('Cart item B'));
  pendingAction.resolve({ data: 'conversation-A', error: null }); await settle();
  check(pathname === '/checkout' && !content().includes('Cart item A'), 'late message action cannot navigate the next account');

  switchAccount('A'); delayRead = true; pendingRead = null; mount(Messages, '/messages');
  await wait(() => pendingRead);
  check(Boolean(document.querySelector('.dm-list .dm-conversation--loading .ui-skeleton'))
    && loadingStatuses().length === 1, 'first-load messages show conversation rows and one status');
  switchAccount('B'); await wait(() => content().includes('Contact B'));
  pendingRead.resolve({ data: [conversation('A')], error: null }); await settle();
  check(content().includes('Contact B') && !content().includes('Contact A'), 'late conversations response cannot appear under the next account');
  delayRead = false; messageMode = true; holdHistory = true; pendingAction = null; switchAccount('A');
  Object.defineProperty(document, 'hasFocus', { configurable:true, value:() => true });
  mount(Messages, '/messages?conversation=conversation-A');
  await wait(() => document.querySelector('#message-body') && lateMessageCallback && pendingHistory);
  check(Boolean(document.querySelector('[role="log"] .dm-message--loading .ui-skeleton'))
    && loadingStatuses().length === 1, 'pending history uses conversation-shaped placeholders and one status');
  holdHistory = false;
  pendingHistory.resolve({ data: [], error: null });
  await wait(() => loadingStatuses().length === 0);
  const textarea = document.querySelector('#message-body');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, 'Hello');
  textarea.dispatchEvent(new Event('input', { bubbles:true }));
  await wait(() => !document.querySelector('.dm-compose button').disabled);
  document.querySelector('.dm-compose').dispatchEvent(new Event('submit', { bubbles:true, cancelable:true }));
  await wait(() => pendingAction);
  check(messageAuthHeader === 'Bearer fixture-A-access', 'sending pins the composing account’s authorization');
  click('Contact B'); await wait(() => document.querySelector('.dm-header')?.textContent.includes('Contact B'));
  await settle();
  newMessage = true;
  const beforeHistory = historyAReads, beforeList = listReads, beforeMarks = marks;
  lateMessageCallback();
  pendingAction.resolve({ error:null }); await settle();
  check(historyAReads === beforeHistory && listReads === beforeList && marks === beforeMarks,
    'departed conversation does not refresh or mark unseen messages after a delayed send');

  const message = index => ({
    id: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    conversation_id: 'conversation-A',
    sender_id: 'other',
    body: `Message ${index}`,
    created_at: '2026-01-01T12:00:00Z',
  });
  messageFeed = Array.from({ length: 205 }, (_, index) => message(index + 1));
  click('Contact A');
  const historyMessages = () => [...document.querySelectorAll('.dm-message')];
  await wait(() => historyMessages().length === 100);
  const historyBox = document.querySelector('.dm-history');
  historyBox.scrollTop = 0;
  historyBox.dispatchEvent(new Event('scroll'));
  const oldFirst = historyMessages()[0];
  const oldTop = oldFirst.getBoundingClientRect().top;
  const earlier = historyBox.querySelector('button');
  earlier.focus(); earlier.click();
  await wait(() => historyMessages().length === 200);
  check(Math.abs(oldFirst.getBoundingClientRect().top - oldTop) <= 2 && document.activeElement === oldFirst,
    'earlier messages preserve the visible history and keyboard focus');
  const scrollTop = historyBox.scrollTop;
  messageFeed.push(message(206));
  lateMessageCallback();
  await wait(() => historyMessages().length === 201);
  check(Math.abs(historyBox.scrollTop - scrollTop) <= 2,
    'new messages do not move the viewport while earlier history is being read');
  messageFeed = null;

  switchAccount('A'); delaySettingsRead = true; mount(AccountSettings, '/settings');
  await wait(() => pendingSettingsRead);
  const settingsLoading = document.querySelector('.account-settings .form-skeleton');
  check(settingsLoading?.querySelector('.ui-skeleton') && settingsLoading.querySelectorAll('[role=status]').length === 1
    && !settingsLoading.querySelector('input, button'),
  'settings loads inside its card with one status and no interactive placeholders');
  delaySettingsRead = false; pendingSettingsRead.resolve();
  const settingsEmail = () => document.querySelector('.account-settings__form input[type=email]')?.value;
  await wait(() => settingsEmail() === 'A@example.test');
  const setInput = (input, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const passwords = () => [...document.querySelectorAll('.account-settings__form input[type=password]')];
  for (const input of passwords()) setInput(input, 'fixture-password');
  document.querySelector('.account-settings__form').requestSubmit();
  await wait(() => document.querySelector('.account-settings__form [role=alert]')?.textContent.includes('Send a verification code'));
  check(document.activeElement.textContent === 'Send verification code', 'password reauthentication brings focus to the verification action');
  click('Send verification code');
  const verificationCode = () => document.querySelector('.account-settings__form input[autocomplete=one-time-code]');
  await wait(() => document.activeElement === verificationCode());
  check(document.querySelector('.account-settings__form [role=status]')?.textContent.includes('Verification code sent'),
    'verification feedback stays with the password form');
  setInput(verificationCode(), '123456');
  switchAccount('B'); await wait(() => settingsEmail() === 'B@example.test');
  check(!verificationCode() && passwords().every(input => input.value === '') && pathname === '/settings',
    'switching accounts clears the previous email, password draft, and verification code');

  switchAccount('A'); delayRead = true; pendingRead = null; mount(Profile, '/profile');
  const profileEmail = () => document.querySelector('#profile-email')?.value;
  const profileName = () => document.querySelector('#profile-username')?.value;
  await wait(() => pendingRead);
  const profileLoading = document.querySelector('.profile-card .form-skeleton');
  check(profileLoading?.querySelector('.ui-skeleton') && profileLoading.querySelectorAll('[role=status]').length === 1
    && !profileLoading.querySelector('input, button'),
  'profile loads inside its card with one status and no interactive placeholders');
  switchAccount('B'); await wait(() => profileEmail() === 'B@example.test');
  pendingRead.resolve({ data: profile('A'), error: null }); await settle();
  check(profileName() === 'Seller_B' && profileEmail() === 'B@example.test',
    'a late profile read cannot display the previous account’s username or email');

  delayRead = false; pendingAction = null;
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='), byte => byte.charCodeAt(0));
  const validPhoto = () => new File([png], 'fixture.png', { type: 'image/png' });
  const pick = file => {
    const files = new DataTransfer();
    files.items.add(file);
    const input = document.querySelector('#test-root input[type=file]');
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const preview = () => document.querySelector('.profile-identity img')?.getAttribute('src');
  const submitProfile = () => document.querySelector('.profile-form').requestSubmit();
  const revokeObjectURL = URL.revokeObjectURL;
  const revoked = new Set();
  URL.revokeObjectURL = (url) => { revoked.add(url); revokeObjectURL.call(URL, url); };
  try {
    pick(validPhoto()); await wait(() => preview()?.startsWith('blob:'));
    const originalPreview = preview();
    check(avatarUploads === 0 && !pendingAction, 'choosing a photo previews it locally without uploading');

    pick(new File(['damaged'], 'bad.png', { type: 'image/png' }));
    await wait(() => content().includes('Unable to preview this photo'));
    check(preview() === originalPreview && !revoked.has(originalPreview) && avatarUploads === 0,
      'an unreadable photo preserves the last usable draft');
    click('Revert Changes'); await wait(() => !preview());
    check(revoked.has(originalPreview), 'reverting releases the local photo preview');

    pick(validPhoto()); await wait(() => preview()?.startsWith('blob:'));
    const retryPreview = preview();
    submitProfile(); await wait(() => avatarUploads === 1);
    const firstUpload = pendingAction;
    const savedUrl = 'https://example.test/saved.png';
    firstUpload.resolve({ data: { url: savedUrl }, error: null });
    await wait(() => profileWrites.length === 1);
    pendingAction.resolve({ data: null, error: { message: 'Synthetic save failure' } });
    await wait(() => content().includes('Unable to save your profile'));
    submitProfile(); await wait(() => profileWrites.length === 2 || avatarUploads > 1);
    check(avatarUploads === 1 && profileWrites[1]?.avatar_url === savedUrl,
      'retrying a failed save reuses the completed avatar upload');
    pendingAction.resolve({ data: null, error: { message: 'Synthetic save failure' } });
    await wait(() => content().includes('Unable to save your profile'));

    pick(validPhoto()); await wait(() => preview() !== retryPreview && preview()?.startsWith('blob:'));
    const departedPreview = preview();
    check(revoked.has(retryPreview), 'selecting a replacement releases the previous preview');
    submitProfile(); await wait(() => avatarUploads === 2);
    const departedUpload = pendingAction;
    switchAccount('A'); await wait(() => profileEmail() === 'A@example.test');
    departedUpload.resolve({ data: { url: 'https://example.test/departed.png' }, error: null }); await settle();
    check(profileName() === 'Seller_A' && !preview() && revoked.has(departedPreview) && profileWrites.length === 2,
      'a late upload cannot write a profile or retain a preview after switching accounts');
  } finally {
    URL.revokeObjectURL = revokeObjectURL;
  }

  pendingAction = null; mount(ProfileSetupFixture, '/profile/setup?redirect=/settings');
  await wait(() => profileEmail() === 'A@example.test');
  let profileEvents = 0;
  const watchProfile = () => { profileEvents++; };
  window.addEventListener('yardSailorProfileUpdated', watchProfile);
  try {
    document.querySelector('.profile-form').requestSubmit();
    await wait(() => pendingAction);
    switchAccount('B'); await wait(() => profileEmail() === 'B@example.test');
    pendingAction.resolve({ data: profile('A'), error: null }); await settle();
    check(profileName() === 'Seller_B' && pathname === '/profile/setup' && profileEvents === 0,
      'a late profile save cannot publish an update or navigate the next account');
  } finally {
    window.removeEventListener('yardSailorProfileUpdated', watchProfile);
  }

  document.title = 'Account isolation checks passed';
  report.textContent += `\n${lines.length} checks passed using synthetic transport only.`;
} catch (error) {
  report.textContent += `\nFAIL ${error.message}`;
  document.title = 'Account isolation checks FAILED';
}
