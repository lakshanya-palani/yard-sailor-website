import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { MapPinned } from "lucide-react";
import AdvertisementLayout from "../components/AdvertisementLayout";
import LazySaleMap from "../components/LazySaleMap";
import SaveYardSaleSearch from "../components/SaveYardSaleSearch";
import { PageShell } from "../components/layout/PageShell";
import { PageHeader } from "../components/layout/PageHeader";
import { SectionHeader } from "../components/layout/SectionHeader";
import { LocationSearch } from "../components/listing/LocationSearch";
import { SaleListingCard } from "../components/listing/SaleListingCard";
import { ListingSkeletonGroup } from "../components/listing/ListingSkeleton";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { SelectField } from "../components/ui/SelectField";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { StatusMessage } from "../components/ui/StatusMessage";
import { DateField } from "../components/ui/DateField";
import { getSaleStatus, saleOverlapsLocalWindow } from "../utils/saleTime";
import useSaleClock from "../utils/useSaleClock";
import { useAsync } from "../hooks/useAsync";
import { authReturnStorage } from "../lib/authFlow";
import { SEARCH_RETURN_PARAM, takeSearchAfterSignIn } from "../lib/savedSearchReturn";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/useAuth";
import { calculateDistanceMiles, geocodeAddress, hasValidCoordinates, readFinderLocation, requestUserLocation } from "../utils/location";
import "./FindYardSale.css";

const DATE_FILTERS = [
  { value: "all", label: "Any date" },
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "weekend", label: "This weekend" },
  { value: "week", label: "Next 7 days" },
  { value: "custom", label: "Choose a date" },
];

const DISTANCE_FILTERS = [
  { value: "all", label: "Any distance" },
  { value: "5", label: "5 miles" },
  { value: "10", label: "10 miles" },
  { value: "25", label: "25 miles" },
  { value: "50", label: "50 miles" },
];

const SORT_OPTIONS = [
  { value: "nearest", label: "Nearest" },
  { value: "soonest", label: "Soonest" },
  { value: "farthest", label: "Farthest" },
];

const VIEWS = [
  { value: "list", label: "List" },
  { value: "map", label: "Map" },
];

const compactMapQuery = "(max-width: 900px)";
const isCompactMapLayout = () => window.matchMedia(compactMapQuery).matches;

function subscribeToMapLayout(onChange) {
  const query = window.matchMedia(compactMapQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export default function FindYardSale() {
  const route = useLocation();
  const { user, loading: authLoading } = useAuth();
  const {
    savedSearchId, savedSearchUserId, savedSearch: oldSearch, requestedLocation: oldLocation, finderLocationToken,
  } = route.state ?? {};
  const params = new URLSearchParams(route.search);
  const initialQuery = params.get("q")?.trim() || "";
  const resumeToken = params.get(SEARCH_RETURN_PARAM);

  if (oldSearch || oldLocation) {
    // Replace visited entries from versions that stored coordinates in history.
    const ownerId = savedSearchUserId || oldSearch?.user_id;
    const searchId = savedSearchId || oldSearch?.id;
    const state = searchId && ownerId ? { savedSearchId: searchId, savedSearchUserId: ownerId } : null;
    return <Navigate replace to={`${route.pathname}${route.search}${route.hash}`} state={state} />;
  }

  let content;
  if ((savedSearchId || resumeToken || finderLocationToken) && authLoading) {
    content = <StatusMessage kind="loading" title={finderLocationToken ? "Loading your search…" : "Loading saved search…"} />;
  } else if (savedSearchId) {
    content = user?.id && user.id === savedSearchUserId
      ? <OpenSavedSearch key={`${route.key}:${user.id}:${savedSearchId}`} id={savedSearchId} userId={user.id} />
      : <SavedSearchUnavailable />;
  } else if (resumeToken && user?.id) {
    content = <ResumeSearch key={`${route.key}:${user.id}`} token={resumeToken} />;
  } else {
    const userId = user?.id ?? null;
    const requestedLocation = finderLocationToken ? readFinderLocation(finderLocationToken, userId) : null;
    const key = finderLocationToken ? `${route.key}:${userId ?? "guest"}` : route.key;
    content = <FindYardSaleResults key={key} requestedLocation={requestedLocation} initialQuery={initialQuery} />;
  }

  return (
    <AdvertisementLayout>
      <PageShell width="wide" className="find-yard-sale-page">
        <PageHeader title="Find a yard sale" />
        {content}
      </PageShell>
    </AdvertisementLayout>
  );
}

function OpenSavedSearch({ id, userId }) {
  const { data: savedSearch, loading, error, reload } = useAsync(async () => {
    const { data, error } = await supabase
      .from("saved_searches")
      .select("location_label, latitude, longitude, date_filter, distance_filter, sort_by, custom_date")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }, [id, userId]);

  if (loading) return <StatusMessage kind="loading" title="Loading saved search…" />;
  if (error) return <StatusMessage kind="error" title="Unable to open this saved search." onRetry={reload} />;
  if (!savedSearch) return <SavedSearchUnavailable />;
  return <FindYardSaleResults savedSearch={savedSearch} initialQuery="" />;
}

function SavedSearchUnavailable() {
  return <StatusMessage title="This saved search is unavailable." action={<Button to="/find-yard-sale">Browse yard sales</Button>} />;
}

function ResumeSearch({ token }) {
  const { data: draft, loading } = useAsync(() => takeSearchAfterSignIn(authReturnStorage, token), [token]);
  if (loading) return <StatusMessage kind="loading" title="Restoring your search…" />;
  return <FindYardSaleResults savedSearch={draft} initialQuery="" resumeSave={Boolean(draft)} />;
}

function FindYardSaleResults({ savedSearch, requestedLocation, initialQuery, resumeSave = false }) {
  const mapSection = useRef(null);
  const locationRequest = useRef(0);
  const lastMapSelection = useRef(0);
  const [origin, setOrigin] = useState(() => {
    if (hasValidCoordinates(savedSearch?.latitude, savedSearch?.longitude)) {
      return { latitude: savedSearch.latitude, longitude: savedSearch.longitude, label: savedSearch.location_label };
    }
    if (hasValidCoordinates(requestedLocation?.latitude, requestedLocation?.longitude)) {
      return { ...requestedLocation, label: "Your location" };
    }
    return null;
  });
  const [query, setQuery] = useState(savedSearch?.location_label || initialQuery);
  const [filter, setFilter] = useState(savedSearch?.date_filter || "all");
  const [distanceFilter, setDistanceFilter] = useState(savedSearch?.distance_filter || "all");
  const [sort, setSort] = useState(savedSearch?.sort_by || "nearest");
  const [customDate, setCustomDate] = useState(savedSearch?.custom_date || "");
  const [lookup, setLookup] = useState(initialQuery && !origin ? "search" : null);
  const [locationError, setLocationError] = useState("");
  const [view, setView] = useState("list");
  const [mapRequested, setMapRequested] = useState(false);
  const [mapAvailable, setMapAvailable] = useState(true);
  const [selection, setSelection] = useState({ id: null, request: 0 });
  const activeView = mapAvailable ? view : "list";
  const compactMapLayout = useSyncExternalStore(subscribeToMapLayout, isCompactMapLayout);
  const now = useSaleClock();
  const { data: sales, loading, error: salesError, reload } = useAsync(async () => {
    const { data, error } = await supabase
      .from("sales")
      .select("id, title, description, address, lat, lng, images, start_time, end_time, status")
      .in("status", ["upcoming", "live"])
      .order("start_time", { ascending: true });
    if (error) throw error;
    return data || [];
  }, [], { refetchOnEvents: ["yardSailorYardSalesUpdated"] });

  const lookUpLocation = useCallback(async (mode, search) => {
    const request = ++locationRequest.current;
    setLookup(mode);
    setLocationError("");
    try {
      const place = mode === "search"
        ? await geocodeAddress(search)
        : await requestUserLocation({ refresh: true });
      if (request !== locationRequest.current) return;
      if (!place) throw new Error();
      setOrigin({
        latitude: place.latitude,
        longitude: place.longitude,
        label: mode === "search" ? place.placeName || search : "Your location",
      });
      setSelection(current => ({ ...current, id: null }));
    } catch (error) {
      if (request === locationRequest.current) {
        setLocationError(mode === "search"
          ? error.message
          : "Location is unavailable. Try searching by city or ZIP code.");
      }
    } finally {
      if (request === locationRequest.current) setLookup(null);
    }
  }, []);

  const searchOnEntry = !hasValidCoordinates(savedSearch?.latitude, savedSearch?.longitude) &&
    !hasValidCoordinates(requestedLocation?.latitude, requestedLocation?.longitude) && initialQuery;
  useEffect(() => {
    let active = true;
    if (searchOnEntry) queueMicrotask(() => {
      if (active) void lookUpLocation("search", searchOnEntry);
    });
    return () => {
      active = false;
      locationRequest.current += 1;
    };
  }, [lookUpLocation, searchOnEntry]);

  const displayedSales = useMemo(() => {
    const customDatePending = filter === "custom" && !customDate;
    const filtered = (sales || []).filter(sale =>
      hasValidCoordinates(sale.lat, sale.lng) &&
      ["upcoming", "live"].includes(getSaleStatus(sale, now)) &&
      (filter === "all" || customDatePending || saleOverlapsLocalWindow(sale, filter, now, customDate))
    ).map(sale => ({
      ...sale,
      distance: origin ? calculateDistanceMiles(origin.latitude, origin.longitude, sale.lat, sale.lng) : null,
    }));

    const withinDistance = origin && distanceFilter !== "all"
      ? filtered.filter(sale => sale.distance !== null && sale.distance <= Number(distanceFilter))
      : filtered;
    if (origin && sort !== "soonest") {
      const direction = sort === "farthest" ? -1 : 1;
      withinDistance.sort((first, second) => direction * (first.distance - second.distance));
    }
    return withinDistance;
  }, [sales, filter, customDate, origin, distanceFilter, sort, now]);

  useEffect(() => {
    if (selection.request === lastMapSelection.current || activeView !== "map") return;
    const map = mapSection.current;
    if (!map) return;
    lastMapSelection.current = selection.request;
    if (compactMapLayout) map.focus({ preventScroll: true });
    const bounds = map.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
      map.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }
  }, [activeView, compactMapLayout, selection.request]);

  const onMapUnavailable = useCallback(() => setMapAvailable(false), []);
  const selectMarker = useCallback(id => setSelection(current => ({ ...current, id })), []);

  function changeView(nextView) {
    if (nextView === "map") setMapRequested(true);
    setView(nextView);
  }

  function showSaleOnMap(id) {
    changeView("map");
    setSelection(current => ({ id, request: current.request + 1 }));
  }

  const resetFilters = () => {
    setFilter("all");
    setDistanceFilter("all");
    setSort("nearest");
    setCustomDate("");
  };

  let results;
  if (loading) {
    results = <ListingSkeletonGroup variant="row" count={3} seller={false} label="Loading yard sales…" />;
  } else if (salesError) {
    results = <StatusMessage kind="error" compact title="Unable to load yard sales." onRetry={reload} />;
  } else if (!displayedSales.length) {
    const filtered = filter !== "all" || (origin && distanceFilter !== "all");
    results = <StatusMessage compact title={filtered ? "No yard sales match these filters. Reset them or search another area." : "No upcoming yard sales."} />;
  } else {
    results = (
      <ol className="yard-sale-result-list">
        {displayedSales.map((sale, index) => (
          <li key={sale.id}>
            <SaleListingCard
              sale={sale}
              now={now}
              variant="row"
              number={mapAvailable ? index + 1 : undefined}
              className={sale.id === selection.id ? "yard-sale-result is-selected" : "yard-sale-result"}
              actions={mapAvailable && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="show-on-map"
                  icon={<MapPinned size={16} />}
                  onClick={() => showSaleOnMap(sale.id)}
                  aria-label={`Show ${sale.title} on map`}
                >
                  Show on map
                </Button>
              )}
            />
          </li>
        ))}
      </ol>
    );
  }

  return (
    <>
        <LocationSearch
          value={query}
          onChange={value => { setQuery(value); setLocationError(""); }}
          onSubmit={event => {
            event.preventDefault();
            if (!lookup && query.trim()) void lookUpLocation("search", query.trim());
          }}
          onUseLocation={() => { if (!lookup) void lookUpLocation("locate"); }}
          searching={lookup === "search"}
          locating={lookup === "locate"}
          error={locationError}
        />

        <div className="yard-sale-filter-controls">
          <Field label="Date">
            <SelectField value={filter} onChange={event => setFilter(event.target.value)}>
              {DATE_FILTERS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </SelectField>
          </Field>
          <Field label="Distance">
            <SelectField
              disabled={!origin}
              value={distanceFilter}
              onChange={event => setDistanceFilter(event.target.value)}
              aria-describedby={!origin ? "yard-sale-location-hint" : undefined}
            >
              {DISTANCE_FILTERS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </SelectField>
          </Field>
          <Field label="Sort by">
            <SelectField value={origin ? sort : "soonest"} onChange={event => setSort(event.target.value)}>
              {SORT_OPTIONS.map(option => (
                <option key={option.value} value={option.value} disabled={!origin && option.value !== "soonest"}>{option.label}</option>
              ))}
            </SelectField>
          </Field>
          <Button
            variant="secondary"
            onClick={resetFilters}
            disabled={filter === "all" && distanceFilter === "all" && sort === "nearest"}
          >
            Reset filters
          </Button>
          {filter === "custom" && (
            <Field label="Choose a date" className="yard-sale-custom-date">
              <DateField value={customDate} placeholder="Any day" onChange={event => setCustomDate(event.target.value)} />
            </Field>
          )}
          {!origin && <p id="yard-sale-location-hint" className="yard-sale-filter-hint">Choose a location to filter by distance.</p>}
        </div>

        <div className="yard-sale-summary">
          {(!loading && !salesError) && (
            <p role="status">
              {`${displayedSales.length} ${displayedSales.length === 1 ? "yard sale" : "yard sales"}`}
              {origin?.label && (origin.label === "Your location" ? " near you" : ` near ${origin.label}`)}
            </p>
          )}
          <div className="yard-sale-summary-actions">
            {mapAvailable && (
              <SegmentedControl
                className="yard-sale-view-toggle"
                size="sm"
                label="Results view"
                options={VIEWS}
                value={activeView}
                onChange={changeView}
              />
            )}
            <SaveYardSaleSearch
              origin={lookup ? null : origin}
              locationLabel={origin?.label}
              dateFilter={filter}
              distanceFilter={distanceFilter}
              sort={sort}
              customDate={customDate}
              initiallyOpen={resumeSave}
            />
          </div>
        </div>

        {!mapAvailable && <p className="yard-sale-map-notice">Map unavailable.</p>}
        <div className={`find-yard-sale-layout view-${activeView}${mapAvailable ? "" : " without-map"}`}>
          <div className="yard-sale-map-container" ref={mapSection} tabIndex={-1} role="region" aria-label="Yard sale map">
            {mapAvailable && (!compactMapLayout || mapRequested) && (
              <LazySaleMap
                sales={displayedSales}
                selectedSaleId={selection.id}
                selectionRequest={selection.request}
                onSelectSale={selectMarker}
                onUnavailable={onMapUnavailable}
                center={origin}
                className="find-yard-sale-map"
              />
            )}
          </div>
          <section className="yard-sale-results" aria-labelledby="yard-sale-results-title">
            <SectionHeader title={<span id="yard-sale-results-title">Yard sales</span>} />
            {results}
          </section>
        </div>
    </>
  );
}
