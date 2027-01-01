import { Coordinates, Qibla } from 'adhan';

const DEFAULT_ALIGNMENT_TOLERANCE_DEGREES = 3;
export const KAABA_LATITUDE = 21.4225;
export const KAABA_LONGITUDE = 39.8262;
const ANTIPODE_LATITUDE = -KAABA_LATITUDE;
const ANTIPODE_LONGITUDE = KAABA_LONGITUDE - 180;
const ANGLE_EPSILON = 1e-9;
const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function normalizeDegrees(degrees) {
  return ((degrees % 360) + 360) % 360;
}

function assertValidCoordinates(latitude, longitude) {
  if (
    !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || latitude < -90
    || latitude > 90
    || longitude < -180
    || longitude > 180
  ) {
    throw new RangeError('Latitude must be between -90 and 90, and longitude between -180 and 180.');
  }
}

export function calculateQiblaBearing(latitude, longitude) {
  assertValidCoordinates(latitude, longitude);

  if (
    (latitude === KAABA_LATITUDE && longitude === KAABA_LONGITUDE)
    || (latitude === ANTIPODE_LATITUDE && longitude === ANTIPODE_LONGITUDE)
  ) {
    throw new RangeError('Qibla bearing is undefined at the exact Kaaba and antipode coordinates.');
  }

  return normalizeDegrees(Qibla(new Coordinates(latitude, longitude)));
}

/** Returns the signed clockwise turn from the current heading to the Qibla bearing. */
export function getShortestAngleDelta(heading, qiblaBearing) {
  if (!Number.isFinite(heading) || !Number.isFinite(qiblaBearing)) {
    throw new RangeError('Heading and Qibla bearing must be finite numbers.');
  }

  return ((normalizeDegrees(qiblaBearing) - normalizeDegrees(heading) + 540) % 360) - 180;
}

export function getAlignmentStatus(
  heading,
  qiblaBearing,
  toleranceDegrees = DEFAULT_ALIGNMENT_TOLERANCE_DEGREES,
) {
  if (!Number.isFinite(toleranceDegrees) || toleranceDegrees < 0 || toleranceDegrees > 180) {
    throw new RangeError('Alignment tolerance must be between 0 and 180 degrees.');
  }

  const delta = getShortestAngleDelta(heading, qiblaBearing);
  if (Math.abs(delta) <= toleranceDegrees + ANGLE_EPSILON) return 'aligned';
  return delta > 0 ? 'right' : 'left';
}

/** Haversine great-circle distance from (latitude, longitude) to the Kaaba in kilometers. */
export function calculateDistanceToKaabaKm(latitude, longitude) {
  assertValidCoordinates(latitude, longitude);

  const dLat = (KAABA_LATITUDE - latitude) * DEG_TO_RAD;
  const dLng = (KAABA_LONGITUDE - longitude) * DEG_TO_RAD;
  const lat1Rad = latitude * DEG_TO_RAD;
  const lat2Rad = KAABA_LATITUDE * DEG_TO_RAD;

  const a = (Math.sin(dLat / 2) ** 2)
    + Math.cos(lat1Rad) * Math.cos(lat2Rad) * (Math.sin(dLng / 2) ** 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));

  return EARTH_RADIUS_KM * c;
}

function unwrapLongitude(lng, referenceLng) {
  let adjusted = lng;
  while (adjusted - referenceLng > 180) {
    adjusted -= 360;
  }
  while (adjusted - referenceLng < -180) {
    adjusted += 360;
  }
  return adjusted;
}

/**
 * Computes GeoJSON [lng, lat] coordinates along the great-circle geodesic arc
 * between (lat1, lng1) and (lat2, lng2), preserving longitude continuity across
 * the International Date Line (±180°).
 */
export function computeGeodesicPath(lat1, lng1, lat2, lng2, segments = 48) {
  assertValidCoordinates(lat1, lng1);
  assertValidCoordinates(lat2, lng2);

  const safeSegments = Math.max(1, Math.floor(Number.isFinite(segments) ? segments : 48));

  const phi1 = lat1 * DEG_TO_RAD;
  const lambda1 = lng1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const lambda2 = lng2 * DEG_TO_RAD;

  const x1 = Math.cos(phi1) * Math.cos(lambda1);
  const y1 = Math.cos(phi1) * Math.sin(lambda1);
  const z1 = Math.sin(phi1);

  const x2 = Math.cos(phi2) * Math.cos(lambda2);
  const y2 = Math.cos(phi2) * Math.sin(lambda2);
  const z2 = Math.sin(phi2);

  const dot = Math.min(1, Math.max(-1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);

  const coords = [];
  let prevLng = lng1;
  for (let i = 0; i <= safeSegments; i += 1) {
    const f = i / safeSegments;
    let x;
    let y;
    let z;

    if (omega < 1e-6) {
      x = x1 + f * (x2 - x1);
      y = y1 + f * (y2 - y1);
      z = z1 + f * (z2 - z1);
    } else {
      const sinOmega = Math.sin(omega);
      const a = Math.sin((1 - f) * omega) / sinOmega;
      const b = Math.sin(f * omega) / sinOmega;
      x = a * x1 + b * x2;
      y = a * y1 + b * y2;
      z = a * z1 + b * z2;
    }

    const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) * RAD_TO_DEG;
    const rawLng = Math.atan2(y, x) * RAD_TO_DEG;
    const lng = i === 0 ? rawLng : unwrapLongitude(rawLng, prevLng);
    prevLng = lng;
    coords.push([lng, lat]);
  }

  return coords;
}

function destinationPoint(lat, lng, bearingDeg, distanceKm) {
  const angularDistance = distanceKm / EARTH_RADIUS_KM;
  const bearingRad = normalizeDegrees(bearingDeg) * DEG_TO_RAD;
  const phi1 = lat * DEG_TO_RAD;
  const lambda1 = lng * DEG_TO_RAD;

  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);
  const sinAd = Math.sin(angularDistance);
  const cosAd = Math.cos(angularDistance);

  const sinPhi2 = sinPhi1 * cosAd + cosPhi1 * sinAd * Math.cos(bearingRad);
  const phi2 = Math.asin(Math.min(1, Math.max(-1, sinPhi2)));
  const lambda2 = lambda1 + Math.atan2(
    Math.sin(bearingRad) * sinAd * cosPhi1,
    cosAd - sinPhi1 * Math.sin(phi2),
  );

  const normalizedLng = ((((lambda2 * RAD_TO_DEG) + 540) % 360) - 180);
  return [normalizedLng, phi2 * RAD_TO_DEG];
}

/**
 * Computes continuous (date-line unwrapped) GeoJSON [lng, lat] coordinates
 * extending from (lat, lng) along headingDeg out to distanceKm.
 */
export function computeFacingLinePath(lat, lng, headingDeg, distanceKm = 1800, segments = 24) {
  assertValidCoordinates(lat, lng);
  if (!Number.isFinite(headingDeg)) {
    throw new RangeError('Heading must be a finite number.');
  }

  const safeDistance = Math.max(1, Number.isFinite(distanceKm) ? distanceKm : 1800);
  const safeSegments = Math.max(1, Math.floor(Number.isFinite(segments) ? segments : 24));

  const coords = [[lng, lat]];
  let prevLng = lng;
  for (let i = 1; i <= safeSegments; i += 1) {
    const stepDist = (safeDistance * i) / safeSegments;
    const [rawLng, destLat] = destinationPoint(lat, lng, headingDeg, stepDist);
    const unwrappedLng = unwrapLongitude(rawLng, prevLng);
    prevLng = unwrappedLng;
    coords.push([unwrappedLng, destLat]);
  }

  return coords;
}

/**
 * Computes a GeoJSON Polygon Feature representing a translucent live-heading beam
 * originating from (lat, lng) along headingDeg.
 */
export function computeFacingBeamPolygon(
  lat,
  lng,
  headingDeg,
  distanceKm = 1800,
  halfAngleDeg = 12,
) {
  assertValidCoordinates(lat, lng);
  if (!Number.isFinite(headingDeg)) {
    throw new RangeError('Heading must be a finite number.');
  }

  const safeDistance = Math.max(1, Number.isFinite(distanceKm) ? distanceKm : 1800);
  const safeHalfAngle = Math.min(89, Math.max(1, Number.isFinite(halfAngleDeg) ? halfAngleDeg : 12));
  const arcSteps = 8;

  const ring = [[lng, lat]];
  for (let i = 0; i <= arcSteps; i += 1) {
    const angle = headingDeg - safeHalfAngle + (2 * safeHalfAngle * i) / arcSteps;
    const [destLng, destLat] = destinationPoint(lat, lng, angle, safeDistance);
    ring.push([unwrapLongitude(destLng, lng), destLat]);
  }
  ring.push([lng, lat]);

  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  };
}
