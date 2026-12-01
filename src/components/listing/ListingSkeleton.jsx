import { CardGrid } from "../layout/CardGrid";
import { Skeleton } from "../ui/Skeleton";
import "./ListingCard.css";

/**
 * Placeholder built on the ListingCard frame (same classes), so grid/row/compact
 * dimensions match the real card. Decorative: aria-hidden.
 */
export function ListingSkeleton({ variant = "grid", imageRatio = "1/1", seller = variant !== "compact", lines = 1, actions = false }) {
  const isRow = variant === "row";
  return (
    <div className={`listing-card listing-card--${variant} listing-skeleton`} aria-hidden="true">
      <div className="listing-card__media" style={isRow ? undefined : { aspectRatio: imageRatio }}>
        <Skeleton />
      </div>
      <div className="listing-card__body">
        <Skeleton width="78%" height={18} />
        <Skeleton width="34%" height={18} />
        {Array.from({ length: lines }, (_, i) => <Skeleton key={i} width={`${58 - i * 12}%`} height={14} />)}
        {seller && (
          <div className="listing-card__footer listing-skeleton__seller">
            <Skeleton width={26} height={26} radius="50%" />
            <Skeleton width="42%" height={14} />
          </div>
        )}
      </div>
      {actions && (
        <div className="listing-card__actions">
          <Skeleton width={104} height="var(--control-height-sm)" radius="var(--radius-md)" />
          <Skeleton width={120} height="var(--control-height-sm)" radius="var(--radius-md)" />
        </div>
      )}
    </div>
  );
}

/**
 * Announces loading once. Pass the real CardGrid's columns to match its breakpoints,
 * or omit columns to use the default grid or stacked row layout.
 */
export function ListingSkeletonGroup({ variant = "grid", count = 4, className, columns, label = "Loading…", ...cardProps }) {
  const announcement = <span className="sr-only">{label}</span>;
  const cards = Array.from({ length: count }, (_, i) => <ListingSkeleton key={i} variant={variant} {...cardProps} />);
  if (columns != null) {
    return (
      <div role="status">
        {announcement}
        <CardGrid columns={columns} className={className}>{cards}</CardGrid>
      </div>
    );
  }

  const classes = [variant === "row" ? "listing-skeleton-group listing-skeleton-group--row" : "ui-card-grid", className].filter(Boolean).join(" ");
  return (
    <div className={classes} role="status">
      {announcement}
      {cards}
    </div>
  );
}
