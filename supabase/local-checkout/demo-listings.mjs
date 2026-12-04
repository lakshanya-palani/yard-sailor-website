// Copies the current public listings into the isolated checkout stack so a
// sandbox demo shows real titles, photos, and prices. It reads the hosted
// project with the public anon key and writes only to the local stack. It also
// adds the hosted-only tables from hosted-tables.sql so every account page loads.
// Usage: node supabase/local-checkout/demo-listings.mjs [--reset]
//   --reset  also clears sandbox carts, orders, and the synthetic test listings.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const workdir = join(root, '.stripe-checkout.local');
const localApi = 'http://127.0.0.1:55481';
const network = 'yard-sailor-stripe-local';
const seller = { id: '10000000-0000-4000-8000-000000000001', username: 'maple_street_finds' };
const buyer = { id: '10000000-0000-4000-8000-000000000002', username: 'jordan_k' };
const syntheticListings = ['20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002'];
const fields = 'id,title,description,price,image_urls,category,condition,brand,pickup,shipping,created_at';

function hostedProject() {
  const env = Object.fromEntries(readFileSync(join(root, '.env'), 'utf8').split('\n')
    .map(line => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean)
    .map(([, name, value]) => [name, value.replace(/^["']|["']$/g, '')]));
  const url = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.');
  return { url, key };
}

function localServiceKey() {
  const output = execFileSync('npx', ['--yes', 'supabase@3.2.0', '--workdir', workdir, 'status', '--output', 'env'], { cwd: root, encoding: 'utf8' });
  const status = Object.fromEntries([...output.matchAll(/^([A-Z_]+)="([^"\r\n]*)"\r?$/gm)].map(([, name, value]) => [name, value]));
  if (status.API_URL !== localApi || !status.SERVICE_ROLE_KEY) throw new Error('Start the sandbox first: npm run stripe:local -- prepare');
  return status.SERVICE_ROLE_KEY;
}

function sql(statement) {
  execFileSync('docker', ['exec', `supabase_db_${network}`, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-c', statement], { encoding: 'utf8' });
}

const options = { auth: { autoRefreshToken: false, persistSession: false } };
const source = hostedProject();
const hosted = createClient(source.url, source.key, options);
localServiceKey(); // Confirms the isolated stack is the one running.
execFileSync('docker', ['exec', '-i', `supabase_db_${network}`, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'],
  { input: readFileSync(join(root, 'supabase', 'local-checkout', 'hosted-tables.sql')), stdio: ['pipe', 'ignore', 'pipe'] });

const { data: listings, error } = await hosted.from('products').select(fields).order('created_at', { ascending: false }).limit(24);
if (error) throw new Error(`Reading the hosted listings failed: ${error.message}`);
if (!listings.length) throw new Error('The hosted project has no listings to copy.');
const { data: yardSales, error: salesError } = await hosted.from('sales')
  .select('id,title,description,address,images,start_time,end_time,status,lat,lng')
  .in('status', ['upcoming', 'live']).gte('end_time', new Date().toISOString()).order('start_time').limit(24);
if (salesError) throw new Error(`Reading the hosted yard sales failed: ${salesError.message}`);

if (process.argv.includes('--reset')) {
  sql(`begin;
    delete from public.cart_items;
    delete from public.checkout_inventory;
    delete from public.checkout_order_items;
    delete from public.checkout_webhook_events;
    delete from public.checkout_orders;
    delete from public.saved_products;
    delete from public.messages;
    delete from public.conversations;
    delete from public.yard_sale_notifications;
    delete from public.saved_searches;
    delete from public.products where id in (${syntheticListings.map(id => `'${id}'`).join(',')});
    commit;`);
  console.log('Cleared sandbox carts, orders, saved items, messages, and the synthetic test listings.');
}

const literal = value => `'${String(value).replace(/'/g, "''")}'`;
const rows = listings.map(listing => ({ ...listing, user_id: seller.id }));
sql(`begin;
  update public.profiles set username = ${literal(seller.username)} where id = ${literal(seller.id)};
  update public.profiles set username = ${literal(buyer.username)} where id = ${literal(buyer.id)};
  insert into public.products (id, user_id, title, description, price, image_urls, category, condition, brand, pickup, shipping, created_at)
  select id, user_id, title, description, price, image_urls, category, condition, brand, pickup, shipping, created_at
  from jsonb_populate_recordset(null::public.products, ${literal(JSON.stringify(rows))}::jsonb)
  on conflict (id) do update set user_id = excluded.user_id, title = excluded.title, description = excluded.description,
    price = excluded.price, image_urls = excluded.image_urls, category = excluded.category, condition = excluded.condition,
    brand = excluded.brand, pickup = excluded.pickup, shipping = excluded.shipping, created_at = excluded.created_at
    where not exists (select 1 from public.checkout_inventory i where i.product_id = products.id);
  insert into public.sales (id, host_id, title, description, address, images, start_time, end_time, status, lat, lng)
  select id, host_id, title, description, address, images, start_time, end_time, status, lat, lng
  from jsonb_populate_recordset(null::public.sales, ${literal(JSON.stringify(yardSales.map(sale => ({ ...sale, host_id: seller.id }))))}::jsonb)
  on conflict (id) do update set host_id = excluded.host_id, title = excluded.title, description = excluded.description,
    address = excluded.address, images = excluded.images, start_time = excluded.start_time, end_time = excluded.end_time,
    status = excluded.status, lat = excluded.lat, lng = excluded.lng;
  commit;`);

console.log(`Copied ${listings.length} listings and ${yardSales.length} upcoming yard sales into the sandbox, sold by ${seller.username}. Buyer: ${buyer.username}.`);
for (const { id, title } of listings) console.log(`  ${title}: http://localhost:5175/products/${id}`);
