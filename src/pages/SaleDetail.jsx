import ReportYardSale from "../components/ReportYardSale";
import { fetchProfilesByIds } from "../lib/profiles";
import { useAsync } from "../hooks/useAsync";
import { useParams, useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { calculateDistanceMiles, hasValidCoordinates, requestUserLocation } from "../utils/location";
import { formatDistance, formatSaleRange } from "../lib/format";
import { Button } from "../components/ui/Button";
import { FormAlert } from "../components/ui/FormAlert";
import { StatusMessage } from "../components/ui/StatusMessage";
import { PageShell } from "../components/layout/PageShell";
import { SaleStatusBadge } from "../components/listing/SaleStatusBadge";
import { SellerChip } from "../components/listing/SellerChip";
import { ImageGallery } from "../components/listing/ImageGallery";
import { DetailLayout, DetailLayoutSkeleton } from "../components/listing/DetailLayout";
import { MetaList } from "../components/listing/MetaList";
import "./SaleDetail.css";

function SaleDetail() {
  const { id } = useParams();
  return <SaleDetailForListing key={id} id={id} />;
}

function SaleDetailForListing({ id }) {
  const location = useLocation();
  const { data: listing, loading, error: loadError, reload } = useAsync(async () => {
    const { data: sale, error } = await supabase.from("sales").select("*").eq("id", id).maybeSingle();
    if (error?.code === "22P02") return null;
    if (error) throw error;
    if (!sale) return null;
    const profiles = await fetchProfilesByIds([sale.host_id]);
    return { sale, seller: profiles[sale.host_id] || null };
  }, [id]);
  const { data: userLocation, loading: locating, error: locationError, reload: showDistance } =
    useAsync(requestUserLocation, [], { immediate: false });
  const { sale = null, seller = null } = listing || {};

  if (loading) return <PageShell className="yard-sale-detail-page"><DetailLayoutSkeleton label="Loading yard sale…" yardSale /></PageShell>;
  if (loadError) return <PageShell><StatusMessage kind="error" titleAs="h1" title="Unable to load yard sale" onRetry={reload} /></PageShell>;
  if (!sale) {
    return (
      <PageShell width="narrow">
        <StatusMessage kind="empty" titleAs="h1" title="Yard sale not found" action={<Button variant="secondary" to="/find-yard-sale">Find yard sales</Button>}>
          <p>This yard sale may no longer be available.</p>
        </StatusMessage>
      </PageShell>
    );
  }

  const images = sale.images || [];
  const distanceLabel = userLocation && formatDistance(calculateDistanceMiles(
    userLocation.latitude, userLocation.longitude, sale.lat, sale.lng,
  ));
  const locationUnavailable = !locating && (userLocation === null || Boolean(locationError));

  return (
    <PageShell className="yard-sale-detail-page">
      <DetailLayout media={<ImageGallery images={images} alt={sale.title} label="Yard sale images" />}>
        {location.state?.confirmation === "Your yard sale was posted." && <FormAlert tone="success">Your yard sale was posted.</FormAlert>}

        <header className="yard-sale-detail-heading">
          <p className="yard-sale-detail-eyebrow">Yard sale</p>
          <h1>{sale.title}</h1>
          <div className="yard-sale-detail-facts">
            <SaleStatusBadge sale={sale} />
            {distanceLabel && <span className="yard-sale-detail-distance" role="status">{distanceLabel}</span>}
            {!distanceLabel && hasValidCoordinates(sale.lat, sale.lng) && (
              <Button variant="ghost" loading={locating} onClick={showDistance}>
                {locating ? "Finding distance…" : "Show distance"}
              </Button>
            )}
          </div>
          {locationUnavailable && <p className="yard-sale-detail-location-note" role="status">Location unavailable.</p>}
        </header>

        <MetaList
          items={[
            { label: "When", value: formatSaleRange(sale.start_time, sale.end_time, "Not specified") },
            { label: "Address", value: sale.address },
          ]}
        />

        <section className="yard-sale-detail-description" aria-labelledby="yard-sale-about-heading">
          <h2 id="yard-sale-about-heading">Description</h2>
          <p>{sale.description}</p>
        </section>

        <SellerChip className="yard-sale-detail-host" profile={seller} label="Hosted by" fallbackName="Yard Sailor host" size={44} />
        <ReportYardSale saleId={sale.id} hostId={sale.host_id} />
      </DetailLayout>
    </PageShell>
  );
}

export default SaleDetail;
