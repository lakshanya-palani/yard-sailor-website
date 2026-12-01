const EARTH_RADIUS_MILES = 3958.8;
let locationRequest;
let cachedLocation;
let cachedLocationAt = 0;
let finderLocation;
const LOCATION_CACHE_MS = 5 * 60 * 1000;

export function calculateDistanceMiles(lat1, lon1, lat2, lon2) {
  if (!hasValidCoordinates(lat1, lon1) || !hasValidCoordinates(lat2, lon2)) return null;
  const values = [lat1, lon1, lat2, lon2].map(Number);
  if (values.some((value) => !Number.isFinite(value))) return null;

  const [startLat, startLon, endLat, endLon] = values;
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(endLat - startLat);
  const longitudeDelta = toRadians(endLon - startLon);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(startLat)) *
      Math.cos(toRadians(endLat)) *
      Math.sin(longitudeDelta / 2) ** 2;

  return EARTH_RADIUS_MILES * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function hasValidCoordinates(latitude, longitude) {
  if (latitude == null || longitude == null || String(latitude).trim() === "" || String(longitude).trim() === "") return false;
  const lat = Number(latitude);
  const lng = Number(longitude);

  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function requestUserLocation({ refresh = false } = {}) {
  if (locationRequest) return locationRequest;
  if (!refresh && cachedLocation && Date.now() - cachedLocationAt < LOCATION_CACHE_MS) {
    return Promise.resolve(cachedLocation);
  }
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);

  locationRequest = new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve(hasValidCoordinates(coords.latitude, coords.longitude)
        ? { latitude: coords.latitude, longitude: coords.longitude } : null),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: refresh ? 0 : LOCATION_CACHE_MS }
    );
  }).then((location) => {
    if (location) {
      cachedLocation = location;
      cachedLocationAt = Date.now();
    }
    return location;
  }).finally(() => { locationRequest = null; });

  return locationRequest;
}

// Keep the selected coordinates in memory. Router history only holds the reference.
export function rememberFinderLocation(location, userId, now = Date.now()) {
  const token = crypto.randomUUID();
  finderLocation = { token, userId, location, expires: now + LOCATION_CACHE_MS };
  return token;
}

export function readFinderLocation(token, userId, now = Date.now()) {
  if (!finderLocation || finderLocation.expires <= now) return null;
  return finderLocation.token === token && finderLocation.userId === userId
    ? finderLocation.location
    : null;
}

export async function geocodeAddress(address) {
  const token = import.meta.env.VITE_MAPBOX_TOKEN;
  const unavailable = "Address search is unavailable right now. Try again.";
  if (!token) throw new Error(unavailable);

  let feature;
  try {
    const response = await fetch(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(address)}.json?access_token=${encodeURIComponent(token)}&limit=1&country=US`,
      { signal: AbortSignal.timeout(10000) },
    );
    if (!response.ok) throw new Error();
    feature = (await response.json()).features?.[0];
  } catch {
    throw new Error(unavailable);
  }
  const geometryCoordinates = feature?.geometry?.coordinates;
  const [longitude, latitude] = Array.isArray(geometryCoordinates) ? geometryCoordinates : [];
  if (!hasValidCoordinates(latitude, longitude)) {
    throw new Error("Couldn't find that location. Check the city, ZIP code, or address.");
  }

  return { latitude: Number(latitude), longitude: Number(longitude), placeName: feature.place_name };
}

export function getPublicLocation(address) {
  if (!address) return "Location available on listing";
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.length >= 3 ? parts.slice(-3, -1).join(", ") : parts.slice(-2).join(", ");
}
