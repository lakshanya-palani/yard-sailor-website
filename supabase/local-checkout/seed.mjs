import { createClient } from '@supabase/supabase-js';

const accounts = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    email: 'seller@yard-sailor.test',
    username: 'checkout_seller',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    email: 'buyer@yard-sailor.test',
    username: 'checkout_buyer',
  },
];

const products = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    title: 'Checkout test chair',
    price: 25.50,
    category: 'furniture',
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    title: 'Checkout cancellation test lamp',
    price: 14.00,
    category: 'home & kitchen',
  },
];

function localApiUrl(args) {
  if (args.length !== 2 || args[0] !== '--url') {
    throw new Error('Usage: node supabase/local-checkout/seed.mjs --url http://127.0.0.1:PORT');
  }

  const url = new URL(args[1]);
  if (
    url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    !url.port || url.pathname !== '/' || url.username || url.password || url.search || url.hash
  ) {
    throw new Error('The fixture requires an HTTP API URL on loopback with an explicit port.');
  }
  return url.origin;
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} before seeding the local checkout fixture.`);
  return value;
}

function check(error, action) {
  if (error) throw new Error(`${action} failed.`);
}

async function seed() {
  const url = localApiUrl(process.argv.slice(2));
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = requiredEnv('SUPABASE_ANON_KEY');
  const password = requiredEnv('YARD_CHECKOUT_FIXTURE_PASSWORD');
  const options = {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'error' }) },
  };
  const admin = createClient(url, serviceRoleKey, options);
  const anon = createClient(url, anonKey, options);

  const { data: fixture, error: markerError } = await admin.from('local_checkout_fixture')
    .select('name')
    .eq('name', 'yard-sailor-stripe')
    .maybeSingle();
  if (markerError || !fixture) {
    throw new Error('The target is missing the Yard Sailor checkout fixture baseline.');
  }

  for (const { id, email, username } of accounts) {
    const { data: existing, error: lookupError } = await admin.auth.admin.getUserById(id);
    if (lookupError && lookupError.status !== 404) check(lookupError, `Checking ${username}`);

    if (existing?.user) {
      if (existing.user.email !== email) throw new Error(`The fixture ID for ${username} is already in use.`);
    } else {
      const { error: createError } = await admin.auth.admin.createUser({
        id,
        email,
        password,
        email_confirm: true,
      });
      check(createError, `Creating ${username}`);
    }

    const { data: signIn, error: signInError } = await anon.auth.signInWithPassword({ email, password });
    if (signInError || signIn?.user?.id !== id) {
      throw new Error(`Could not sign in as ${username}. Use the original fixture password when reseeding.`);
    }
    const { error: profileError } = await admin.from('profiles').upsert(
      { id, email, username },
      { onConflict: 'id', ignoreDuplicates: true },
    );
    check(profileError, `Seeding the ${username} profile`);
  }

  const { error: productError } = await admin.from('products').upsert(
    products.map(product => ({
      ...product,
      user_id: accounts[0].id,
      description: 'Synthetic listing for the Yard Sailor Stripe sandbox.',
      condition: 'Good',
      pickup: true,
    })),
    { onConflict: 'id', ignoreDuplicates: true },
  );
  check(productError, 'Seeding the checkout test listings');

  console.log(`Local checkout fixture is ready. Sign in as ${accounts[1].email}.`);
  for (const { id, title } of products) console.log(`${title}: /products/${id}`);
}

try {
  await seed();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Unable to seed the checkout fixture.');
  process.exitCode = 1;
}
