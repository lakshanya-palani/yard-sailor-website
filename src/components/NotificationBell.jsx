import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAsync } from "../hooks/useAsync";
import { useDismissable } from "../hooks/useDismissable";
import { formatDateTime } from "../lib/format";
import { supabase } from "../lib/supabase";
import { loadYardSaleNotifications, UNREAD_PAGE_SIZE } from "../lib/yardSaleNotifications";
import { Button } from "./ui/Button";
import { CountBadge } from "./ui/Badge";
import { IconButton } from "./ui/IconButton";
import { StatusMessage } from "./ui/StatusMessage";
import "./NotificationBell.css";

export default function NotificationBell({ userId }) {
  return userId ? <NotificationsForUser key={userId} userId={userId} /> : null;
}

function NotificationsForUser({ userId }) {
  const location = useLocation();
  const panelId = useId();
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const activeRef = useRef(false);
  const [openKey, setOpenKey] = useState(null);
  const [page, setPage] = useState(0);
  const [readError, setReadError] = useState(false);
  const open = openKey === location.key;

  const { data, error, loading, reload } = useAsync(
    () => loadYardSaleNotifications(supabase, userId, page), [userId, page],
  );

  useLayoutEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState === "visible") void reload();
    }

    const interval = window.setInterval(refreshWhenVisible, 60000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [reload]);

  useDismissable(wrapperRef, open, reason => {
    setOpenKey(null);
    if (reason === "escape") triggerRef.current?.focus();
  });

  const unreadCount = data?.unreadCount ?? 0;
  const pageCount = Math.ceil(unreadCount / UNREAD_PAGE_SIZE);

  function showPage(index) {
    if (index === page) void reload();
    else setPage(index);
  }

  async function markAsRead(item) {
    const readAt = new Date().toISOString();
    try {
      const { error } = await supabase
        .from("yard_sale_notifications")
        .update({ read_at: readAt })
        .eq("id", item.id)
        .eq("user_id", userId)
        .is("read_at", null);
      if (error) throw error;
      if (!activeRef.current) return;

      setReadError(false);
      void reload();
    } catch {
      if (activeRef.current) setReadError(true);
    }
  }

  function followNotification(event, item) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    setOpenKey(null);
    if (!item.read_at) void markAsRead(item);
  }

  return (
    <div className="notification-bell" ref={wrapperRef}>
      <IconButton
        ref={triggerRef}
        className="notification-bell-trigger"
        variant="dark"
        label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-controls={panelId}
        aria-expanded={open}
        onClick={() => {
          setOpenKey(open ? null : location.key);
          if (!open) showPage(0);
        }}
      >
        <Bell />
        {unreadCount > 0 && <CountBadge count={unreadCount} className="notification-bell-count" />}
      </IconButton>

      <section className="notification-dropdown" id={panelId} aria-labelledby={`${panelId}-title`} hidden={!open}>
        {open && (
          <>
            <h2 id={`${panelId}-title`}>Notifications</h2>
            {loading && !data && <StatusMessage compact kind="loading" title="Loading notifications…" />}
            {error && <StatusMessage compact kind="error" title="Unable to load notifications." onRetry={reload} />}
            {readError && <StatusMessage compact kind="error" title="Unable to mark a notification as read." />}
            {data && !error && !data.unread.length && !data.recent.length && <StatusMessage compact title="No notifications yet." />}
            {data?.unread.length > 0 && (
              <div>
                <h3>Unread</h3>
                <NotificationList items={data.unread} onFollow={followNotification} />
                {pageCount > 1 && (
                  <div className="notification-page">
                    <Button size="sm" variant="secondary" aria-label="Previous unread page" disabled={loading || data.page === 0} onClick={() => showPage(data.page - 1)}>
                      Previous
                    </Button>
                    <span role="status">{data.page + 1} of {pageCount}</span>
                    <Button size="sm" variant="secondary" aria-label="Next unread page" disabled={loading || data.page + 1 >= pageCount} onClick={() => showPage(data.page + 1)}>
                      Next
                    </Button>
                  </div>
                )}
              </div>
            )}
            {data?.recent.length > 0 && (
              <div>
                <h3>Recently read</h3>
                <NotificationList items={data.recent} onFollow={followNotification} />
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function NotificationList({ items, onFollow }) {
  return (
    <ul className="notification-list">
      {items.map(item => (
        <li key={item.id}>
          <Link
            to={`/yard-sale/${item.sale_id}`}
            className={`notification-item${item.read_at ? "" : " is-unread"}`}
            onClick={event => onFollow(event, item)}
          >
            <strong>{item.sales?.title || "New yard sale"}</strong>
            <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time>
          </Link>
        </li>
      ))}
    </ul>
  );
}
