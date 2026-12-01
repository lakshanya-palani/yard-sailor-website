export const UNREAD_PAGE_SIZE = 20;
const RECENT_LIMIT = 20;
const FIELDS = "id, sale_id, created_at, read_at, sales(title)";

export async function loadYardSaleNotifications(client, userId, page) {
  function unreadPage(index) {
    const start = index * UNREAD_PAGE_SIZE;
    return client.from("yard_sale_notifications")
      .select(FIELDS, { count: "exact" })
      .eq("user_id", userId)
      .is("read_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + UNREAD_PAGE_SIZE - 1);
  }

  const [requested, recent] = await Promise.all([
    unreadPage(page),
    client.from("yard_sale_notifications")
      .select(FIELDS)
      .eq("user_id", userId)
      .not("read_at", "is", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(RECENT_LIMIT),
  ]);

  // Reading or deleting alerts elsewhere can remove the last page.
  const pageRemoved = page > 0 && (requested.error?.code === "PGRST103" || !requested.error && !requested.data?.length);
  const unread = pageRemoved ? await unreadPage(0) : requested;
  if (unread.error) throw unread.error;
  if (recent.error) throw recent.error;
  if (unread.count == null) throw new Error("The unread notification count is unavailable.");

  const unreadRows = unread.data ?? [];
  const unreadIds = new Set(unreadRows.map(item => item.id));
  return {
    page: pageRemoved ? 0 : page,
    unread: unreadRows,
    unreadCount: unread.count,
    recent: (recent.data ?? []).filter(item => !unreadIds.has(item.id)),
  };
}
