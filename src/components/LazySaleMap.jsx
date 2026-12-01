import { lazy, Suspense, useEffect } from "react";
import { StatusMessage } from "./ui/StatusMessage";

const SaleMap = lazy(() => import("./SaleMap").catch(() => ({ default: UnavailableMap })));

function UnavailableMap({ onUnavailable, className }) {
  useEffect(() => { onUnavailable?.(); }, [onUnavailable]);
  return <StatusMessage compact title="Map unavailable" className={`sale-map ${className || ""}`} />;
}

export default function LazySaleMap(props) {
  const fallback = <StatusMessage kind="loading" title="Loading map…" className={`sale-map ${props.className || ""}`} />;
  return <Suspense fallback={fallback}><SaleMap {...props} /></Suspense>;
}
