import ReportDialog from "./ReportDialog";

const REPORT_REASONS = [
  { value: "scam", label: "Scam or suspicious activity" },
  { value: "misleading", label: "Misleading listing information" },
  { value: "prohibited", label: "Prohibited or unsafe item" },
  { value: "harassment", label: "Harassment or inappropriate content" },
  { value: "other", label: "Other" },
];

export default function ReportListing({ listingId, listingType = "product", ownerId }) {
  return (
    <ReportDialog subjectId={listingId} ownerId={ownerId} title="Report listing"
      table="listing_reports" subject={{ listing_id: listingId, listing_type: listingType }} reasons={REPORT_REASONS} />
  );
}
