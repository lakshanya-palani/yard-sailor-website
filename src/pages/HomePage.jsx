import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import AdvertisementLayout from "../components/AdvertisementLayout";
import LazySaleMap from "../components/LazySaleMap";
import NearbyYardSales from "../components/NearbyYardSales";
import Products from "../components/Products";
import ScrollScene from "../components/ScrollScene";
import { PageHeader } from "../components/layout/PageHeader";
import { LocationSearch } from "../components/listing/LocationSearch";
import { useAsync } from "../hooks/useAsync";
import { useAuth } from "../context/useAuth";
import { supabase } from "../lib/supabase";
import { hasValidCoordinates, rememberFinderLocation, requestUserLocation } from "../utils/location";
import { getSaleStatus } from "../utils/saleTime";
import useSaleClock from "../utils/useSaleClock";
import "./HomePage.css";

const LOCATION_UNAVAILABLE = "Location is unavailable. Try searching by city or ZIP code.";

function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [location, setLocation] = useState("");
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const locationRequest = useRef(null);
  const now = useSaleClock();
  const { data, loading, error, reload } = useAsync(async () => {
    const { data, error } = await supabase.from("sales")
      .select("id, title, description, address, lat, lng, images, start_time, end_time, status")
      .in("status", ["upcoming", "live"])
      .not("lat", "is", null).not("lng", "is", null)
      .order("start_time", { ascending: true });
    if (error) throw error;
    return data || [];
  }, [], { refetchOnEvents: ["yardSailorYardSalesUpdated"] });
  const sales = useMemo(() => (data || []).filter(sale =>
    hasValidCoordinates(sale.lat, sale.lng) && ["upcoming", "live"].includes(getSaleStatus(sale, now))
  ), [data, now]);

  useEffect(() => () => { locationRequest.current = null; }, []);

  function handleSearch(event) {
    event.preventDefault();
    if (locationRequest.current) return;
    const query = location.trim();
    navigate(query ? `/find-yard-sale?q=${encodeURIComponent(query)}` : "/find-yard-sale");
  }

  async function handleUseMyLocation() {
    if (locationRequest.current) return;
    const request = Symbol();
    locationRequest.current = request;
    setLocating(true);
    setLocationError("");

    try {
      const requestedLocation = await requestUserLocation({ refresh: true });
      if (locationRequest.current !== request) return;
      if (requestedLocation) {
        const finderLocationToken = rememberFinderLocation(requestedLocation, user?.id ?? null);
        navigate("/find-yard-sale", { state: { finderLocationToken } });
      } else {
        setLocationError(LOCATION_UNAVAILABLE);
      }
    } catch {
      if (locationRequest.current === request) setLocationError(LOCATION_UNAVAILABLE);
    } finally {
      if (locationRequest.current === request) {
        locationRequest.current = null;
        setLocating(false);
      }
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="home-page">
      <AdvertisementLayout>
        <section className="home-yard-sale-finder" aria-label="Yard sale finder">
          <div className="home-finder-content">
            <PageHeader title="Find a yard sale" />
            <LocationSearch
              value={location}
              onChange={(value) => { setLocation(value); setLocationError(""); }}
              onSubmit={handleSearch}
              onUseLocation={handleUseMyLocation}
              locating={locating}
              error={locationError}
              placeholder="City, ZIP code, or address"
            />
          </div>
          <div className="home-finder-map">
            <LazySaleMap sales={sales} className="homepage-sale-map" />
          </div>
        </section>
        <ScrollScene id="home-products" className="home-products">
          <div className="scene-reveal">
            <Products previewLimit={5} />
          </div>
        </ScrollScene>
        <ScrollScene>
          <div className="scene-reveal">
            <NearbyYardSales sales={sales} now={now} loading={loading && !data} error={error} onRetry={reload} />
          </div>
        </ScrollScene>
      </AdvertisementLayout>
    </main>
  );
}

export default HomePage;
