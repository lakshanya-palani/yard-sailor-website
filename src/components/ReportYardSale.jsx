import ReportDialog from "./ReportDialog";

const REPORT_REASONS = [
  { value: "scam", label: "Scam or suspicious activity" },
  { value: "misleading", label: "Misleading yard sale information" },
  { value: "prohibited", label: "Prohibited or unsafe activity" },
  { value: "harassment", label: "Harassment or inappropriate content" },
  { value: "other", label: "Other" },
];

export default function ReportYardSale({ saleId, hostId }) {
  return (
    <ReportDialog subjectId={saleId} ownerId={hostId} title="Report yard sale"
      table="yard_sale_reports" subject={{ sale_id: saleId }} reasons={REPORT_REASONS} />
  );
}
