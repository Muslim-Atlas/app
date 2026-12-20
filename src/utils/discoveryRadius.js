export const RADIUS_STEPS = [8000, 15000, 30000, 50000];
export const MAX_DISCOVERY_RADIUS_METERS = 50000;
export const DISCOVERY_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days (720 hours)

/**
 * Great-circle Haversine distance in meters.
 */
export function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Extracts finite coordinates from either Places API v1 (`location`) or legacy (`geometry.location`).
 * Uses Number.isFinite so Prime Meridian (lng = 0) and Equator (lat = 0) are treated as valid.
 */
export function getPlaceCoords(place) {
  const lat = place?.location?.latitude ?? place?.geometry?.location?.lat;
  const lng = place?.location?.longitude ?? place?.geometry?.location?.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

/**
 * Quantized ~1.1 km grid cell cache key (2 decimal places) scoped by discovery category.
 */
export function getDiscoveryCacheKey(lat, lng, category) {
  return `@discovery_${category}_${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;
}

/**
 * Client-side town cap + zero-API-call radius expansion.
 * If >= 1 place is within 8 km, returns only places <= 8 km.
 * Otherwise expands strictly in memory through [8000, 15000, 30000, 50000].
 * If all places exceed the maximum step (extreme remote fallback), keeps the single nearest place.
 */
export function filterByTownRadius(places, steps = RADIUS_STEPS, center = null) {
  const fallbackRadius = steps[steps.length - 1] ?? MAX_DISCOVERY_RADIUS_METERS;
  if (!Array.isArray(places) || places.length === 0) {
    return { places: [], radius: fallbackRadius };
  }

  const distanceFromCenter = (place) => {
    if (Number.isFinite(center?.lat) && Number.isFinite(center?.lng)) {
      const coords = getPlaceCoords(place);
      return coords ? haversineDistance(center.lat, center.lng, coords.lat, coords.lng) : Infinity;
    }
    return Number.isFinite(place?.distMeters) ? place.distMeters : Infinity;
  };

  for (const step of steps) {
    const within = places.filter((place) => distanceFromCenter(place) <= step);
    if (within.length > 0) {
      return { places: within, radius: step };
    }
  }

  // Extreme remote fallback (> 50 km): keep the single nearest place
  const sorted = [...places].sort((a, b) => distanceFromCenter(a) - distanceFromCenter(b));
  return { places: [sorted[0]], radius: fallbackRadius };
}

/**
 * Computes a Mapbox camera `setCamera({ bounds })` payload framing the active origin
 * and the nearest visible pin(s) with safe top/bottom padding.
 */
export function computeDiscoveryCameraFit(origin, places, options = {}) {
  const originLat = origin?.latitude;
  const originLng = origin?.longitude;
  if (!Number.isFinite(originLat) || !Number.isFinite(originLng)) return null;
  if (!Array.isArray(places) || places.length === 0) return null;

  const localPins = places.slice(0, 5);
  const nearestCoords = getPlaceCoords(localPins[0]);
  if (!nearestCoords) return null;

  const pinsWithDistance = localPins
    .map((pin) => {
      const coords = getPlaceCoords(pin);
      if (!coords) return null;
      return {
        lat: coords.lat,
        lng: coords.lng,
        dist: haversineDistance(nearestCoords.lat, nearestCoords.lng, coords.lat, coords.lng),
      };
    })
    .filter(Boolean);

  if (pinsWithDistance.length === 0) return null;

  const denseClusterPins = pinsWithDistance.filter((p) => p.dist <= 400);
  const isDense = denseClusterPins.length >= 2;
  const targetPins = isDense ? denseClusterPins : pinsWithDistance;

  const coords = [
    [originLng, originLat],
    ...targetPins.map((p) => [p.lng, p.lat]),
  ];

  let maxLat = Math.max(...coords.map((c) => c[1]));
  let minLat = Math.min(...coords.map((c) => c[1]));
  let maxLng = Math.max(...coords.map((c) => c[0]));
  let minLng = Math.min(...coords.map((c) => c[0]));

  const minBoxSpan = isDense ? 0.0012 : 0.002;
  const latDiff = maxLat - minLat;
  const lngDiff = maxLng - minLng;

  if (latDiff < minBoxSpan) {
    const pad = (minBoxSpan - latDiff) / 2;
    maxLat += pad;
    minLat -= pad;
  }
  if (lngDiff < minBoxSpan) {
    const pad = (minBoxSpan - lngDiff) / 2;
    maxLng += pad;
    minLng -= pad;
  }

  return {
    bounds: {
      ne: [maxLng, maxLat],
      sw: [minLng, minLat],
      paddingTop: options.paddingTop ?? 120,
      paddingBottom: options.paddingBottom ?? 280,
      paddingLeft: options.paddingLeft ?? 80,
      paddingRight: options.paddingRight ?? 80,
    },
    animationDuration: options.animationDuration ?? 1000,
    animationMode: 'easeTo',
  };
}
