import {
  RADIUS_STEPS,
  MAX_DISCOVERY_RADIUS_METERS,
  DISCOVERY_CACHE_TTL_MS,
  haversineDistance,
  getPlaceCoords,
  getDiscoveryCacheKey,
  filterByTownRadius,
  computeDiscoveryCameraFit,
} from '../../src/utils/discoveryRadius';

describe('discoveryRadius helpers (MA-18)', () => {
  describe('constants', () => {
    it('defines expected radius steps, max radius, and 30-day TTL', () => {
      expect(RADIUS_STEPS).toEqual([8000, 15000, 30000, 50000]);
      expect(MAX_DISCOVERY_RADIUS_METERS).toBe(50000);
      expect(DISCOVERY_CACHE_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
    });
  });

  describe('getPlaceCoords (Prime Meridian 0° safe)', () => {
    it('accepts longitude = 0 (Prime Meridian) and latitude = 0 (Equator)', () => {
      expect(getPlaceCoords({ location: { latitude: 51.4769, longitude: 0 } })).toEqual({
        lat: 51.4769,
        lng: 0,
      });
      expect(getPlaceCoords({ location: { latitude: 0, longitude: 0 } })).toEqual({
        lat: 0,
        lng: 0,
      });
      expect(getPlaceCoords({ geometry: { location: { lat: 0, lng: 0 } } })).toEqual({
        lat: 0,
        lng: 0,
      });
    });

    it('returns null for missing, NaN, or non-finite coordinates', () => {
      expect(getPlaceCoords(null)).toBeNull();
      expect(getPlaceCoords({})).toBeNull();
      expect(getPlaceCoords({ location: { latitude: NaN, longitude: 0 } })).toBeNull();
      expect(getPlaceCoords({ location: { latitude: 51.5, longitude: Infinity } })).toBeNull();
      expect(getPlaceCoords({ location: { latitude: '51.5', longitude: 0 } })).toBeNull();
    });
  });

  describe('getDiscoveryCacheKey', () => {
    it('quantizes coordinates to ~1.1km grid cells (2 decimal places) with category', () => {
      expect(getDiscoveryCacheKey(51.5074, -0.1278, 'mosque')).toBe('@discovery_mosque_51.51,-0.13');
      expect(getDiscoveryCacheKey(51.5099, -0.1251, 'mosque')).toBe('@discovery_mosque_51.51,-0.13');
      expect(getDiscoveryCacheKey(51.5074, 0, 'food')).toBe('@discovery_food_51.51,0.00');
    });
  });

  describe('filterByTownRadius', () => {
    it('caps dense results strictly to <= 8 km when at least 1 place is within 8 km', () => {
      const places = [
        { id: 'near-1', distMeters: 1200 },
        { id: 'near-2', distMeters: 7999 },
        { id: 'edge-8k', distMeters: 8000 },
        { id: 'outside-1', distMeters: 8001 },
        { id: 'far-1', distMeters: 22000 },
      ];

      const result = filterByTownRadius(places);
      expect(result.radius).toBe(8000);
      expect(result.places.map((p) => p.id)).toEqual(['near-1', 'near-2', 'edge-8k']);
    });

    it('expands in memory from 8km -> 15km -> 30km -> 50km when inner radii have 0 results', () => {
      const at15k = [
        { id: 'p12', distMeters: 12000 },
        { id: 'p20', distMeters: 20000 },
      ];
      expect(filterByTownRadius(at15k)).toEqual({
        radius: 15000,
        places: [{ id: 'p12', distMeters: 12000 }],
      });

      const at30k = [
        { id: 'p25', distMeters: 25000 },
        { id: 'p40', distMeters: 40000 },
      ];
      expect(filterByTownRadius(at30k)).toEqual({
        radius: 30000,
        places: [{ id: 'p25', distMeters: 25000 }],
      });

      const at50k = [
        { id: 'p45', distMeters: 45000 },
        { id: 'p60', distMeters: 60000 },
      ];
      expect(filterByTownRadius(at50k)).toEqual({
        radius: 50000,
        places: [{ id: 'p45', distMeters: 45000 }],
      });
    });

    it('preserves single nearest fallback place when all results exceed 50 km', () => {
      const remote = [
        { id: 'far-2', distMeters: 95000 },
        { id: 'far-1', distMeters: 72000 },
      ];
      const result = filterByTownRadius(remote);
      expect(result.radius).toBe(50000);
      expect(result.places).toEqual([{ id: 'far-1', distMeters: 72000 }]);
    });

    it('returns empty array when input is empty or invalid', () => {
      expect(filterByTownRadius([])).toEqual({ radius: 50000, places: [] });
      expect(filterByTownRadius(null)).toEqual({ radius: 50000, places: [] });
    });
  });

  describe('computeDiscoveryCameraFit', () => {
    it('frames active origin and nearest visible pin(s) with safe top/bottom padding', () => {
      const origin = { latitude: 51.5074, longitude: 0 }; // Prime Meridian
      const places = [
        { id: 'p1', location: { latitude: 51.52, longitude: 0.01 } },
        { id: 'p2', location: { latitude: 51.53, longitude: -0.02 } },
      ];

      const camera = computeDiscoveryCameraFit(origin, places);
      expect(camera).toBeTruthy();
      expect(camera.bounds).toBeDefined();
      expect(camera.bounds.paddingTop).toBeGreaterThanOrEqual(100);
      expect(camera.bounds.paddingBottom).toBeGreaterThanOrEqual(200);
      // Includes origin (lng 0, lat 51.5074) and both pins
      expect(camera.bounds.sw[0]).toBeLessThanOrEqual(-0.02);
      expect(camera.bounds.ne[0]).toBeGreaterThanOrEqual(0.01);
      expect(camera.bounds.sw[1]).toBeLessThanOrEqual(51.5074);
      expect(camera.bounds.ne[1]).toBeGreaterThanOrEqual(51.53);
    });

    it('still fits bounds when the nearest pin is further than 5 km away', () => {
      const origin = { latitude: 51.5, longitude: 0 };
      const farPlace = [{ id: 'far', location: { latitude: 51.6, longitude: 0.1 } }];

      const camera = computeDiscoveryCameraFit(origin, farPlace);
      expect(camera).toBeTruthy();
      expect(camera.bounds.sw[1]).toBeLessThanOrEqual(51.5);
      expect(camera.bounds.ne[1]).toBeGreaterThanOrEqual(51.6);
      expect(camera.bounds.sw[0]).toBeLessThanOrEqual(0);
      expect(camera.bounds.ne[0]).toBeGreaterThanOrEqual(0.1);
    });

    it('returns null when origin or places are invalid', () => {
      expect(computeDiscoveryCameraFit(null, [])).toBeNull();
      expect(computeDiscoveryCameraFit({ latitude: 51.5, longitude: 0 }, [])).toBeNull();
    });
  });

  describe('haversineDistance', () => {
    it('computes accurate distance across the Prime Meridian', () => {
      const dist = haversineDistance(51.4769, 0, 51.4769, 0.01);
      expect(dist).toBeGreaterThan(600);
      expect(dist).toBeLessThan(800);
    });
  });
});
