import { Skeleton } from "../ui/Skeleton";
import "./DetailLayout.css";
import "./ImageGallery.css";

/** Two-column listing detail: media on the left, info panel on the right; stacked below 900px. */
export function DetailLayout({ media, children, className }) {
  return (
    <div className={["listing-detail", className].filter(Boolean).join(" ")}>
      <div className="listing-detail__media">{media}</div>
      <div className="listing-detail__panel">{children}</div>
    </div>
  );
}

export function DetailLayoutSkeleton({ label, yardSale = false }) {
  return (
    <>
      <p className="sr-only" role="status">{label}</p>
      <div aria-hidden="true">
        <DetailLayout media={<div className="listing-gallery__frame"><Skeleton className="listing-detail__skeleton-media" height="100%" /></div>}>
          <div className="listing-detail__skeleton-lines">
            {yardSale && <Skeleton width={72} height={13} />}
            <Skeleton width="86%" height="clamp(30px, 4vw, 42px)" />
            <Skeleton width="28%" height={yardSale ? 22 : 26} />
          </div>
          <div className="listing-detail__skeleton-lines">
            <Skeleton width="58%" height={16} />
            <Skeleton width="66%" height={16} />
            {!yardSale && <Skeleton width="46%" height={16} />}
          </div>
          <div className="listing-detail__skeleton-lines">
            <Skeleton width="34%" height={20} />
            <Skeleton width="95%" height={16} />
            <Skeleton width="76%" height={16} />
          </div>
          <div className="listing-detail__skeleton-seller">
            <Skeleton width={42} height={42} radius="50%" />
            <div className="listing-detail__skeleton-lines">
              <Skeleton width="min(70%, 70px)" height={12} />
              <Skeleton width="min(90%, 132px)" height={16} />
            </div>
          </div>
          <Skeleton width={yardSale ? 142 : "100%"} height="var(--control-height)" radius="var(--radius-md)" />
        </DetailLayout>
      </div>
    </>
  );
}
