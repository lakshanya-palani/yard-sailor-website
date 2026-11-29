import { MapPin, BookmarkCheck, Bell } from "lucide-react"; import { useNavigate } from "react-router-dom";
import SavedTabs from "../components/SavedTabs";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { PageShell } from "../components/layout/PageShell";
import { PageHeader } from "../components/layout/PageHeader";
import { Button } from "../components/ui/Button";
import { StatusMessage } from "../components/ui/StatusMessage";
import "./MySavedSearches.css";

const DATE_LABELS = { all: "All Yard Sales", today: "Today", tomorrow: "Tomorrow", weekend: "This Weekend", week: "Next 7 Days", custom: "Custom Date", };
const SORT_LABELS = { nearest: "Nearest", soonest: "Soonest Upcoming", farthest: "Farthest" };

function MySavedSearches() {
  const navigate = useNavigate();
  function viewSearch(search) {
    navigate("/find-yard-sale", {
      state: {
        savedSearch: search,
      },
    });
  }

  const [searches, setSearches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(null);
  const [updatingAlert, setUpdatingAlert] = useState(null);

  useEffect(() => {
    let active = true;

    async function loadSearches() {
      setLoading(true);
      setError("");

      const { data: auth, error: authError } =
        await supabase.auth.getUser();

      if (authError || !auth?.user) {
        if (active) {
          setError("Please sign in to view your saved searches.");
          setLoading(false);
        }
        return;
      }

      const { data, error: searchError } = await supabase
        .from("saved_searches")
        .select("*")
        .eq("user_id", auth.user.id)
        .order("created_at", { ascending: false });

      if (!active) return;

      if (searchError) {
        setError("Unable to load saved searches.");
      } else {
        setSearches(data || []);
      }

      setLoading(false);
    }

    loadSearches();

    return () => { active = false; };
  }, []);

  async function deleteSearch(id) {
    if (!window.confirm("Delete this saved search?")) return;

    setDeleting(id);
    setError("");

    const { error: deleteError } = await supabase
      .from("saved_searches")
      .delete()
      .eq("id", id);

    if (deleteError) {
      setError("Unable to delete your search.");
    } else {
      setSearches(current =>
        current.filter(search => search.id !== id)
      );
    }

    setDeleting(null);
  }

  async function toggleNotifications(search) {
    if (updatingAlert) return;

    const newValue = !search.alerts_enabled;

    setUpdatingAlert(search.id);
    setError("");

    try {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Please sign in again.");
      }

      const { data, error: updateError } = await supabase
        .from("saved_searches")
        .update({ alerts_enabled: newValue })
        .eq("id", search.id)
        .eq("user_id", user.id)
        .select("id, alerts_enabled")
        .single();

      if (updateError) throw updateError;

      setSearches(current =>
        current.map(item =>
          item.id === search.id
            ? { ...item, alerts_enabled: data.alerts_enabled }
            : item
        )
      );
    } catch (updateError) {
      console.error("Unable to update notification preference:", updateError);
      setError("Unable to update notifications. Please try again.");
    } finally {
      setUpdatingAlert(null);
    }
  }

  return (
    <PageShell className="my-saved-searches-page">
      <PageHeader
        title="Saved"
        subtitle="Your favorite items and yard sale searches, all in one place."
      />

      <SavedTabs />

      {error && <p role="alert">{error}</p>}

      {loading ? (
        <StatusMessage kind="loading" title="Loading saved searches..." />
      ) : searches.length === 0 ? (
        <StatusMessage title="No saved searches yet.">
          <p>Find yard sales near you and save your favorite searches.</p>
          <Button to="/find-yard-sale">Find Yard Sales</Button>
        </StatusMessage>
      ) : (
        <div className="saved-searches-grid">
          {searches.map(search => (
            <article className="saved-search-card" key={search.id}>
              <div className="saved-search-card-header">
                <div>
                  <h2>{search.name}</h2>
                  <p className="saved-search-location">
                    <MapPin size={16} />
                    {search.location_label}
                  </p>
                </div>
                <BookmarkCheck size={24} />
              </div>

              <div className="saved-search-details">
                <span>
                  {search.date_filter === "custom"
                    ? `Date: ${search.custom_date}`
                    : DATE_LABELS[search.date_filter] || "All Yard Sales"}
                </span>
                <span>
                  {search.distance_filter === "all"
                    ? "Any Distance"
                    : `Within ${search.distance_filter} miles`}
                </span>
                <span>
                  {SORT_LABELS[search.sort_by] || "Soonest Upcoming"}
                </span>
              </div>

              <div className="saved-search-notifications">
                <div className="saved-search-notification-label">
                  <Bell size={20} />

                  <div>
                    <strong>Notify me about new yard sales</strong>
                    <p>
                      {search.alerts_enabled
                        ? "Notifications enabled"
                        : "Notifications disabled"}
                    </p>
                  </div>
                </div>

                <label className="saved-search-switch">
                  <input
                    type="checkbox"
                    checked={Boolean(search.alerts_enabled)}
                    disabled={updatingAlert === search.id}
                    onChange={() => toggleNotifications(search)}
                    aria-label={`Notifications for ${search.name}`}
                  />
                  <span className="saved-search-switch-slider" />
                </label>
              </div>


              <div className="saved-search-card-actions">
                <Button onClick={() => viewSearch(search)}>
                  View Search
                </Button>

                <Button
                  variant="secondary"
                  disabled={deleting === search.id || updatingAlert === search.id}
                  onClick={() => deleteSearch(search.id)}
                >
                  {deleting === search.id ? "Deleting..." : "Delete Search"}
                </Button>
              </div>
            </article>


          ))}
        </div>
      )}
    </PageShell>
  );
}

export default MySavedSearches;
