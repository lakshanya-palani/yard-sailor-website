// Timestamps are absolute instants. Older records without an end time expire
// 24 hours after their start because their original time zone is not stored.
function saleTimeRange(sale) {
  const start = sale.start_time ? Date.parse(sale.start_time) : NaN;
  const end = sale.end_time ? Date.parse(sale.end_time) : (Number.isFinite(start) ? start + 24 * 60 * 60 * 1000 : NaN);
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? { start, end } : null;
}

export function getSaleStatus(sale, now = Date.now()) {
  if (["cancelled", "completed", "draft"].includes(sale.status)) return sale.status;
  const range = saleTimeRange(sale);
  if (!range) return "unknown";
  const { start, end } = range;
  if (now >= end) return "ended";
  return now < start ? "upcoming" : "live";
}

export function saleStatusLabel(sale, now) {
  const status = getSaleStatus(sale, now);
  return ({ upcoming: "Upcoming", live: "Happening now", ended: "Ended", cancelled: "Cancelled", completed: "Ended", draft: "Draft", unknown: "Time unavailable" })[status] || "Time unavailable";
}

// Filter windows use the viewer's local calendar and half-open intervals.
export function saleOverlapsLocalWindow(sale, window, now = Date.now(), customDate) {
  const range = saleTimeRange(sale);
  const windowStart = new Date(now);
  if (!range || !Number.isFinite(windowStart.getTime())) return false;
  windowStart.setHours(0, 0, 0, 0);
  let days = 1;
  switch (window) {
    case "today": break;
    case "tomorrow":
      windowStart.setDate(windowStart.getDate() + 1);
      break;
    case "weekend": {
      const day = windowStart.getDay();
      windowStart.setDate(windowStart.getDate() + (day === 0 ? -1 : 6 - day));
      days = 2;
      break;
    }
    case "week":
      days = 7;
      break;
    case "custom": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(customDate ?? "")) return false;
      const [year, month, day] = customDate.split("-").map(Number);
      windowStart.setFullYear(year, month - 1, day);
      if (year < 1 || windowStart.getFullYear() !== year || windowStart.getMonth() !== month - 1 || windowStart.getDate() !== day) return false;
      break;
    }
    default:
      return false;
  }
  const windowEnd = new Date(windowStart);
  windowEnd.setDate(windowEnd.getDate() + days);
  return range.start < windowEnd.getTime() && range.end > windowStart.getTime();
}
