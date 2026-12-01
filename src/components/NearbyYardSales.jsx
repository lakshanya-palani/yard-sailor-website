import { SectionHeader } from "./layout/SectionHeader";
import { CardGrid } from "./layout/CardGrid";
import { SaleListingCard } from "./listing/SaleListingCard";
import { ListingSkeletonGroup } from "./listing/ListingSkeleton";
import { Button } from "./ui/Button";
import { StatusMessage } from "./ui/StatusMessage";
import "./NearbyYardSales.css";

function NearbyYardSales({ sales, now, loading, error, onRetry }) {
  return (
    <section className="nearby-sales-section">
      <div className="nearby-sales-inner">
        <SectionHeader
          title="Upcoming yard sales"
          linkTo="/find-yard-sale"
          linkLabel="View yard sales"
        />
        {loading ? (
          <ListingSkeletonGroup count={4} seller={false} label="Loading yard sales…" />
        ) : error ? (
          <StatusMessage kind="error" compact title="Unable to load yard sales." onRetry={onRetry} />
        ) : sales.length === 0 ? (
          <StatusMessage
            title="No upcoming yard sales yet"
            action={<Button to="/post-yard-sale">Post a yard sale</Button>}
          />
        ) : (
          <CardGrid columns={{ base: 1, md: 2, lg: 4 }} limit={4}>
            {sales.map((sale) => (
              <SaleListingCard key={sale.id} sale={sale} now={now} variant="compact" />
            ))}
          </CardGrid>
        )}
      </div>
    </section>
  );
}

export default NearbyYardSales;
