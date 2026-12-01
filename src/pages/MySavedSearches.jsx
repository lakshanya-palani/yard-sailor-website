import { MapPin } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { AccountLayout } from "../components/layout/AccountLayout";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Checkbox } from "../components/ui/Checkbox";
import { FormAlert } from "../components/ui/FormAlert";
import { Skeleton } from "../components/ui/Skeleton";
import { StatusMessage } from "../components/ui/StatusMessage";
import { useAuth } from "../context/useAuth";
import { useAsync } from "../hooks/useAsync";
import { useConfirm } from "../hooks/useConfirm";
import { supabase } from "../lib/supabase";
import "./MySavedSearches.css";

const DATE_LABELS = {
  all: "All dates",
  today: "Today",
  tomorrow: "Tomorrow",
  weekend: "This weekend",
  week: "Next 7 days",
  custom: "Custom date",
};
const SORT_LABELS = { nearest: "Nearest", soonest: "Soonest", farthest: "Farthest" };

export default function MySavedSearches() {
  const { user } = useAuth();
  return (
    <AccountLayout title="Saved searches">
      {user?.id && <SavedSearchesForUser key={user.id} userId={user.id} />}
    </AccountLayout>
  );
}

function SavedSearchesForUser({ userId }) {
  const confirm = useConfirm();
  const activeRef = useRef(false);
  const mutationRef = useRef(false);
  const [mutation, setMutation] = useState(null);
  const [actionError, setActionError] = useState("");

  const { data: searches, error, loading, reload, setData } = useAsync(async () => {
    const { data, error } = await supabase
      .from("saved_searches")
      .select("id, name, location_label, date_filter, distance_filter, sort_by, custom_date, alerts_enabled")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data ?? [];
  }, [userId]);

  useLayoutEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  async function deleteSearch(id) {
    if (mutationRef.current) return;
    const confirmed = await confirm({
      title: "Delete this saved search?",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!confirmed || !activeRef.current || mutationRef.current) return;

    mutationRef.current = true;
    setMutation({ id, kind: "delete" });
    setActionError("");

    try {
      const { data, error } = await supabase
        .from("saved_searches")
        .delete()
        .eq("id", id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!activeRef.current) return;
      if (!data) {
        setActionError("This saved search is no longer available.");
        void reload();
        return;
      }
      setData(items => items.filter(search => search.id !== id));
    } catch {
      if (activeRef.current) setActionError("Unable to delete your search. Try again.");
    } finally {
      mutationRef.current = false;
      if (activeRef.current) setMutation(null);
    }
  }

  async function toggleNotifications(search, enabled) {
    if (mutationRef.current) return;
    mutationRef.current = true;
    setMutation({ id: search.id, kind: "notifications" });
    setActionError("");

    try {
      const { data, error } = await supabase
        .from("saved_searches")
        .update({ alerts_enabled: enabled })
        .eq("id", search.id)
        .eq("user_id", userId)
        .select("id, alerts_enabled")
        .single();
      if (error) throw error;
      if (!activeRef.current) return;
      setData(items => items.map(item => (
        item.id === data.id ? { ...item, alerts_enabled: data.alerts_enabled } : item
      )));
    } catch {
      if (activeRef.current) setActionError("Unable to update notifications. Try again.");
    } finally {
      mutationRef.current = false;
      if (activeRef.current) setMutation(null);
    }
  }

  if (loading && !searches) return <SavedSearchesSkeleton />;
  if (error && !searches) return <StatusMessage kind="error" title="Unable to load saved searches." onRetry={reload} />;

  return (
    <>
      {actionError && <FormAlert className="saved-search-error">{actionError}</FormAlert>}
      {error && <FormAlert className="saved-search-error" onRetry={reload}>Unable to refresh saved searches.</FormAlert>}
      {searches.length === 0 ? (
        <StatusMessage
          title="No saved searches yet."
          action={<Button to="/find-yard-sale">Find yard sales</Button>}
        />
      ) : (
        <div className="saved-searches-grid" aria-busy={loading || undefined}>
          {searches.map(search => {
            const { id, name, location_label, date_filter, distance_filter, sort_by, custom_date, alerts_enabled } = search;
            const updating = mutation?.id === id && mutation.kind === "notifications";

            return (
              <article className="saved-search-card" key={id}>
                <div>
                  <h2>{name}</h2>
                  <p className="saved-search-location">
                    <MapPin size={16} aria-hidden="true" />
                    {location_label}
                  </p>
                </div>

                <div className="saved-search-details">
                  <Badge>{date_filter === "custom" && custom_date ? custom_date : DATE_LABELS[date_filter] || DATE_LABELS.all}</Badge>
                  <Badge>{distance_filter === "all" ? "Any distance" : `Within ${distance_filter} miles`}</Badge>
                  <Badge>{SORT_LABELS[sort_by] || SORT_LABELS.soonest}</Badge>
                </div>

                <Checkbox
                  label="New yard sale notifications"
                  aria-label={`New yard sale notifications for ${name}`}
                  checked={Boolean(alerts_enabled)}
                  disabled={Boolean(mutation)}
                  aria-busy={updating || undefined}
                  onChange={event => toggleNotifications(search, event.target.checked)}
                />

                <div className="saved-search-card-actions">
                  <Button
                    to="/find-yard-sale"
                    state={{ savedSearchId: id, savedSearchUserId: userId }}
                    aria-label={`Open search: ${name}`}
                  >
                    Open search
                  </Button>
                  <Button
                    variant="danger"
                    aria-label={`Delete search: ${name}`}
                    disabled={Boolean(mutation)}
                    loading={mutation?.id === id && mutation.kind === "delete"}
                    onClick={() => deleteSearch(id)}
                  >
                    Delete
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

function SavedSearchesSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading saved searches…</span>
      <div className="saved-searches-grid" aria-hidden="true">
        {Array.from({ length: 2 }, (_, index) => (
          <div className="saved-search-card" key={index}>
            <div className="saved-search-skeleton-heading">
              <Skeleton width="52%" height={22} />
              <Skeleton width="68%" height={16} />
            </div>
            <div className="saved-search-details">
              <Skeleton width={66} height={26} radius="var(--radius-pill)" />
              <Skeleton width={100} height={26} radius="var(--radius-pill)" />
              <Skeleton width={72} height={26} radius="var(--radius-pill)" />
            </div>
            <div className="saved-search-skeleton-notification">
              <Skeleton width={20} height={20} />
              <Skeleton width={170} height={16} />
            </div>
            <div className="saved-search-card-actions">
              <Skeleton width={124} height="var(--control-height)" radius="var(--radius-md)" />
              <Skeleton width={82} height="var(--control-height)" radius="var(--radius-md)" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
