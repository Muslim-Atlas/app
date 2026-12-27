import React, { createContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import * as Location from 'expo-location';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { updateAppWidgets } from '../../widget-task-handler';

export const MosqueContext = createContext();
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import {
  MAX_DISCOVERY_RADIUS_METERS,
  DISCOVERY_CACHE_TTL_MS,
  haversineDistance,
  getPlaceCoords,
  getDiscoveryCacheKey,
  filterByTownRadius,
} from '../utils/discoveryRadius';

const GOOGLE_PLACES_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
const MAX_RESULT_COUNT = 20;
const REFRESH_COOLDOWN_MS = 30000;
const LOCATION_WATCH_DISTANCE_METERS = 200;
const LOCATION_WATCH_TIME_MS = 15000;
const getGridCellKey = (lat, lng) => `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;
const PLACES_FIELD_MASK =
  'places.id,places.displayName,places.location,places.formattedAddress,places.types,places.primaryType,places.primaryTypeDisplayName,places.photos,places.regularOpeningHours,places.rating,places.userRatingCount';

export const MosqueProvider = ({ children }) => {
  const [userLocation, setUserLocation] = useState(null);
  const [userLocationName, setUserLocationName] = useState('Current Location');
  const [searchOrigin, setSearchOriginState] = useState(null);
  const [customSearchLocationName, setCustomSearchLocationName] = useState(null);
  const [searchLocationType, setSearchLocationType] = useState('area');
  const searchLocationName = customSearchLocationName || userLocationName;

  const setSearchOrigin = useCallback((origin) => {
    setSearchOriginState(origin);
    if (origin === null) {
      setCustomSearchLocationName(null);
      setSearchLocationType('area');
    }
  }, []);
  const [mosques, setMosques] = useState([]);
  const [halalFood, setHalalFood] = useState([]);
  const [isLocationLoading, setIsLocationLoading] = useState(true);
  const [isPlacesLoading, setIsPlacesLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [firebaseData, setFirebaseData] = useState({});
  const discoveryRequestRef = useRef({ mosque: 0, food: 0 });
  const lastDiscoveryRef = useRef({
    mosque: { cell: null, timestamp: 0 },
    food: { cell: null, timestamp: 0 },
  });
  const refreshGenerationRef = useRef(0);
  const searchOriginRef = useRef(searchOrigin);
  const mosquesRef = useRef(mosques);
  const halalFoodRef = useRef(halalFood);
  const lastRefreshTimestamp = useRef(0);
  const watcherSubRef = useRef(null);
  const isStartingWatcherRef = useRef(false);

  useEffect(() => {
    searchOriginRef.current = searchOrigin;
  }, [searchOrigin]);

  useEffect(() => {
    mosquesRef.current = mosques;
  }, [mosques]);

  useEffect(() => {
    halalFoodRef.current = halalFood;
  }, [halalFood]);

  const saveDataToCache = useCallback(async (mosquesData, halalFoodData, locData) => {
    try {
      if (mosquesData) await AsyncStorage.setItem('@cached_mosques', JSON.stringify(mosquesData));
      if (halalFoodData) await AsyncStorage.setItem('@cached_halalfood', JSON.stringify(halalFoodData));
      
      // Store bare coordinates and latest geocoded name for cost-saving
      if (locData?.coords) {
        await AsyncStorage.setItem('@cached_location', JSON.stringify({
          latitude: locData.coords.latitude,
          longitude: locData.coords.longitude,
          lastFetchTime: Date.now()
        }));
      }
      if (locData?.name) {
        await AsyncStorage.setItem('@cached_location_name', locData.name);
      }
      // Instantly trigger widget refresh on location changes
      updateAppWidgets().catch(console.warn);
    } catch (e) {
      console.warn('Failed to save data to cache', e);
    }
  }, []);

  const resortCachedItems = (items, lat, lng) => {
    if (!items) return [];
    const hasOrigin = Number.isFinite(lat) && Number.isFinite(lng);
    return items.map(p => {
      const coords = getPlaceCoords(p);
      if (!coords || !hasOrigin) return p;
      const distMeters = haversineDistance(lat, lng, coords.lat, coords.lng);
      return { ...p, distMeters };
    }).sort((a, b) => a.distMeters - b.distMeters);
  };

  const loadCachedData = async () => {
    try {
      const storedMosques = await AsyncStorage.getItem('@cached_mosques');
      const storedFood = await AsyncStorage.getItem('@cached_halalfood');
      const storedLoc = await AsyncStorage.getItem('@cached_location');
      const storedLocName = await AsyncStorage.getItem('@cached_location_name');
      return {
        mosques: storedMosques ? JSON.parse(storedMosques) : null,
        halalFood: storedFood ? JSON.parse(storedFood) : null,
        location: storedLoc ? JSON.parse(storedLoc) : null,
        locationName: storedLocName || null
      };
    } catch (e) {
      console.warn('Failed to load cached data', e);
      return { mosques: null, halalFood: null, location: null };
    }
  };

  const readDiscoveryCache = useCallback(async (lat, lng, category) => {
    try {
      const raw = await AsyncStorage.getItem(getDiscoveryCacheKey(lat, lng, category));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.places)) return null;
      const ageMs = Date.now() - (parsed.timestamp || 0);
      if (ageMs >= DISCOVERY_CACHE_TTL_MS) {
        await AsyncStorage.removeItem(getDiscoveryCacheKey(lat, lng, category));
        return null;
      }
      return parsed;
    } catch (e) {
      console.warn('[Discovery Cache Read Error]', e);
      return null;
    }
  }, []);

  const writeDiscoveryCache = useCallback(async (lat, lng, category, payload) => {
    try {
      await AsyncStorage.setItem(
        getDiscoveryCacheKey(lat, lng, category),
        JSON.stringify({ ...payload, timestamp: Date.now() })
      );
    } catch (e) {
      console.warn('[Discovery Cache Write Error]', e);
    }
  }, []);

  const enrichAndSortPlaces = useCallback((places, refLat, refLng) => {
    const uniqueMap = new Map();
    (places || []).forEach((p) => {
      if (p && p.id) {
        uniqueMap.set(p.id, p);
      }
    });

    const hasRef = Number.isFinite(refLat) && Number.isFinite(refLng);

    return Array.from(uniqueMap.values())
      .map((p) => {
        const coords = getPlaceCoords(p);
        const distMeters =
          hasRef && coords
            ? haversineDistance(refLat, refLng, coords.lat, coords.lng)
            : 999999;

        // ── Passive L2 Hydration ──
        try {
          setDoc(doc(db, 'places', p.id), p, { merge: true });
        } catch (err) {
          console.error('[Passive Hydration Error]', err);
        }

        return { ...p, distMeters };
      })
      .sort((a, b) => a.distMeters - b.distMeters);
  }, []);

  const searchArea = useCallback(async (
    lat,
    lng,
    radius = MAX_DISCOVERY_RADIUS_METERS,
    refLocation = null,
    limit = MAX_RESULT_COUNT,
    clearPrevious = false
  ) => {
    const requestId = ++discoveryRequestRef.current.mosque;
    const targetRefLocation = refLocation || searchOrigin || userLocation;
    try {
      setIsPlacesLoading(true);
      if (clearPrevious) {
        setMosques([]);
      }

      const safeLat = Number(lat);
      const safeLng = Number(lng);
      const refLat = Number.isFinite(targetRefLocation?.coords?.latitude)
        ? targetRefLocation.coords.latitude
        : safeLat;
      const refLng = Number.isFinite(targetRefLocation?.coords?.longitude)
        ? targetRefLocation.coords.longitude
        : safeLng;

      // Quantized L1 cache check (~1.1 km grid cell, 30-day TTL)
      if (!clearPrevious) {
        const cached = await readDiscoveryCache(safeLat, safeLng, 'mosque');
        if (cached) {
          const resorted = resortCachedItems(cached.places, refLat, refLng);
          const { places: displayPlaces } = filterByTownRadius(resorted, undefined, { lat: safeLat, lng: safeLng });
          if (requestId !== discoveryRequestRef.current.mosque) return displayPlaces;
          await AsyncStorage.setItem('@cached_mosques', JSON.stringify(displayPlaces));
          setMosques(displayPlaces);
          return displayPlaces;
        }
      }

      const excluded = ['church', 'hindu_temple'];
      const filterMosques = (list) =>
        (list || []).filter((p) => {
          const types = p.types || [];
          return types.includes('mosque') && !types.some((t) => excluded.includes(t));
        });

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      let data;
      try {
        const response = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
            'X-Goog-FieldMask': PLACES_FIELD_MASK,
          },
          body: JSON.stringify({
            includedTypes: ['mosque'],
            maxResultCount: MAX_RESULT_COUNT,
            rankPreference: 'DISTANCE',
            locationRestriction: {
              circle: {
                center: { latitude: safeLat, longitude: safeLng },
                radius: MAX_DISCOVERY_RADIUS_METERS,
              },
            },
          }),
          signal: controller.signal,
        });
        data = await response.json();
        if (response.ok === false || data?.error || !Array.isArray(data?.places)) {
          throw new Error(data?.error?.message || 'Mosque discovery request failed');
        }
      } finally {
        clearTimeout(timeoutId);
      }

      if (data?.error) {
        console.warn('Google Places API Error:', data.error.message);
      }

      let enriched = enrichAndSortPlaces(filterMosques(data?.places), refLat, refLng);

      // Extreme remote fallback (> 50 km): single searchText query keeping nearest place only
      if (enriched.length === 0) {
        const fallbackController = new AbortController();
        const fallbackTimeoutId = setTimeout(() => fallbackController.abort(), 10000);
        try {
          const fallbackRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
              'X-Goog-FieldMask': PLACES_FIELD_MASK,
            },
            body: JSON.stringify({
              textQuery: 'mosque',
              maxResultCount: 5,
              rankPreference: 'DISTANCE',
              locationBias: {
                circle: {
                  center: { latitude: safeLat, longitude: safeLng },
                  radius: MAX_DISCOVERY_RADIUS_METERS,
                },
              },
            }),
            signal: fallbackController.signal,
          });
          const fallbackData = await fallbackRes.json().catch(() => ({}));
          if (fallbackRes.ok === false || fallbackData?.error || !Array.isArray(fallbackData?.places)) {
            throw new Error(fallbackData?.error?.message || 'Mosque fallback request failed');
          }
          const fallbackCandidates = enrichAndSortPlaces(
            filterMosques(fallbackData?.places),
            refLat,
            refLng
          );
          if (fallbackCandidates.length > 0) {
            enriched = [fallbackCandidates[0]];
          }
        } catch (fallbackErr) {
          console.warn('[searchArea] Remote fallback error:', fallbackErr);
          throw fallbackErr;
        } finally {
          clearTimeout(fallbackTimeoutId);
        }
      }

      const { places: displayPlaces, radius: resolvedRadius } = filterByTownRadius(enriched, undefined, { lat: safeLat, lng: safeLng });

      await writeDiscoveryCache(safeLat, safeLng, 'mosque', {
        places: enriched,
        displayPlaces,
        radius: resolvedRadius,
      });

      if (requestId === discoveryRequestRef.current.mosque) {
        lastDiscoveryRef.current.mosque = { cell: getGridCellKey(safeLat, safeLng), timestamp: Date.now() };
        setMosques((prev) => {
          if (prev.length !== 1) return displayPlaces;
          const byId = new Map(displayPlaces.map((place) => [place.id, place]));
          prev.forEach((place) => { if (!byId.has(place.id)) byId.set(place.id, place); });
          return [...byId.values()];
        });
      }
      if (!searchOrigin && requestId === discoveryRequestRef.current.mosque) {
        saveDataToCache(displayPlaces, halalFood, targetRefLocation);
      }

      return displayPlaces;
    } catch (err) {
      if (err.name === 'AbortError') {
        console.warn('searchArea fetch timed out');
      } else {
        console.error('searchArea fetch error:', err);
      }
      setError('Failed to fetch nearby mosques.');
      return [];
    } finally {
      setIsPlacesLoading(false);
    }
  }, [
    searchOrigin,
    userLocation,
    halalFood,
    saveDataToCache,
    readDiscoveryCache,
    writeDiscoveryCache,
    enrichAndSortPlaces,
  ]);

  const searchHalalFood = useCallback(async (
    lat,
    lng,
    refLocation = null,
    limit = MAX_RESULT_COUNT,
    clearPrevious = false
  ) => {
    const requestId = ++discoveryRequestRef.current.food;
    const targetRefLocation = refLocation || searchOrigin || userLocation;
    try {
      setIsPlacesLoading(true);
      if (clearPrevious) {
        setHalalFood((prev) => (prev.length ? [] : prev));
      }

      const safeLat = Number(lat);
      const safeLng = Number(lng);
      const refLat = Number.isFinite(targetRefLocation?.coords?.latitude)
        ? targetRefLocation.coords.latitude
        : safeLat;
      const refLng = Number.isFinite(targetRefLocation?.coords?.longitude)
        ? targetRefLocation.coords.longitude
        : safeLng;

      // Quantized L1 cache check (~1.1 km grid cell, 30-day TTL)
      if (!clearPrevious) {
        const cached = await readDiscoveryCache(safeLat, safeLng, 'food');
        if (cached) {
          const resorted = resortCachedItems(cached.places, refLat, refLng);
          const { places: displayPlaces } = filterByTownRadius(resorted, undefined, { lat: safeLat, lng: safeLng });
          if (requestId === discoveryRequestRef.current.food) {
            await AsyncStorage.setItem('@cached_halalfood', JSON.stringify(displayPlaces));
            setHalalFood((prev) =>
            prev.length === displayPlaces.length && prev.every((place, index) => place.id === displayPlaces[index]?.id)
              ? prev : displayPlaces
            );
          }
          return displayPlaces;
        }
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);

      let data1 = {};
      let data2 = {};
      try {
        // Dual distance-ranked fetch: searchNearby (halal_restaurant) + clean searchText ('halal food')
        const [res1, res2] = await Promise.all([
          fetch('https://places.googleapis.com/v1/places:searchNearby', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
              'X-Goog-FieldMask': PLACES_FIELD_MASK,
            },
            body: JSON.stringify({
              includedTypes: ['halal_restaurant'],
              maxResultCount: MAX_RESULT_COUNT,
              rankPreference: 'DISTANCE',
              locationRestriction: {
                circle: {
                  center: { latitude: safeLat, longitude: safeLng },
                  radius: MAX_DISCOVERY_RADIUS_METERS,
                },
              },
            }),
            signal: controller.signal,
          }),
          fetch('https://places.googleapis.com/v1/places:searchText', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
              'X-Goog-FieldMask': PLACES_FIELD_MASK,
            },
            body: JSON.stringify({
              textQuery: 'halal food',
              maxResultCount: MAX_RESULT_COUNT,
              rankPreference: 'DISTANCE',
              locationBias: {
                circle: {
                  center: { latitude: safeLat, longitude: safeLng },
                  radius: MAX_DISCOVERY_RADIUS_METERS,
                },
              },
            }),
            signal: controller.signal,
          }),
        ]);

        [data1, data2] = await Promise.all([
          res1.json().catch(() => ({})),
          res2.json().catch(() => ({})),
        ]);
        if (res1.ok === false || res2.ok === false || data1?.error || data2?.error || !Array.isArray(data1?.places) || !Array.isArray(data2?.places)) {
          throw new Error('Halal food discovery request failed');
        }
      } finally {
        clearTimeout(timeoutId);
      }

      const combinedPlaces = [...(data1?.places || []), ...(data2?.places || [])];
      let enriched = enrichAndSortPlaces(combinedPlaces, refLat, refLng);

      // Extreme remote fallback (> 50 km): single searchText query keeping nearest place only
      if (enriched.length === 0) {
        const fallbackController = new AbortController();
        const fallbackTimeoutId = setTimeout(() => fallbackController.abort(), 10000);
        try {
          const fallbackRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
              'X-Goog-FieldMask': PLACES_FIELD_MASK,
            },
            body: JSON.stringify({
              textQuery: 'halal restaurant',
              maxResultCount: 5,
              rankPreference: 'DISTANCE',
              locationBias: {
                circle: {
                  center: { latitude: safeLat, longitude: safeLng },
                  radius: MAX_DISCOVERY_RADIUS_METERS,
                },
              },
            }),
            signal: fallbackController.signal,
          });
          const fallbackData = await fallbackRes.json().catch(() => ({}));
          if (fallbackRes.ok === false || fallbackData?.error || !Array.isArray(fallbackData?.places)) {
            throw new Error(fallbackData?.error?.message || 'Halal food fallback request failed');
          }
          const fallbackCandidates = enrichAndSortPlaces(
            fallbackData?.places || [],
            refLat,
            refLng
          );
          if (fallbackCandidates.length > 0) {
            enriched = [fallbackCandidates[0]];
          }
        } catch (fallbackErr) {
          console.warn('[searchHalalFood] Remote fallback error:', fallbackErr);
          throw fallbackErr;
        } finally {
          clearTimeout(fallbackTimeoutId);
        }
      }

      const { places: displayPlaces, radius: resolvedRadius } = filterByTownRadius(enriched, undefined, { lat: safeLat, lng: safeLng });

      await writeDiscoveryCache(safeLat, safeLng, 'food', {
        places: enriched,
        displayPlaces,
        radius: resolvedRadius,
      });

      if (requestId === discoveryRequestRef.current.food) {
        lastDiscoveryRef.current.food = { cell: getGridCellKey(safeLat, safeLng), timestamp: Date.now() };
        setHalalFood((prev) =>
          prev.length === displayPlaces.length && prev.every((place, index) => place.id === displayPlaces[index]?.id)
            ? prev : displayPlaces
        );
      }
      if (!searchOrigin && requestId === discoveryRequestRef.current.food) {
        AsyncStorage.setItem('@cached_halalfood', JSON.stringify(displayPlaces)).catch(console.warn);
      }
      return displayPlaces;
    } catch (err) {
      if (err.name === 'AbortError') {
        console.warn('searchHalalFood fetch timed out');
      } else {
        console.error('searchHalalFood fetch error:', err);
      }
      return [];
    } finally {
      setIsPlacesLoading(false);
    }
  }, [
    searchOrigin,
    userLocation,
    readDiscoveryCache,
    writeDiscoveryCache,
    enrichAndSortPlaces,
  ]);

  const fetchSingleMosque = useCallback(async (placeId, refLocation = null) => {
    const targetRef = refLocation || searchOrigin || userLocation;
    try {
      setIsPlacesLoading(true);
      const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
        headers: {
          'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
          'X-Goog-FieldMask': 'id,displayName,location,formattedAddress,types,photos,regularOpeningHours,rating,userRatingCount',
        },
      });
      const data = await res.json();
      if (data.id) {
        const coords = getPlaceCoords(data);
        const refLat = Number.isFinite(targetRef?.coords?.latitude)
          ? targetRef.coords.latitude
          : coords?.lat;
        const refLng = Number.isFinite(targetRef?.coords?.longitude)
          ? targetRef.coords.longitude
          : coords?.lng;
        const distMeters =
          coords && Number.isFinite(refLat) && Number.isFinite(refLng)
            ? haversineDistance(refLat, refLng, coords.lat, coords.lng)
            : 0;
        const enriched = { ...data, distMeters };
        setMosques([enriched]); // We only fetch one and overwrite
        return enriched;
      }
    } catch (err) {
      console.error('fetchSingleMosque error:', err);
      setError('Failed to fetch specific mosque.');
      return null;
    } finally {
      setIsPlacesLoading(false);
    }
  }, [searchOrigin, userLocation]);

  const geocodePlace = useCallback(async (placeId) => {
    try {
      const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
        headers: {
          'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
          'X-Goog-FieldMask': 'location,types',
        }
      });
      const data = await res.json();
      if (!data.location) return null;
      return { ...data.location, types: data.types || [] }; // { latitude, longitude, types }
    } catch (err) {
      console.error('geocodePlace error:', err);
      return null;
    }
  }, []);

  // ── Deep per-place cache (mosque OR food) ───────────────────────────────
  const fetchPlaceDeepData = useCallback(async (place, category = 'mosque') => {
    if (!place?.id) return null;
    const cacheKey = `@place_details_${place.id}`;
    try {
      const stored = await AsyncStorage.getItem(cacheKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        const ageHours = (Date.now() - (parsed.timestamp || 0)) / 3600000;
        if (ageHours < 720) {
          console.log(`[L1 HIT] Deep Cache [${category}]: ${place.displayName?.text || place.name}`);
          return parsed;
        }
      }
    } catch (_) {}

    console.log(`[L1 MISS] Deep Cache [${category}]: ${place.displayName?.text || place.name}`);

    // ── STEP 2: L2 Cache (Firebase Firestore) ──
    try {
      const docRef = doc(db, 'places', place.id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const fbData = docSnap.data();
        if (fbData.has_deep_data) {
          // Check expiration
          const lastUpdated = fbData.last_updated?.toDate ? fbData.last_updated.toDate().getTime() : 0;
          const ageHours = (Date.now() - lastUpdated) / 3600000;
          
          if (ageHours < 720) {
            console.log(`[L2 HIT] Firebase Deep Cache: ${place.displayName?.text || place.name}`);
            
            // Hydrate local cache
            await AsyncStorage.setItem(cacheKey, JSON.stringify(fbData));
            return fbData;
          } else {
            console.log(`[L2 EXPIRED] Firebase Deep Cache: ${place.displayName?.text || place.name}`);
          }
        }
      }
    } catch (err) {
      console.error(`[L2 ERROR] Failed to fetch deep data from Firebase:`, err);
    }

    console.log(`[L3 FETCH] Google Places API: ${place.displayName?.text || place.name}`);
    const lat = place.location.latitude;
    const lng = place.location.longitude;



    try {
      const [detailsRes, transitRes] = await Promise.all([
        fetch(`https://places.googleapis.com/v1/places/${place.id}`, {
          headers: {
            'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
            'X-Goog-FieldMask': 'websiteUri,regularOpeningHours,rating,userRatingCount',
          },
        }),
        fetch('https://places.googleapis.com/v1/places:searchNearby', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
            'X-Goog-FieldMask': 'places.displayName,places.location',
          },
          body: JSON.stringify({
            includedTypes: ['transit_station'],
            maxResultCount: 2,
            locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: 1000.0 } },
          }),
        }),
      ]);

      const details = await detailsRes.json();
      const transitData = await transitRes.json();

      const transit = (transitData.places || []).map((s) => ({
        name: s.displayName?.text,
        distance: Math.round(haversineDistance(lat, lng, s.location.latitude, s.location.longitude)),
      })).sort((a, b) => a.distance - b.distance);

      let result;
      if (category === 'mosque') {
        result = { details, transit, food: [], parking: null, timestamp: Date.now() };
      } else {
        result = { details, transit, nearbyMosques: [], parking: null, timestamp: Date.now() };
      }

      // ── HYDRATE L1 & L2 CACHES ──
      try {
        const enrichedRef = doc(db, 'places', place.id);
        await setDoc(enrichedRef, {
          ...result,
          has_deep_data: true,
          last_updated: serverTimestamp(),
        }, { merge: true });
        console.log(`[L2 Hydrated] Wrote deep data to Firebase for: ${place.displayName?.text || place.name}`);
      } catch (err) {
        console.error('[L2 Hydration Error]', err);
      }

      await AsyncStorage.setItem(cacheKey, JSON.stringify(result));
      return result;
    } catch (err) {
      console.error('fetchPlaceDeepData error:', err);
      return null;
    }
  }, []);

  // Backward-compat alias (used by RoutePreviewOverlay parking logic)
  const fetchMosqueDeepData = useCallback((place) => fetchPlaceDeepData(place, 'mosque'), [fetchPlaceDeepData]);

  const appendParkingToCache = useCallback(async (placeId, parkingData) => {
    const cacheKey = `@place_details_${placeId}`;
    try {
      const stored = await AsyncStorage.getItem(cacheKey);
      const existing = stored ? JSON.parse(stored) : {};
      await AsyncStorage.setItem(cacheKey, JSON.stringify({ ...existing, parking: parkingData }));
    } catch (err) {
      console.error('appendParkingToCache error:', err);
    }
  }, []);

  // ── Re-check location when app comes to foreground or opens ───────────────────
  const lastKnownCoords = useRef(null);
  const isInitialized = useRef(false);

  const reverseGeocodeCoords = useCallback(async (latitude, longitude) => {
    try {
      let localName = null;
      const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${latitude},${longitude}&key=${GOOGLE_PLACES_API_KEY}`);
      const data = await res.json();
      if (data.status === 'OK' && data.results?.length > 0) {
        let allComponents = [];
        for (const result of data.results) {
          allComponents = allComponents.concat(result.address_components);
        }
        const typesToFind = ['neighborhood', 'sublocality_level_1', 'sublocality', 'locality', 'postal_town'];
        for (const t of typesToFind) {
          const match = allComponents.find(c => c.types.includes(t));
          if (match) { localName = match.short_name || match.long_name; break; }
        }
      }

      if (!localName) {
        const addresses = await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => null);
        if (addresses?.length > 0) {
          const addr = addresses[0];
          localName = addr.district || addr.city || addr.subregion || addr.region || 'Current Location';
        }
      }

      const finalName = localName || 'Current Location';
      setUserLocationName(finalName);
      await AsyncStorage.setItem('@cached_location_name', finalName);
      return finalName;
    } catch (e) {
      console.warn('Geocoding error:', e);
      return null;
    }
  }, []);

  const refreshUserLocation = useCallback(async (options = {}) => {
    const {
      respectCache = true,
      locationOverride = null,
      skipCooldown = false,
    } = options;

    try {
      const isManual = !locationOverride && !skipCooldown;
      const now = Date.now();
      if (isManual && lastRefreshTimestamp.current > 0 && now - lastRefreshTimestamp.current < REFRESH_COOLDOWN_MS) {
        return { skipped: true, reason: 'cooldown' };
      }

      const myGeneration = ++refreshGenerationRef.current;

      let loc = locationOverride;
      if (!loc) {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== 'granted') return null;

        loc = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null),
          new Promise(resolve => setTimeout(() => resolve(null), 8000)),
        ]);
      }

      if (myGeneration !== refreshGenerationRef.current) return null;
      if (!loc?.coords) return null;
      if (isManual) {
        lastRefreshTimestamp.current = Date.now();
      }

      const newLat = loc.coords.latitude;
      const newLng = loc.coords.longitude;

      const prev = lastKnownCoords.current;
      const movedDistance = prev ? haversineDistance(prev.lat, prev.lng, newLat, newLng) : Infinity;
      const prevCell = prev ? getGridCellKey(prev.lat, prev.lng) : null;
      const newCell = getGridCellKey(newLat, newLng);
      const isNewGridCell = prevCell !== null && prevCell !== newCell;
      lastKnownCoords.current = { lat: newLat, lng: newLng };

      setUserLocation(loc);

      // Always persist latest exact coordinate
      await AsyncStorage.setItem('@cached_location', JSON.stringify({
        latitude: newLat,
        longitude: newLng,
        lastFetchTime: Date.now(),
      }));

      // If user moved significantly (>200m) or no previous coordinate, update geocoded name
      if (movedDistance > 200) {
        await reverseGeocodeCoords(newLat, newLng);
      }

      if (myGeneration !== refreshGenerationRef.current) return null;

      // Grid-gated, cache-aware places handling
      if (searchOriginRef.current === null) {
        const [cachedMosques, cachedFood] = respectCache
          ? await Promise.all([
              readDiscoveryCache(newLat, newLng, 'mosque'),
              readDiscoveryCache(newLat, newLng, 'food'),
            ])
          : [null, null];

        // Recheck after async cache reads: reject superseded refreshes or explicit search origins
        if (myGeneration !== refreshGenerationRef.current) return null;
        if (searchOriginRef.current !== null) {
          updateAppWidgets().catch(console.warn);
          return loc;
        }

        const nowMs = Date.now();
        const mosqueDiscoveryFresh =
          lastDiscoveryRef.current.mosque.cell === newCell &&
          nowMs - lastDiscoveryRef.current.mosque.timestamp < DISCOVERY_CACHE_TTL_MS &&
          mosquesRef.current.length > 0;
        const foodDiscoveryFresh =
          lastDiscoveryRef.current.food.cell === newCell &&
          nowMs - lastDiscoveryRef.current.food.timestamp < DISCOVERY_CACHE_TTL_MS &&
          halalFoodRef.current.length > 0;

        const filterResorted = (places) =>
          filterByTownRadius(resortCachedItems(places, newLat, newLng), undefined, { lat: newLat, lng: newLng }).places;

        const shouldClear = !respectCache;
        const pendingSearches = [];

        if (respectCache && cachedMosques) {
          if (isNewGridCell || movedDistance > 200 || mosquesRef.current.length === 0 || !mosqueDiscoveryFresh) {
            setMosques(filterResorted(cachedMosques.places));
            lastDiscoveryRef.current.mosque = { cell: newCell, timestamp: cachedMosques.timestamp || Date.now() };
          }
        } else if (respectCache && mosqueDiscoveryFresh) {
          if (movedDistance > 200) {
            setMosques(prevItems => resortCachedItems(prevItems, newLat, newLng));
          }
        } else {
          pendingSearches.push(
            searchArea(newLat, newLng, MAX_DISCOVERY_RADIUS_METERS, loc, MAX_RESULT_COUNT, shouldClear)
          );
        }

        if (respectCache && cachedFood) {
          if (isNewGridCell || movedDistance > 200 || halalFoodRef.current.length === 0 || !foodDiscoveryFresh) {
            setHalalFood(filterResorted(cachedFood.places));
            lastDiscoveryRef.current.food = { cell: newCell, timestamp: cachedFood.timestamp || Date.now() };
          }
        } else if (respectCache && foodDiscoveryFresh) {
          if (movedDistance > 200) {
            setHalalFood(prevItems => resortCachedItems(prevItems, newLat, newLng));
          }
        } else {
          pendingSearches.push(
            searchHalalFood(newLat, newLng, loc, MAX_RESULT_COUNT, shouldClear)
          );
        }

        if (pendingSearches.length > 0) {
          await Promise.all(pendingSearches);
        }
      }

      // Always update widgets so prayer times & status are exact for the new coordinate
      updateAppWidgets().catch(console.warn);
      return loc;
    } catch (err) {
      console.warn('refreshUserLocation error:', err);
      return null;
    }
  }, [reverseGeocodeCoords, readDiscoveryCache, searchArea, searchHalalFood]);

  const forceRefreshData = useCallback(async () => {
    setIsRefreshing(true);

    try {
      if (searchOriginRef.current) {
        const origin = searchOriginRef.current;
        await Promise.all([
          searchArea(origin.coords.latitude, origin.coords.longitude, MAX_DISCOVERY_RADIUS_METERS, origin, MAX_RESULT_COUNT, false),
          searchHalalFood(origin.coords.latitude, origin.coords.longitude, origin, MAX_RESULT_COUNT, false),
        ]);
      } else {
        await refreshUserLocation({ respectCache: true });
      }
    } catch (e) {
      console.error('Force Refresh Error:', e);
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshUserLocation, searchArea, searchHalalFood]);

  const refreshUserLocationRef = useRef(null);

  useEffect(() => {
    refreshUserLocationRef.current = refreshUserLocation;
  }, [refreshUserLocation]);

  // Foreground-only throttled location watcher + AppState pause/resume
  useEffect(() => {
    let isMounted = true;
    let watcherGeneration = 0;

    const stopWatcher = () => {
      watcherGeneration += 1;
      isStartingWatcherRef.current = false;
      if (watcherSubRef.current) {
        watcherSubRef.current.remove();
        watcherSubRef.current = null;
      }
    };

    const startWatcher = async () => {
      if (
        watcherSubRef.current ||
        isStartingWatcherRef.current ||
        typeof Location.watchPositionAsync !== 'function'
      ) {
        return;
      }
      isStartingWatcherRef.current = true;
      const generation = ++watcherGeneration;
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== 'granted' || !isMounted || generation !== watcherGeneration) return;
        const sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy?.Balanced,
            distanceInterval: LOCATION_WATCH_DISTANCE_METERS,
            timeInterval: LOCATION_WATCH_TIME_MS,
          },
          (loc) => {
            if (isMounted && isInitialized.current && refreshUserLocationRef.current) {
              refreshUserLocationRef.current({ respectCache: true, locationOverride: loc, skipCooldown: true });
            }
          }
        );
        if (
          !isMounted ||
          generation !== watcherGeneration ||
          watcherSubRef.current ||
          AppState.currentState === 'background' ||
          AppState.currentState === 'inactive'
        ) {
          sub?.remove?.();
        } else {
          watcherSubRef.current = sub;
        }
      } catch (err) {
        console.warn('Location watcher start error:', err);
      } finally {
        if (generation === watcherGeneration) {
          isStartingWatcherRef.current = false;
        }
      }
    };

    if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') {
      startWatcher();
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        startWatcher();
        if (isInitialized.current && refreshUserLocationRef.current) {
          refreshUserLocationRef.current({ respectCache: true, skipCooldown: true });
        }
      } else if (nextState === 'background' || nextState === 'inactive') {
        stopWatcher();
      }
    });

    return () => {
      isMounted = false;
      stopWatcher();
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setIsLocationLoading(true);
        const discoveryKeys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('@discovery_'));
        if (discoveryKeys.length) {
          const entries = await AsyncStorage.multiGet(discoveryKeys);
          const expiredKeys = entries.filter(([, value]) => {
            try {
              const timestamp = JSON.parse(value || '{}').timestamp;
              return !Number.isFinite(timestamp) || Date.now() - timestamp >= DISCOVERY_CACHE_TTL_MS;
            } catch {
              return true;
            }
          }).map(([key]) => key);
          if (expiredKeys.length) await AsyncStorage.multiRemove(expiredKeys);
        }
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setError('Location permission denied.');
          return;
        }

        // Fresh High-accuracy GPS fix on app boot
        const loc = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null),
          new Promise(resolve => setTimeout(() => resolve(null), 10000)),
        ]);

        // Load cached metadata immediately for instant UI
        let cached = await loadCachedData();
        const cacheVer = await AsyncStorage.getItem('@cache_version');
        if (cacheVer !== 'v2') {
          await AsyncStorage.removeItem('@cached_mosques');
          await AsyncStorage.removeItem('@cached_halalfood');
          await AsyncStorage.removeItem('@cached_location');
          await AsyncStorage.setItem('@cache_version', 'v2');
          cached = { mosques: null, halalFood: null, location: null, locationName: null };
        }
        const lastFetchTime = cached.location?.lastFetchTime || 0;
        const cacheAgeHours = (Date.now() - lastFetchTime) / (1000 * 60 * 60);
        const hasCachedMosques = cached.mosques?.length > 0;
        
        let displacement = 999999;
        if (loc && cached.location) {
           displacement = haversineDistance(
              loc.coords.latitude, loc.coords.longitude,
              cached.location.latitude, cached.location.longitude
           );
        }

        if (loc) {
          lastKnownCoords.current = { lat: loc.coords.latitude, lng: loc.coords.longitude };
          setUserLocation(loc);

          // Update cached location coordinate
          AsyncStorage.setItem('@cached_location', JSON.stringify({
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            lastFetchTime: Date.now(),
          })).catch(console.warn);

          if (cached.locationName && displacement < 500) {
            setUserLocationName(cached.locationName);
          } else {
            // Geocode fresh location name
            reverseGeocodeCoords(loc.coords.latitude, loc.coords.longitude);
          }
        } else if (
          Number.isFinite(cached.location?.latitude) &&
          Number.isFinite(cached.location?.longitude)
        ) {
          // GPS failed, use last cached location
          setUserLocation({
            coords: {
              latitude: cached.location.latitude,
              longitude: cached.location.longitude,
              accuracy: 0,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
            },
            timestamp: cached.location.lastFetchTime || Date.now(),
          });
          if (cached.locationName) setUserLocationName(cached.locationName);
        }

        if (hasCachedMosques) {
          const refLat = loc?.coords?.latitude ?? cached.location?.latitude;
          const refLng = loc?.coords?.longitude ?? cached.location?.longitude;
          if (Number.isFinite(refLat) && Number.isFinite(refLng)) {
            const resortedMosques = resortCachedItems(cached.mosques, refLat, refLng);
            const resortedFood = resortCachedItems(cached.halalFood, refLat, refLng);
            setMosques(resortedMosques);
            if (resortedFood?.length) setHalalFood(resortedFood);
          } else {
            setMosques(cached.mosques);
            if (cached.halalFood?.length) setHalalFood(cached.halalFood);
          }

          // If user entered a different quantized grid cell (~1.1 km) or cache is older than 30 days, clear stale display list
          const isDifferentGridCell =
            loc &&
            cached.location &&
            getGridCellKey(loc.coords.latitude, loc.coords.longitude) !==
              getGridCellKey(cached.location.latitude, cached.location.longitude);

          if (isDifferentGridCell || cacheAgeHours >= 720) {
            console.log('[Boot] Grid cell changed or cache expired — places will refresh for new location');
            setMosques([]);
            setHalalFood([]);
          }
        } else if (!loc) {
          setError('Unable to determine your location. Please check location permissions and try again.');
        }

        // Instantly trigger widget refresh on boot
        updateAppWidgets().catch(console.warn);
      } catch (err) {
        console.error('Global MosqueContext init error:', err);
        setError('Failed to initialize location.');
      } finally {
        setIsLocationLoading(false);
        isInitialized.current = true;
      }
    })();
  }, [reverseGeocodeCoords]);

  // ── Real Firebase Reads ───────────────────────────────
  const fetchPlaceFromFirebase = useCallback(async (placeId) => {
    if (!placeId) return;
    try {
      const docRef = doc(db, 'places', placeId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        setFirebaseData(prev => ({ ...prev, [placeId]: data }));
      }
    } catch (err) {
      console.error('Failed to fetch from Firebase:', err);
    }
  }, []);

  const getCrowdsourcedData = useCallback((placeId) => {
    if (!placeId) return null;
    return firebaseData[placeId] || {};
  }, [firebaseData]);

  const contextValue = useMemo(() => ({
    userLocation, setUserLocation,
    userLocationName,
    searchOrigin, setSearchOrigin,
    searchLocationName, setSearchLocationName: setCustomSearchLocationName,
    searchLocationType, setSearchLocationType,
    mosques, setMosques, 
    halalFood, setHalalFood,
    isLoading: isLocationLoading, // backward-compat alias
    isLocationLoading,
    isPlacesLoading,
    isRefreshing, error, 
    searchArea, forceRefreshData, refreshUserLocation,
    fetchSingleMosque, geocodePlace,
    fetchMosqueDeepData, fetchPlaceDeepData, appendParkingToCache,
    fetchPlaceFromFirebase, getCrowdsourcedData,
    searchHalalFood,
  }), [
    userLocation, userLocationName, searchOrigin, setSearchOrigin, searchLocationName, searchLocationType,
    mosques, halalFood, isLocationLoading, isPlacesLoading,
    isRefreshing, error, firebaseData,
    searchArea, forceRefreshData, refreshUserLocation,
    fetchSingleMosque, geocodePlace,
    fetchMosqueDeepData, fetchPlaceDeepData, appendParkingToCache,
    fetchPlaceFromFirebase, getCrowdsourcedData,
    searchHalalFood,
  ]);

  return (
    <MosqueContext.Provider value={contextValue}>
      {children}
    </MosqueContext.Provider>
  );
};
