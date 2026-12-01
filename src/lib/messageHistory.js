const PAGE_SIZE = 100;

export async function loadMessagePage(client, conversationId, { before, after } = {}) {
  const ascending = Boolean(after);
  const cursor = before || after;
  let query = client.from('messages').select('id,conversation_id,sender_id,body,created_at')
    .eq('conversation_id', conversationId);

  if (cursor) {
    const operator = ascending ? 'gt' : 'lt';
    const { created_at: time, id } = cursor;
    query = query.or(`created_at.${operator}.${time},and(created_at.eq.${time},id.${operator}.${id})`);
  }

  const { data, error } = await query.order('created_at', { ascending }).order('id', { ascending }).limit(PAGE_SIZE + 1);
  if (error) throw error;
  const messages = data || [];
  const rows = messages.slice(0, PAGE_SIZE);
  return { rows: ascending ? rows : rows.reverse(), hasMore: messages.length > PAGE_SIZE };
}
