import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const workdir = join(root, '.stripe-checkout.local');
const supabaseDir = join(workdir, 'supabase');
const passwordPath = join(workdir, 'fixture-password');
const network = 'yard-sailor-stripe-local';
const apiUrl = 'http://127.0.0.1:55481';
const siteUrl = 'http://localhost:5175';
const stripeAccount = 'acct_1UfSmjIYMaO17f1Z';
const events = 'checkout.session.completed,checkout.session.expired';
const supabase = ['--yes', 'supabase@3.2.0', '--workdir', workdir];
const stripe = ['--yes', '@stripe/cli@1.55.15'];

function call(program, args, label, env = process.env) {
  try {
    return execFileSync(program, args, { cwd: root, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    throw new Error(`${label} failed. Check the isolated local stack and CLI installation.`);
  }
}

async function stageStack() {
  await mkdir(join(supabaseDir, 'migrations'), { mode: 0o700, recursive: true });
  await cp(join(root, 'supabase', 'local-checkout', 'baseline.sql'), join(supabaseDir, 'migrations', '202609060000_checkout_fixture.sql'));
  const migrations = join(root, 'supabase', 'migrations');
  for (const name of (await readdir(migrations)).filter(name => name.endsWith('.sql'))) {
    await cp(join(migrations, name), join(supabaseDir, 'migrations', name));
  }
  for (const name of ['_shared', 'create-checkout-session', 'manage-checkout', 'stripe-webhook']) {
    await cp(join(root, 'supabase', 'functions', name), join(supabaseDir, 'functions', name), {
      recursive: true,
      filter: path => !path.split('/').at(-1).startsWith('.env'),
    });
  }
  const functionConfig = await readFile(join(root, 'supabase', 'config.toml'), 'utf8');
  await writeFile(join(supabaseDir, 'config.toml'), `project_id = "${network}"

[api]
port = 55481

[db]
port = 55482
shadow_port = 55480
major_version = 17

[db.seed]
enabled = false

[studio]
enabled = false

[local_smtp]
enabled = false

[analytics]
enabled = false

[auth]
site_url = "${siteUrl}"
additional_redirect_urls = ["${siteUrl}/auth/callback"]
enable_signup = false

${functionConfig}`);
}

function localStatus() {
  const output = call('npx', [...supabase, 'status', '--output', 'env'], 'Reading local Supabase status');
  const local = Object.fromEntries([...output.matchAll(/^([A-Z_]+)="([^"\r\n]*)"\r?$/gm)].map(([, name, value]) => [name, value]));
  if (local.API_URL !== apiUrl || !local.ANON_KEY || !local.SERVICE_ROLE_KEY) throw new Error('The isolated local Supabase stack is required. Run prepare first.');
  return local;
}

function requireLoopbackBindings() {
  const containers = call('docker', ['ps', '--filter', `network=${network}`, '--format', '{{.Names}}'], 'Checking local stack containers').trim().split('\n');
  if (!containers.includes(`supabase_db_${network}`) || !containers.includes(`supabase_kong_${network}`)) {
    throw new Error('The isolated database and API gateway must both use the checkout network.');
  }
  for (const container of containers) {
    const ports = JSON.parse(call('docker', ['inspect', '--format', '{{json .NetworkSettings.Ports}}', container], 'Inspecting local network bindings'));
    if (Object.values(ports || {}).flat().some(port => port && !['127.0.0.1', '::1'].includes(port.HostIp))) {
      throw new Error('The checkout stack has a port bound outside loopback. Stop the stack and check the Docker network before connecting Stripe.');
    }
  }
}

async function prepare() {
  await stageStack();
  const names = call('docker', ['network', 'ls', '--format', '{{.Name}}'], 'Reading Docker networks').trim().split('\n');
  if (!names.includes(network)) {
    call('docker', ['network', 'create', '--opt', 'com.docker.network.bridge.host_binding_ipv4=127.0.0.1', network], 'Creating the loopback Docker network');
  }
  console.log('Starting the isolated Supabase stack. The first run downloads its containers.');
  call('npx', [...supabase, 'start', '--network-id', network, '--exclude', 'edge-runtime'], 'Starting local Supabase');
  try {
    requireLoopbackBindings();
  } catch (error) {
    call('npx', [...supabase, 'stop'], 'Stopping the misconfigured isolated stack');
    throw error;
  }
  const local = localStatus();
  await writeFile(passwordPath, randomBytes(18).toString('base64url'), { mode: 0o600, flag: 'wx' }).catch(error => {
    if (error.code !== 'EEXIST') throw error;
  });
  const password = await readFile(passwordPath, 'utf8');
  call(process.execPath, ['supabase/local-checkout/seed.mjs', '--url', apiUrl], 'Seeding synthetic checkout accounts', {
    ...process.env,
    SUPABASE_ANON_KEY: local.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: local.SERVICE_ROLE_KEY,
    YARD_CHECKOUT_FIXTURE_PASSWORD: password,
  });
  console.log(`Local checkout fixture ready. Buyer: buyer@yard-sailor.test. Seller: seller@yard-sailor.test. Synthetic password: ${password}`);
}

async function readTestKey(path) {
  if (!path || !isAbsolute(path)) throw new Error('Provide the absolute path to your private Yard Sailor sandbox key file.');
  const resolved = await realpath(path);
  const pathFromRoot = relative(await realpath(root), resolved);
  const info = await stat(resolved);
  if (!pathFromRoot.startsWith('../') || !info.isFile() || (info.mode & 0o077) !== 0) {
    throw new Error('Keep the key file outside this worktree with permissions 0600.');
  }
  const key = (await readFile(resolved, 'utf8')).trim();
  if (!/^sk_test_[A-Za-z0-9]+$/.test(key)) throw new Error('An existing Stripe sandbox secret key is required.');
  const response = await fetch('https://api.stripe.com/v1/account', {
    headers: { Authorization: `Bearer ${key}` },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok || (await response.json()).id !== stripeAccount) throw new Error('The key must belong to the Yard Sailor Stripe sandbox.');
  return key;
}

async function waitForWebhook() {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await fetch(`${apiUrl}/functions/v1/stripe-webhook`, { signal: AbortSignal.timeout(4000) });
      if (response.status === 405 && (await response.json()).error === 'Method not allowed.') return;
    } catch { /* The worker may still be starting. */ }
    await delay(1000);
  }
  throw new Error('The Stripe webhook function did not start on the isolated stack.');
}

async function connect(path) {
  const local = localStatus();
  requireLoopbackBindings();
  const key = await readTestKey(path);
  const stripeEnv = { ...process.env, STRIPE_API_KEY: key };
  const listener = ['listen', '--events-from', '@self', '--events', events, '--forward-to', `${apiUrl}/functions/v1/stripe-webhook`];
  const signingSecret = call('npx', [...stripe, ...listener, '--print-secret'], 'Getting the local Stripe signing secret', stripeEnv).trim();
  if (!/^whsec_[A-Za-z0-9]+$/.test(signingSecret)) throw new Error('Stripe did not return a local webhook signing secret.');
  const runtimeDir = await mkdtemp(join(workdir, 'edge-'));
  const envPath = join(runtimeDir, 'edge.env');
  await writeFile(envPath, `STRIPE_SECRET_KEY=${key}\nSTRIPE_WEBHOOK_SECRET=${signingSecret}\nAPP_SITE_URL=${siteUrl}\nSTRIPE_TEST_CHECKOUT_ENABLED=true\n`, { mode: 0o600, flag: 'wx' });

  const children = [];
  const start = (program, args, env = process.env) => {
    const child = spawn(program, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    children.push(child);
    return child;
  };
  let stopping = false;
  const finish = async code => {
    if (stopping) return;
    stopping = true;
    for (const child of children) {
      if (child.pid) { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* Already stopped. */ } }
    }
    await rm(runtimeDir, { recursive: true, force: true }).catch(() => {});
    process.exit(code);
  };
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void finish(0); });

  const watch = (child, name) => {
    const failed = () => {
      if (stopping) return;
      console.error(`${name} stopped. Local checkout is shutting down.`);
      void finish(1);
    };
    child.once('error', failed);
    child.once('exit', failed);
  };
  const edge = start('npx', [...supabase, 'functions', 'serve', '--network-id', network, '--env-file', envPath]);
  edge.stdout.resume();
  edge.stderr.resume();
  watch(edge, 'Edge Functions');
  try {
    await waitForWebhook();
  } catch (error) {
    console.error(error.message);
    await finish(1);
    return;
  }
  const forwarded = start('npx', [...stripe, ...listener], stripeEnv);
  const vite = start(process.execPath, ['node_modules/vite/bin/vite.js', '--configLoader', 'runner', '--host', 'localhost', '--port', '5175', '--strictPort'], {
    ...process.env, VITE_SUPABASE_URL: apiUrl, VITE_SUPABASE_ANON_KEY: local.ANON_KEY, VITE_ENABLE_PAYMENTS: 'true',
  });
  vite.stdout.pipe(process.stdout);
  vite.stderr.pipe(process.stderr);
  for (const output of [forwarded.stdout, forwarded.stderr]) {
    createInterface({ input: output }).on('line', line => {
      const delivery = line.match(/\[(\d{3})\]\s+POST\s+http:\/\/127\.0\.0\.1:55481\/functions\/v1\/stripe-webhook(?:\s+\[(evt_[A-Za-z0-9]+)\])?/);
      if (delivery) console.log(`Stripe webhook returned HTTP ${delivery[1]}${delivery[2] ? ` for ${delivery[2]}` : ''}.`);
    });
  }
  watch(forwarded, 'Stripe listener');
  watch(vite, 'Vite');
  console.log(`Starting the Yard Sailor sandbox checkout at ${siteUrl}.`);
}

try {
  const [action, path] = process.argv.slice(2);
  if (action === 'prepare') await prepare();
  else if (action === 'connect') await connect(path);
  else if (action === 'stop') {
    call('npx', [...supabase, 'stop'], 'Stopping the isolated Supabase stack');
    console.log('Isolated checkout stack stopped.');
  } else {
    console.log('Usage: npm run stripe:local -- prepare | connect /absolute/private/keyfile | stop');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
