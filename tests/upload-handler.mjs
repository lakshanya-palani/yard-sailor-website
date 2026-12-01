// Exercise the actual Edge Function request handler with isolated service adapters.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithOxc } from 'vite';
import { boundedBody, MAX_BYTES } from '../supabase/functions/secure-image-upload/image.js';
let source=await readFile(new URL('../supabase/functions/secure-image-upload/index.ts',import.meta.url),'utf8');
const bundledOrigins=JSON.parse(await readFile(new URL('../supabase/functions/secure-image-upload/allowed-origins.json',import.meta.url),'utf8'));
source=source.replace(/^import .*;\n/gm,'').replace(/const wasm =[\s\S]*?configureLimits\(magick\);/,'');
const {code}=await transformWithOxc(source,'index.ts');
let handler; let budget=true; let storageOrigin='https://storage.example'; const stored=[]; const records=[];
const admin={auth:{getUser:async token=>token==='valid'?{data:{user:{id:'owner-uuid'}},error:null}:{data:{user:null},error:{}}},rpc:async()=>({data:budget,error:null}),storage:{from:()=>({upload:async(path,bytes,options)=>{stored.push({path,bytes,options});return {error:null};},getPublicUrl:path=>({data:{publicUrl:`${storageOrigin}/storage/v1/object/public/validated-images/${path}`}}),remove:async()=>({error:null})})},from:()=>({insert:async value=>{records.push(value);return {error:null};}})};
async function makeHandler(config, fallback=bundledOrigins, publicOrigin=undefined) {
  let result;
  const Deno={env:{get:key=>key==='ALLOWED_ORIGINS'?config:key==='UPLOAD_PUBLIC_ORIGIN'?publicOrigin:'server-only'},serve:fn=>{result=fn;}};
  await new Function('createClient','boundedBody','reencodeImage','magick','Deno','bundledOrigins',code)(()=>admin,boundedBody,()=>new Uint8Array([255,216,255]),{},Deno,fallback);
  return result;
}
handler=await makeHandler('https://yardsailor.example');
const request=(token,origin='https://yardsailor.example',body=new Uint8Array([1]),kind='avatars')=>new Request('https://edge.example',{method:'POST',headers:{...(token?{authorization:`Bearer ${token}`} : {}),origin,'x-upload-kind':kind},body});
assert.deepEqual(bundledOrigins,['http://localhost:5174']);
const fallbackHandler=await makeHandler(undefined);
assert.equal((await fallbackHandler(request(null,'http://localhost:5174'))).status,401);
assert.equal((await fallbackHandler(request(null,'http://localhost:5173'))).status,403);
const localSandboxOrigin = 'http://localhost:5175';
const sandboxHandler = await makeHandler(localSandboxOrigin);
const sandboxPreflight = await sandboxHandler(new Request('https://edge.example', {
  method: 'OPTIONS',
  headers: { origin: localSandboxOrigin },
}));
assert.equal(sandboxPreflight.status, 204);
assert.equal(sandboxPreflight.headers.get('access-control-allow-origin'), localSandboxOrigin);
assert.equal((await sandboxHandler(request(null, 'http://localhost:5174'))).status, 403);
assert.equal((await handler(request(null,'http://localhost:5174'))).status,403);
assert.equal((await handler(request(null,'https://sub.yardsailor.example'))).status,403);
assert.equal((await handler(request(null,'https://yardsailor.example.evil'))).status,403);
for (const invalid of ['', 'https://yardsailor.example/', 'https://yardsailor.example/path', 'https://yardsailor.example?x=1', 'https://yardsailor.example#x', 'https://user@yardsailor.example', 'https://*.example', 'null', 'https://EXAMPLE.com', 'https://example.com:443', ' https://example.com', 'https://example.com,']) {
  const invalidHandler=await makeHandler(invalid);
  assert.equal((await invalidHandler(request(null,'http://localhost:5174'))).status,503,`invalid config: ${invalid}`);
}
for (const invalidFallback of [[], ['http://localhost:5174/'], ['http://localhost:5174', null], null]) {
  const invalidHandler=await makeHandler(undefined,invalidFallback);
  assert.equal((await invalidHandler(request(null,'http://localhost:5174'))).status,503);
}
const multiple=await makeHandler('https://yardsailor.example,http://localhost:5174');
assert.equal((await multiple(request(null,'http://localhost:5174'))).status,401);
assert.equal((await handler(request(null))).status,401);
assert.equal((await handler(request('forged'))).status,401);
assert.equal((await handler(request('valid','https://evil.example'))).status,403);
assert.equal((await handler(request('valid',undefined,undefined,'../../evil'))).status,400);
budget=false;assert.equal((await handler(request('valid'))).status,429);budget=true;
assert.equal((await handler(request('valid',undefined,new Uint8Array(MAX_BYTES+1)))).status,400);
const response=await handler(request('valid')); assert.equal(response.status,200);
assert.equal(stored.length,1);assert.match(stored[0].path,/^owner-uuid\/avatars\/[0-9a-f-]{36}\.jpg$/);
assert.equal(stored[0].options.contentType,'image/jpeg');assert.equal(stored[0].options.upsert,false);assert.equal(records[0].user_id,'owner-uuid');
assert.equal(response.headers.get('x-content-type-options'),'nosniff');
const hostedUrl = `https://storage.example/storage/v1/object/public/validated-images/${stored[0].path}`;
assert.equal((await response.json()).url, hostedUrl);
assert.equal(records[0].url, hostedUrl);

const localApiOrigin = 'http://127.0.0.1:55481';
storageOrigin = 'http://kong:8000';
const publicHandler = await makeHandler(localSandboxOrigin, bundledOrigins, localApiOrigin);
const publicResponse = await publicHandler(request('valid', localSandboxOrigin));
assert.equal(publicResponse.status, 200);
const publicUrl = (await publicResponse.json()).url;
assert.equal(publicUrl, `${localApiOrigin}/storage/v1/object/public/validated-images/${stored[1].path}`);
assert.equal(records[1].url, publicUrl);
assert.equal(new URL(publicUrl).origin, localApiOrigin);

for (const invalid of ['', 'http://127.0.0.1:55481/', 'https://example.test/path', 'https://example.test?x=1', 'https://example.test#x', 'https://user:pass@example.test', 'ftp://example.test', 'https://*.example.test', 'null', 'https://EXAMPLE.test', 'https://example.test:443', ' http://127.0.0.1:55481', 'https://example.test,https://other.test']) {
  const beforeStored = stored.length, beforeRecords = records.length;
  const invalidHandler = await makeHandler(localSandboxOrigin, bundledOrigins, invalid);
  assert.equal((await invalidHandler(request('valid', localSandboxOrigin))).status, 503);
  assert.equal(stored.length, beforeStored);
  assert.equal(records.length, beforeRecords);
}
console.log('PASS Edge handler auth, CORS, category, rate/size limits, generated object keys, JPEG content type, owner registration');
console.log('PASS public-origin override returns and registers the reachable URL; hosted fallback and invalid-config rejection hold');
