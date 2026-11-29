import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import "./NotificationBell.css";

function NotificationBell({ userId }) {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  
  useEffect(() => {
    let active = true;

    setNotifications([]);
    setOpen(false);
    setError("");

    if (!userId) return;

    async function loadNotifications() {
      const { data, error: loadError } = await supabase
        .from("yard_sale_notifications")
        .select(`
          id,
          sale_id,
          created_at,
          read_at,
          sales (
            title,
            start_time
          )
        `)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20);

      if (!active) return;

      if (loadError) {
        console.error("Unable to load notifications:", loadError);
        setError("Unable to load notifications.");
      } else {
        setNotifications(data || []);
        setError("");
      }
    }

    function refreshNotifications() {
      if (document.visibilityState === "visible") {
          void loadNotifications();
      }
    }

    void loadNotifications();

    const interval = setInterval(refreshNotifications, 60000);

    document.addEventListener("visibilitychange", refreshNotifications);

    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshNotifications);
    };
  }, [userId]);


  const unreadCount = notifications.filter(item => !item.read_at).length;

  async function openNotification(item) {
    setError("");

    if (!item.read_at) {
      const { error: updateError } = await supabase
        .from("yard_sale_notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", item.id)
        .eq("user_id", userId);

      if (updateError) {
        console.error("Unable to mark notification as read:", updateError);
        setError("Unable to mark notification as read.");
      } else {
        setNotifications(current =>
          current.map(notification =>
            notification.id === item.id
              ? { ...notification, read_at: new Date().toISOString() }
              : notification
          )
        );
      }
    }

    setOpen(false);
    navigate(`/sales/${item.sale_id}`);
  }

  return (
    <div className="notification-bell">
      <button
        type="button"
        className="notification-bell-trigger"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen(current => !current)}
      >
        <Bell size={22} strokeWidth={2} />
        {unreadCount > 0 && (
          <span className="notification-bell-count">{unreadCount}</span>
        )}
      </button>

      {open && (
        <div className="notification-dropdown">
          <h3>Notifications</h3>

          {error ? (
            <p role="alert">{error}</p>
          ) : notifications.length === 0 ? (
            <p>No notifications yet.</p>
          ) : (
            notifications.map(item => (
              <button
                type="button"
                className={`notification-item ${item.read_at ? "is-read" : "is-unread"}`}
                key={item.id}
                onClick={() => openNotification(item)}
              >
                <strong>{item.sales?.title || "New Yard Sale"}</strong>
                <span>New yard sale matching your saved search!</span>
                <small>{new Date(item.created_at).toLocaleString()}</small>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
