import React, { useContext } from 'react';
import { AppState } from 'react-native';
import { render, act, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { MosqueContext, MosqueProvider } from '../../src/context/MosqueContext';
import { updateAppWidgets } from '../../widget-task-handler';

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(async () => null),
  watchPositionAsync: jest.fn(async () => ({ remove: jest.fn() })),
  reverseGeocodeAsync: jest.fn(async () => []),
  Accuracy: { High: 4, Balanced: 3 },
}));

jest.mock('../../widget-task-handler', () => ({
  updateAppWidgets: jest.fn(() => Promise.resolve()),
}));

describe('MosqueProvider MA-24 live location watcher & cache-aware refresh', () => {
  const originalFetch = global.fetch;
  let appStateChangeHandler;
  let appStateSpy;
  let watcherCallback;
  let watcherRemoveMock;

  // Same quantized grid cell: 51.51,-0.13
  const START_LOC = {
    coords: {
      latitude: 51.5074,
      longitude: -0.1278,
      altitude: 0,
      accuracy: 5,
      heading: 0,
      speed: 0,
    },
  };

  // ~330m north, still rounds to 51.51,-0.13
  const SAME_CELL_MOVED_LOC = {
    coords: {
      latitude: 51.5104,
      longitude: -0.1278,
      altitude: 0,
      accuracy: 5,
      heading: 0,
      speed: 0,
    },
  };

  // ~1.3km north -> new grid cell 51.52,-0.13 (previously trapped under rigid 2km lock!)
  const ADJACENT_CELL_LOC = {
    coords: {
      latitude: 51.5194,
      longitude: -0.1278,
      altitude: 0,
      accuracy: 5,
      heading: 0,
      speed: 0,
    },
  };

  const WARM_MOSQUES = [
    {
      id: 'm1',
      displayName: { text: 'North Mosque' },
      location: { latitude: 51.5102, longitude: -0.1278 },
      types: ['mosque'],
      distMeters: 310,
    },
    {
      id: 'm2',
      displayName: { text: 'South Mosque' },
      location: { latitude: 51.5072, longitude: -0.1278 },
      types: ['mosque'],
      distMeters: 22,
    },
  ];

  const WARM_FOOD = [
    {
      id: 'f1',
      displayName: { text: 'North Grill' },
      location: { latitude: 51.5103, longitude: -0.1278 },
      types: ['halal_restaurant'],
      distMeters: 320,
    },
    {
      id: 'f2',
      displayName: { text: 'South Grill' },
      location: { latitude: 51.5071, longitude: -0.1278 },
      types: ['halal_restaurant'],
      distMeters: 33,
    },
  ];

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

  const seedWarmStartCache = async () => {
    const now = Date.now();
    await AsyncStorage.setItem('@cache_version', 'v2');
    await AsyncStorage.setItem(
      '@cached_location',
      JSON.stringify({
        latitude: START_LOC.coords.latitude,
        longitude: START_LOC.coords.longitude,
        lastFetchTime: now,
      })
    );
    await AsyncStorage.setItem('@cached_location_name', 'Westminster');
    await AsyncStorage.setItem('@cached_mosques', JSON.stringify(WARM_MOSQUES));
    await AsyncStorage.setItem('@cached_halalfood', JSON.stringify(WARM_FOOD));
    await AsyncStorage.setItem(
      '@discovery_mosque_51.51,-0.13',
      JSON.stringify({ places: WARM_MOSQUES, displayPlaces: WARM_MOSQUES, radius: 8000, timestamp: now })
    );
    await AsyncStorage.setItem(
      '@discovery_food_51.51,-0.13',
      JSON.stringify({ places: WARM_FOOD, displayPlaces: WARM_FOOD, radius: 8000, timestamp: now })
    );
  };

  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    watcherCallback = null;
    watcherRemoveMock = jest.fn();
    appStateChangeHandler = null;

    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    appStateSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation((event, handler) => {
      if (event === 'change') appStateChangeHandler = handler;
      return { remove: jest.fn() };
    });

    await seedWarmStartCache();

    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getCurrentPositionAsync.mockResolvedValue(START_LOC);
    Location.watchPositionAsync.mockImplementation(async (_opts, cb) => {
      watcherCallback = cb;
      return { remove: watcherRemoveMock };
    });

    global.fetch = jest.fn((url) => {
      if (url.includes('maps.googleapis.com/maps/api/geocode')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              status: 'OK',
              results: [
                {
                  address_components: [
                    { short_name: 'Covent Garden', long_name: 'Covent Garden', types: ['neighborhood'] },
                  ],
                },
              ],
            }),
        });
      }
      if (url.includes('places:searchNearby')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              places: [
                {
                  id: 'new-cell-place',
                  displayName: { text: 'New Cell Place' },
                  location: { latitude: 51.5195, longitude: -0.1278 },
                  types: ['mosque', 'halal_restaurant'],
                },
              ],
            }),
        });
      }
      if (url.includes('places:searchText')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              places: [
                {
                  id: 'new-cell-food',
                  displayName: { text: 'New Cell Food' },
                  location: { latitude: 51.5196, longitude: -0.1278 },
                  types: ['restaurant'],
                },
              ],
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    appStateSpy.mockRestore();
  });

  it('registers throttled foreground watcher, pauses on background, resumes on active, and cleans up on unmount', async () => {
    const { getCtx, unmount } = renderProvider();

    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));
    await waitFor(() => expect(Location.watchPositionAsync).toHaveBeenCalledTimes(1));

    expect(Location.watchPositionAsync).toHaveBeenCalledWith(
      {
        accuracy: Location.Accuracy.Balanced,
        distanceInterval: 200,
        timeInterval: 15000,
      },
      expect.any(Function)
    );

    act(() => {
      appStateChangeHandler('background');
    });
    expect(watcherRemoveMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      appStateChangeHandler('active');
    });
    await waitFor(() => expect(Location.watchPositionAsync).toHaveBeenCalledTimes(2));

    unmount();
    expect(watcherRemoveMock).toHaveBeenCalledTimes(2);
  });

  it('stationary refreshUserLocation and forceRefreshData with warm cell cache trigger 0 Places API calls', async () => {
    const { getCtx } = renderProvider();
    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));

    global.fetch.mockClear();

    await act(async () => {
      await getCtx().refreshUserLocation({ respectCache: true });
    });

    const placesCallsAfterTap = global.fetch.mock.calls.filter(([url]) =>
      String(url).includes('places.googleapis.com')
    );
    expect(placesCallsAfterTap).toHaveLength(0);

    await act(async () => {
      await getCtx().forceRefreshData();
    });

    const placesCallsAfterPull = global.fetch.mock.calls.filter(([url]) =>
      String(url).includes('places.googleapis.com')
    );
    expect(placesCallsAfterPull).toHaveLength(0);
  });

  it('rate-limits rapid repeated manual refreshUserLocation calls inside the 30s cooldown window', async () => {
    const { getCtx } = renderProvider();
    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));

    Location.getCurrentPositionAsync.mockClear();

    let secondResult;
    await act(async () => {
      await getCtx().refreshUserLocation({ respectCache: true });
      secondResult = await getCtx().refreshUserLocation({ respectCache: true });
    });

    expect(Location.getCurrentPositionAsync).toHaveBeenCalledTimes(1);
    expect(secondResult).toEqual({ skipped: true, reason: 'cooldown' });
  });

  it('movement > 200m within the same grid cell updates location, reverse-geocodes, re-sorts, and makes 0 Places API calls', async () => {
    const { getCtx } = renderProvider();
    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));
    await waitFor(() => expect(watcherCallback).toBeTruthy());

    expect(getCtx().mosques[0].id).toBe('m2');
    global.fetch.mockClear();
    updateAppWidgets.mockClear();

    await act(async () => {
      watcherCallback(SAME_CELL_MOVED_LOC);
    });

    await waitFor(() => expect(getCtx().userLocationName).toBe('Covent Garden'));
    expect(getCtx().userLocation).toEqual(SAME_CELL_MOVED_LOC);
    expect(getCtx().mosques[0].id).toBe('m1');
    expect(getCtx().halalFood[0].id).toBe('f1');
    expect(updateAppWidgets).toHaveBeenCalled();

    const placesCalls = global.fetch.mock.calls.filter(([url]) =>
      String(url).includes('places.googleapis.com')
    );
    expect(placesCalls).toHaveLength(0);
  });

  it('movement ~1.3km into an adjacent uncached grid cell triggers fresh Places fetch and updates cache', async () => {
    const { getCtx } = renderProvider();
    await waitFor(() => expect(getCtx().isLocationLoading).toBe(false));
    await waitFor(() => expect(watcherCallback).toBeTruthy());

    global.fetch.mockClear();

    await act(async () => {
      watcherCallback(ADJACENT_CELL_LOC);
    });

    await waitFor(() => {
      const placesCalls = global.fetch.mock.calls.filter(([url]) =>
        String(url).includes('places.googleapis.com')
      );
      expect(placesCalls.length).toBeGreaterThanOrEqual(2);
    });

    expect(getCtx().userLocation).toEqual(ADJACENT_CELL_LOC);
    const newCellCache = await AsyncStorage.getItem('@discovery_mosque_51.52,-0.13');
    expect(newCellCache).toBeTruthy();
  });
});
