// Synthetic reads only. Exercises the real Shop with controlled request ordering.
import { createRoot } from 'react-dom/client';
import { Link, MemoryRouter, useNavigate } from 'react-router-dom';
import { SavedProvider } from '../src/context/SavedContext';
import { supabase } from '../src/lib/supabase';
import Shop from '../src/pages/Shop';

const report = document.querySelector('#report');
const root = document.querySelector('#test-root');
const calls = [];
const requests = [];
const passed = [];
const buttons = () => [...root.querySelectorAll('button')];
const productTitles = () => [...root.querySelectorAll('.listing-card__link')].map(link => link.textContent);
const sellerNames = () => [...root.querySelectorAll('.listing-seller__name')].map(name => name.textContent);
const priceField = label => [...root.querySelectorAll('.shop-controls label')].find(field => field.textContent === label)?.control;
const fieldError = input => document.getElementById(input?.getAttribute('aria-describedby'))?.textContent;
const settle = () => new Promise(resolve => setTimeout(resolve, 60));

supabase.auth.getSession = async () => ({ data: { session: null } });
supabase.auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
supabase.from = table => {
  if (table === 'profiles') return {
    select: () => ({ in: (_column, ids) => {
      calls.push(['profiles', ids]);
      return Promise.resolve({ data: ids.map(id => ({ id, username: 'Fixture seller' })), error: null });
    } }),
  };
  if (table !== 'products') throw new Error(`Unexpected table ${table}`);

  const operations = [];
  const builder = Object.fromEntries(['select', 'or', 'eq', 'gte', 'lte', 'order', 'range'].map(operation => [operation, (...args) => {
    const call = [operation, ...args];
    calls.push(call);
    operations.push(call);
    return builder;
  }]));
  builder.then = resolve => new Promise(finish => requests.push({ operations, finish })).then(resolve);
  return builder;
};

const query = new URLSearchParams({ q: 'a,"b\\c', condition: 'Good', min: '5', max: '20', sort: 'price-low' });

export function FixtureNavigation() {
  const navigate = useNavigate();
  return (
    <>
      <Link id="new-filter" to="/shop?q=other">Change search</Link>
      <Link id="inverted-prices" to="/shop?q=other&sort=price-high&min=15&max=5">Open inverted prices</Link>
      <Link id="malformed-prices" to="/shop?q=other&min=0x10&max=-1">Open malformed prices</Link>
      <button id="back" type="button" onClick={() => navigate(-1)}>Go back</button>
    </>
  );
}

createRoot(root).render(
  <MemoryRouter initialEntries={[`/shop?${query}`]}>
    <SavedProvider><FixtureNavigation /><Shop /></SavedProvider>
  </MemoryRouter>,
);

function check(ok, label) {
  if (!ok) throw new Error(label);
  passed.push(`PASS ${label}`);
  report.textContent = passed.join('\n');
}

async function wait(predicate) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('Timed out waiting for shop fixture');
}

const includes = (operations, expected) => operations.some(call => JSON.stringify(call) === JSON.stringify(expected));
const products = Array.from({ length: 24 }, (_, index) => ({
  id: `product-${index}`, title: `Product ${index}`, user_id: 'seller', price: 12, condition: 'Good',
}));

try {
  await wait(() => requests.length === 1);
  check(includes(calls, ['or', 'title.ilike."%a,\\"b\\\\c%",description.ilike."%a,\\"b\\\\c%"']), 'special search characters remain inside quoted filters');
  check(includes(calls, ['eq', 'condition', 'Good']) && includes(calls, ['gte', 'price', 5]) && includes(calls, ['lte', 'price', 20]), 'condition and price filters reach the server');
  check(includes(calls, ['order', 'price', { ascending: true }]), 'price sort reaches the server');
  check(includes(requests[0].operations, ['range', 0, 23]), 'first request is bounded to 24 products');
  requests[0].finish({ data: products, count: 26 });
  await wait(() => productTitles().length === 24);
  check(sellerNames().every(name => name === 'Fixture seller'), 'the first page uses one shared seller identity');

  const more = buttons().find(button => button.textContent === 'Load more');
  more.click();
  await wait(() => requests.length === 2 && more.getAttribute('aria-busy') === 'true');
  more.click();
  check(productTitles().length === 24, 'existing results remain visible during pagination');
  check(includes(requests[1].operations, ['range', 24, 47]), 'more results use the next range');
  requests[1].finish({ error: new Error('Synthetic page failure') });
  await wait(() => more.textContent === 'Retry loading more');
  check(productTitles().length === 24 && Boolean(root.querySelector('.shop-pagination [role="alert"]')), 'a pagination error keeps the existing products and offers retry');
  more.click();
  await wait(() => requests.length === 3);
  check(includes(requests[2].operations, ['range', 24, 47]), 'retry requests the same page');
  requests[2].finish({ data: [products[23], { id: 'new', title: 'New product' }], count: 26 });
  await wait(() => productTitles().includes('New product'));
  check(productTitles().length === 25, 'duplicate products from a shifted page render only once');
  check(calls.filter(([operation]) => operation === 'profiles').length === 1 && sellerNames().filter(name => name === 'Fixture seller').length === 24,
    'missing seller IDs on later results preserve known sellers');
  check(!buttons().some(button => button.textContent === 'Load more'), 'the end of the query stops pagination even when earlier results overlapped');

  window.dispatchEvent(new Event('yardSailorProductsUpdated'));
  await wait(() => requests.length === 4);
  check(includes(requests[3].operations, ['range', 0, 23]), 'catalog updates restart paging from the first range');
  root.querySelector('#new-filter').click();
  await wait(() => requests.length === 5);
  check(includes(requests[4].operations, ['range', 0, 23]), 'a new query starts at the first range');
  requests[4].finish({ data: [{ id: 'latest', title: 'Latest search result' }], count: 1 });
  await wait(() => productTitles().includes('Latest search result'));
  requests[3].finish({ data: [{ id: 'stale', title: 'Stale search result' }], count: 1 });
  await settle();
  check(productTitles().join() === 'Latest search result', 'a late response cannot replace results for the current filters');

  root.querySelector('#inverted-prices').click();
  const maxPrice = () => priceField('Max price');
  const minPrice = () => priceField('Min price');
  await wait(() => maxPrice().getAttribute('aria-invalid') === 'true');
  await settle();
  check(fieldError(maxPrice()) === 'Max price must be at least the min price.' && requests.length === 5
    && !root.textContent.includes('No products found'), 'an inverted price range shows a field error and skips the catalog request');

  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(maxPrice(), '15');
  maxPrice().dispatchEvent(new Event('input', { bubbles: true }));
  await wait(() => requests.length === 6);
  const corrected = requests[5].operations;
  check(!fieldError(maxPrice()) && includes(corrected, ['gte', 'price', 15]) && includes(corrected, ['lte', 'price', 15])
    && includes(corrected, ['order', 'price', { ascending: false }])
    && corrected.some(([operation, value]) => operation === 'or' && value.includes('%other%')),
    'equal prices are allowed and correcting a price keeps the existing search and sort');
  requests[5].finish({ data: [], count: 0 });
  await wait(() => root.textContent.includes('No products found'));

  root.querySelector('#malformed-prices').click();
  await wait(() => fieldError(minPrice()) && fieldError(maxPrice()));
  await settle();
  check(fieldError(minPrice()) === 'Enter a price of 0 or more.' && fieldError(maxPrice()) === 'Enter a price of 0 or more.'
    && requests.length === 6, 'malformed and negative price bounds in a URL are rejected locally');

  buttons().find(button => button.textContent === 'Clear search and filters').click();
  await wait(() => requests.length === 7);
  check(!fieldError(minPrice()) && !fieldError(maxPrice()) && !requests[6].operations.some(([operation]) => ['gte', 'lte', 'or'].includes(operation)),
    'clearing the filters removes the errors and loads an unfiltered catalog');
  requests[6].finish({ data: [], count: 0 });
  root.querySelector('#back').click();
  await wait(() => fieldError(minPrice()) && fieldError(maxPrice()));
  await settle();
  check(requests.length === 7, 'back navigation restores and validates the previous price URL');
  document.title = 'Shop query checks passed';
} catch (error) {
  report.textContent = [...passed, `FAIL ${error.message}`].join('\n');
  document.title = 'Shop query checks FAILED';
}
