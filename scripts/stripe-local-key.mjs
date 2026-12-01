import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { parseEnv } from 'node:util';

export async function readStripeTestKey(root, override) {
  const message = override === undefined
    ? 'Use a regular supabase/functions/.env file owned by you with permissions 0600 or 0400.'
    : 'Provide an absolute path outside this worktree to a regular key file owned by you with permissions 0600 or 0400.';
  let contents;
  try {
    const repo = await realpath(root);
    const path = override ?? join(repo, 'supabase', 'functions', '.env');
    if (!isAbsolute(path) || typeof constants.O_NOFOLLOW !== 'number') throw new Error();

    const folder = await realpath(dirname(path));
    const filePath = join(folder, basename(path));
    if (override === undefined) {
      if (folder !== dirname(path)) throw new Error();
    } else {
      const fromRepo = relative(repo, filePath);
      if (fromRepo !== '..' && !fromRepo.startsWith(`..${sep}`) && !isAbsolute(fromRepo)) throw new Error();
    }

    // Reject final symlinks at open time and check the very same file before reading.
    const file = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await file.stat();
      const mode = info.mode & 0o7777;
      if (!info.isFile() || info.uid !== process.getuid?.() || (mode !== 0o600 && mode !== 0o400)) throw new Error();
      contents = await file.readFile('utf8');
    } finally {
      await file.close();
    }
  } catch {
    throw new Error(message);
  }

  let key;
  try {
    key = override === undefined ? parseEnv(contents).STRIPE_SECRET_KEY : contents.trim();
  } catch {
    throw new Error('Could not parse supabase/functions/.env. Set STRIPE_SECRET_KEY in dotenv format.');
  }
  if (!/^sk_test_[A-Za-z0-9]+$/.test(key ?? '')) {
    throw new Error(override === undefined
      ? 'Set STRIPE_SECRET_KEY to an existing Stripe sandbox secret key in supabase/functions/.env.'
      : 'The key file must contain only an existing Stripe sandbox secret key.');
  }
  return key;
}
