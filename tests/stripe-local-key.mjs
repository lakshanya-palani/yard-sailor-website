import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chmod, mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readStripeTestKey } from '../scripts/stripe-local-key.mjs';

const directory = await mkdtemp(join(tmpdir(), 'yard-sailor-stripe-key-test-'));
const root = join(directory, 'checkout');
const functions = join(root, 'supabase', 'functions');
const envPath = join(functions, '.env');
const rawPath = join(directory, 'key');
const testKey = () => `sk_test_${randomBytes(16).toString('hex')}`;

try {
  await mkdir(functions, { recursive: true });
  await assert.rejects(readStripeTestKey(root), /supabase\/functions\/\.env/);

  const savedKey = testKey();
  const exportedKey = process.env.STRIPE_SECRET_KEY;
  const envContents = `# local function settings\nOTHER_OPTION=ignored\nSTRIPE_SECRET_KEY = "${savedKey}" # comment\n`;
  await writeFile(envPath, envContents, { mode: 0o600 });
  assert.equal(await readStripeTestKey(root), savedKey);
  assert.equal(process.env.STRIPE_SECRET_KEY, exportedKey);

  const rawKey = testKey();
  await writeFile(rawPath, `${rawKey}\n`, { mode: 0o600 });
  await chmod(rawPath, 0o400);
  assert.equal(await readStripeTestKey(root, rawPath), rawKey);
  await assert.rejects(readStripeTestKey(root, 'relative-key'), /absolute path/);
  await assert.rejects(readStripeTestKey(root, envPath), /outside this worktree/);

  await chmod(envPath, 0o640);
  await assert.rejects(readStripeTestKey(root), /permissions 0600 or 0400/);
  await chmod(envPath, 0o600);
  await writeFile(envPath, 'OTHER_OPTION=ignored\n');
  await assert.rejects(readStripeTestKey(root), /Set STRIPE_SECRET_KEY/);
  await writeFile(envPath, `STRIPE_SECRET_KEY=sk_live_${randomBytes(16).toString('hex')}\n`);
  await assert.rejects(readStripeTestKey(root), /existing Stripe sandbox secret key/);

  const target = join(directory, 'dotenv-target');
  await rename(envPath, target);
  await writeFile(target, envContents);
  await symlink(target, envPath);
  await assert.rejects(readStripeTestKey(root), /regular supabase\/functions\/\.env file/);

  const alias = join(directory, 'raw-alias');
  await symlink(rawPath, alias);
  await assert.rejects(readStripeTestKey(root, alias), /regular key file/);

  await rm(envPath);
  await writeFile(envPath, envContents, { mode: 0o600 });
  const externalFunctions = join(directory, 'other-functions');
  await rename(functions, externalFunctions);
  await symlink(externalFunctions, functions);
  await assert.rejects(readStripeTestKey(root), /regular supabase\/functions\/\.env file/);

  console.log('Stripe local credential loading passed with synthetic files.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
