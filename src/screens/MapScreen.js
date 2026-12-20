import React, {
  useState, useEffect, useRef, useCallback, useMemo,
} from 'react';
import {
  StyleSheet, View, Text, ActivityIndicator, Linking, TouchableOpacity,
  FlatList, Image, RefreshControl
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Mapbox from '@rnmapbox/maps';
import * as Location from 'expo-location';
import { MosqueContext } from '../context/MosqueContext';
import MosqueDetailSheet from '../components/MosqueDetailSheet';
import RoutePreviewOverlay from '../components/RoutePreviewOverlay';
import LocationSearchModal from '../components/LocationSearchModal';
import { useTheme } from '../context/ThemeContext';
import { usePreferences } from '../context/PreferencesContext';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { calculatePrayerTimes } from '../utils/prayerEngine';
import { formatDuration } from '../utils/formatDuration';
import { usePrayerSettings } from '../context/PrayerSettingsContext';

const GOOGLE_PLACES_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
const SEARCH_RADIUS_METERS = 5000;
const MAX_RADIUS_METERS = 10000;
// Show "Search this area" button after moving more than 3km from last fetch
const SEARCH_BUTTON_THRESHOLD_METERS = 3000;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function decodePolyline(encoded) {
  if (!encoded) return [];
  let index = 0, lat = 0, lng = 0;
  const coords = [];
  while (index < encoded.length) {
    let b, shift = 0, result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0; result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    coords.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return coords;
}

function buildTransitChain(steps) {
  if (!Array.isArray(steps)) return [];
  const iconMap = { BUS: '🚌', SUBWAY: '🚇', TRAIN: '🚆', TRAM: '🚊', FERRY: '⛴️', RAIL: '🚆' };
  return steps.map((step) => {
    if (step.travel_mode === 'WALKING') return { type: 'walk', icon: '🚶', label: step.duration?.text ?? '' };
    if (step.travel_mode === 'TRANSIT') {
      const td = step.transit_details;
      const vType = td?.line?.vehicle?.type ?? 'BUS';
      const stops = td?.num_stops;
      return {
        type: 'transit', icon: iconMap[vType] ?? '🚍',
        label: td?.line?.short_name ?? td?.line?.name ?? '',
        stops: stops ? `${stops} stop${stops > 1 ? 's' : ''}` : '',
      };
    }
    return null;
  }).filter(Boolean);
}

function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateMinutes(distanceM, mode) {
  const roadFactor = mode === 'walking' ? 1.2 : 1.35;
  const speed = { walking: 83, 'driving-traffic': 500, transit: 267 };
  return Math.max(1, Math.round(distanceM * roadFactor / speed[mode] + (mode === 'transit' ? 4 : 0)));
}

// Round to 2dp → ~1.1 km grid cells for caching
function gridKey(lat, lng) {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}



function getPlaceId(item) {
  return item?.id ?? item?.place_id ?? null;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function MapScreen({ route, navigation }) {
  const insets = useSafeAreaInsets();

  // ── Global Context ──
  const { 
    userLocation: location, mosques, halalFood, isLoading: loading, isPlacesLoading, error, 
    searchArea, loadMoreMosques, fetchCount,
    searchOrigin, setSearchOrigin, searchLocationName, setSearchLocationName,
    fetchSingleMosque, geocodePlace,
    isRefreshing, forceRefreshData, searchHalalFood
  } = React.useContext(MosqueContext);

  const { theme } = useTheme();
  const { formatDistance } = usePreferences();
  const { asrMethod, prayerOffsets, calculationMethod, highLatitudeRule } = usePrayerSettings();

  const [searchModalVisible, setSearchModalVisible] = useState(false);

  // ── Local State ──
  const [selectedMosque, setSelectedMosque] = useState(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [isNavigationLoading, setIsNavigationLoading] = useState(false);
  const [navRouteProfile, setNavRouteProfile] = useState('driving-traffic');
  const [navDestination, setNavDestination] = useState(null);
  const [fetchingRoute, setFetchingRoute] = useState(false);

  // View Mode ('map' | 'list')
  const [viewMode, setViewMode] = useState(route?.params?.viewMode || 'map');
  const [activeCategory, setActiveCategory] = useState(route?.params?.activeCategory || 'mosque'); // 'mosque' | 'food'

  useEffect(() => {
    if (route?.params?.viewMode) {
      setViewMode(route.params.viewMode);
    }
    if (route?.params?.activeCategory) {
      setActiveCategory(route.params.activeCategory);
    }
  }, [route?.params?.viewMode, route?.params?.activeCategory]);

  const [isPreviewingRoute, setIsPreviewingRoute] = useState(false);
  const [selectedTransportMode, setSelectedTransportMode] = useState('walking');
  const [previewPolyline, setPreviewPolyline] = useState([]);
  const [previewTransitChain, setPreviewTransitChain] = useState([]);
  const [previewDurationText, setPreviewDurationText] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [customOrigin, setCustomOrigin] = useState(null);
  const [activeParkingLot, setActiveParkingLot] = useState(null);
  const [walkRouteGeoJSON, setWalkRouteGeoJSON] = useState(null);
  const [pendingWalkMosque, setPendingWalkMosque] = useState(null); // mosque to walk to after parking drive
  const [followUser, setFollowUser] = useState(true);
  const [listStartLocation, setListStartLocation] = useState(null);
  const [isStartLocationSearch, setIsStartLocationSearch] = useState(false);

  // ── Search Area State ──
  const [showSearchButton, setShowSearchButton] = useState(false);
  const [searching, setSearching] = useState(false);

  // ── Prayer Logic State ──
  const [prayerTimes, setPrayerTimes] = useState(null);
  const [nextPrayer, setNextPrayer] = useState(null);
  const [mosquePrayerTimes, setMosquePrayerTimes] = useState(null);
  const [mosqueNextPrayer, setMosqueNextPrayer] = useState(null);
  const [mosquePrayerLoading, setMosquePrayerLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // ── Refs ──
  const bottomSheetRef = useRef(null);
  const cameraRef = useRef(null);
  const mapRef = useRef(null);
  const currentMapCenter = useRef(null);
  const lastFetchedLocation = useRef(null);
  const hasInitialCameraSettledRef = useRef(false);
  const isPreviewingRef = useRef(false);
  const isNavigatingRef = useRef(false);
  const savedCamera = useRef(null);
  const liveCameraState = useRef(null);
  const lastAutoFetchedCoords = useRef(null);
  const isAutoFetchingRef = useRef(false);
  const pendingSheetOpenRef = useRef(false);
  const [sheetRequestId, setSheetRequestId] = useState(0);

  useEffect(() => { isPreviewingRef.current = isPreviewingRoute; }, [isPreviewingRoute]);
  useEffect(() => { isNavigatingRef.current = isNavigating; }, [isNavigating]);

  // ── Sorted Mosques / Halal Food & displayData (Hoisted before useMemo / effects) ──
  const sortedMosques = useMemo(() => {
    if (!listStartLocation) return mosques || [];
    return [...(mosques || [])].map(m => {
      const pLat = m.location?.latitude || m.geometry?.location?.lat;
      const pLng = m.location?.longitude || m.geometry?.location?.lng;
      if (!pLat || !pLng) return m;
      const distMeters = haversineDistance(
        listStartLocation.coords.latitude,
        listStartLocation.coords.longitude,
        pLat, pLng
      );
      return { ...m, distMeters };
    }).sort((a, b) => a.distMeters - b.distMeters);
  }, [mosques, listStartLocation]);

  const sortedFood = useMemo(() => {
    if (!listStartLocation) return halalFood || [];
    return [...(halalFood || [])].map(f => {
      const pLat = f.location?.latitude || f.geometry?.location?.lat;
      const pLng = f.location?.longitude || f.geometry?.location?.lng;
      if (!pLat || !pLng) return f;
      const distMeters = haversineDistance(
        listStartLocation.coords.latitude,
        listStartLocation.coords.longitude,
        pLat, pLng
      );
      return { ...f, distMeters };
    }).sort((a, b) => a.distMeters - b.distMeters);
  }, [halalFood, listStartLocation]);

  const displayData = activeCategory === 'mosque' ? sortedMosques : sortedFood;

  const mapStyleUrl = theme.mode === 'dark' 
    ? Mapbox.StyleURL.Dark 
    : Mapbox.StyleURL.Street;

  // ── Search Handlers ──
  const handleSelectLocation = async ({ placeId, text, isMosque }) => {
    setSearchModalVisible(false);
    
    if (isStartLocationSearch) {
      setIsStartLocationSearch(false);
      if (isMosque) {
        const mosque = await fetchSingleMosque(placeId);
        if (mosque) {
          setListStartLocation({ coords: { latitude: mosque.location.latitude, longitude: mosque.location.longitude }, name: text });
        }
      } else {
        const loc = await geocodePlace(placeId);
        if (loc) {
          setListStartLocation({ coords: { latitude: loc.latitude, longitude: loc.longitude }, name: text });
        }
      }
      return;
    }

    if (isMosque) {
      const mosque = await fetchSingleMosque(placeId);
      if (mosque) {
        const newOrigin = { coords: { latitude: mosque.location.latitude, longitude: mosque.location.longitude } };
        setSearchOrigin(newOrigin);
        setSearchLocationName(text);
        setFollowUser(false);
        
        setTimeout(() => {
          cameraRef.current?.setCamera({ centerCoordinate: [mosque.location.longitude, mosque.location.latitude], zoomLevel: 15, animationDuration: 1000 });
          pendingSheetOpenRef.current = true;
          setSelectedMosque(mosque);
          setSheetRequestId((n) => n + 1);
        }, 400); // Allow modal to fully close before panning natively
      }
    } else {
      const loc = await geocodePlace(placeId);
      if (loc) {
        const newOrigin = { coords: { latitude: loc.latitude, longitude: loc.longitude } };
        setSearchOrigin(newOrigin);
        setSearchLocationName(text);
        setFollowUser(false);
        setShowSearchButton(false);
        
        setTimeout(() => {
          cameraRef.current?.setCamera({ centerCoordinate: [loc.longitude, loc.latitude], zoomLevel: 13, animationDuration: 1000 });
        }, 400); // Allow modal to fully close before panning natively

        lastFetchedLocation.current = { lat: loc.latitude, lng: loc.longitude };
        if (activeCategory === 'food') {
          await searchHalalFood(loc.latitude, loc.longitude, newOrigin, 20, true);
        } else {
          await searchArea(loc.latitude, loc.longitude, MAX_RADIUS_METERS, newOrigin, 10, true);
        }
      }
    }
  };

  // Update camera whenever location changes, as long as the user hasn't manually panned away.
  // Using followUser as the gate instead of a one-shot ref, so a corrected GPS fix
  // (e.g. emulator mock location arriving after a stale last-known) still moves the camera.
  useEffect(() => {
    if (!location || !followUser || isPreviewingRoute) return;
    const isFirst = !hasInitialCameraSettledRef.current;
    if (isFirst) {
      // First fix — mark settled and record fetch origin
      hasInitialCameraSettledRef.current = true;
      lastFetchedLocation.current = { lat: location.coords.latitude, lng: location.coords.longitude };
    }
    cameraRef.current?.setCamera({
      centerCoordinate: [location.coords.longitude, location.coords.latitude],
      zoomLevel: 13,
      animationDuration: isFirst ? 1500 : 800,
    });
  }, [location, followUser, isPreviewingRoute]);

  const placesById = useMemo(() => {
    const map = new Map();
    (displayData || []).forEach((item) => {
      if (item?.id != null && item.id !== '') map.set(String(item.id), item);
      if (item?.place_id != null && item.place_id !== '') map.set(String(item.place_id), item);
    });
    return map;
  }, [displayData]);

  const selectedPlaceId = getPlaceId(selectedMosque);

  // ── GeoJSON Feature Collection ─────────────────────────────────────────────
  const displayFeatureCollection = useMemo(() => {
    const sourceItems = isPreviewingRoute
      ? (displayData || []).filter((item) => {
          const itemId = getPlaceId(item);
          return selectedPlaceId != null && itemId != null && String(itemId) === String(selectedPlaceId);
        })
      : (displayData || []);

    const features = [];
    sourceItems.forEach((item) => {
      const lng = item.location?.longitude ?? item.geometry?.location?.lng;
      const lat = item.location?.latitude ?? item.geometry?.location?.lat;
      const placeId = getPlaceId(item);
      if (
        placeId == null ||
        placeId === '' ||
        typeof lng !== 'number' ||
        typeof lat !== 'number' ||
        Number.isNaN(lng) ||
        Number.isNaN(lat)
      ) {
        return;
      }
      const normalizedId = String(placeId);
      const isSelected = selectedPlaceId != null && normalizedId === String(selectedPlaceId);
      const baseIcon = activeCategory === 'food' ? 'food-pin' : 'mosque-pin';
      features.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [lng, lat],
        },
        properties: {
          id: normalizedId,
          placeId: normalizedId,
          category: activeCategory,
          isSelected,
          iconName: isSelected ? `${baseIcon}-selected` : baseIcon,
        },
      });
    });

    return {
      type: 'FeatureCollection',
      features,
    };
  }, [displayData, activeCategory, isPreviewingRoute, selectedPlaceId]);

  // ── Route GeoJSON ──────────────────────────────────────────────────────────
  const routeGeoJSON = useMemo(() => {
    if (previewPolyline.length === 0) return null;
    return {
      type: 'Feature', properties: {},
      geometry: { type: 'LineString', coordinates: previewPolyline.map((c) => [c.longitude, c.latitude]) },
    };
  }, [previewPolyline]);

  // ── Helpers ────────────────────────────────────────────────────────────────
  const distance = useMemo(() => {
    if (!selectedMosque) return null;
    const oLat = customOrigin?.latitude ?? location?.coords?.latitude;
    const oLng = customOrigin?.longitude ?? location?.coords?.longitude;
    if (!oLat || !oLng) return null;
    const mLat = selectedMosque.location?.latitude ?? selectedMosque.geometry?.location?.lat;
    const mLng = selectedMosque.location?.longitude ?? selectedMosque.geometry?.location?.lng;
    if (typeof mLat !== 'number' || typeof mLng !== 'number') return null;
    return haversineDistance(oLat, oLng, mLat, mLng);
  }, [selectedMosque, location, customOrigin]);

  const estimatedTimes = useMemo(() => {
    if (!distance) return {};
    return {
      'driving-traffic': estimateMinutes(distance, 'driving-traffic'),
      walking: estimateMinutes(distance, 'walking'),
      transit: estimateMinutes(distance, 'transit'),
    };
  }, [distance]);

  const startLabel = customOrigin?.label ?? 'Your Location';
  const getOriginLoc = useCallback(() => {
    if (customOrigin) return { coords: { latitude: customOrigin.latitude, longitude: customOrigin.longitude } };
    if (searchOrigin) return searchOrigin;
    return location;
  }, [customOrigin, searchOrigin, location]);

  // ── Pre-fetch Initial Prayer Times (Local) ────────────────────────────────
  useEffect(() => {
    if (!location) return;
    (async () => {
      try {
        const res = await fetch(`https://api.aladhan.com/v1/timings?latitude=${location.coords.latitude}&longitude=${location.coords.longitude}&method=2`);
        const data = await res.json();
        if (data?.data?.timings) {
          setPrayerTimes(data.data.timings);
        }
      } catch (prayerErr) {
        console.error('MapScreen Prayer fetch error:', prayerErr);
      }
    })();
  }, [location]);

  // Compute Next Prayer based on live time
  useEffect(() => {
    if (!prayerTimes) return;
    const currentMs = currentTime.getHours() * 60 + currentTime.getMinutes();

    const getMs = (timeString) => {
        if (!timeString || typeof timeString !== 'string') return 0;
        const timeStr = timeString.split(' ')[0];
        if (!timeStr || !timeStr.includes(':')) return 0;
        const [h, m] = timeStr.split(':').map(Number);
        return (isNaN(h) || isNaN(m)) ? 0 : h * 60 + m;
    };

    const fajrMs = getMs(prayerTimes.Fajr);
    const sunriseMs = getMs(prayerTimes.Sunrise);
    const dhuhrMs = getMs(prayerTimes.Dhuhr);
    const asrMs = getMs(prayerTimes.Asr);
    const maghribMs = getMs(prayerTimes.Maghrib);
    const ishaMs = getMs(prayerTimes.Isha);

    let nextName = 'Fajr';
    let nextMs = fajrMs; // Default fallback to next morning

    if (currentMs < fajrMs) { nextName = 'Fajr'; nextMs = fajrMs; }
    else if (currentMs >= fajrMs && currentMs < sunriseMs) { nextName = 'Dhuhr'; nextMs = dhuhrMs; }
    else if (currentMs >= sunriseMs && currentMs < dhuhrMs) { nextName = 'Dhuhr'; nextMs = dhuhrMs; }
    else if (currentMs >= dhuhrMs && currentMs < asrMs) { nextName = 'Asr'; nextMs = asrMs; }
    else if (currentMs >= asrMs && currentMs < maghribMs) { nextName = 'Maghrib'; nextMs = maghribMs; }
    else if (currentMs >= maghribMs && currentMs < ishaMs) { nextName = 'Isha'; nextMs = ishaMs; }
    else if (currentMs >= ishaMs) { nextName = 'Fajr'; nextMs = fajrMs + (24 * 60); /* next day */ }

    // Convert nextMs back to a concrete Date object
    const nextDateObj = new Date(currentTime);
    nextDateObj.setHours(Math.floor(nextMs / 60));
    nextDateObj.setMinutes(nextMs % 60);
    nextDateObj.setSeconds(0);
    nextDateObj.setMilliseconds(0);

    setNextPrayer({ name: nextName, timeObj: nextDateObj });
  }, [currentTime, prayerTimes]);

  // ── Mosque-Specific Prayer Times Calculation (Local) ──────────────────────
  useEffect(() => {
    if (!selectedMosque) {
      setMosquePrayerTimes(null);
      return;
    }
    const mLat = selectedMosque.location?.latitude ?? selectedMosque.geometry?.location?.lat;
    const mLng = selectedMosque.location?.longitude ?? selectedMosque.geometry?.location?.lng;
    if (typeof mLat !== 'number' || typeof mLng !== 'number') {
      setMosquePrayerTimes(null);
      return;
    }
    const times = calculatePrayerTimes(
      mLat,
      mLng,
      currentTime,
      { asrMethod, prayerOffsets, calculationMethod, highLatitudeRule }
    );
    setMosquePrayerTimes(times);
  }, [selectedMosque?.id, asrMethod, prayerOffsets, calculationMethod, highLatitudeRule, currentTime.getDate()]);

  useEffect(() => {
    if (!location) return;
    const origin = searchOrigin ?? location;
    const lat = origin.coords?.latitude;
    const lng = origin.coords?.longitude;
    if (typeof lat !== 'number' || typeof lng !== 'number') return;

    // If we already have mosques/food loaded from cache for this location, mark as fetched
    if (lastAutoFetchedCoords.current === null && mosques.length > 0 && halalFood.length > 0 && !searchOrigin) {
      lastAutoFetchedCoords.current = { lat, lng };
      return;
    }

    // If switching to food and no food is loaded yet, fetch it on-demand
    if (activeCategory === 'food' && halalFood.length === 0 && !isAutoFetchingRef.current) {
      isAutoFetchingRef.current = true;
      searchHalalFood(lat, lng, origin, 20, false).finally(() => {
        isAutoFetchingRef.current = false;
      });
      return;
    }

    const prev = lastAutoFetchedCoords.current;
    const dist = prev ? haversineDistance(prev.lat, prev.lng, lat, lng) : Infinity;

    // Only fetch if coordinates have never been fetched or origin moved > 2000m
    if (dist > 2000 && !isAutoFetchingRef.current) {
      lastAutoFetchedCoords.current = { lat, lng };
      isAutoFetchingRef.current = true;

      Promise.all([
        searchArea(lat, lng, 10000, origin, 10, false),
        searchHalalFood(lat, lng, origin, 20, false),
      ]).finally(() => {
        isAutoFetchingRef.current = false;
      });
    }
  }, [location, searchOrigin, mosques.length, halalFood.length, activeCategory, searchArea, searchHalalFood]);

  // Dynamic density-based zoom: zoom in closer if pins are clustered near the center
  useEffect(() => {
    if (isPreviewingRoute || selectedMosque || !cameraRef.current || !displayData || displayData.length === 0) return;

    const origin = searchOrigin?.coords || location?.coords;
    if (!origin) return;
    const originLng = origin.longitude;
    const originLat = origin.latitude;

    // Filter to closest 5 pins
    const localPins = displayData.slice(0, 5);

    // If the closest pin is further than 5km, center on user at zoom 13
    const nearest = localPins[0];
    const nearestLat = nearest?.location?.latitude ?? nearest?.geometry?.location?.lat;
    const nearestLng = nearest?.location?.longitude ?? nearest?.geometry?.location?.lng;
    
    if (typeof nearestLat !== 'number' || typeof nearestLng !== 'number' || isNaN(nearestLat) || isNaN(nearestLng)) return;

    const distToNearest = haversineDistance(originLat, originLng, nearestLat, nearestLng);
    if (distToNearest > 5000) {
      cameraRef.current.setCamera({
        centerCoordinate: [originLng, originLat],
        zoomLevel: 13,
        animationDuration: 1000,
        animationMode: 'easeTo',
      });
      return;
    }

    // ── Density Detection & Clustering ──
    // Determine if the pins are clustered closely together, indicating high density.
    // If so, we should focus on the cluster and apply an optimal minimum box span (zoom ~17-18)
    // so pins do not overlap but are also not street-view level 20.
    const pinsWithDistance = localPins.map(p => {
      const lat = p.location?.latitude ?? p.geometry?.location?.lat;
      const lng = p.location?.longitude ?? p.geometry?.location?.lng;
      const dist = (typeof lat === 'number' && typeof lng === 'number' && !isNaN(lat) && !isNaN(lng))
        ? haversineDistance(nearestLat, nearestLng, lat, lng)
        : Infinity;
      return { pin: p, lat, lng, dist };
    }).filter(p => p.dist !== Infinity && !isNaN(p.dist) && typeof p.lat === 'number' && typeof p.lng === 'number' && !isNaN(p.lat) && !isNaN(p.lng));

    // If there is at least one other pin within 400 meters of the nearest pin,
    // we classify it as a dense cluster.
    const denseClusterPins = pinsWithDistance.filter(p => p.dist <= 400);
    const isDense = denseClusterPins.length >= 2;

    // To prevent far-away pins (outliers) from pulling the zoom out and causing
    // the cluster to overlap, we fit bounds only to the cluster if it's dense.
    const targetPins = isDense ? denseClusterPins : pinsWithDistance;

    // Include user's location coordinate so the dot is always in frame
    const coords = [
      [originLng, originLat],
      ...targetPins.map(p => [p.lng, p.lat])
    ];

    if (coords.length > 0) {
      let maxLat = Math.max(...coords.map(c => c[1]));
      let minLat = Math.min(...coords.map(c => c[1]));
      let maxLng = Math.max(...coords.map(c => c[0]));
      let minLng = Math.min(...coords.map(c => c[0]));

      // If dense, use a minBoxSpan that keeps the zoom around 17.5 - 18.0 (approx 0.0012)
      // Otherwise, use 0.002 to keep the zoom around 16.5 - 17.0.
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

      cameraRef.current.setCamera({
        bounds: {
          ne: [maxLng, maxLat],
          sw: [minLng, minLat],
          paddingTop: 120,
          paddingBottom: 280,
          paddingLeft: 80,
          paddingRight: 80,
        },
        animationDuration: 1000,
        animationMode: 'easeTo',
      });
    }
  }, [activeCategory, displayData, isPreviewingRoute, selectedMosque?.id, viewMode]);

  // Compute Next Prayer for the explicitly selected Mosque
  useEffect(() => {
    if (!mosquePrayerTimes) {
      setMosqueNextPrayer(null);
      return;
    }
    const currentMs = currentTime.getHours() * 60 + currentTime.getMinutes();

    const getMs = (timeString) => {
        const timeStr = timeString.split(' ')[0];
        const [h, m] = timeStr.split(':').map(Number);
        return h * 60 + m;
    };

    const fajrMs = getMs(mosquePrayerTimes.Fajr);
    const sunriseMs = getMs(mosquePrayerTimes.Sunrise);
    const dhuhrMs = getMs(mosquePrayerTimes.Dhuhr);
    const asrMs = getMs(mosquePrayerTimes.Asr);
    const maghribMs = getMs(mosquePrayerTimes.Maghrib);
    const ishaMs = getMs(mosquePrayerTimes.Isha);

    let nextName = 'Fajr';
    let nextMs = fajrMs;

    if (currentMs < fajrMs) { nextName = 'Fajr'; nextMs = fajrMs; }
    else if (currentMs >= fajrMs && currentMs < sunriseMs) { nextName = 'Dhuhr'; nextMs = dhuhrMs; }
    else if (currentMs >= sunriseMs && currentMs < dhuhrMs) { nextName = 'Dhuhr'; nextMs = dhuhrMs; }
    else if (currentMs >= dhuhrMs && currentMs < asrMs) { nextName = 'Asr'; nextMs = asrMs; }
    else if (currentMs >= asrMs && currentMs < maghribMs) { nextName = 'Maghrib'; nextMs = maghribMs; }
    else if (currentMs >= maghribMs && currentMs < ishaMs) { nextName = 'Isha'; nextMs = ishaMs; }
    else if (currentMs >= ishaMs) { nextName = 'Fajr'; nextMs = fajrMs + (24 * 60); }

    const nextDateObj = new Date(currentTime);
    nextDateObj.setHours(Math.floor(nextMs / 60));
    nextDateObj.setMinutes(nextMs % 60);
    nextDateObj.setSeconds(0);
    nextDateObj.setMilliseconds(0);

    setMosqueNextPrayer({ name: nextName, timeObj: nextDateObj });
  }, [currentTime, mosquePrayerTimes]);

  // ── Camera State Tracking (for restore on close) ───────────────────────────
  const isUserInteracting = useRef(false);

  const handleCameraChanged = useCallback((state) => {
    if (state?.properties?.center) {
      liveCameraState.current = {
        centerCoordinate: state.properties.center,
        zoomLevel: state.properties.zoom ?? 14,
      };
    }
    if (state?.gestures?.isGestureActive) {
      isUserInteracting.current = true;
    }
  }, []);

  // ── Map Idle / Area Searching ────────────────────────────────────────────────
  const handleMapIdle = useCallback((state) => {
    if (isPreviewingRef.current || !location) return;
    const [lng, lat] = state.properties.center;
    const zoom = state.properties.zoom;
    currentMapCenter.current = { lat, lng };

    // Prevent fetch logic from running before Mapbox mechanically zooms in from bounds 0
    if (!hasInitialCameraSettledRef.current) {
      if (zoom >= 10) hasInitialCameraSettledRef.current = true;
      return;
    }

    if (!lastFetchedLocation.current) return;
    
    // Only show "Search this area" button if the map was manually dragged/zoomed by the user
    if (isUserInteracting.current) {
      const moved = haversineDistance(
        lastFetchedLocation.current.lat, lastFetchedLocation.current.lng, lat, lng,
      );
      
      // Suggest refreshing if user drags map 3km away from last hit
      if (moved > 3000) {
        setShowSearchButton(true);
      }
      isUserInteracting.current = false; // Reset gesture flag
    }
  }, [location]);

  const handleSearchThisArea = useCallback(async () => {
    if (!currentMapCenter.current) return;
    setShowSearchButton(false);
    setSearching(true);
    const { lat, lng } = currentMapCenter.current;
    const origin = searchOrigin ?? location;
    
    if (activeCategory === 'food') {
      await searchHalalFood(lat, lng, origin, 20, true);
    } else {
      await searchArea(lat, lng, 10000, origin, 10, true);
    }
    
    lastFetchedLocation.current = { lat, lng };
    setSearching(false);
  }, [searchArea, searchHalalFood, searchOrigin, location, activeCategory]);

  const handleSearchWiderArea = useCallback(async () => {
    const origin = searchOrigin ?? location;
    if (!origin?.coords) return;
    const { latitude: lat, longitude: lng } = origin.coords;
    setShowSearchButton(false);
    if (activeCategory === 'food') {
      await searchHalalFood(lat, lng, origin, 20, true);
    } else {
      await searchArea(lat, lng, 30000, origin, 20, true);
    }
  }, [searchOrigin, location, activeCategory, searchArea, searchHalalFood]);

  // ── Route Fetching ─────────────────────────────────────────────────────────
  const fetchRouteForMode = useCallback(async (mode, mosque, originLoc) => {
    if (!mosque || !originLoc) return;
    setPreviewLoading(true);
    setPreviewPolyline([]);
    setPreviewDurationText(null);
    setPreviewTransitChain([]);
    try {
      const googleMode = { 'driving-traffic': 'driving', walking: 'walking', transit: 'transit' }[mode] ?? 'driving';
      const oLat = originLoc.coords.latitude, oLng = originLoc.coords.longitude;
      const dLat = mosque.location?.latitude ?? mosque.geometry?.location?.lat;
      const dLng = mosque.location?.longitude ?? mosque.geometry?.location?.lng;
      if (typeof dLat !== 'number' || typeof dLng !== 'number') return;
      const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${oLat},${oLng}&destination=${dLat},${dLng}&mode=${googleMode}&alternatives=true&key=${GOOGLE_PLACES_API_KEY}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.status === 'OK' && data.routes?.length) {
        const leg = data.routes[0].legs[0];
        const decoded = decodePolyline(data.routes[0].overview_polyline?.points);
        setPreviewPolyline(decoded);
        setPreviewDurationText(leg.duration?.text ?? null);
        if (mode === 'transit') setPreviewTransitChain(buildTransitChain(leg.steps));
        if (decoded.length > 0) {
          const lats = decoded.map((c) => c.latitude), lngs = decoded.map((c) => c.longitude);
          cameraRef.current?.setCamera({
            bounds: {
              ne: [Math.max(...lngs), Math.max(...lats)], sw: [Math.min(...lngs), Math.min(...lats)],
              paddingTop: 150, paddingBottom: 50, paddingLeft: 20, paddingRight: 20,
            },
            animationDuration: 900, animationMode: 'easeTo',
          });
        }
      }
    } catch (err) { console.error('Route fetch error:', err); } finally { setPreviewLoading(false); }
  }, []);

  // ── Marker tap via ShapeSource.onPress ─────────────────────────────────────
  const openPlaceSheet = useCallback((fullPlace) => {
    if (isPreviewingRoute || isPreviewingRef.current || isNavigating || isNavigatingRef.current) return;

    console.log('Opening Sheet for:', fullPlace?.displayName?.text || fullPlace?.name);

    const placeLat = fullPlace?.location?.latitude ?? fullPlace?.geometry?.location?.lat;
    const placeLng = fullPlace?.location?.longitude ?? fullPlace?.geometry?.location?.lng;
    if (!fullPlace || typeof placeLat !== 'number' || typeof placeLng !== 'number') return;

    if (liveCameraState.current) {
      savedCamera.current = { ...liveCameraState.current };
    }
    setFollowUser(false);
    cameraRef.current?.setCamera({
      centerCoordinate: [placeLng, placeLat],
      zoomLevel: 15,
      animationDuration: 500,
      animationMode: 'easeTo',
      padding: { paddingBottom: 260, paddingTop: 0, paddingLeft: 0, paddingRight: 0 },
    });

    // Queue expansion until after selectedMosque commits to avoid @gorhom/bottom-sheet races
    pendingSheetOpenRef.current = true;
    setSelectedMosque(fullPlace);
    setSheetRequestId((n) => n + 1);
  }, [isPreviewingRoute, isNavigating]);

  useEffect(() => {
    if (!pendingSheetOpenRef.current) return;
    if (!selectedMosque || isPreviewingRoute || isPreviewingRef.current || isNavigating || isNavigatingRef.current) return;

    pendingSheetOpenRef.current = false;
    const targetIndex = viewMode === 'list' ? 3 : 1;
    bottomSheetRef.current?.snapToIndex(targetIndex);
  }, [selectedMosque, sheetRequestId, isPreviewingRoute, isNavigating, viewMode]);

  // ── Auto-open Deeplinked Place ─────────────────────────────────────────────
  useEffect(() => {
    if (route?.params?.selectedPlaceId && displayData?.length > 0) {
      const index = displayData.findIndex(item => item.id === route.params.selectedPlaceId);
      if (index !== -1) {
        
        const isPreviewMode = !!route?.params?.previewRoute;
        
        // Clear the param properly using React Navigation setParams
        // This stops the infinite re-render loop on the Map screen
        navigation.setParams({
           selectedPlaceId: undefined,
           previewRoute: undefined
        });
        
        if (isPreviewMode) {
           // Open the route chooser overlay (NOT turn-by-turn navigation)
           pendingSheetOpenRef.current = false;
           isPreviewingRef.current = true;
           setSelectedMosque(displayData[index]);
           setIsPreviewingRoute(true);
           bottomSheetRef.current?.close();
        } else {
           // Normal open-sheet mode
           openPlaceSheet(displayData[index]);
        }
      }
    }
  }, [route?.params?.selectedPlaceId, route?.params?.previewRoute, displayData, openPlaceSheet, navigation]);

  const handleShapePress = useCallback((event) => {
    if (isPreviewingRoute || isPreviewingRef.current || isNavigating || isNavigatingRef.current) return;
    const props = event?.features?.[0]?.properties;
    const featureId = props?.id ?? props?.placeId;
    if (featureId == null || featureId === '') return;

    const match = placesById.get(String(featureId));
    if (match) {
      openPlaceSheet(match);
    }
  }, [placesById, openPlaceSheet, isPreviewingRoute, isNavigating]);

  // ── Sheet Change Handler (restore camera on close) ─────────────────────────
  const handleSheetChange = useCallback((index) => {
    if (index === -1) {
      if (isPreviewingRef.current || isNavigatingRef.current) return;
      pendingSheetOpenRef.current = false;
      
      if (savedCamera.current) {
        cameraRef.current?.setCamera({
          centerCoordinate: savedCamera.current.centerCoordinate,
          zoomLevel: savedCamera.current.zoomLevel,
          animationDuration: 500,
          animationMode: 'easeTo',
          padding: { paddingBottom: 0, paddingTop: 0, paddingLeft: 0, paddingRight: 0 },
        });
        savedCamera.current = null;
      }
      setSelectedMosque(null);
      if (!searchOrigin) setFollowUser(true);
      
      // Auto-fetch surrounding places if we only have 1 (from a specific place search)
      if (displayData.length === 1 && searchOrigin) {
        if (activeCategory === 'food') {
          searchHalalFood(searchOrigin.coords.latitude, searchOrigin.coords.longitude, searchOrigin, 10, false);
        } else {
          searchArea(searchOrigin.coords.latitude, searchOrigin.coords.longitude, MAX_RADIUS_METERS, searchOrigin, 10, false);
        }
      }
    }
  }, [displayData.length, searchOrigin, searchArea, searchHalalFood, activeCategory]);

  const handleCloseSheet = useCallback(() => {
    pendingSheetOpenRef.current = false;
    bottomSheetRef.current?.close();
  }, []);

  const handleOpenPreview = useCallback(() => {
    pendingSheetOpenRef.current = false;
    isPreviewingRef.current = true;
    setIsPreviewingRoute(true);
    setSelectedTransportMode('walking');
    bottomSheetRef.current?.close();
    fetchRouteForMode('walking', selectedMosque, getOriginLoc());
  }, [selectedMosque, getOriginLoc, fetchRouteForMode]);

  const handleModeChange = useCallback((mode) => {
    setSelectedTransportMode(mode);
    fetchRouteForMode(mode, selectedMosque, getOriginLoc());
  }, [selectedMosque, getOriginLoc, fetchRouteForMode]);

  const handlePreviewBack = useCallback(() => {
    isPreviewingRef.current = false;
    setIsPreviewingRoute(false);
    setPreviewPolyline([]);
    setPreviewTransitChain([]);
    setPreviewDurationText(null);
    setActiveParkingLot(null);
    setWalkRouteGeoJSON(null);
    if (selectedMosque) {
      pendingSheetOpenRef.current = true;
      setSheetRequestId((n) => n + 1);
    }
    if (location) cameraRef.current?.setCamera({ centerCoordinate: [location.coords.longitude, location.coords.latitude], zoomLevel: 13, animationDuration: 700 });
  }, [selectedMosque, location]);

  const handleStartLocationChange = useCallback((latitude, longitude, label) => {
    if (latitude === null) { setCustomOrigin(null); fetchRouteForMode(selectedTransportMode, selectedMosque, location); }
    else { setCustomOrigin({ latitude, longitude, label }); fetchRouteForMode(selectedTransportMode, selectedMosque, { coords: { latitude, longitude } }); }
  }, [selectedTransportMode, selectedMosque, fetchRouteForMode, location]);

  const handleStart = useCallback((transportMode, activeDestination) => {
    setIsPreviewingRoute(false); setPreviewPolyline([]);
    const oLat = customOrigin?.latitude ?? location?.coords?.latitude;
    const oLng = customOrigin?.longitude ?? location?.coords?.longitude;
    // activeDestination may be a parking lot { lat, lng } or the mosque itself
    const isParkingLot = activeDestination?.lat != null;
    const dLat = activeDestination?.lat ?? activeDestination?.location?.latitude ?? selectedMosque?.location?.latitude;
    const dLng = activeDestination?.lng ?? activeDestination?.location?.longitude ?? selectedMosque?.location?.longitude;
    if (transportMode === 'transit') {
      Linking.openURL(`https://www.google.com/maps/dir/?api=1&origin=${oLat},${oLng}&destination=${dLat},${dLng}&travelmode=transit`);
      return;
    }
    // If navigating to a parking lot, queue the mosque as the follow-up walk leg
    if (isParkingLot && selectedMosque) {
      setPendingWalkMosque(selectedMosque);
    } else {
      setPendingWalkMosque(null);
    }
    isNavigatingRef.current = true;
    setNavDestination({ latitude: dLat, longitude: dLng });
    setNavRouteProfile(transportMode === 'walking' ? 'walking' : 'driving-traffic');
    setIsNavigationLoading(true);
    setTimeout(() => {
      setIsNavigating(true);
      setTimeout(() => setIsNavigationLoading(false), 1500);
    }, 50);
  }, [customOrigin, selectedMosque, location]);

  const handleDestinationChange = useCallback(async (dest) => {
    if (!dest) return;
    const isParkingLot = dest.lat != null;
    const destLocation = isParkingLot
      ? { latitude: dest.lat, longitude: dest.lng }
      : dest.location;
    fetchRouteForMode(selectedTransportMode, { ...selectedMosque, location: destLocation }, getOriginLoc());

    if (isParkingLot) {
      setActiveParkingLot(dest);
      // Fetch walking route from car park → mosque
      try {
        const mosLat = selectedMosque?.location?.latitude;
        const mosLng = selectedMosque?.location?.longitude;
        const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${dest.lat},${dest.lng}&destination=${mosLat},${mosLng}&mode=walking&alternatives=false&key=${GOOGLE_PLACES_API_KEY}`;
        const res = await fetch(url);
        const data = await res.json();
        const points = data.routes?.[0]?.overview_polyline?.points;
        if (points) {
          const decoded = decodePolyline(points);
          if (decoded.length > 0) {
            setWalkRouteGeoJSON({
              type: 'Feature',
              geometry: {
                type: 'LineString',
                coordinates: decoded.map(c => [c.longitude, c.latitude]),
              },
            });
          }
        }
      } catch (err) {
        console.error('Walk route fetch error:', err);
      }
    } else {
      setActiveParkingLot(null);
      setWalkRouteGeoJSON(null);
    }
  }, [selectedTransportMode, selectedMosque, getOriginLoc, fetchRouteForMode]);

  const handleCancelNavigation = useCallback(() => {
    setIsNavigating(false);
    isNavigatingRef.current = false;
    setIsNavigationLoading(false);
    // If there's a pending walk leg (after parking drive), re-open directions in walk mode
    if (pendingWalkMosque) {
      const mosque = pendingWalkMosque;
      setPendingWalkMosque(null);
      setActiveParkingLot(null);
      setWalkRouteGeoJSON(null);
      setSelectedMosque(mosque);
      setTimeout(() => {
        setIsPreviewingRoute(true);
        setSelectedTransportMode('walking');
        fetchRouteForMode('walking', mosque, location);
      }, 400);
    }
  }, [pendingWalkMosque, location, fetchRouteForMode]);



  // ── Guards ─────────────────────────────────────────────────────────────────
  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary || '#059669'} />
        <Text style={[styles.loadingText, { color: theme.text }]}>Finding your location…</Text>
      </View>
    );
  }
  if (error) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Ionicons name='location-outline' size={48} color={theme.text} style={{marginBottom: 16}} />
        <Text style={styles.errorMessage}>{error}</Text>
      </View>
    );
  }
  if (isNavigating && navDestination && location) {
    const NavigationScreen = require('./NavigationScreen').default;
    return (
      <NavigationScreen userLocation={location} destination={navDestination} routeProfile={navRouteProfile} onCancel={handleCancelNavigation} />
    );
  }

  // Helper to render the Mosque FlatList cards
  const renderMosqueCard = ({ item }) => {
    const distMeters = item.distMeters;
    const distText = formatDistance(distMeters);
    const walkMins = (distMeters && !isNaN(distMeters)) ? Math.round(distMeters / 80) : null;
    let photoUrl = null;
    if (item.photos?.[0]?.name) {
      photoUrl = `https://places.googleapis.com/v1/${item.photos[0].name}/media?maxWidthPx=200&key=${process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY}`;
    } else if (item.photos?.[0]?.photo_reference) {
      photoUrl = `https://maps.googleapis.com/maps/api/place/photo?maxwidth=200&photo_reference=${item.photos[0].photo_reference}&key=${process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY}`;
    }

    return (
      <TouchableOpacity
        style={[styles.uberCard, { backgroundColor: theme.card, borderBottomColor: theme.border }]}
        onPress={() => openPlaceSheet(item)}
        activeOpacity={0.7}
      >
        {photoUrl ? (
          <Image source={{ uri: photoUrl }} style={styles.uberImage} />
        ) : (
          <View style={[styles.uberImagePlaceholder, { backgroundColor: theme.chipBg }]}>
            <MaterialCommunityIcons name={activeCategory === 'food' ? 'silverware-fork-knife' : 'mosque'} size={24} color={theme.text} />
          </View>
        )}

        <View style={styles.uberInfo}>
          <Text style={[styles.uberName, { color: theme.text }]} numberOfLines={1}>{item.displayName?.text || item.name}</Text>
          <Text style={{ fontSize: 13, color: theme.primary, marginTop: 2, fontFamily: 'Syne-Bold' }}>
            <Ionicons name='star' size={14} color='#fbc02d' /> {item.rating ? item.rating.toFixed(1) : 'New'}
          </Text>
          {item.formattedAddress && (
            <Text style={{ fontSize: 13, color: theme.subText, marginTop: 4, lineHeight: 18 }} numberOfLines={1}>{item.formattedAddress}</Text>
          )}
          {item.regularOpeningHours?.openNow === false && (
            <Text style={styles.uberClosedText}>Closed</Text>
          )}
        </View>

        <View style={styles.uberMetrics}>
          <Text style={[styles.uberWalk, { color: theme.text }]}>{walkMins != null ? formatDuration(walkMins, { compact: true, maxUnits: 2 }) : '—'}</Text>
          <Text style={[styles.uberDist, { color: theme.subText }]}>{distText}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <LocationSearchModal 
        visible={searchModalVisible} 
        onClose={() => setSearchModalVisible(false)} 
        onSelect={handleSelectLocation} 
      />

      {/* ── Top Controls: Location Search Pill & Category Toggle ── */}
      {!isNavigating && !isPreviewingRoute && (
        <View style={[styles.topControlsContainer, { top: insets.top + (viewMode === 'list' ? 10 : 16) }]} pointerEvents="box-none">
          {/* Location Search Pill with Liquid Glass styling */}
          <TouchableOpacity 
            style={[
              styles.searchPill, 
              { 
                backgroundColor: theme.mode === 'dark' ? 'rgba(30, 41, 59, 0.85)' : 'rgba(255, 255, 255, 0.88)',
                borderColor: theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.65)',
                borderWidth: 1,
              }
            ]} 
            onPress={() => setSearchModalVisible(true)}
            activeOpacity={0.8}
          >
            <Ionicons name='location-sharp' size={16} color={theme.primary} style={styles.searchPillIcon} />
            <Text style={[styles.searchPillText, { color: theme.text }]} numberOfLines={1}>
               {searchLocationName}
            </Text>
            <Text style={[styles.searchPillChevron, { color: theme.subText }]}>⌄</Text>
          </TouchableOpacity>

          {/* Category Toggle with Liquid Glass styling */}
          <View style={[
            styles.categoryTogglePill, 
            { 
              backgroundColor: theme.mode === 'dark' ? 'rgba(30, 41, 59, 0.85)' : 'rgba(255, 255, 255, 0.88)',
              borderColor: theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.65)',
              borderWidth: 1,
            }
          ]}>
            <TouchableOpacity
              style={[styles.categoryToggleSegment, activeCategory === 'mosque' && [styles.toggleSegmentActive, { backgroundColor: theme.tint }]]}
              onPress={() => {
                pendingSheetOpenRef.current = false;
                setActiveCategory('mosque');
                setSelectedMosque(null);
                bottomSheetRef.current?.close();
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name='mosque' size={20} color={activeCategory === 'mosque' ? '#fff' : theme.text} style={[styles.toggleSegmentIcon, activeCategory === 'mosque' && styles.toggleSegmentIconActive]} />
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[styles.categoryToggleSegment, activeCategory === 'food' && [styles.toggleSegmentActive, { backgroundColor: '#EA580C' }]]}
              onPress={() => {
                pendingSheetOpenRef.current = false;
                setActiveCategory('food');
                setSelectedMosque(null);
                bottomSheetRef.current?.close();
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name='silverware-fork-knife' size={20} color={activeCategory === 'food' ? '#fff' : theme.text} style={[styles.toggleSegmentIcon, activeCategory === 'food' && styles.toggleSegmentIconActive]} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ── MAIN VIEW: MAP ── */}
      {!isNavigating && (
        <View style={viewMode === 'map' ? { flex: 1 } : { display: 'none' }}>
          <Mapbox.MapView
            ref={mapRef}
            style={styles.map}
            styleURL={mapStyleUrl}
            logoEnabled={false}
            compassEnabled={false}
            scaleBarEnabled={false}
            onMapIdle={handleMapIdle}
            onCameraChanged={handleCameraChanged}
            onPress={(feature) => console.log('[MapScreen] Global MapView tapped! Coordinates:', feature?.geometry?.coordinates)}
          >
            <Mapbox.Camera
              ref={cameraRef}
              defaultSettings={{
                centerCoordinate: searchOrigin
                  ? [searchOrigin.coords.longitude, searchOrigin.coords.latitude]
                  : [location.coords.longitude, location.coords.latitude],
                zoomLevel: 13,
              }}
            />

            <Mapbox.UserLocation visible={true} />

            <Mapbox.Images>
              <Mapbox.Image name="mosque-pin">
                <View style={styles.nativePinSprite} collapsable={false}>
                  <View style={[styles.nativePinCircle, styles.nativePinCircleMosque]}>
                    <MaterialCommunityIcons name="mosque" size={19} color="#fff" />
                  </View>
                </View>
              </Mapbox.Image>
              <Mapbox.Image name="mosque-pin-selected">
                <View style={styles.nativePinSpriteSelected} collapsable={false}>
                  <View style={[styles.nativePinHalo, styles.nativePinHaloMosque]} />
                  <View style={[styles.nativePinCircleSelected, styles.nativePinCircleMosque]}>
                    <MaterialCommunityIcons name="mosque" size={23} color="#fff" />
                  </View>
                </View>
              </Mapbox.Image>
              <Mapbox.Image name="food-pin">
                <View style={styles.nativePinSprite} collapsable={false}>
                  <View style={[styles.nativePinCircle, styles.nativePinCircleFood]}>
                    <MaterialCommunityIcons name="silverware-fork-knife" size={19} color="#fff" />
                  </View>
                </View>
              </Mapbox.Image>
              <Mapbox.Image name="food-pin-selected">
                <View style={styles.nativePinSpriteSelected} collapsable={false}>
                  <View style={[styles.nativePinHalo, styles.nativePinHaloFood]} />
                  <View style={[styles.nativePinCircleSelected, styles.nativePinCircleFood]}>
                    <MaterialCommunityIcons name="silverware-fork-knife" size={23} color="#fff" />
                  </View>
                </View>
              </Mapbox.Image>
            </Mapbox.Images>

            <Mapbox.ShapeSource
              key={`places-source-${activeCategory}`}
              id={`places-source-${activeCategory}`}
              shape={displayFeatureCollection}
              onPress={handleShapePress}
              hitbox={{ width: 44, height: 44 }}
            >
              <Mapbox.SymbolLayer
                id={`places-symbols-${activeCategory}`}
                style={{
                  iconImage: ['get', 'iconName'],
                  iconSize: 1,
                  iconAnchor: 'center',
                  iconAllowOverlap: true,
                  iconIgnorePlacement: true,
                  symbolSortKey: ['case', ['boolean', ['get', 'isSelected'], false], 1, 0],
                }}
              />
            </Mapbox.ShapeSource>

            {/* Drive/transit route line */}
            {routeGeoJSON && (
              <Mapbox.ShapeSource id="routeSource" shape={routeGeoJSON}>
                <Mapbox.LineLayer id="routeCasing" style={{ lineColor: '#fff', lineWidth: 9, lineCap: 'round', lineJoin: 'round' }} />
                <Mapbox.LineLayer
                  id="routeLine"
                  style={{
                    // Blue when driving to a car park or transit; green for direct walk/drive to mosque
                    lineColor: activeParkingLot ? '#1565C0' : (selectedTransportMode === 'transit' ? '#1565C0' : '#2e7d32'),
                    lineWidth: 5, lineCap: 'round', lineJoin: 'round',
                    lineDasharray: selectedTransportMode === 'transit' ? [2, 1.5] : [],
                  }}
                />
              </Mapbox.ShapeSource>
            )}

            {/* Walk route: car park → mosque (dashed green) */}
            {walkRouteGeoJSON && (
              <Mapbox.ShapeSource id="walkRouteSource" shape={walkRouteGeoJSON}>
                <Mapbox.LineLayer id="walkRouteCasing" style={{ lineColor: '#fff', lineWidth: 7, lineCap: 'round', lineJoin: 'round' }} />
                <Mapbox.LineLayer
                  id="walkRouteLine"
                  style={{ lineColor: '#2e7d32', lineWidth: 4, lineCap: 'round', lineJoin: 'round', lineDasharray: [0, 2] }}
                />
              </Mapbox.ShapeSource>
            )}

            {/* Car park marker */}
            {activeParkingLot && (
              <Mapbox.MarkerView
                id="parking-marker"
                coordinate={[activeParkingLot.lng, activeParkingLot.lat]}
                allowOverlap
              >
                <View style={styles.markerWrapper}>
                  <View style={[styles.marker, { backgroundColor: '#1565C0' }]}>
                    <MaterialCommunityIcons name='parking' size={18} color='#fff' />
                  </View>
                  <View style={[styles.markerStem, { backgroundColor: '#1565C0' }]} />
                </View>
              </Mapbox.MarkerView>
            )}
          </Mapbox.MapView>
        </View>
      )}

      {/* ── DIRECTIONS MODE: transparent overlay over the existing map ── */}
      {isPreviewingRoute && selectedMosque && (
        <RoutePreviewOverlay
          mosque={selectedMosque}
          activeCategory={activeCategory}
          selectedMode={selectedTransportMode}
          onModeChange={handleModeChange}
          transitChain={previewTransitChain}
          durationText={previewDurationText}
          loading={previewLoading}
          onBack={handlePreviewBack}
          onStart={handleStart}
          onDestinationChange={handleDestinationChange}
          distance={distance}
          estimatedTimes={estimatedTimes}
          startLabel={startLabel}
          onStartLocationChange={handleStartLocationChange}
          nextPrayer={mosqueNextPrayer}
        />
      )}

      {/* ── CONDITIONAL MAIN VIEW: LIST ── */}
      {!isNavigating && viewMode === 'list' && (
        <View style={[styles.listContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.listHeader, { paddingTop: insets.top + (showSearchButton ? 55 : 45), backgroundColor: theme.background, borderBottomColor: theme.border }]}>
            <View>
              <Text style={[styles.listHeaderTitle, { color: theme.text }]}>
                {activeCategory === 'food' ? 'Nearby Halal Food' : 'Nearby Mosques'}
              </Text>
              <TouchableOpacity 
                style={[styles.listHeaderLocationPill, { backgroundColor: theme.chipBg, borderColor: theme.border }]}
                onPress={() => { setIsStartLocationSearch(true); setSearchModalVisible(true); }}
                activeOpacity={0.7}
              >
                <Ionicons name='location-sharp' size={18} color={theme.primary} />
                <Text style={[styles.listHeaderLocationText, { color: theme.text }]} numberOfLines={1}>
                  <Text style={{color: theme.subText, fontFamily: 'Syne-Bold'}}>Start: </Text>
                  {listStartLocation?.name || 'Your Location'}
                </Text>
                <Text style={[styles.listHeaderLocationChevron, { color: theme.subText }]}>⌄</Text>
              </TouchableOpacity>
            </View>
            {showSearchButton && (
              <TouchableOpacity
                style={styles.listHeaderSearchButton}
                onPress={handleSearchThisArea}
                activeOpacity={0.85}
              >
                {searching
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Text style={styles.listHeaderSearchButtonText}>Search Area</Text>}
              </TouchableOpacity>
            )}
          </View>
          <FlatList
            data={displayData}
            keyExtractor={(item) => item.id}
            renderItem={renderMosqueCard}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={forceRefreshData}
                tintColor="#059669"
                colors={['#059669']}
              />
            }
            ListEmptyComponent={() => (
              <View style={styles.listEmptyContainer}>
                {isPlacesLoading ? (
                  <>
                    <ActivityIndicator size="large" color={theme.primary || '#059669'} />
                    <Text style={[styles.listEmptyTitle, { color: theme.text, marginTop: 14 }]}>
                      Searching for nearby {activeCategory === 'food' ? 'halal eateries' : 'mosques'}…
                    </Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="location-outline" size={48} color={theme.subText} style={{ marginBottom: 12 }} />
                    <Text style={[styles.listEmptyTitle, { color: theme.text }]}>
                      No {activeCategory === 'food' ? 'halal food' : 'mosques'} found nearby
                    </Text>
                    <Text style={[styles.listEmptySubtitle, { color: theme.subText }]}>
                      Try searching with a wider radius or exploring another location.
                    </Text>
                    <TouchableOpacity
                      style={[styles.widerSearchBtn, { backgroundColor: theme.primary || '#059669' }]}
                      onPress={handleSearchWiderArea}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="scan-outline" size={16} color="#fff" style={{ marginRight: 6 }} />
                      <Text style={styles.widerSearchBtnText}>Search Wider Area (30 km)</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}
            ListFooterComponent={() => {
              if (activeCategory === 'food') return null;
              if (fetchCount >= 20) return null;
              if (displayData.length === 0) return null;
              return (
                <View style={styles.loadMoreContainer}>
                  <TouchableOpacity
                    style={styles.loadMoreButton}
                    onPress={loadMoreMosques}
                    disabled={isPlacesLoading}
                    activeOpacity={0.7}
                  >
                    {isPlacesLoading ? (
                      <ActivityIndicator size="small" color="#059669" />
                    ) : (
                      <Text style={styles.loadMoreButtonText}>Load More Mosques</Text>
                    )}
                  </TouchableOpacity>
                </View>
              );
            }}
          />
        </View>
      )}

      {/* ── Places Loading indicator for Map View ──── */}
      {isPlacesLoading && !isPreviewingRoute && viewMode === 'map' && !searching && (
        <View style={[
          styles.mapFloatingStatusPill, 
          { 
            top: insets.top + (showSearchButton ? 120 : 76), 
            backgroundColor: theme.mode === 'dark' ? 'rgba(30, 41, 59, 0.90)' : 'rgba(255, 255, 255, 0.92)',
            borderColor: theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.65)',
            borderWidth: 1,
          }
        ]}>
          <ActivityIndicator size="small" color={theme.primary || '#059669'} style={{ marginRight: 8 }} />
          <Text style={[styles.mapFloatingStatusText, { color: theme.text }]}>
            Searching nearby {activeCategory === 'food' ? 'halal food' : 'mosques'}…
          </Text>
        </View>
      )}

      {/* ── No Results banner on Map ──── */}
      {!isPlacesLoading && displayData.length === 0 && !isPreviewingRoute && viewMode === 'map' && !showSearchButton && (
        <View style={[
          styles.mapFloatingStatusPill, 
          { 
            top: insets.top + 76, 
            backgroundColor: theme.mode === 'dark' ? 'rgba(30, 41, 59, 0.90)' : 'rgba(255, 255, 255, 0.92)',
            borderColor: theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.65)',
            borderWidth: 1,
          }
        ]}>
          <Text style={[styles.mapFloatingStatusText, { color: theme.text, marginRight: 8 }]}>
            No {activeCategory === 'food' ? 'halal food' : 'mosques'} found nearby
          </Text>
          <TouchableOpacity
            style={[styles.mapSearchWiderBtn, { backgroundColor: theme.primary || '#059669' }]}
            onPress={handleSearchWiderArea}
            activeOpacity={0.8}
          >
            <Text style={styles.mapSearchWiderBtnText}>Search 30km</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ── "Search this area" floating button for Map View ──── */}
      {showSearchButton && !isPreviewingRoute && viewMode === 'map' && (
        <TouchableOpacity
          style={[styles.searchButton, { top: insets.top + 76 }]}
          onPress={handleSearchThisArea}
          activeOpacity={0.85}
        >
          {searching
            ? <ActivityIndicator size="small" color="#fff" />
            : <Text style={styles.searchButtonText}><Ionicons name='search' size={14} color='#fff'/> Search this area</Text>}
        </TouchableOpacity>
      )}

      {/* ── View Mode Toggle with Liquid Glass styling ── */}
      {!isNavigating && !isPreviewingRoute && (
        <View style={[styles.togglePillContainer, { bottom: insets.bottom + 30 }]} pointerEvents="box-none">
          <View style={[
            styles.togglePill, 
            { 
              backgroundColor: theme.mode === 'dark' ? 'rgba(30, 41, 59, 0.85)' : 'rgba(255, 255, 255, 0.88)',
              borderColor: theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.65)',
              borderWidth: 1,
              shadowColor: theme.mode === 'dark' ? '#000' : '#475569',
            }
          ]}>
            <TouchableOpacity
              style={[styles.toggleSegment, viewMode === 'map' && [styles.toggleSegmentActive, { backgroundColor: theme.tint }]]}
              onPress={() => setViewMode('map')}
              activeOpacity={0.8}
            >
              <Ionicons name='map-outline' size={20} color={viewMode === 'map' ? '#fff' : theme.text} style={[styles.toggleSegmentIcon, viewMode === 'map' && styles.toggleSegmentIconActive]} />
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[styles.toggleSegment, viewMode === 'list' && [styles.toggleSegmentActive, { backgroundColor: theme.tint }]]}
              onPress={() => setViewMode('list')}
              activeOpacity={0.8}
            >
              <Ionicons name="list-outline" size={20} color={viewMode === 'list' ? '#fff' : theme.text} style={[styles.toggleSegmentIcon, viewMode === 'list' && styles.toggleSegmentIconActive]} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ── Bottom Sheet — sibling to map, elevated above Android Mapbox layer ─
          elevation + zIndex force Android to draw this above the native map.   */}
      {!isPreviewingRoute && (
        <View style={styles.sheetContainer} pointerEvents="box-none">
          <MosqueDetailSheet
            ref={bottomSheetRef}
            mosque={selectedMosque}
            mosques={displayData}
            setSelectedMosque={setSelectedMosque}
            activeCategory={activeCategory}
            setActiveCategory={setActiveCategory}
            userLocation={location}
            estimatedTimes={estimatedTimes}
            nextPrayer={mosqueNextPrayer}
            mosquePrayerTimes={mosquePrayerTimes}
            mosquePrayerLoading={mosquePrayerLoading}
            onClose={handleCloseSheet}
            onStartNavigating={handleOpenPreview}
            onChange={handleSheetChange}
            setViewMode={setViewMode}
          />
        </View>
      )}



      {/* ── Navigation Loading Overlay ── */}
      {isNavigationLoading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#ffffff" />
          <Text style={styles.loadingOverlayText}>Starting Navigation...</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  map: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff' },
  loadingText: { marginTop: 16, fontSize: 16, color: '#666' },
  errorIcon: { fontSize: 48, marginBottom: 12 },
  errorMessage: { fontSize: 16, color: '#d32f2f', textAlign: 'center', paddingHorizontal: 20, lineHeight: 22 },
  suspenseTitle: { marginTop: 20, fontSize: 20, fontFamily: 'Unbounded-Bold', color: '#111' },

  // Top Controls Container
  topControlsContainer: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    zIndex: 100,
  },
  
  // Location Search Pill
  searchPill: {
    flex: 1, // take remaining space
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    height: 48,
    borderRadius: 24,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
  },
  searchPillIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  searchPillText: {
    fontSize: 15,
    fontFamily: 'Syne-Bold',
    color: '#0F172A',
    flexShrink: 1,
  },
  searchPillChevron: {
    fontSize: 16,
    color: '#64748B',
    marginLeft: 6,
    marginTop: -4,
  },

  // "Search this area" floating button — top uses insets so it clears the notch
  searchButton: {
    position: 'absolute',
    // top is set inline via style prop so it can use the insets hook value
    alignSelf: 'center',
    backgroundColor: '#2e7d32',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 24,
    elevation: 8,
    zIndex: 99,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  searchButtonText: {
    color: '#fff',
    fontSize: 14,
    fontFamily: 'Unbounded-Bold',
    letterSpacing: 0.2,
  },

  // Category Toggle Pill (Top right)
  categoryTogglePill: {
    flexDirection: 'row',
    borderRadius: 24,
    height: 48,
    padding: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 6,
  },
  categoryToggleSegment: {
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 20,
    backgroundColor: 'transparent',
    height: '100%',
  },

  // View Toggle Segmented Pill
  togglePillContainer: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 99,
  },
  togglePill: {
    flexDirection: 'row',
    borderRadius: 30,
    padding: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
  },
  toggleSegment: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 24,
    backgroundColor: 'transparent',
  },
  toggleSegmentActive: {
    backgroundColor: '#0F172A', // Slate 900 for dark mode premium feel
  },
  toggleSegmentIcon: {
    fontSize: 18,
    opacity: 0.55,
  },
  toggleSegmentIconActive: {
    opacity: 1.0,
  },

  // List View Styles
  listContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC', // Very light grey/blue
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#fff',
  },
  listHeaderTitle: {
    fontSize: 22,
    fontFamily: 'Unbounded-Bold',
    color: '#0F172A',
  },
  listHeaderLocationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9', // Slate 100
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginTop: 8,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  listHeaderLocationIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  listHeaderLocationText: {
    fontSize: 13,
    color: '#0F172A',
    fontFamily: 'Syne-Bold',
    maxWidth: 200,
  },
  listHeaderLocationChevron: {
    fontSize: 14,
    color: '#64748B',
    marginLeft: 6,
    fontWeight: '700',
    marginTop: -2,
  },
  listHeaderSearchButton: {
    backgroundColor: '#059669',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  listHeaderSearchButtonText: {
    color: '#fff',
    fontSize: 13,
    fontFamily: 'Unbounded-Bold',
  },
  listContent: {
    paddingBottom: 120, // space for toggle button
  },

  loadMoreContainer: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 40,
  },
  loadMoreButton: {
    backgroundColor: '#D1FAE5', // Emerald Light
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  loadMoreButtonText: {
    color: '#059669', // Emerald Dark
    fontFamily: 'Unbounded-Bold',
    fontSize: 14,
  },
  uberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  uberImage: {
    width: 60,
    height: 60,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  uberImagePlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uberInfo: {
    flex: 1,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  uberName: {
    fontSize: 17,
    fontFamily: 'Unbounded-Bold',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  uberClosedText: {
    fontSize: 12,
    fontFamily: 'Syne-Bold',
    color: '#E11D48', // rose-600
    marginTop: 2,
    textTransform: 'uppercase',
  },
  uberMetrics: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  uberWalk: {
    fontSize: 16,
    fontFamily: 'Unbounded-Bold',
    color: '#059669', // emerald
    fontVariant: ['tabular-nums'],
  },
  uberDist: {
    fontSize: 13,
    fontFamily: 'Syne-Bold',
    color: '#64748B', // slate grey
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  // Bottom Sheet wrapper — elevated above Android map layer
  sheetContainer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    elevation: 10,
  },

  // Mosque/Food native symbol icon snapshot container
  nativePinSprite: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativePinSpriteSelected: {
    width: 68,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativePinHalo: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
  },
  nativePinHaloMosque: {
    backgroundColor: 'rgba(5, 150, 105, 0.25)',
    borderColor: '#34D399',
  },
  nativePinHaloFood: {
    backgroundColor: 'rgba(234, 88, 12, 0.25)',
    borderColor: '#FB923C',
  },
  nativePinCircle: {
    width: 41,
    height: 41,
    borderRadius: 20.5,
    borderWidth: 2.5,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativePinCircleSelected: {
    width: 51,
    height: 51,
    borderRadius: 25.5,
    borderWidth: 3.5,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativePinCircleMosque: {
    backgroundColor: '#1b5e20',
  },
  nativePinCircleFood: {
    backgroundColor: '#EA580C',
  },

  // Car park marker
  markerWrapper: {
    width: 48,
    height: 60,
    alignItems: 'center',
    justifyContent: 'flex-start',
    backgroundColor: 'transparent',
  },
  marker: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: '#1b5e20',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: '#fff',
    elevation: 6,
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4, shadowRadius: 4,
  },
  markerEmoji: { fontSize: 24 },
  markerStem: {
    width: 4, height: 12, backgroundColor: '#1b5e20',
    borderBottomLeftRadius: 2, borderBottomRightRadius: 2, elevation: 2,
  },

  listEmptyContainer: {
    paddingVertical: 60,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listEmptyTitle: {
    fontSize: 18,
    fontFamily: 'Unbounded-Bold',
    textAlign: 'center',
    marginBottom: 8,
  },
  listEmptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  widerSearchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  widerSearchBtnText: {
    color: '#ffffff',
    fontFamily: 'Unbounded-Bold',
    fontSize: 13,
  },
  mapFloatingStatusPill: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    elevation: 6,
    zIndex: 98,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  mapFloatingStatusText: {
    fontSize: 13,
    fontFamily: 'Syne-Bold',
  },
  mapSearchWiderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  mapSearchWiderBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontFamily: 'Unbounded-Bold',
  },

  // Loading Overlay
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)',
    zIndex: 9999,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 20,
  },
  loadingOverlayText: {
    color: '#fff',
    fontSize: 18,
    fontFamily: 'Unbounded-Bold',
    marginTop: 16,
    letterSpacing: 0.5,
  },
});
