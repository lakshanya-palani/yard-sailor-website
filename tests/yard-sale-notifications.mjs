import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { loadYardSaleNotifications, UNREAD_PAGE_SIZE } from "../src/lib/yardSaleNotifications.js";

function notification(userId, index, read) {
  return {
    id: `${userId}-${read ? "read" : "unread"}-${String(index).padStart(2, "0")}`,
    sale_id: `sale-${index}`,
    user_id: userId,
    created_at: new Date(Date.UTC(2026, 10, index, read ? 18 : 12)).toISOString(),
    read_at: read ? "2026-12-02T12:00:00Z" : null,
    sales: { title: `Fixture sale ${index}` },
  };
}

const rows = [
  ...Array.from({ length: 26 }, (_, index) => notification("alice", index + 1, false)),
  ...Array.from({ length: 25 }, (_, index) => notification("alice", index + 27, true)),
  notification("bob", 52, false),
  notification("bob", 53, true),
];
const requests = [];
const client = createClient("https://notifications.invalid", "fixture-key", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: async (url, init) => {
    const { pathname, searchParams } = new URL(url);
    assert.equal(pathname, "/rest/v1/yard_sale_notifications");
    assert.equal(searchParams.get("order"), "created_at.desc,id.desc");
    const user = searchParams.get("user_id");
    const status = searchParams.get("read_at");
    const offset = Number(searchParams.get("offset"));
    const limit = Number(searchParams.get("limit"));
    const countRequested = new Headers(init.headers).get("Prefer") === "count=exact";
    assert.ok(limit > 0 && limit <= UNREAD_PAGE_SIZE, "each request limits the returned rows");
    assert.equal(countRequested, status === "is.null");
    requests.push({ user, status, offset });

    const matchingRows = rows.filter(row => `eq.${row.user_id}` === user && (row.read_at ? "not.is.null" : "is.null") === status)
      .sort((first, second) => second.created_at.localeCompare(first.created_at) || second.id.localeCompare(first.id));
    if (offset > 0 && offset >= matchingRows.length) {
      return Response.json({ code: "PGRST103", message: "Requested range is outside the available rows" }, { status: 416 });
    }

    const page = matchingRows.slice(offset, offset + limit);
    const headers = countRequested ? { "Content-Range": `${offset}-${offset + page.length - 1}/${matchingRows.length}` } : {};
    return Response.json(page, { headers });
  } },
});

const first = await loadYardSaleNotifications(client, "alice", 0);
assert.equal(first.unreadCount, 26, "unread count includes older alerts outside the recent rows and the current page");
assert.equal(first.unread.length, UNREAD_PAGE_SIZE);
assert.equal(first.recent.length, 20);
assert.ok(first.recent.every(item => item.created_at > first.unread[0].created_at));
assert.ok(first.unread.every(item => item.user_id === "alice" && item.read_at === null));
assert.ok(first.recent.every(item => item.user_id === "alice" && item.read_at));

const next = await loadYardSaleNotifications(client, "alice", 1);
assert.equal(next.unreadCount, 26);
assert.equal(next.unread.length, 6);
assert.equal(next.unread.at(-1).id, "alice-unread-01");
assert.ok(!next.unread.some(item => first.unread.some(other => other.id === item.id)));

const nextAccount = await loadYardSaleNotifications(client, "bob", 0);
assert.equal(nextAccount.unreadCount, 1);
assert.equal(nextAccount.unread[0].id, "bob-unread-52");
assert.equal(nextAccount.recent[0].id, "bob-read-53");
assert.ok(requests.every(({ user }) => user === "eq.alice" || user === "eq.bob"));

rows.filter(item => item.user_id === "alice" && item.read_at === null).slice(0, 8)
  .forEach(item => { item.read_at = "2026-12-03T12:00:00Z"; });
const recovered = await loadYardSaleNotifications(client, "alice", 1);
assert.equal(recovered.page, 0, "an obsolete page falls back to the first page after reads elsewhere");
assert.equal(recovered.unreadCount, 18);
assert.equal(recovered.unread.length, 18);

console.log("Yard sale notification pagination and account scope checks passed.");
