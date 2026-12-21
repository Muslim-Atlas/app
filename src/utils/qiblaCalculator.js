import { Coordinates, Qibla } from 'adhan';

const DEFAULT_ALIGNMENT_TOLERANCE_DEGREES = 3;
const KAABA_LATITUDE = 21.4225;
const KAABA_LONGITUDE = 39.8262;
const ANTIPODE_LATITUDE = -KAABA_LATITUDE;
const ANTIPODE_LONGITUDE = KAABA_LONGITUDE - 180;
const ANGLE_EPSILON = 1e-9;

function normalizeDegrees(degrees) {
  return ((degrees % 360) + 360) % 360;
}

export function calculateQiblaBearing(latitude, longitude) {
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
