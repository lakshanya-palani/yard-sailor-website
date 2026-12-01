// Actual upload helper + installed Supabase SDK; synthetic Auth, canvas and fetch only.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

const owner = 'fixture-owner';
const other = 'fixture-other';
const sessions = {
  [owner]: { access_token: 'fixture-owner-token', user: { id: owner } },
  [other]: { access_token: 'fixture-other-token', user: { id: other } },
};
let current = sessions[owner], sessionError = null, verifiedOwner = owner;
let afterVerification = () => {}, bitmapGate, bitmapStarted, optimizationFails = false, failNextUpload = false;
const requests = [], verifiedTokens = [], warnings = [];
const client = createClient('https://upload-fixture.supabase.co', 'public-placeholder', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: async (input, options) => {
    assert.equal(String(input), 'https://upload-fixture.supabase.co/functions/v1/secure-image-upload');
    requests.push({ headers: new Headers(options.headers), body: options.body });
    if (failNextUpload) {
      failNextUpload = false;
      return Response.json({ error: 'Synthetic rejection' }, { status: 503 });
    }
    return Response.json({ url: 'https://images.example/fixture.jpg' });
  } },
});
client.auth.getSession = async () => ({ data: { session: current }, error: sessionError });
client.auth.getUser = async token => {
  verifiedTokens.push(token);
  afterVerification();
  return { data: { user: { id: verifiedOwner } }, error: null };
};
const source = (await readFile(new URL('../src/lib/uploads.js', import.meta.url), 'utf8'))
  .replace(/^import .*;\s*$/gm, '').replace('export async function uploadImage', 'async function uploadImage');
const { uploadImage } = new Function('supabase', 'createImageBitmap', 'document', 'File', 'console', `${source}\nreturn { uploadImage };`)(
  client,
  async () => {
    bitmapStarted?.();
    if (bitmapGate) await bitmapGate;
    if (optimizationFails) throw new Error('Synthetic decoder failure');
    return { width: 100, height: 100, close() {} };
  },
  { createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob: done => done(new Blob(['webp'], { type: 'image/webp' })) }) },
  File,
  { warn: (...args) => warnings.push(args) },
);
const file = new File(['synthetic photo'.repeat(20)], 'fixture.png', { type: 'image/png' });
function reset() {
  current = sessions[owner]; sessionError = null; verifiedOwner = owner;
  afterVerification = () => {}; bitmapGate = undefined; bitmapStarted = undefined;
  optimizationFails = false; failNextUpload = false;
  requests.length = 0; verifiedTokens.length = 0; warnings.length = 0;
}

await assert.rejects(uploadImage(file, 'products'), /session has changed/);
assert.equal(requests.length, 0);

// The previous account's image must never reach the next account after processing.
let releaseBitmap, startBitmap;
bitmapGate = new Promise(resolve => { releaseBitmap = resolve; });
const started = new Promise(resolve => { startBitmap = resolve; });
bitmapStarted = startBitmap;
const switched = uploadImage(file, 'products', owner);
await started;
current = sessions[other];
releaseBitmap();
await assert.rejects(switched, /session has changed/);
assert.equal(requests.length, 0);
assert.equal(verifiedTokens.length, 0);
console.log('PASS an account switch during image optimization prevents any upload');

for (const invalid of [null, { user: { id: owner } }]) {
  reset(); current = invalid;
  await assert.rejects(uploadImage(file, 'avatars', owner), /session has changed/);
  assert.equal(requests.length, 0);
}
reset(); sessionError = new Error('Synthetic session failure');
await assert.rejects(uploadImage(file, 'avatars', owner), /session has changed/);
assert.equal(requests.length, 0);
reset(); verifiedOwner = other;
await assert.rejects(uploadImage(file, 'avatars', owner), /session has changed/);
assert.equal(requests.length, 0);
console.log('PASS missing, failed and mismatched sessions fail before image transmission');

// Invoke's fetch wrapper reads Auth again. Even if it sees B, A's verified token wins.
reset();
afterVerification = () => { current = sessions[other]; };
assert.equal(await uploadImage(file, 'products', owner), 'https://images.example/fixture.jpg');
assert.deepEqual(verifiedTokens, [sessions[owner].access_token]);
assert.equal(requests.length, 1);
assert.equal(requests[0].headers.get('authorization'), `Bearer ${sessions[owner].access_token}`);
assert.equal(requests[0].headers.get('x-upload-kind'), 'products');
assert.equal(requests[0].headers.get('content-type'), 'image/webp');
assert.equal(requests[0].body.type, 'image/webp');
console.log('PASS the installed SDK preserves the explicitly pinned verified owner token');

// A retry resolves a fresh session rather than caching an expired token.
reset();
failNextUpload = true;
await assert.rejects(uploadImage(file, 'yard-sales', owner), /Image upload failed/);
current = { access_token: 'fixture-refreshed-token', user: { id: owner } };
await uploadImage(file, 'yard-sales', owner);
assert.equal(requests.length, 2);
assert.equal(requests[1].headers.get('authorization'), 'Bearer fixture-refreshed-token');
reset(); optimizationFails = true;
await uploadImage(file, 'avatars', owner);
assert.equal(requests[0].body, file);
assert.equal(requests[0].headers.get('authorization'), `Bearer ${sessions[owner].access_token}`);
assert.deepEqual(warnings, [['Image optimization failed; using original.']]);
console.log('PASS refreshed-session retries and original-file fallback retain owner verification');
