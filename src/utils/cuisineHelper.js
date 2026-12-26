const GENERIC_TYPES = new Set([
  'restaurant',
  'halal_restaurant',
  'food',
  'point_of_interest',
  'establishment',
  'store',
  'tourist_attraction',
  'meal_delivery',
  'meal_takeaway',
]);

const DISPLAY_NAME_OVERRIDES = {
  'hamburger restaurant': 'Burgers',
  'steak house': 'Steakhouse',
  steakhouse: 'Steakhouse',
  'fast food restaurant': 'Fast Food',
  'middle eastern restaurant': 'Middle Eastern',
  'ice cream shop': 'Ice Cream',
  'dessert shop': 'Desserts',
  'coffee shop': 'Coffee Shop',
  'sandwich shop': 'Sandwiches',
  'kebab shop': 'Kebab',
  cafe: 'Cafe',
  bakery: 'Bakery',
};

const TYPE_CUISINE_MAP = {
  pakistani_restaurant: 'Pakistani',
  indian_restaurant: 'Indian',
  turkish_restaurant: 'Turkish',
  lebanese_restaurant: 'Lebanese',
  middle_eastern_restaurant: 'Middle Eastern',
  afghani_restaurant: 'Afghani',
  mediterranean_restaurant: 'Mediterranean',
  hamburger_restaurant: 'Burgers',
  steak_house: 'Steakhouse',
  pizza_restaurant: 'Pizza',
  fast_food_restaurant: 'Fast Food',
  seafood_restaurant: 'Seafood',
  chinese_restaurant: 'Chinese',
  japanese_restaurant: 'Japanese',
  thai_restaurant: 'Thai',
  indonesian_restaurant: 'Indonesian',
  malaysian_restaurant: 'Malaysian',
  african_restaurant: 'African',
  barbecue_restaurant: 'BBQ',
  breakfast_restaurant: 'Breakfast',
  brunch_restaurant: 'Brunch',
  mexican_restaurant: 'Mexican',
  italian_restaurant: 'Italian',
  french_restaurant: 'French',
  greek_restaurant: 'Greek',
  american_restaurant: 'American',
  vietnamese_restaurant: 'Vietnamese',
  korean_restaurant: 'Korean',
  ramen_restaurant: 'Ramen',
  sushi_restaurant: 'Sushi',
  vegan_restaurant: 'Vegan',
  vegetarian_restaurant: 'Vegetarian',
  kebab_shop: 'Kebab',
  sandwich_shop: 'Sandwiches',
  bakery: 'Bakery',
  cafe: 'Cafe',
  coffee_shop: 'Coffee Shop',
  dessert_shop: 'Desserts',
  ice_cream_shop: 'Ice Cream',
};

const NON_CUISINE_LABELS = new Set([
  'restaurant',
  'halal restaurant',
  'halal eatery',
  'food',
  'point of interest',
  'establishment',
  'meal delivery',
  'meal takeaway',
  'delivery',
  'takeaway',
  'take out',
  'takeout',
  'food delivery',
]);

function normalizeDisplayName(rawText) {
  if (typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (NON_CUISINE_LABELS.has(lower)) {
    return null;
  }

  if (DISPLAY_NAME_OVERRIDES[lower]) {
    return DISPLAY_NAME_OVERRIDES[lower];
  }

  const stripped = trimmed.replace(/\s+restaurant$/i, '').trim();
  if (!stripped) return null;

  const strippedLower = stripped.toLowerCase();
  if (DISPLAY_NAME_OVERRIDES[strippedLower]) {
    return DISPLAY_NAME_OVERRIDES[strippedLower];
  }

  return stripped;
}

/**
 * Derive a human-readable cuisine category label for a halal food place.
 *
 * Priority:
 * 1. `place.primaryTypeDisplayName.text` (normalized)
 * 2. `place.primaryType` / `place.types` curated lookup map
 * 3. Returns `null` when no real cuisine type is available (never shows generic/service labels).
 */
export function getCuisineCategory(place) {
  if (!place || typeof place !== 'object') {
    return null;
  }

  // Priority 1: Google Places primaryTypeDisplayName
  const displayName = normalizeDisplayName(place.primaryTypeDisplayName?.text);
  if (displayName) {
    return displayName;
  }

  // Priority 2a: primaryType lookup (if specific)
  if (
    typeof place.primaryType === 'string' &&
    !GENERIC_TYPES.has(place.primaryType) &&
    TYPE_CUISINE_MAP[place.primaryType]
  ) {
    return TYPE_CUISINE_MAP[place.primaryType];
  }

  // Priority 2b: types[] lookup (prefer specific cuisines over generic restaurant/food)
  if (Array.isArray(place.types)) {
    for (const type of place.types) {
      if (typeof type === 'string' && !GENERIC_TYPES.has(type) && TYPE_CUISINE_MAP[type]) {
        return TYPE_CUISINE_MAP[type];
      }
    }
  }

  // No specific cuisine found — render nothing
  return null;
}
