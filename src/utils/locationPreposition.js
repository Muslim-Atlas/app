const AREA_TYPES = new Set([
  'locality',
  'postal_town',
  'sublocality',
  'neighborhood',
  'country',
  'postal_code',
]);

const POI_TYPES = new Set([
  'premise',
  'subpremise',
  'street_address',
  'establishment',
  'point_of_interest',
  'mosque',
  'restaurant',
  'food',
  'place_of_worship',
  'transit_station',
  'subway_station',
  'train_station',
  'bus_station',
  'airport',
  'landmark',
]);

function isAreaType(type) {
  if (typeof type !== 'string') {
    return false;
  }
  return (
    AREA_TYPES.has(type) ||
    type.startsWith('sublocality') ||
    type.startsWith('administrative_area_level_')
  );
}

/**
 * Classifies Google Places `types` into 'area' or 'poi'.
 * Defaults to 'area'.
 */
export function getLocationType(placeTypes) {
  if (!Array.isArray(placeTypes) || placeTypes.length === 0) {
    return 'area';
  }
  if (placeTypes.some(isAreaType)) {
    return 'area';
  }
  if (placeTypes.some((type) => POI_TYPES.has(type))) {
    return 'poi';
  }
  return 'area';
}

/**
 * Returns 'in' for geographic areas and 'near' for specific buildings/POIs.
 * Defaults to 'in'.
 */
export function getLocationPreposition(placeTypes) {
  return getLocationType(placeTypes) === 'poi' ? 'near' : 'in';
}
