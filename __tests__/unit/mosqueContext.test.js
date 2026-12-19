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
