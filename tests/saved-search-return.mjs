import assert from "node:assert/strict";
import { readReturn, saveReturn } from "../src/lib/authFlow.js";
import { SEARCH_RETURN_PARAM, rememberSearchForSignIn, takeSearchAfterSignIn } from "../src/lib/savedSearchReturn.js";

function createStorage() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
}

const search = {
  latitude: 37.123456,
  longitude: -122.123456,
  location_label: "Private search location",
  date_filter: "custom",
  distance_filter: "25",
  sort_by: "farthest",
  custom_date: "2026-12-15",
};
const tab = createStorage();
const now = Date.now();
const returnPath = rememberSearchForSignIn(tab, search, now);
const parsedReturn = new URL(returnPath, "http://localhost");
const token = parsedReturn.searchParams.get(SEARCH_RETURN_PARAM);

assert.equal(parsedReturn.pathname, "/find-yard-sale");
assert.deepEqual([...parsedReturn.searchParams.keys()], [SEARCH_RETURN_PARAM]);
assert.match(token, /^[\da-f-]+$/);
assert.equal(returnPath.includes(String(search.latitude)), false);
assert.equal(returnPath.includes(String(search.longitude)), false);
assert.equal(returnPath.includes(encodeURIComponent(search.location_label)), false);

saveReturn(tab, returnPath);
assert.equal(readReturn(tab), returnPath, "the OAuth return path preserves only the token");
assert.equal(takeSearchAfterSignIn(createStorage(), token, now), null, "other tabs have no draft");
assert.equal(takeSearchAfterSignIn(tab, "unrelated-token", now), null);
assert.deepEqual(takeSearchAfterSignIn(tab, token, now), search, "sign-in restores all the filters");
assert.equal(takeSearchAfterSignIn(tab, token, now), null, "a draft can only be consumed once");

const expired = new URL(rememberSearchForSignIn(tab, search, now), "http://localhost").searchParams.get(SEARCH_RETURN_PARAM);
assert.equal(takeSearchAfterSignIn(tab, expired, now + 15 * 60 * 1000), null);
assert.equal(takeSearchAfterSignIn(tab, expired, now), null, "an expired draft was cleared");

const blocked = { setItem: () => { throw new Error("Storage unavailable"); } };
assert.equal(rememberSearchForSignIn(blocked, search, now), "/find-yard-sale");

console.log("Saved-search sign-in return checks passed.");
