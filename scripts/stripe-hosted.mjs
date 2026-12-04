// Sets up test checkout on the hosted Supabase project so `npm run dev` with
// VITE_ENABLE_PAYMENTS=true works without the local sandbox.
//
//   npm run stripe:hosted -- check                          read-only report
//   npm run stripe:hosted -- apply --secrets <file>         show the plan, change nothing
//   npm run stripe:hosted -- apply --secrets <file> --yes   apply migrations, secrets, functions
//
// Options: --ref <project ref> (default: the project in .env's VITE_SUPABASE_URL).
// Needs `npx supabase@3.2.0 login` with an account that can manage the project.
// The secrets file holds STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, APP_SITE_URL and
// STRIPE_TEST_CHECKOUT_ENABLED (see supabase/stripe.env.example). Keep it outside
// this repository. Values are checked here but never printed.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateConfiguration } from '../supabase/functions/_shared/checkout.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const CLI = ['--yes', 'supabase@3.2.0'];
const SECRET_NAMES = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'APP_SITE_URL', 'STRIPE_TEST_CHECKOUT_ENABLED'];
const FUNCTIONS = ['create-checkout-session', 'manage-checkout', 'stripe-webhook'];

// In order. `marker` is SQL that is true once the migration has been applied.
const MIGRATIONS = [
  { file: '202609070003_stripe_test_checkout.sql', marker: "to_regclass('public.checkout_orders') is not null" },
  { file: '202609080004_saved_products.sql', marker: "to_regclass('public.saved_products') is not null" },
  { file: '20261105022739_profile_privacy_repair.sql', marker: "to_regproc('public.profile_repair_verified_email') is not null" },
  { file: '20261105022740_checkout_recovery_protocol.sql', marker: "to_regprocedure('public.reserve_test_checkout_v2(uuid,uuid[],uuid,text)') is not null" },
  { file: '20261201000000_pickup_only_checkout.sql', marker: "coalesce(pg_get_functiondef(to_regprocedure('public.reserve_test_checkout_v2(uuid,uuid[],uuid,text)')) like '%pickup only%', false)" },
];
// Checkout builds on the cart and messages tables from these earlier migrations.
const PREREQUISITE = "to_regclass('public.cart_items') is not null and to_regclass('public.conversations') is not null";

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = { command, yes: false };
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--yes') options.yes = true;
    else if (rest[i] === '--ref') options.ref = rest[++i];
    else if (rest[i] === '--secrets') options.secrets = rest[++i];
    else fail(`Unknown option: ${rest[i]}`);
  }
  return options;
}

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

function projectRef(explicit) {
  if (explicit) return explicit;
  const env = existsSync(join(root, '.env')) ? readFileSync(join(root, '.env'), 'utf8') : '';
  const match = env.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?https:\/\/([a-z0-9]+)\.supabase\.co/m);
  if (!match) fail('Pass --ref <project ref>, or set VITE_SUPABASE_URL in .env.');
  return match[1];
}

function supabase(args, { quiet = false } = {}) {
  const result = spawnSync('npx', [...CLI, ...args], { cwd: root, encoding: 'utf8', stdio: quiet ? 'pipe' : ['inherit', 'pipe', 'pipe'] });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  if (result.status !== 0) {
    const hint = /login|access token|unauthori[sz]ed|forbidden|permission/i.test(output)
      ? '\nSign in with an account that can manage this project: npx supabase@3.2.0 login'
      : '';
    const detail = output.match(/"message":"([^"]+)"/)?.[1] || output.trim().split('\n').slice(-6).join('\n');
    fail(`Supabase CLI failed: supabase ${args.slice(0, 2).join(' ')}\n${detail}${hint}`);
  }
  return output;
}

function readState(ref) {
  const columns = [`'prereq=' || (${PREREQUISITE})::text`, ...MIGRATIONS.map((m, i) => `'m${i}=' || (${m.marker})::text`)];
  const output = supabase(['db', 'query', `--remote=${ref}`, '--read-only', `select ${columns.join(" || ';' || ")} as state`], { quiet: true });
  const flag = key => {
    const match = output.match(new RegExp(`${key}=(true|false)`));
    if (!match) fail(`Could not read the database state from:\n${output.slice(-400)}`);
    return match[1] === 'true';
  };
  const secretList = supabase(['secrets', 'list', `--remote=${ref}`], { quiet: true });
  const functionList = supabase(['functions', 'list', `--remote=${ref}`], { quiet: true });
  return {
    prerequisite: flag('prereq'),
    migrations: MIGRATIONS.map((m, i) => ({ ...m, applied: flag(`m${i}`) })),
    secrets: SECRET_NAMES.map(name => ({ name, set: new RegExp(`\\b${name}\\b`).test(secretList) })),
    functions: FUNCTIONS.map(name => ({ name, deployed: new RegExp(`\\b${name}\\b`).test(functionList) })),
  };
}

function frontendFlag() {
  const env = existsSync(join(root, '.env')) ? readFileSync(join(root, '.env'), 'utf8') : '';
  return /^\s*VITE_ENABLE_PAYMENTS\s*=\s*["']?true["']?\s*$/m.test(env);
}

function report(ref, state) {
  const mark = ok => (ok ? 'yes' : 'NO ');
  console.log(`\nHosted project ${ref}`);
  console.log(`  ${mark(state.prerequisite)}  cart and messages tables (required first)`);
  for (const m of state.migrations) console.log(`  ${mark(m.applied)}  migration ${m.file}`);
  for (const s of state.secrets) console.log(`  ${mark(s.set)}  secret ${s.name}`);
  for (const f of state.functions) console.log(`  ${mark(f.deployed)}  function ${f.name}`);
  console.log(`  ${mark(frontendFlag())}  VITE_ENABLE_PAYMENTS=true in this checkout's .env`);
  console.log(`\nStripe webhook destination (Workbench > Webhooks, events checkout.session.completed and checkout.session.expired):`);
  console.log(`  https://${ref}.supabase.co/functions/v1/stripe-webhook`);
}

// Checks the secrets file without printing any value.
function checkSecretsFile(path) {
  const file = resolve(path);
  if (!existsSync(file)) fail(`Secrets file not found: ${file}`);
  if (!relative(root, file).startsWith('..')) fail('Keep the secrets file outside this repository so it cannot be committed.');
  if (process.platform !== 'win32' && (statSync(file).mode & 0o077)) fail(`Only you should be able to read the secrets file. Run: chmod 600 ${file}`);
  const values = Object.fromEntries(readFileSync(file, 'utf8').split('\n')
    .map(line => line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean)
    .map(([, name, value]) => [name, value.replace(/^["']|["']$/g, '')]));
  const extra = Object.keys(values).filter(name => !SECRET_NAMES.includes(name));
  if (extra.length) fail(`The secrets file should hold only ${SECRET_NAMES.join(', ')}. Remove: ${extra.join(', ')}`);
  const missing = SECRET_NAMES.filter(name => !values[name]);
  if (missing.length) fail(`The secrets file is missing: ${missing.join(', ')}`);
  try { validateConfiguration(values); } catch (error) { fail(`Secrets file: ${error.message}`); }
  if (!['true', 'false'].includes(values.STRIPE_TEST_CHECKOUT_ENABLED)) fail('STRIPE_TEST_CHECKOUT_ENABLED must be true or false.');
  return { file, siteUrl: values.APP_SITE_URL, enabled: values.STRIPE_TEST_CHECKOUT_ENABLED === 'true' };
}

function apply(ref, options, state) {
  if (!state.prerequisite) fail('The cart and messages migrations (202609070001, 202609070002) are not on this project. Apply those first; see supabase/HARDENING.md.');
  const secrets = options.secrets ? checkSecretsFile(options.secrets) : null;
  const pending = state.migrations.filter(m => !m.applied);
  const missingSecrets = state.secrets.filter(s => !s.set).map(s => s.name);
  if (!secrets && missingSecrets.length) fail(`These secrets are not set yet: ${missingSecrets.join(', ')}. Pass --secrets <file>.`);

  console.log('\nPlan:');
  for (const m of pending) console.log(`  apply migration ${m.file}`);
  if (!pending.length) console.log('  migrations: all applied');
  if (secrets) console.log(`  set the 4 checkout secrets (APP_SITE_URL ${secrets.siteUrl}, checkout ${secrets.enabled ? 'enabled' : 'disabled'})`);
  console.log(`  deploy ${FUNCTIONS.join(', ')}`);
  if (pending.some(m => m.file.includes('recovery_protocol')) && state.functions.some(f => f.deployed)) {
    console.log('\nOlder checkout functions are live. Set STRIPE_TEST_CHECKOUT_ENABLED=false and let open checkouts finish first (supabase/STRIPE_TESTING.md, "Recovery protocol rollout").');
  }
  console.log('\nThis project holds real users and listings. A test payment marks a listing sold and locks it.');
  if (!options.yes) {
    console.log('Nothing was changed. Run again with --yes to apply.');
    return false;
  }

  for (const m of pending) {
    console.log(`\nApplying ${m.file}`);
    supabase(['db', 'query', `--remote=${ref}`, '--yes', '--file', join('supabase', 'migrations', m.file)]);
  }
  if (secrets) {
    console.log('\nSetting checkout secrets');
    supabase(['secrets', 'set', `--remote=${ref}`, '--yes', '--env-file', secrets.file]);
  }
  console.log('\nDeploying checkout functions');
  supabase(['functions', 'deploy', 'create-checkout-session', 'manage-checkout', `--remote=${ref}`, '--use-api', '--yes']);
  // Stripe signs webhook calls; they carry no Supabase login.
  supabase(['functions', 'deploy', 'stripe-webhook', `--remote=${ref}`, '--use-api', '--no-verify-jwt', '--yes']);
  return true;
}

const options = parseArgs(process.argv.slice(2));
if (!['check', 'apply'].includes(options.command)) {
  fail('Usage: npm run stripe:hosted -- check | apply --secrets <file> [--yes] [--ref <project ref>]');
}
const ref = projectRef(options.ref);
const state = readState(ref);
report(ref, state);
if (options.command === 'apply' && apply(ref, options, state)) {
  report(ref, readState(ref));
  console.log('\nThen: set VITE_ENABLE_PAYMENTS=true in .env and run npm run dev.');
}
