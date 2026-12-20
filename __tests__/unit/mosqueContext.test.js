import React, { useContext } from 'react';
import { AppState } from 'react-native';
import { render, act, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { setDoc } from 'firebase/firestore';
import { MosqueContext, MosqueProvider } from '../../src/context/MosqueContext';
import { updateAppWidgets } from '../../widget-task-handler';

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(async () => null),
  reverseGeocodeAsync: jest.fn(async () => []),
  Accuracy: { High: 4, Balanced: 3 },
}));

jest.mock('../../widget-task-handler', () => ({
  updateAppWidgets: jest.fn(() => Promise.resolve()),
}));

describe('Mosque Spatial Sorting & Caching Logic', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  function haversineDistance(lat1, lon1, lat2, lon2) {
    const R = 6371000; // meters
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  const resortCachedItems = (items, lat, lng) => {
    if (!items) return [];
    return items
      .map((p) => {
        const pLat = p.location?.latitude || p.geometry?.location?.lat;
        const pLng = p.location?.longitude || p.geometry?.location?.lng;
        if (!pLat || !pLng) return p;
        const distMeters = haversineDistance(lat, lng, pLat, pLng);
        return { ...p, distMeters };
      })
      .sort((a, b) => a.distMeters - b.distMeters);
  };

  it('calculates accurate distance between coordinates', () => {
    // London Eye (51.5033, -0.1195) to Big Ben (51.5007, -0.1246) is ~600m
    const dist = haversineDistance(51.5033, -0.1195, 51.5007, -0.1246);
    expect(dist).toBeGreaterThan(400);
    expect(dist).toBeLessThan(800);
  });

  it('correctly sorts mosques by distance from user location', () => {
    const userLat = 51.5074;
    const userLng = -0.1278;

    const mockMosques = [
      { id: '1', displayName: { text: 'Birmingham Central Mosque' }, location: { latitude: 52.4760, longitude: -1.8904 } }, // ~160km away
      { id: '2', displayName: { text: 'Regents Park Mosque' }, location: { latitude: 51.5298, longitude: -0.1627 } }, // ~3.5km away
      { id: '3', displayName: { text: 'East London Mosque' }, location: { latitude: 51.5178, longitude: -0.0658 } }, // ~4.5km away
    ];

    const sorted = resortCachedItems(mockMosques, userLat, userLng);

    expect(sorted[0].displayName.text).toBe('Regents Park Mosque');
    expect(sorted[1].displayName.text).toBe('East London Mosque');
    expect(sorted[2].displayName.text).toBe('Birmingham Central Mosque');
  });

  it('supports legacy Google Places geometry.location structure', () => {
    const userLat = 51.5074;
    const userLng = -0.1278;

    const mockPlaces = [
      { id: 'far', name: 'Far', geometry: { location: { lat: 52.0, lng: -1.0 } } },
      { id: 'near', name: 'Near', geometry: { location: { lat: 51.5080, lng: -0.1280 } } },
    ];

    const sorted = resortCachedItems(mockPlaces, userLat, userLng);
    expect(sorted[0].id).toBe('near');
    expect(sorted[1].id).toBe('far');
  });

  it('persists and restores cached mosques data in AsyncStorage', async () => {
    const mosques = [
      { id: '1', name: 'Mosque A' },
      { id: '2', name: 'Mosque B' },
    ];

    await AsyncStorage.setItem('@cached_mosques', JSON.stringify(mosques));
    const raw = await AsyncStorage.getItem('@cached_mosques');
    const parsed = JSON.parse(raw);

    expect(parsed).toHaveLength(2);
    expect(parsed[0].name).toBe('Mosque A');
  });
});

describe('MosqueProvider location name decoupling (MA-10)', () => {
  const originalFetch = global.fetch;
  let appStateChangeHandler;
  let appStateSpy;

  const LONDON_LOC = {
    coords: {
      latitude: 51.5074,
      longitude: -0.1278,
      altitude: 0,
      accuracy: 5,
      heading: 0,
      speed: 0,
    },
  };

  const BIRMINGHAM_LOC = {
    coords: {
      latitude: 52.4862,
      longitude: -1.8904,
      altitude: 0,
      accuracy: 5,
      heading: 0,
      speed: 0,
    },
  };

  const MANCHESTER_ORIGIN = {
    coords: {
      latitude: 53.4808,
      longitude: -2.2426,
    },
  };

  const renderProvider = () => {
    let ctx;
    const Consumer = () => {
      ctx = useContext(MosqueContext);
      return null;
    };
    const rendered = render(
      <MosqueProvider>
        <Consumer />
      </MosqueProvider>
    );
    return { getCtx: () => ctx, ...rendered };
  };

  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    appStateChangeHandler = null;
    appStateSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation((event, handler) => {
      if (event === 'change') appStateChangeHandler = handler;
      return { remove: jest.fn() };
    });

    await AsyncStorage.setItem('@cache_version', 'v2');
    await AsyncStorage.setItem(
      '@cached_location',
      JSON.stringify({
        latitude: LONDON_LOC.coords.latitude,
        longitude: LONDON_LOC.coords.longitude,
        lastFetchTime: Date.now(),
      })
    );
    await AsyncStorage.setItem('@cached_location_name', 'London');

    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getCurrentPositionAsync.mockResolvedValue(LONDON_LOC);

    global.fetch = jest.fn(() =>
      Promise.resolve({
        json: () =>
          Promise.resolve({
            status: 'OK',
            results: [
              {
                address_components: [
                  { short_name: 'Birmingham', long_name: 'Birmingham', types: ['locality'] },
                ],
              },
            ],
          }),
      })
    );
  });

  afterEach(() => {
    global.fetch = originalFetch;
    appStateSpy.mockRestore();
  });

  it('exposes userLocationName from GPS cache and defaults searchLocationName to it when searchOrigin is null', async () => {
    const { getCtx } = renderProvider();

    await waitFor(() => {
      expect(getCtx().isLocationLoading).toBe(false);
    });

    expect(getCtx().userLocation).toEqual(LONDON_LOC);
    expect(getCtx().userLocationName).toBe('London');
    expect(getCtx().searchOrigin).toBeNull();
    expect(getCtx().searchLocationName).toBe('London');
  });

  it('leaves userLocation, userLocationName, and @cached_location_name untouched when searchOrigin and searchLocationName change', async () => {
    const { getCtx } = renderProvider();

    await waitFor(() => {
      expect(getCtx().isLocationLoading).toBe(false);
    });

    act(() => {
      getCtx().setSearchOrigin(MANCHESTER_ORIGIN);
      getCtx().setSearchLocationName('Manchester');
    });

    expect(getCtx().searchOrigin).toEqual(MANCHESTER_ORIGIN);
    expect(getCtx().searchLocationName).toBe('Manchester');
    expect(getCtx().userLocation).toEqual(LONDON_LOC);
    expect(getCtx().userLocationName).toBe('London');
    expect(await AsyncStorage.getItem('@cached_location_name')).toBe('London');
  });

  it('leaves userLocationName untouched when setSearchLocationName is called independently', async () => {
    const { getCtx } = renderProvider();

    await waitFor(() => {
      expect(getCtx().isLocationLoading).toBe(false);
    });

    act(() => {
      getCtx().setSearchLocationName('Leeds');
    });

    expect(getCtx().searchLocationName).toBe('Leeds');
    expect(getCtx().userLocationName).toBe('London');
    expect(await AsyncStorage.getItem('@cached_location_name')).toBe('London');
  });

  it('falls back searchLocationName to userLocationName when searchOrigin is reset to null', async () => {
    const { getCtx } = renderProvider();

    await waitFor(() => {
      expect(getCtx().isLocationLoading).toBe(false);
    });

    act(() => {
      getCtx().setSearchOrigin(MANCHESTER_ORIGIN);
      getCtx().setSearchLocationName('Manchester');
    });
    expect(getCtx().searchLocationName).toBe('Manchester');

    act(() => {
      getCtx().setSearchOrigin(null);
    });

    expect(getCtx().searchOrigin).toBeNull();
    expect(getCtx().searchLocationName).toBe('London');
    expect(getCtx().userLocationName).toBe('London');
  });

  it('updates userLocationName, @cached_location_name, and Android widgets on GPS move without overwriting searchLocationName', async () => {
    const { getCtx } = renderProvider();

    await waitFor(() => {
      expect(getCtx().isLocationLoading).toBe(false);
    });

    act(() => {
      getCtx().setSearchOrigin(MANCHESTER_ORIGIN);
      getCtx().setSearchLocationName('Manchester');
    });

    updateAppWidgets.mockClear();
    Location.getCurrentPositionAsync.mockResolvedValue(BIRMINGHAM_LOC);

    await act(async () => {
      appStateChangeHandler('active');
    });

    await waitFor(() => {
      expect(getCtx().userLocationName).toBe('Birmingham');
    });

    expect(getCtx().userLocation).toEqual(BIRMINGHAM_LOC);
    expect(getCtx().searchLocationName).toBe('Manchester');
    expect(await AsyncStorage.getItem('@cached_location_name')).toBe('Birmingham');
    expect(updateAppWidgets).toHaveBeenCalled();
  });
});

describe('MosqueProvider MA-18 discovery upgrade', () => {
  const originalFetch = global.fetch;
  let appStateSpy;

  const ORIGIN_PRIME_MERIDIAN = {
    coords: {
      latitude: 51.4769,
      longitude: 0,
      altitude: 0,
      accuracy: 5,
      heading: 0,
      speed: 0,
    },
  };

  const renderProvider = () => {
    let ctx;
    const Consumer = () => {
      ctx = useContext(MosqueContext);
      return null;
    };
    const rendered = render(
      <MosqueProvider>
        <Consumer />
      </MosqueProvider>
    );
    return { getCtx: () => ctx, ...rendered };
  };

  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    appStateSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
    await AsyncStorage.setItem('@cache_version', 'v2');
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getCurrentPositionAsync.mockResolvedValue(ORIGIN_PRIME_MERIDIAN);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    appStateSpy.mockRestore();
  });

  it('does not expose removed loadMoreMosques or fetchCount pagination APIs', async () => {
    global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ status: 'ZERO_RESULTS', results: [] }) }));
    const { getCtx } = renderProvider();

    await waitFor(() => {
      expect(getCtx().isLocationLoading).toBe(false);
    });

    expect(getCtx().loadMoreMosques).toBeUndefined();
    expect(getCtx().fetchCount).toBeUndefined();
  });

  it('searchArea fetches 50km distance-ranked top 20, caps dense results to <= 8km, fixes lng=0, and hydrates L2', async () => {
    const placesCalls = [];
    global.fetch = jest.fn((url, options) => {
      if (url.includes('places.googleapis.com')) {
        const body = JSON.parse(options.body);
        placesCalls.push({ url, body });
        return Promise.resolve({
          json: () =>
            Promise.resolve({
              places: [
                {
                  id: 'm-far-12km',
                  displayName: { text: 'Far Mosque 12km' },
                  location: { latitude: 51.585, longitude: 0 }, // ~12km north, Prime Meridian lng=0
                  types: ['mosque'],
                },
                {
                  id: 'm-near-0',
                  displayName: { text: 'Greenwich Mosque' },
                  location: { latitude: 51.485, longitude: 0 }, // ~0.9km north, Prime Meridian lng=0
                  types: ['mosque'],
                },
                {
                  id: 'm-near-4km',
                  displayName: { text: 'Local Mosque 4km' },
                  location: { latitude: 51.512, longitude: 0 }, // ~3.9km north
                  types: ['mosque'],
                },
              ],
            }),
        });
      }
      return Promise.resolve({ json: () => Promise.resolve({ status: 'ZERO_RESULTS', results: [] }) });
    });

    const { getCtx } = renderProvider();
    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));

    await act(async () => {
      await getCtx().searchArea(51.4769, 0, undefined, ORIGIN_PRIME_MERIDIAN, undefined, true);
    });

    expect(placesCalls).toHaveLength(1);
    expect(placesCalls[0].url).toContain('places:searchNearby');
    expect(placesCalls[0].body.includedTypes).toEqual(['mosque']);
    expect(placesCalls[0].body.maxResultCount).toBe(20);
    expect(placesCalls[0].body.rankPreference).toBe('DISTANCE');
    expect(placesCalls[0].body.locationRestriction.circle.radius).toBe(50000);

    // Dense <= 8km cap excludes the 12km mosque
    expect(getCtx().mosques.map((m) => m.id)).toEqual(['m-near-0', 'm-near-4km']);
    // Prime Meridian lng=0 must produce real Haversine distance, not 999999
    expect(getCtx().mosques[0].distMeters).toBeGreaterThan(500);
    expect(getCtx().mosques[0].distMeters).toBeLessThan(1500);
    // Passive L2 hydration invoked
    expect(setDoc).toHaveBeenCalled();

    // Quantized L1 cache saved with resolved radius
    const cachedRaw = await AsyncStorage.getItem('@discovery_mosque_51.48,0.00');
    expect(cachedRaw).toBeTruthy();
    const cached = JSON.parse(cachedRaw);
    expect(cached.radius).toBe(8000);
    expect(cached.displayPlaces).toHaveLength(2);
  });

  it('searchArea expands sparse results in memory (0 extra API calls) when none are within 8km', async () => {
    const placesCalls = [];
    global.fetch = jest.fn((url, options) => {
      if (url.includes('places.googleapis.com')) {
        placesCalls.push({ url, body: JSON.parse(options.body) });
        return Promise.resolve({
          json: () =>
            Promise.resolve({
              places: [
                {
                  id: 'm-12km',
                  displayName: { text: 'Town Mosque 12km' },
                  location: { latitude: 51.585, longitude: 0 }, // ~12km
                  types: ['mosque'],
                },
                {
                  id: 'm-25km',
                  displayName: { text: 'County Mosque 25km' },
                  location: { latitude: 51.702, longitude: 0 }, // ~25km
                  types: ['mosque'],
                },
              ],
            }),
        });
      }
      return Promise.resolve({ json: () => Promise.resolve({ status: 'ZERO_RESULTS', results: [] }) });
    });

    const { getCtx } = renderProvider();
    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));

    await act(async () => {
      await getCtx().searchArea(51.4769, 0, undefined, ORIGIN_PRIME_MERIDIAN, undefined, true);
    });

    // Zero extra API calls: stepped 8km -> 15km in memory
    expect(placesCalls).toHaveLength(1);
    expect(getCtx().mosques.map((m) => m.id)).toEqual(['m-12km']);

    const cached = JSON.parse(await AsyncStorage.getItem('@discovery_mosque_51.48,0.00'));
    expect(cached.radius).toBe(15000);
  });

  it('searchArea triggers single searchText fallback when 50km returns 0 results and keeps nearest only', async () => {
    const placesCalls = [];
    global.fetch = jest.fn((url, options) => {
      if (url.includes('places:searchNearby')) {
        placesCalls.push({ url, body: JSON.parse(options.body) });
        return Promise.resolve({ json: () => Promise.resolve({ places: [] }) });
      }
      if (url.includes('places:searchText')) {
        placesCalls.push({ url, body: JSON.parse(options.body) });
        return Promise.resolve({
          json: () =>
            Promise.resolve({
              places: [
                {
                  id: 'remote-farther',
                  displayName: { text: 'Farther Remote Mosque' },
                  location: { latitude: 52.5, longitude: 0 }, // ~114km
                  types: ['mosque'],
                },
                {
                  id: 'remote-nearest',
                  displayName: { text: 'Nearest Remote Mosque' },
                  location: { latitude: 52.1, longitude: 0 }, // ~69km
                  types: ['mosque'],
                },
              ],
            }),
        });
      }
      return Promise.resolve({ json: () => Promise.resolve({ status: 'ZERO_RESULTS', results: [] }) });
    });

    const { getCtx } = renderProvider();
    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));

    await act(async () => {
      await getCtx().searchArea(51.4769, 0, undefined, ORIGIN_PRIME_MERIDIAN, undefined, true);
    });

    expect(placesCalls).toHaveLength(2);
    expect(placesCalls[0].url).toContain('places:searchNearby');
    expect(placesCalls[1].url).toContain('places:searchText');
    expect(placesCalls[1].body.textQuery).toBe('mosque');
    expect(placesCalls[1].body.rankPreference).toBe('DISTANCE');
    expect(placesCalls[1].body.locationBias.circle.center).toEqual({ latitude: 51.4769, longitude: 0 });
    expect(getCtx().mosques.map((m) => m.id)).toEqual(['remote-nearest']);
  });

  it('searchHalalFood runs dual distance-ranked fetch without boolean OR, deduplicates, and sorts by Haversine', async () => {
    const placesCalls = [];
    global.fetch = jest.fn((url, options) => {
      if (url.includes('places:searchNearby')) {
        const body = JSON.parse(options.body);
        placesCalls.push({ url, body });
        return Promise.resolve({
          json: () =>
            Promise.resolve({
              places: [
                {
                  id: 'dup-1',
                  displayName: { text: 'Duplicate Grill' },
                  location: { latitude: 51.49, longitude: 0 }, // ~1.45km
                  types: ['halal_restaurant'],
                },
                {
                  id: 'food-far',
                  displayName: { text: 'Far Kebab' },
                  location: { latitude: 51.6, longitude: 0 }, // ~13.7km (outside 8km cap)
                  types: ['halal_restaurant'],
                },
              ],
            }),
        });
      }
      if (url.includes('places:searchText')) {
        const body = JSON.parse(options.body);
        placesCalls.push({ url, body });
        return Promise.resolve({
          json: () =>
            Promise.resolve({
              places: [
                {
                  id: 'dup-1',
                  displayName: { text: 'Duplicate Grill' },
                  location: { latitude: 51.49, longitude: 0 },
                  types: ['restaurant'],
                },
                {
                  id: 'food-closest',
                  displayName: { text: 'Closest Shawarma' },
                  location: { latitude: 51.48, longitude: 0 }, // ~0.34km
                  types: ['restaurant'],
                },
              ],
            }),
        });
      }
      return Promise.resolve({ json: () => Promise.resolve({ status: 'ZERO_RESULTS', results: [] }) });
    });

    const { getCtx } = renderProvider();
    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));

    await act(async () => {
      await getCtx().searchHalalFood(51.4769, 0, ORIGIN_PRIME_MERIDIAN, undefined, true);
    });

    expect(placesCalls).toHaveLength(2);
    const nearbyCall = placesCalls.find((c) => c.url.includes('places:searchNearby'));
    const textCall = placesCalls.find((c) => c.url.includes('places:searchText'));

    expect(nearbyCall).toBeTruthy();
    expect(nearbyCall.body.includedTypes).toEqual(['halal_restaurant']);
    expect(nearbyCall.body.maxResultCount).toBe(20);
    expect(nearbyCall.body.rankPreference).toBe('DISTANCE');
    expect(nearbyCall.body.locationRestriction.circle.radius).toBe(50000);

    expect(textCall).toBeTruthy();
    expect(textCall.body.textQuery).toBe('halal food');
    expect(textCall.body.textQuery).not.toMatch(/\bOR\b/);
    expect(textCall.body.maxResultCount).toBe(20);
    expect(textCall.body.rankPreference).toBe('DISTANCE');

    // Deduplicated, sorted strictly by Haversine, and capped to <= 8km
    expect(getCtx().halalFood.map((f) => f.id)).toEqual(['food-closest', 'dup-1']);
    expect(getCtx().halalFood[0].distMeters).toBeLessThan(getCtx().halalFood[1].distMeters);
  });

  it('uses quantized L1 cache on repeat non-forced searchArea call with 0 API calls', async () => {
    const cacheKey = '@discovery_mosque_51.48,0.00';
    await AsyncStorage.setItem(
      cacheKey,
      JSON.stringify({
        radius: 8000,
        timestamp: Date.now(),
        places: [
          {
            id: 'cached-m1',
            displayName: { text: 'Cached Mosque' },
            location: { latitude: 51.482, longitude: 0 },
            types: ['mosque'],
            distMeters: 600,
          },
        ],
      })
    );

    const placesCalls = [];
    global.fetch = jest.fn((url) => {
      if (url.includes('places.googleapis.com')) placesCalls.push(url);
      return Promise.resolve({ json: () => Promise.resolve({ status: 'ZERO_RESULTS', results: [] }) });
    });

    const { getCtx } = renderProvider();
    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));

    await act(async () => {
      await getCtx().searchArea(51.4769, 0, undefined, ORIGIN_PRIME_MERIDIAN, undefined, false);
    });

    expect(placesCalls).toHaveLength(0);
    expect(getCtx().mosques.map((m) => m.id)).toEqual(['cached-m1']);
  });
});
