import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { loadMessagePage } from '../src/lib/messageHistory.js';

const conversation = '00000000-0000-4000-8000-000000000001';
const makeMessage = number => ({
  id: `10000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
  // Three messages can share an exact timestamp, including at page boundaries.
  created_at: `2026-01-01T10:00:00.${String(Math.floor(number / 3)).padStart(6, '0')}+00:00`,
});
const messages = Array.from({ length: 1213 }, (_, index) => makeMessage(index + 1));
function compare(first, second) {
  if (first.created_at !== second.created_at) return first.created_at < second.created_at ? -1 : 1;
  return first.id < second.id ? -1 : first.id === second.id ? 0 : 1;
}

const queries = [];
const client = createClient('https://message-fixture.supabase.co', 'public-placeholder', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: {
    fetch: async input => {
      const url = new URL(input);
      assert.equal(url.pathname, '/rest/v1/messages');
      assert.equal(url.searchParams.get('conversation_id'), `eq.${conversation}`);
      const limit = Number(url.searchParams.get('limit'));
      assert.equal(limit, 101);
      const order = url.searchParams.get('order');
      assert.ok(order === 'created_at.asc,id.asc' || order === 'created_at.desc,id.desc');
      const descending = order === 'created_at.desc,id.desc';
      const filter = url.searchParams.get('or');
      let window = messages;
      if (filter) {
        const match = filter.match(/^\(created_at\.(lt|gt)\.([^,]+),and\(created_at\.eq\.\2,id\.\1\.([\da-f-]+)\)\)$/);
        assert.ok(match, 'Use both raw timestamp and ID in the cursor');
        const [, operator, created_at, id] = match;
        const comparison = operator === 'lt' ? -1 : 1;
        window = messages.filter(message => compare(message, { created_at, id }) === comparison);
      }
      queries.push({ filter, order });
      return Response.json((descending ? [...window].reverse() : window).slice(0, Math.min(limit, 1000)));
    },
  },
});

let page = await loadMessagePage(client, conversation);
assert.deepEqual(page.rows, messages.slice(-100));
let history = page.rows;
while (page.hasMore) {
  page = await loadMessagePage(client, conversation, { before: history[0] });
  history = [...page.rows, ...history];
}
assert.deepEqual(history, messages);
assert.equal(queries.length, 13);

const knownNewest = history.at(-1);
for (let number = 1214; number <= 1423; number++) messages.push(makeMessage(number));
let after = knownNewest;
const appended = [];
do {
  page = await loadMessagePage(client, conversation, { after });
  appended.push(...page.rows);
  after = page.rows.at(-1);
} while (page.hasMore);
assert.deepEqual(appended, messages.slice(history.length));
assert.deepEqual([...history, ...appended], messages);
console.log('Message history pages retain all rows across the response cap and shared timestamps.');
