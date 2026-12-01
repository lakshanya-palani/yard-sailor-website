import ReportDialog from "./ReportDialog";

const REPORT_REASONS = [
  { value: "scam", label: "Scam or fraudulent activity" },
  { value: "harassment", label: "Harassment or inappropriate behavior" },
  { value: "misleading", label: "Misleading seller information" },
  { value: "suspicious", label: "Suspicious account activity" },
  { value: "other", label: "Other" },
];

export default function ReportSeller({ sellerId }) {
  return (
    <ReportDialog subjectId={sellerId} ownerId={sellerId} title="Report seller"
      table="seller_reports" subject={{ seller_id: sellerId }} reasons={REPORT_REASONS} />
  );
}
