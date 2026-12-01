import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { saleOverlapsLocalWindow } from '../src/utils/saleTime.js';
import { calculateDistanceMiles, hasValidCoordinates, readFinderLocation, rememberFinderLocation, requestUserLocation } from '../src/utils/location.js';

process.env.TZ = 'America/Los_Angeles';
const sunday = new Date('2026-11-08T10:00:00-08:00').getTime();
assert.equal(saleOverlapsLocalWindow({start_time:'2026-11-07T10:00:00-08:00', end_time:'2026-11-08T14:00:00-08:00'}, 'today', sunday), true);
assert.equal(saleOverlapsLocalWindow({start_time:'2026-11-08T13:00:00-08:00', end_time:'2026-11-08T15:00:00-08:00'}, 'weekend', sunday), true);
assert.equal(saleOverlapsLocalWindow({start_time:'2026-11-14T13:00:00-08:00', end_time:'2026-11-14T15:00:00-08:00'}, 'weekend', sunday), false);
assert.equal(saleOverlapsLocalWindow({start_time:'2026-11-07T10:00:00-08:00'}, 'today', sunday), true);
assert.equal(saleOverlapsLocalWindow({start_time:'invalid'}, 'today', sunday), false);
const overnight = {start_time:'2026-11-08T20:00:00-08:00'};
assert.equal(saleOverlapsLocalWindow(overnight, 'tomorrow', sunday), true);
assert.equal(saleOverlapsLocalWindow(overnight, 'week', sunday), true);
assert.equal(saleOverlapsLocalWindow(overnight, 'custom', sunday, '2026-11-09'), true);
assert.equal(saleOverlapsLocalWindow(overnight, 'custom', sunday, '2026-11-31'), false);
assert.equal(saleOverlapsLocalWindow({ ...overnight, end_time:'2026-11-09T00:00:00-08:00' }, 'tomorrow', sunday), false);
assert.equal(hasValidCoordinates(null, 0), false);
assert.equal(hasValidCoordinates('', 0), false);
assert.equal(calculateDistanceMiles(null, 0, 0, 0), null);

const sharedLocation = { latitude: 37.11, longitude: -122.27 };
const locationToken = rememberFinderLocation(sharedLocation, 'account-a', 1000);
assert.doesNotMatch(locationToken, /37\.11|-122\.27/);
assert.deepEqual(readFinderLocation(locationToken, 'account-a', 2000), sharedLocation);
assert.equal(readFinderLocation(locationToken, 'account-b', 2000), null);
assert.equal(readFinderLocation('another-token', 'account-a', 2000), null);
assert.equal(readFinderLocation(locationToken, 'account-a', 1000 + 5 * 60 * 1000), null);
const guestToken = rememberFinderLocation(sharedLocation, null, 3000);
assert.deepEqual(readFinderLocation(guestToken, null, 4000), sharedLocation);
assert.equal(readFinderLocation(guestToken, 'account-a', 4000), null);
assert.equal(readFinderLocation(locationToken, 'account-a', 4000), null);

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
let calls = 0;
let finish;
Object.defineProperty(globalThis, 'navigator', {configurable:true, value:{geolocation:{getCurrentPosition(success, failure) {
  calls++;
  finish = calls === 1 ? () => failure({code:3}) : () => success({coords:{latitude:37, longitude:-122}});
}}}});
try {
  const first = requestUserLocation();
  assert.equal(requestUserLocation(), first);
  finish();
  assert.equal(await first, null);
  const retry = requestUserLocation();
  finish();
  assert.deepEqual(await retry, {latitude:37, longitude:-122});
  assert.deepEqual(await requestUserLocation(), {latitude:37, longitude:-122});
  assert.equal(calls, 2);
  const refresh = requestUserLocation({refresh:true});
  finish();
  await refresh;
  assert.equal(calls, 3);
} finally {
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else delete globalThis.navigator;
}

const edit = await readFile(new URL('../src/pages/EditYardSale.jsx', import.meta.url), 'utf8');
const source = edit.match(/^  async function handleSubmit\(event\) \{[\s\S]*?^  \}/m)?.[0];
assert.ok(source, 'EditYardSale should have a submit handler');
let payload, lookupError = false, uploadCount = 0, updated = 0, navigated = 0, errorMessage;
const query = {eq:()=>query, select:()=>query, maybeSingle:async()=>({data:{id:'sale'},error:null})};
const startTime = '2026-11-08T18:00:21Z';
const endTime = '2026-11-08T20:00:47Z';
const context = {
  form:{id:'sale',title:'Fixture',description:'Details',images:[],address:'New address',start_time:startTime,end_time:endTime},
  original:{address:'Old address',start_time:startTime,end_time:endTime},
  edits:{address:'New address'}, hasChanges:true, id:'sale', ownerId:'host',
  routeIdRef:{current:'sale'}, photoField:{uploadPhotos:async uploadFile=>[await uploadFile({name:'new-photo.png'})]}, savingRef:{current:false},
  setSaving:()=>{}, setEdits:()=>{}, validateSale:()=>'', Date,
  geocodeAddress:async()=>{if (lookupError) throw new Error('Lookup failed'); return {latitude:37,longitude:-122};},
  uploadImage:async(_file,kind,owner)=>{assert.equal(kind,'yard-sales');assert.equal(owner,'host');uploadCount++;return 'https://images.example/new-photo.png';},
  supabase:{auth:{getUser:async()=>({data:{user:{id:'host'}}})},from:()=>({update:value=>{updated++;payload=value;return query;}})},
  navigate:()=>{navigated++;}, setMessage:message=>{errorMessage=message;}, console:{error:()=>{}},
  window:{dispatchEvent:()=>{}}, Event,
};
const submit = vm.runInNewContext(`${source}; handleSubmit`, context);
lookupError = true;
await submit({preventDefault(){}});
assert.equal(updated, 0);
assert.equal(uploadCount, 0);
assert.match(errorMessage, /Check the street, city, and ZIP code/);
lookupError = false;
await submit({preventDefault(){}});
assert.equal(updated, 1);
assert.equal(uploadCount, 1);
assert.equal(payload.address, 'New address');
assert.equal(payload.lat, 37);
assert.equal(payload.lng, -122);
assert.equal(payload.location, 'POINT(-122 37)');
assert.equal(Object.hasOwn(payload, 'start_time'), false);
assert.equal(Object.hasOwn(payload, 'end_time'), false);
assert.equal(payload.images[0], 'https://images.example/new-photo.png');
assert.equal(navigated, 1);
console.log('Marketplace regressions passed.');
