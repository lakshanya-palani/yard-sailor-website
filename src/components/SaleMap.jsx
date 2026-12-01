import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { calculateDistanceMiles, getPublicLocation, hasValidCoordinates } from "../utils/location";
import { formatDistance, formatSaleStart } from "../lib/format";
import "./SaleMap.css";
import { saleStatusLabel } from "../utils/saleTime";
import useSaleClock from "../utils/useSaleClock";
import { StatusMessage } from "./ui/StatusMessage";

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_TOKEN;

function createPopupContent({ imageUrl, status, title, distance, location, start, description }, onOpen) {
  const content = document.createElement("div");
  content.className = "yard-sale-popup";

  function append(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text) element.textContent = text;
    content.appendChild(element);
    return element;
  }

  if (imageUrl) {
    const image = append("img", "yard-sale-popup__img");
    image.src = imageUrl;
    image.alt = "";
  }
  if (status) append("span", "yard-sale-popup__status", status);
  append("strong", "yard-sale-popup__title", title);
  if (distance) append("span", "yard-sale-popup__meta yard-sale-popup__distance", distance);
  if (location) append("span", "yard-sale-popup__meta", location);
  if (start) append("span", "yard-sale-popup__meta", start);
  if (description) append("p", "yard-sale-popup__description", description);
  const button = append("button", "yard-sale-popup__button", "View yard sale");
  button.type = "button";
  button.addEventListener("click", onOpen);
  return content;
}

function SaleMap({
  sales,
  selectedSaleId = null,
  selectionRequest = 0,
  onSelectSale,
  onUnavailable,
  center = null,
  className = "",
}) {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(new Map());
  const fittedRef = useRef(false);
  const navigate = useNavigate();
  const [unavailable, setUnavailable] = useState(false);
  const now = useSaleClock();
  const openSale = useEffectEvent(id => navigate(`/yard-sale/${id}`));
  const selectPin = useEffectEvent(id => onSelectSale?.(id));
  const mapFailed = useEffectEvent(() => onUnavailable?.());

  useEffect(() => {
    let active = true;
    let map;
    let resizeObserver;
    const markers = markersRef.current;
    function cleanUpMap() {
      resizeObserver?.disconnect();
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      map?.remove();
      map = null;
      mapRef.current = null;
    }
    function showFallback() {
      queueMicrotask(() => {
        if (!active) return;
        active = false;
        cleanUpMap();
        setUnavailable(true);
        mapFailed();
      });
    }

    try {
      map = new mapboxgl.Map({
        container: mapContainer.current,
        style: "mapbox://styles/mapbox/streets-v12",
        center: [-122.0308, 36.9741],
        zoom: 12,
      });
      mapRef.current = map;
      map.addControl(new mapboxgl.NavigationControl(), "top-right");
      map.on("error", ({ error }) => {
        if ([401, 403].includes(error?.status) && map && !map.isStyleLoaded()) showFallback();
      });
      resizeObserver = new ResizeObserver(() => map?.resize());
      resizeObserver.observe(mapContainer.current);
    } catch {
      showFallback();
    }

    return () => {
      active = false;
      cleanUpMap();
      fittedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    const markers = markersRef.current;
    const validSales = sales.filter(sale => hasValidCoordinates(sale.lat, sale.lng));
    const activeIds = new Set(validSales.map(sale => sale.id));
    for (const [id, { marker }] of markers) {
      if (!activeIds.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    }

    validSales.forEach((sale, index) => {
      const latitude = Number(sale.lat);
      const longitude = Number(sale.lng);
      const distance = sale.distance ?? (center
        ? calculateDistanceMiles(center.latitude, center.longitude, latitude, longitude)
        : null);
      const details = {
        imageUrl: sale.images?.[0],
        status: sale.status ? saleStatusLabel(sale, now) : "",
        title: sale.title,
        distance: formatDistance(distance),
        location: getPublicLocation(sale.address),
        start: sale.start_time ? formatSaleStart(sale) : "",
        description: sale.description?.slice(0, 140),
      };
      const contentKey = JSON.stringify(details);
      const position = [longitude, latitude];
      let entry = markers.get(sale.id);
      if (!entry) {
        const pin = document.createElement("button");
        pin.type = "button";
        pin.className = "sale-map-pin";
        pin.addEventListener("click", () => selectPin(sale.id));
        const marker = new mapboxgl.Marker({ element: pin, anchor: "bottom" })
          .setLngLat(position)
          .setPopup(new mapboxgl.Popup({ offset: 25 }))
          .addTo(mapRef.current);
        entry = { marker, latitude, longitude, contentKey: null };
        markers.set(sale.id, entry);
      }
      if (entry.latitude !== latitude || entry.longitude !== longitude) {
        entry.marker.setLngLat(position);
        entry.latitude = latitude;
        entry.longitude = longitude;
      }
      if (entry.contentKey !== contentKey) {
        const popup = entry.marker.getPopup();
        const focused = popup.isOpen() && popup.getElement().contains(document.activeElement);
        const content = createPopupContent(details, () => openSale(sale.id));
        popup.setDOMContent(content);
        if (focused) content.querySelector("button").focus();
        entry.contentKey = contentKey;
      }
      const pin = entry.marker.getElement();
      const number = String(index + 1);
      if (pin.textContent !== number) pin.textContent = number;
      pin.setAttribute("aria-label", `${index + 1}. ${sale.title}`);
      pin.classList.toggle("selected-yard-sale-marker", sale.id === selectedSaleId);
    });
    if (!fittedRef.current && validSales.length && !center) {
      fittedRef.current = true;
      if (validSales.length === 1) mapRef.current.jumpTo({ center: [Number(validSales[0].lng), Number(validSales[0].lat)], zoom: 12 });
      else {
        const bounds = new mapboxgl.LngLatBounds();
        validSales.forEach(sale => bounds.extend([Number(sale.lng), Number(sale.lat)]));
        mapRef.current.fitBounds(bounds, { padding: 70, maxZoom: 12, duration: 0 });
      }
    }
  }, [sales, center, now, selectedSaleId]);

  useEffect(() => {
    const selected = markersRef.current.get(selectedSaleId);
    if (selected && mapRef.current) {
      mapRef.current.flyTo({ center: [selected.longitude, selected.latitude], zoom: 13 });
      if (!selected.marker.getPopup().isOpen()) selected.marker.togglePopup();
    }
  }, [selectedSaleId, selectionRequest]);

  useEffect(() => {
    if (mapRef.current && center && hasValidCoordinates(center.latitude, center.longitude)) {
      mapRef.current.flyTo({ center: [Number(center.longitude), Number(center.latitude)], zoom: 12 });
    }
  }, [center]);

  if (unavailable) {
    return (
      <div className={`sale-map sale-map--unavailable ${className}`.trim()}>
        <StatusMessage compact title="Map unavailable" />
      </div>
    );
  }
  return <div ref={mapContainer} className={`sale-map ${className}`.trim()} aria-label="Map of nearby yard sales" />;
}

export default SaleMap;
