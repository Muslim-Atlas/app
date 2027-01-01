import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { MosqueContext } from '../context/MosqueContext';
import { useTheme } from '../context/ThemeContext';
import {
  KAABA_LATITUDE,
  KAABA_LONGITUDE,
  calculateDistanceToKaabaKm,
  calculateQiblaBearing,
  computeFacingBeamPolygon,
  computeFacingLinePath,
  computeGeodesicPath,
  getAlignmentStatus,
  getShortestAngleDelta,
} from '../utils/qiblaCalculator';

let Mapbox = null;
try {
  // Guard native Mapbox module so Jest and non-native environments never crash.
  const mapboxModule = require('@rnmapbox/maps');
  Mapbox = mapboxModule?.default || mapboxModule || null;
} catch {
  Mapbox = null;
}

const CARDINAL_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const DIAL_SIZE = 248;
const DIAL_CENTER = DIAL_SIZE / 2;
const TICK_ANGLES = Array.from({ length: 24 }, (_, index) => index * 15);
const HEADING_EMA_ALPHA = 0.22;
const HEADING_NOISE_THRESHOLD_DEG = 0.7;

function getCardinalDirection(degrees) {
  const normalized = ((degrees % 360) + 360) % 360;
  const index = Math.round(normalized / 45) % 8;
  return CARDINAL_LABELS[index];
}

function getHeadingDegrees(headingData) {
  if (!headingData) return null;
  if (typeof headingData.trueHeading === 'number' && headingData.trueHeading >= 0) {
    return headingData.trueHeading;
  }
  if (typeof headingData.magHeading === 'number' && headingData.magHeading >= 0) {
    return headingData.magHeading;
  }
  return null;
}

function formatDistanceKm(distanceKm) {
  if (!Number.isFinite(distanceKm)) return '--';
  return Math.round(distanceKm).toLocaleString('en-US');
}

function triggerAlignmentHaptic() {
  try {
    if (Platform.OS !== 'web' && typeof Vibration?.vibrate === 'function') {
      Vibration.vibrate(15);
    }
  } catch {
    // Ignore haptic failures on unsupported devices/emulators.
  }
}

/**
 * Animated silhouette of a person holding a phone flat in front of them
 * over subtle emerald level dashes.
 */
function HoldPhoneFlatIllustration({ isDark, compact = false }) {
  const tiltAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(tiltAnim, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(500),
        Animated.timing(tiltAnim, {
          toValue: 0,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(400),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [tiltAnim]);

  const phoneTransform = {
    transform: [
      {
        translateY: tiltAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [-2.5, 0.5],
        }),
      },
      {
        rotate: tiltAnim.interpolate({
          inputRange: [0, 1],
          outputRange: ['-16deg', '0deg'],
        }),
      },
    ],
  };

  const headColor = isDark ? '#FAF9F6' : '#0B2E20';
  const bodyColor = isDark ? '#A4ABA5' : '#3E4A41';
  const phoneFill = isDark ? '#191C1F' : '#FFFFFF';
  const phoneStroke = isDark ? '#FAF9F6' : '#0B2E20';
  const dashColor = isDark ? '#55BF83' : '#0E6B4E';

  return (
    <View
      testID={compact ? 'hold-flat-illustration-modal' : 'hold-flat-illustration'}
      style={[styles.postureGraphic, compact && styles.postureGraphicCompact]}
    >
      {/* Person Head */}
      <View style={[styles.personHead, { backgroundColor: headColor }]} />
      {/* Person Torso */}
      <View style={[styles.personTorso, { backgroundColor: bodyColor }]} />
      {/* Extended Arm */}
      <View style={[styles.personArm, { backgroundColor: headColor }]} />
      {/* Animated Phone Tilting Flat */}
      <Animated.View
        style={[
          styles.flatPhoneBody,
          {
            backgroundColor: phoneFill,
            borderColor: phoneStroke,
          },
          phoneTransform,
        ]}
      />
      {/* Subtle Emerald Level Dashes */}
      <View style={styles.levelDashRow}>
        <View style={[styles.levelDash, { backgroundColor: dashColor }]} />
        <View style={[styles.levelDash, { backgroundColor: dashColor }]} />
        <View style={[styles.levelDash, { backgroundColor: dashColor }]} />
      </View>
    </View>
  );
}

/**
 * Animated Figure-8 calibration diagram: an infinity track with a miniature phone
 * smoothly gliding along the figure-8 loop.
 */
function FigureEightIllustration({ isDark }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 2600,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [progress]);

  const phoneGlideStyle = {
    transform: [
      {
        translateX: progress.interpolate({
          inputRange: [0, 0.25, 0.5, 0.75, 1],
          outputRange: [-11, 0, 11, 0, -11],
        }),
      },
      {
        translateY: progress.interpolate({
          inputRange: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1],
          outputRange: [0, -6, 0, 6, 0, -6, 0, 6, 0],
        }),
      },
      {
        rotate: progress.interpolate({
          inputRange: [0, 0.25, 0.5, 0.75, 1],
          outputRange: ['-14deg', '14deg', '-14deg', '14deg', '-14deg'],
        }),
      },
    ],
  };

  const accentColor = isDark ? '#55BF83' : '#0E6B4E';
  const phoneFill = isDark ? '#FAF9F6' : '#111315';
  const phoneBorder = isDark ? '#111315' : '#FFFFFF';

  return (
    <View testID="figure-eight-illustration" style={styles.fig8Graphic}>
      <MaterialCommunityIcons name="infinity" size={34} color={accentColor} />
      <Animated.View
        style={[
          styles.fig8Phone,
          {
            backgroundColor: phoneFill,
            borderColor: phoneBorder,
          },
          phoneGlideStyle,
        ]}
      />
    </View>
  );
}

export default function QiblaScreen({ navigation }) {
  const { userLocation, userLocationName } = useContext(MosqueContext);
  const { theme } = useTheme();
  const isDark = theme.mode === 'dark';

  const [mode, setMode] = useState('compass');
  const [heading, setHeading] = useState(null);
  const [accuracy, setAccuracy] = useState(null);
  const [sensorUnavailable, setSensorUnavailable] = useState(false);
  const [calibrationVisible, setCalibrationVisible] = useState(false);
  const [isScreenFocused, setIsScreenFocused] = useState(() => (
    typeof navigation?.isFocused === 'function' ? navigation.isFocused() : true
  ));

  const smoothedHeadingRef = useRef(null);
  const dialRotation = useRef(new Animated.Value(0)).current;
  const lastDialRotationRef = useRef(0);
  const needleRotation = useRef(new Animated.Value(0)).current;
  const lastNeedleRotationRef = useRef(0);
  const wasAlignedRef = useRef(false);

  const latitude = userLocation?.coords?.latitude;
  const longitude = userLocation?.coords?.longitude;
  const hasLocation = Number.isFinite(latitude) && Number.isFinite(longitude);

  const qiblaBearing = useMemo(() => {
    if (!hasLocation) return null;
    try {
      return calculateQiblaBearing(latitude, longitude);
    } catch {
      return null;
    }
  }, [hasLocation, latitude, longitude]);

  const distanceToKaabaKm = useMemo(() => {
    if (!hasLocation) return null;
    try {
      return calculateDistanceToKaabaKm(latitude, longitude);
    } catch {
      return null;
    }
  }, [hasLocation, latitude, longitude]);

  const roundedBearing = qiblaBearing != null ? Math.round(qiblaBearing) : null;
  const bearingCardinal = qiblaBearing != null ? getCardinalDirection(qiblaBearing) : '';
  const formattedDistance = formatDistanceKm(distanceToKaabaKm);

  const delta = useMemo(() => {
    if (qiblaBearing == null || heading == null) return null;
    return getShortestAngleDelta(heading, qiblaBearing);
  }, [heading, qiblaBearing]);

  const alignmentStatus = useMemo(() => {
    if (qiblaBearing == null || heading == null) return null;
    return getAlignmentStatus(heading, qiblaBearing);
  }, [heading, qiblaBearing]);

  const isAligned = alignmentStatus === 'aligned';
  const isHighAccuracy = !sensorUnavailable && accuracy !== null && accuracy > 1;
  const needsCalibration = !sensorUnavailable && accuracy !== null && accuracy <= 1;
  const isWaitingAccuracy = !sensorUnavailable && accuracy === null;
  const displayLocationName = userLocationName || 'Your Location';

  useEffect(() => {
    let isMounted = true;
    let subscription = null;

    const startCompass = async () => {
      try {
        if (typeof Location.watchHeadingAsync !== 'function') {
          if (isMounted) setSensorUnavailable(true);
          return;
        }

        const sub = await Location.watchHeadingAsync((headingData) => {
          if (!isMounted) return;
          const rawHeading = getHeadingDegrees(headingData);
          if (rawHeading == null) {
            setSensorUnavailable(true);
            return;
          }
          setSensorUnavailable(false);

          // Circular EMA smoother to eliminate hand-held magnetometer jitter.
          let nextSmoothed = rawHeading;
          if (smoothedHeadingRef.current != null) {
            const diff = getShortestAngleDelta(smoothedHeadingRef.current, rawHeading);
            if (Math.abs(diff) < HEADING_NOISE_THRESHOLD_DEG) {
              nextSmoothed = smoothedHeadingRef.current;
            } else if (Math.abs(diff) >= 25) {
              // Fast catch-up on large deliberate turns.
              nextSmoothed = rawHeading;
            } else {
              nextSmoothed = ((smoothedHeadingRef.current + diff * HEADING_EMA_ALPHA) % 360 + 360) % 360;
            }
          }
          smoothedHeadingRef.current = nextSmoothed;
          setHeading(nextSmoothed);

          if (typeof headingData?.accuracy === 'number') {
            setAccuracy(headingData.accuracy);
          }
        });

        if (!isMounted) {
          sub?.remove?.();
          return;
        }

        if (!sub || typeof sub.remove !== 'function') {
          setSensorUnavailable(true);
          return;
        }

        subscription = sub;
      } catch {
        if (isMounted) {
          setSensorUnavailable(true);
        }
      }
    };

    startCompass();

    return () => {
      isMounted = false;
      subscription?.remove?.();
    };
  }, []);

  // Track navigation focus so haptics never fire while another tab/screen is active.
  useEffect(() => {
    if (typeof navigation?.addListener !== 'function') {
      setIsScreenFocused(true);
      return undefined;
    }

    const unsubFocus = navigation.addListener('focus', () => {
      setIsScreenFocused(true);
    });
    const unsubBlur = navigation.addListener('blur', () => {
      setIsScreenFocused(false);
      wasAlignedRef.current = false;
    });

    return () => {
      unsubFocus?.();
      unsubBlur?.();
    };
  }, [navigation]);

  // Trigger a single crisp haptic pulse on unaligned -> aligned transition while focused.
  useEffect(() => {
    if (!isScreenFocused) {
      wasAlignedRef.current = false;
      return;
    }
    if (isAligned && !wasAlignedRef.current) {
      triggerAlignmentHaptic();
    }
    wasAlignedRef.current = isAligned;
  }, [isAligned, isScreenFocused]);

  // Smooth shortest-path rotation for the compass rose (-heading).
  useEffect(() => {
    if (heading == null) return;
    const target = -heading;
    const currentNorm = ((lastDialRotationRef.current % 360) + 360) % 360;
    const targetNorm = ((target % 360) + 360) % 360;
    const step = ((targetNorm - currentNorm + 540) % 360) - 180;
    const nextValue = lastDialRotationRef.current + step;
    lastDialRotationRef.current = nextValue;

    Animated.timing(dialRotation, {
      toValue: nextValue,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [heading, dialRotation]);

  // Smooth shortest-path rotation for the Qibla needle (delta = qiblaBearing - heading).
  useEffect(() => {
    if (delta == null) return;
    const currentNorm = ((lastNeedleRotationRef.current % 360) + 360) % 360;
    const targetNorm = ((delta % 360) + 360) % 360;
    const step = ((targetNorm - currentNorm + 540) % 360) - 180;
    const nextValue = lastNeedleRotationRef.current + step;
    lastNeedleRotationRef.current = nextValue;

    Animated.timing(needleRotation, {
      toValue: nextValue,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [delta, needleRotation]);

  const animatedDialStyle = {
    transform: [
      {
        rotate: dialRotation.interpolate({
          inputRange: [-720, 720],
          outputRange: ['-720deg', '720deg'],
        }),
      },
    ],
  };

  const animatedNeedleStyle = {
    transform: [
      {
        rotate: needleRotation.interpolate({
          inputRange: [-720, 720],
          outputRange: ['-720deg', '720deg'],
        }),
      },
    ],
  };

  const geodesicGeoJson = useMemo(() => {
    if (!hasLocation) return null;
    try {
      const coords = computeGeodesicPath(
        latitude,
        longitude,
        KAABA_LATITUDE,
        KAABA_LONGITUDE,
        48,
      );
      return {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: coords,
        },
      };
    } catch {
      return null;
    }
  }, [hasLocation, latitude, longitude]);

  const facingLineGeoJson = useMemo(() => {
    if (!hasLocation || heading == null) return null;
    try {
      const lineDistance = distanceToKaabaKm
        ? Math.min(distanceToKaabaKm, 4800)
        : 1800;
      const coords = computeFacingLinePath(latitude, longitude, heading, lineDistance, 24);
      return {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: coords,
        },
      };
    } catch {
      return null;
    }
  }, [hasLocation, latitude, longitude, heading, distanceToKaabaKm]);

  const facingBeamGeoJson = useMemo(() => {
    if (!hasLocation || heading == null) return null;
    try {
      const beamDistance = distanceToKaabaKm
        ? Math.min(2400, Math.max(250, distanceToKaabaKm * 0.45))
        : 1800;
      return computeFacingBeamPolygon(latitude, longitude, heading, beamDistance, 12);
    } catch {
      return null;
    }
  }, [hasLocation, latitude, longitude, heading, distanceToKaabaKm]);

  const mapCameraBounds = useMemo(() => {
    const coords = geodesicGeoJson?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length === 0) return null;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (let i = 0; i < coords.length; i += 1) {
      const [ptLng, ptLat] = coords[i];
      if (ptLat < minLat) minLat = ptLat;
      if (ptLat > maxLat) maxLat = ptLat;
      if (ptLng < minLng) minLng = ptLng;
      if (ptLng > maxLng) maxLng = ptLng;
    }
    return {
      ne: [maxLng, maxLat],
      sw: [minLng, minLat],
      paddingTop: 190,
      paddingBottom: 260,
      paddingLeft: 44,
      paddingRight: 44,
    };
  }, [geodesicGeoJson]);

  // Unified calm directional cue text (no flickering degree numbers)
  let cueText = 'Hold phone flat in front of you';
  if (sensorUnavailable) {
    cueText = roundedBearing != null
      ? `Face ${roundedBearing}° ${bearingCardinal} manually`
      : 'Compass unavailable';
  } else if (!hasLocation) {
    cueText = 'Waiting for your location…';
  } else if (alignmentStatus === 'aligned') {
    cueText = 'Aligned with Qibla ✓';
  } else if (alignmentStatus === 'right') {
    cueText = 'Slowly turn right →';
  } else if (alignmentStatus === 'left') {
    cueText = 'Slowly turn left ←';
  }

  // Live Accuracy Card copy & indicator state
  let accuracyCardTitle = 'Compass Accuracy: Checking…';
  let accuracyCardSub = 'Hold phone flat to read sensor';
  let accuracyDotColor = isDark ? '#9CA3AF' : '#6B7280';
  if (sensorUnavailable) {
    accuracyCardTitle = 'Compass Unavailable';
    accuracyCardSub = 'Use the bearing above manually';
    accuracyDotColor = '#F59E0B';
  } else if (isHighAccuracy) {
    accuracyCardTitle = 'Compass Accuracy: High';
    accuracyCardSub = 'Steady & calibrated';
    accuracyDotColor = isDark ? '#55BF83' : '#0E8953';
  } else if (needsCalibration) {
    accuracyCardTitle = 'Compass Accuracy: Low';
    accuracyCardSub = 'Tap Calibrate to improve accuracy';
    accuracyDotColor = '#F59E0B';
  }

  const bgGradientColors = isDark
    ? ['#0C120E', '#0F1D14', '#0B140E']
    : ['#D9F1DF', '#CBEAD4', '#B9E1C4'];

  const headerTitleColor = isDark ? '#FAF9F6' : '#111315';
  const headerSubColor = isDark ? '#A4ABA5' : '#3E4A41';
  const accentEmerald = isDark ? '#55BF83' : '#0E6B4E';
  const brightEmerald = isDark ? '#55BF83' : '#0E8953';
  const facingLineColor = isAligned
    ? (isDark ? '#55BF83' : '#16A34A')
    : (isDark ? '#60A5FA' : '#2563EB');

  const renderDirectionalCuePill = () => (
    <View style={styles.cueSection}>
      <View
        testID="qibla-cue-pill"
        style={[
          styles.cuePill,
          isAligned
            ? {
              backgroundColor: isDark ? '#55BF83' : '#0E8953',
              borderColor: 'transparent',
            }
            : {
              backgroundColor: isDark ? '#1A221D' : '#0E1511',
              borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'transparent',
            },
        ]}
      >
        <Ionicons
          name={
            isAligned
              ? 'checkmark-circle'
              : alignmentStatus === 'left'
                ? 'return-up-back'
                : alignmentStatus === 'right'
                  ? 'return-up-forward'
                  : 'compass-outline'
          }
          size={18}
          color={
            isAligned
              ? (isDark ? '#002110' : '#FFFFFF')
              : '#F59E0B'
          }
        />
        <Text
          style={[
            styles.cuePillText,
            {
              color: isAligned
                ? (isDark ? '#002110' : '#FFFFFF')
                : '#FAF9F6',
            },
          ]}
        >
          {cueText}
        </Text>
      </View>
    </View>
  );

  const renderAccuracyCard = (compact = false) => (
    <View
      testID="qibla-accuracy-card"
      style={[
        styles.calibrationCard,
        compact && styles.calibrationCardCompact,
        {
          backgroundColor: isDark ? 'rgba(25,28,31,0.94)' : 'rgba(255,255,255,0.94)',
          borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(11,46,32,0.1)',
        },
      ]}
    >
      <View style={styles.calibrationLeft}>
        <View style={[styles.accuracyStatusDot, { backgroundColor: accuracyDotColor }]} />
        <View style={styles.calibrationTextWrap}>
          <Text
            testID="qibla-accuracy-card-title"
            style={[styles.calibrationTitle, { color: headerTitleColor }]}
          >
            {accuracyCardTitle}
          </Text>
          <Text style={[styles.calibrationSub, { color: headerSubColor }]}>
            {accuracyCardSub}
          </Text>
        </View>
      </View>

      <TouchableOpacity
        testID="qibla-calibrate-btn"
        accessibilityRole="button"
        accessibilityLabel="Calibrate compass"
        onPress={() => setCalibrationVisible(true)}
        style={[
          styles.calibrateBtn,
          {
            backgroundColor: isDark ? '#55BF83' : '#111315',
          },
        ]}
      >
        <Text
          style={[
            styles.calibrateBtnText,
            { color: isDark ? '#002110' : '#FAF9F6' },
          ]}
        >
          Calibrate
        </Text>
      </TouchableOpacity>
    </View>
  );

  const renderHeaderAndSwitcher = (floating = false) => (
    <View style={[styles.headerBlock, floating && styles.headerBlockFloating]}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          {navigation?.canGoBack?.() && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => navigation.goBack()}
              style={[
                styles.backButton,
                {
                  backgroundColor: isDark ? 'rgba(25,28,31,0.88)' : 'rgba(255,255,255,0.86)',
                  borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(11,46,32,0.12)',
                },
              ]}
            >
              <Ionicons name="chevron-back" size={18} color={headerTitleColor} />
            </TouchableOpacity>
          )}
          <View style={styles.headerTitles}>
            <Text style={[styles.headerTitle, { color: headerTitleColor }]}>
              {mode === 'map' ? 'Qibla Map' : 'Qibla'}
            </Text>
            <Text
              testID="qibla-location-name"
              style={[styles.headerSubtitle, { color: headerSubColor }]}
              numberOfLines={1}
            >
              {`${displayLocationName} · Your Location`}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.topStatusPill,
            isAligned
              ? {
                backgroundColor: isDark ? '#55BF83' : '#15803D',
                borderColor: 'transparent',
              }
              : {
                backgroundColor: isDark ? 'rgba(25,28,31,0.9)' : 'rgba(255,255,255,0.88)',
                borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(11,46,32,0.1)',
              },
          ]}
        >
          {!isAligned && (
            <View style={[styles.statusDot, { backgroundColor: brightEmerald }]} />
          )}
          <Text
            testID="qibla-bearing-pill"
            style={[
              styles.topStatusPillText,
              {
                color: isAligned
                  ? (isDark ? '#002110' : '#FFFFFF')
                  : headerTitleColor,
              },
            ]}
          >
            {isAligned
              ? 'You are facing Makkah! ✓'
              : (roundedBearing != null ? `${roundedBearing}° ${bearingCardinal}` : '--°')}
          </Text>
        </View>
      </View>

      {/* 2-Segment Mode Switcher: Compass | Map (AR intentionally omitted until MA-37) */}
      <View
        accessibilityRole="tablist"
        style={[
          styles.modeSwitcher,
          {
            backgroundColor: isDark ? 'rgba(25,28,31,0.9)' : 'rgba(255,255,255,0.88)',
            borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(11,46,32,0.1)',
          },
        ]}
      >
        <TouchableOpacity
          testID="qibla-mode-compass"
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'compass' }}
          onPress={() => setMode('compass')}
          style={[
            styles.modeTab,
            mode === 'compass' && {
              backgroundColor: isDark ? '#55BF83' : '#0E6B4E',
            },
          ]}
        >
          <Ionicons
            name="compass-outline"
            size={16}
            color={
              mode === 'compass'
                ? (isDark ? '#002110' : '#FFFFFF')
                : headerSubColor
            }
          />
          <Text
            style={[
              styles.modeTabText,
              {
                color:
                  mode === 'compass'
                    ? (isDark ? '#002110' : '#FFFFFF')
                    : headerSubColor,
              },
            ]}
          >
            Compass
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="qibla-mode-map"
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'map' }}
          onPress={() => setMode('map')}
          style={[
            styles.modeTab,
            mode === 'map' && {
              backgroundColor: isDark ? '#55BF83' : '#0E6B4E',
            },
          ]}
        >
          <Ionicons
            name="map-outline"
            size={16}
            color={
              mode === 'map'
                ? (isDark ? '#002110' : '#FFFFFF')
                : headerSubColor
            }
          />
          <Text
            style={[
              styles.modeTabText,
              {
                color:
                  mode === 'map'
                    ? (isDark ? '#002110' : '#FFFFFF')
                    : headerSubColor,
              },
            ]}
          >
            Map
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderMapView = () => {
    const canRenderMapbox = Boolean(
      Mapbox
      && Mapbox.MapView
      && Mapbox.Camera
      && Mapbox.ShapeSource
      && Mapbox.LineLayer,
    );

    const mapStyleUrl = isDark
      ? (Mapbox?.StyleURL?.Dark || 'mapbox://styles/mapbox/dark-v11')
      : (Mapbox?.StyleURL?.Light || 'mapbox://styles/mapbox/light-v11');

    const lineCasingColor = isDark ? '#111315' : '#FFFFFF';

    return (
      <View testID="qibla-map-container" style={styles.mapRoot}>
        {canRenderMapbox && hasLocation ? (
          <Mapbox.MapView
            testID="qibla-mapbox-view"
            style={StyleSheet.absoluteFill}
            styleURL={mapStyleUrl}
            compassEnabled={false}
            logoEnabled
            logoPosition={{ bottom: 268, left: 20 }}
            attributionEnabled
            attributionPosition={{ bottom: 268, right: 20 }}
          >
            {mapCameraBounds && (
              <Mapbox.Camera
                bounds={mapCameraBounds}
                animationMode="flyTo"
                animationDuration={600}
              />
            )}

            {facingBeamGeoJson && Mapbox.FillLayer && (
              <Mapbox.ShapeSource id="qibla-facing-beam-source" shape={facingBeamGeoJson}>
                <Mapbox.FillLayer
                  id="qibla-facing-beam-fill"
                  style={{
                    fillColor: facingLineColor,
                    fillOpacity: isAligned ? 0.22 : 0.12,
                  }}
                />
              </Mapbox.ShapeSource>
            )}

            {/* Target Qibla Geodesic Line (Emerald Green with Casing) */}
            {geodesicGeoJson && (
              <Mapbox.ShapeSource id="qibla-geodesic-source" shape={geodesicGeoJson}>
                <Mapbox.LineLayer
                  id="qibla-geodesic-casing"
                  style={{
                    lineColor: lineCasingColor,
                    lineWidth: 6.5,
                    lineCap: 'round',
                    lineJoin: 'round',
                    lineOpacity: 0.9,
                  }}
                />
                <Mapbox.LineLayer
                  id="qibla-geodesic-line"
                  style={{
                    lineColor: isDark ? '#55BF83' : '#0E8953',
                    lineWidth: 3.5,
                    lineCap: 'round',
                    lineJoin: 'round',
                  }}
                />
              </Mapbox.ShapeSource>
            )}

            {/* Live Facing Direction Line (Royal Blue -> Snaps to Emerald when aligned) */}
            {facingLineGeoJson && (
              <Mapbox.ShapeSource id="qibla-facing-line-source" shape={facingLineGeoJson}>
                <Mapbox.LineLayer
                  id="qibla-facing-line-casing"
                  style={{
                    lineColor: lineCasingColor,
                    lineWidth: 6.5,
                    lineCap: 'round',
                    lineJoin: 'round',
                    lineOpacity: 0.9,
                  }}
                />
                <Mapbox.LineLayer
                  testID="qibla-facing-line"
                  id="qibla-facing-line"
                  style={{
                    lineColor: facingLineColor,
                    lineWidth: 3.5,
                    lineCap: 'round',
                    lineJoin: 'round',
                  }}
                />
              </Mapbox.ShapeSource>
            )}

            {Mapbox.MarkerView && (
              <Mapbox.MarkerView coordinate={[longitude, latitude]}>
                <View style={styles.mapMarkerWrap}>
                  <View
                    style={[
                      styles.mapCityPill,
                      {
                        backgroundColor: isDark ? '#191C1F' : '#FFFFFF',
                        borderColor: isDark ? '#2A2F35' : '#E2E6E2',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.mapCityPillText,
                        { color: isDark ? '#FAF9F6' : '#111315' },
                      ]}
                    >
                      {displayLocationName}
                    </Text>
                  </View>
                  <View style={styles.mapUserDotHalo}>
                    <View style={styles.mapUserDot} />
                  </View>
                </View>
              </Mapbox.MarkerView>
            )}

            {Mapbox.MarkerView && (
              <Mapbox.MarkerView coordinate={[KAABA_LONGITUDE, KAABA_LATITUDE]}>
                <View style={styles.mapMarkerWrap}>
                  <View style={styles.mapKaabaHalo}>
                    <View style={styles.mapKaabaBadge}>
                      <View style={styles.kaabaGlyphSmall}>
                        <View style={styles.kaabaGoldBandSmall} />
                      </View>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.mapCityPill,
                      {
                        backgroundColor: isDark ? '#191C1F' : '#FFFFFF',
                        borderColor: isDark ? '#2A2F35' : '#E2E6E2',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.mapCityPillText,
                        { color: isDark ? '#FAF9F6' : '#111315' },
                      ]}
                    >
                      Makkah · Kaaba
                    </Text>
                  </View>
                </View>
              </Mapbox.MarkerView>
            )}
          </Mapbox.MapView>
        ) : (
          <View
            testID="qibla-map-fallback"
            style={[
              StyleSheet.absoluteFill,
              styles.mapFallback,
              { backgroundColor: isDark ? '#111315' : '#FAF9F6' },
            ]}
          >
            <Ionicons name="map-outline" size={44} color={accentEmerald} />
            <Text style={[styles.mapFallbackTitle, { color: headerTitleColor }]}>
              Geodesic Qibla Line
            </Text>
            <Text style={[styles.mapFallbackSub, { color: headerSubColor }]}>
              {roundedBearing != null
                ? `${roundedBearing}° ${bearingCardinal} · ${formattedDistance} km to Makkah`
                : 'Waiting for location to plot geodesic arc'}
            </Text>
          </View>
        )}

        <SafeAreaView style={styles.mapOverlaySafe} edges={['top']} pointerEvents="box-none">
          <View pointerEvents="box-none">
            {renderHeaderAndSwitcher(true)}
            {renderDirectionalCuePill()}
          </View>

          {/* Bottom Floating Legend + Unified Accuracy & Calibrate Card */}
          <View style={styles.mapBottomWrap} pointerEvents="box-none">
            <View
              testID="qibla-map-card"
              style={[
                styles.mapLegendBar,
                {
                  backgroundColor: isDark ? 'rgba(25,28,31,0.92)' : 'rgba(255,255,255,0.92)',
                  borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(17,19,21,0.08)',
                },
              ]}
            >
              <View style={styles.mapLegendRow}>
                <View style={styles.mapLegendItem}>
                  <View style={[styles.legendDot, { backgroundColor: brightEmerald }]} />
                  <Text style={[styles.legendText, { color: headerTitleColor }]}>Qibla</Text>
                </View>
                <View style={styles.mapLegendItem}>
                  <View style={[styles.legendDot, { backgroundColor: facingLineColor }]} />
                  <Text style={[styles.legendText, { color: headerTitleColor }]}>Facing</Text>
                </View>
                <Text style={[styles.mapLegendMeta, { color: headerSubColor }]} numberOfLines={1}>
                  {roundedBearing != null ? `${roundedBearing}° ${bearingCardinal}` : '--°'} · {formattedDistance} km
                </Text>
              </View>

              <TouchableOpacity
                testID="qibla-map-to-compass-btn"
                accessibilityRole="button"
                accessibilityLabel="Switch to Compass view"
                onPress={() => setMode('compass')}
                style={[
                  styles.mapCompassSwitchBtn,
                  {
                    backgroundColor: isDark ? 'rgba(85,191,131,0.16)' : '#DCFCE7',
                    borderColor: isDark ? 'rgba(85,191,131,0.35)' : '#BBF7D0',
                  },
                ]}
              >
                <Ionicons
                  name="compass-outline"
                  size={18}
                  color={isDark ? '#55BF83' : '#0E6B4E'}
                />
              </TouchableOpacity>
            </View>

            {renderAccuracyCard(true)}
          </View>
        </SafeAreaView>
      </View>
    );
  };

  const renderCompassView = () => {
    const kaabaAngle = qiblaBearing != null ? qiblaBearing : 0;

    return (
      <LinearGradient
        colors={bgGradientColors}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.compassGradient}
      >
        {/* Subtle Architectural Mihrab Arch & Astrolabe Drafting Lines */}
        <View style={styles.mihrabBackdrop} pointerEvents="none">
          <View
            style={[
              styles.mihrabOuterArch,
              {
                borderColor: isDark ? 'rgba(85,191,131,0.22)' : 'rgba(14,107,78,0.2)',
                backgroundColor: isDark ? 'rgba(25,40,34,0.28)' : 'rgba(250,249,246,0.28)',
              },
            ]}
          />
          <View
            style={[
              styles.mihrabInnerArch,
              {
                borderColor: isDark ? 'rgba(85,191,131,0.16)' : 'rgba(88,128,91,0.24)',
              },
            ]}
          />
          <View
            style={[
              styles.astrolabeRingOuter,
              {
                borderColor: isDark ? 'rgba(85,191,131,0.16)' : 'rgba(14,107,78,0.16)',
              },
            ]}
          />
          <View
            style={[
              styles.astrolabeRingInner,
              {
                borderColor: isDark ? 'rgba(85,191,131,0.22)' : 'rgba(14,107,78,0.22)',
              },
            ]}
          />
        </View>

        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.compassMainBlock}>
              {renderHeaderAndSwitcher(false)}

              {/* Compass Unavailable Fallback Banner */}
              {sensorUnavailable && (
                <View
                  testID="qibla-sensor-fallback"
                  style={[
                    styles.banner,
                    {
                      backgroundColor: isDark ? '#3F2D12' : '#FEF3C7',
                      borderColor: isDark ? '#92400E' : '#F59E0B',
                    },
                  ]}
                >
                  <Ionicons
                    name="warning-outline"
                    size={18}
                    color={isDark ? '#FBBF24' : '#B45309'}
                  />
                  <Text
                    style={[
                      styles.bannerText,
                      { color: isDark ? '#FDE68A' : '#92400E' },
                    ]}
                  >
                    Compass sensor unavailable on this device. Use the bearing above to face Qibla.
                  </Text>
                </View>
              )}

              {/* Unified Floating Directional Cue Pill */}
              {renderDirectionalCuePill()}

              {/* Brushed Antique Gold Bezel Compass */}
              <View style={styles.compassStage}>
                <LinearGradient
                  colors={['#E3C988', '#B48A41', '#F2DC9F', '#9A7130', '#D4B578']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.goldBezel}
                >
                  <View
                    style={[
                      styles.dialFace,
                      {
                        backgroundColor: isDark ? '#161A1D' : '#F4F2EC',
                        borderColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(74,58,30,0.28)',
                      },
                    ]}
                  >
                    {/* Subtle inner dashed ring & center dish */}
                    <View
                      style={[
                        styles.dialInnerDashedRing,
                        {
                          borderColor: isDark ? '#2A2F35' : '#D5D2C8',
                        },
                      ]}
                    />
                    <View
                      style={[
                        styles.dialCenterDish,
                        {
                          backgroundColor: isDark ? '#121518' : '#FAF9F6',
                          borderColor: isDark ? '#2A2F35' : '#D5D2C8',
                        },
                      ]}
                    />

                    {/* Fixed 12 o'clock Alignment Triangle */}
                    <View
                      style={[
                        styles.topNotch,
                        {
                          borderBottomColor: isDark ? '#FAF9F6' : '#111315',
                        },
                      ]}
                    />

                    {/* Rotating Compass Rose (-heading) */}
                    <Animated.View style={[styles.rotatingRose, animatedDialStyle]}>
                      {TICK_ANGLES.map((angle) => {
                        const isMajor = angle % 90 === 0;
                        return (
                          <View
                            key={angle}
                            style={[
                              styles.tickWrap,
                              { transform: [{ rotate: `${angle}deg` }] },
                            ]}
                          >
                            <View
                              style={[
                                styles.tickMark,
                                isMajor && styles.tickMarkMajor,
                                {
                                  backgroundColor: isDark ? '#A4ABA5' : '#7A776E',
                                },
                              ]}
                            />
                          </View>
                        );
                      })}

                      <Text style={[styles.cardinal, styles.cardinalN, { color: isDark ? '#F87171' : '#BA1A1A' }]}>
                        N
                      </Text>
                      <Text style={[styles.cardinal, styles.cardinalE, { color: isDark ? '#FAF9F6' : '#3E4A41' }]}>
                        E
                      </Text>
                      <Text style={[styles.cardinal, styles.cardinalS, { color: isDark ? '#FAF9F6' : '#3E4A41' }]}>
                        S
                      </Text>
                      <Text style={[styles.cardinal, styles.cardinalW, { color: isDark ? '#FAF9F6' : '#3E4A41' }]}>
                        W
                      </Text>

                      {/* Emerald Kaaba Badge on Dial Rim at qiblaBearing */}
                      {qiblaBearing != null && (
                        <View
                          style={[
                            styles.kaabaRimArm,
                            { transform: [{ rotate: `${kaabaAngle}deg` }] },
                          ]}
                        >
                          <View style={styles.kaabaRimBadge}>
                            <View style={styles.kaabaGlyph}>
                              <View style={styles.kaabaGoldBand} />
                            </View>
                          </View>
                        </View>
                      )}
                    </Animated.View>

                    {/* Dual-Tone Qibla Needle (rotates by delta = qiblaBearing - heading) */}
                    <Animated.View
                      testID="qibla-compass-needle"
                      style={[styles.needleWrap, animatedNeedleStyle]}
                    >
                      <View
                        style={[
                          styles.needleTip,
                          {
                            borderBottomColor: isDark ? '#55BF83' : '#0E8953',
                          },
                        ]}
                      />
                      <View
                        style={[
                          styles.needleTail,
                          {
                            borderTopColor: isDark ? '#566158' : '#889489',
                          },
                        ]}
                      />
                    </Animated.View>

                    {/* Central Gold Pivot Pin */}
                    <LinearGradient
                      colors={['#F2DC9F', '#B48A41']}
                      style={styles.pivotOuter}
                    >
                      <View
                        style={[
                          styles.pivotInner,
                          { backgroundColor: isDark ? '#FAF9F6' : '#111315' },
                        ]}
                      />
                    </LinearGradient>
                  </View>
                </LinearGradient>
              </View>

              {/* Bearing & Distance Readout */}
              <View style={styles.readoutRow}>
                <Text style={[styles.readoutBearing, { color: headerTitleColor }]}>
                  {roundedBearing != null ? `${roundedBearing}° ${bearingCardinal}` : '--°'}
                </Text>
                <Text
                  testID="qibla-distance-text"
                  style={[styles.readoutDistance, { color: headerSubColor }]}
                >
                  · {formattedDistance} km to Makkah
                </Text>
              </View>

              {/* Animated Person Holding Phone Flat */}
              <View style={styles.postureRow}>
                <HoldPhoneFlatIllustration isDark={isDark} />
                <Text style={[styles.postureText, { color: isDark ? '#55BF83' : '#0B2E20' }]}>
                  Hold phone flat in front of you
                </Text>
              </View>
            </View>

            {/* Lower-Placed Unified Live Accuracy & Calibrate Card */}
            <View style={styles.compassBottomCardWrap}>
              {renderAccuracyCard(false)}
            </View>
          </ScrollView>
        </SafeAreaView>
      </LinearGradient>
    );
  };

  return (
    <View style={styles.root}>
      {mode === 'map' ? renderMapView() : renderCompassView()}

      {/* 1:1 Stitch Calibration Modal */}
      <Modal
        visible={calibrationVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCalibrationVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCalibrationVisible(false)}
          />
          <View
            testID="qibla-calibration-modal"
            style={[
              styles.modalSheet,
              {
                backgroundColor: isDark ? '#191C1F' : '#FFFFFF',
                borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(17,19,21,0.08)',
              },
            ]}
          >
            <View
              style={[
                styles.modalHandle,
                { backgroundColor: isDark ? '#3A4046' : '#E2E6E2' },
              ]}
            />

            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderText}>
                <Text style={[styles.modalTitle, { color: headerTitleColor }]}>
                  Fix Compass Accuracy
                </Text>
                <Text style={[styles.modalSubtitle, { color: headerSubColor }]}>
                  Two quick steps for a steady needle
                </Text>
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close calibration guide"
                onPress={() => setCalibrationVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={20} color={headerSubColor} />
              </TouchableOpacity>
            </View>

            {/* Live Accuracy Status Pill */}
            {(() => {
              let accuracyLabel = 'Low Accuracy';
              if (sensorUnavailable) {
                accuracyLabel = 'Sensor Unavailable';
              } else if (isWaitingAccuracy) {
                accuracyLabel = 'Waiting for Compass…';
              } else if (isHighAccuracy) {
                accuracyLabel = 'High Accuracy';
              }

              const isWarning = sensorUnavailable || needsCalibration;
              const pillBg = isWarning
                ? (isDark ? '#3F2D12' : '#FEF3C7')
                : isWaitingAccuracy
                  ? (isDark ? 'rgba(255,255,255,0.08)' : '#F3F4F6')
                  : (isDark ? 'rgba(85,191,131,0.16)' : '#DCFCE7');
              const pillBorder = isWarning
                ? (isDark ? '#92400E' : '#F59E0B')
                : isWaitingAccuracy
                  ? (isDark ? 'rgba(255,255,255,0.16)' : '#D1D5DB')
                  : (isDark ? 'rgba(85,191,131,0.35)' : '#BBF7D0');
              const pillColor = isWarning
                ? (isDark ? '#FDE68A' : '#92400E')
                : isWaitingAccuracy
                  ? headerSubColor
                  : (isDark ? '#55BF83' : '#0E6B4E');
              const iconName = isWarning
                ? 'alert-circle'
                : isWaitingAccuracy
                  ? 'time-outline'
                  : 'checkmark-circle';

              return (
                <View
                  testID="qibla-accuracy-badge"
                  style={[
                    styles.modalAccuracyPill,
                    {
                      backgroundColor: pillBg,
                      borderColor: pillBorder,
                    },
                  ]}
                >
                  <Ionicons name={iconName} size={16} color={pillColor} />
                  <Text style={[styles.modalAccuracyText, { color: pillColor }]}>
                    {accuracyLabel}
                  </Text>
                </View>
              );
            })()}

            {/* Step 01: Animated Figure-8 */}
            <View style={styles.modalStepRow}>
              <View
                style={[
                  styles.modalStepIcon,
                  { backgroundColor: isDark ? 'rgba(85,191,131,0.14)' : '#F0FDF4' },
                ]}
              >
                <FigureEightIllustration isDark={isDark} />
              </View>
              <View style={styles.modalStepBody}>
                <Text style={[styles.modalStepNum, { color: accentEmerald }]}>01</Text>
                <Text style={[styles.modalStepTitle, { color: headerTitleColor }]}>
                  Wave in a Figure-8
                </Text>
                <Text style={[styles.modalStepDesc, { color: headerSubColor }]}>
                  Gently tilt and turn your phone in an 8 shape for 3 seconds.
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.modalDivider,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB' },
              ]}
            />

            {/* Step 02: Animated Hold Flat */}
            <View style={styles.modalStepRow}>
              <View
                style={[
                  styles.modalStepIcon,
                  { backgroundColor: isDark ? 'rgba(85,191,131,0.14)' : '#F0FDF4' },
                ]}
              >
                <HoldPhoneFlatIllustration isDark={isDark} compact />
              </View>
              <View style={styles.modalStepBody}>
                <Text style={[styles.modalStepNum, { color: accentEmerald }]}>02</Text>
                <Text style={[styles.modalStepTitle, { color: headerTitleColor }]}>
                  Hold Flat Like a Tray
                </Text>
                <Text style={[styles.modalStepDesc, { color: headerSubColor }]}>
                  Keep the screen facing the sky, away from metal cases.
                </Text>
              </View>
            </View>

            <TouchableOpacity
              testID="qibla-calibration-done-btn"
              accessibilityRole="button"
              onPress={() => setCalibrationVisible(false)}
              style={[
                styles.modalDoneBtn,
                { backgroundColor: isDark ? '#55BF83' : '#0E6B4E' },
              ]}
            >
              <Text
                style={[
                  styles.modalDoneBtnText,
                  { color: isDark ? '#002110' : '#FFFFFF' },
                ]}
              >
                {mode === 'map' ? 'Got It, Back to Map' : 'Got It, Back to Compass'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  compassGradient: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 124,
  },
  compassMainBlock: {
    flexShrink: 1,
  },
  compassBottomCardWrap: {
    marginTop: 28,
  },
  mihrabBackdrop: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    overflow: 'hidden',
  },
  mihrabOuterArch: {
    position: 'absolute',
    top: 112,
    width: 334,
    height: 760,
    borderTopLeftRadius: 167,
    borderTopRightRadius: 167,
    borderWidth: 1.2,
  },
  mihrabInnerArch: {
    position: 'absolute',
    top: 132,
    width: 302,
    height: 740,
    borderTopLeftRadius: 151,
    borderTopRightRadius: 151,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  astrolabeRingOuter: {
    position: 'absolute',
    top: 175,
    width: 380,
    height: 380,
    borderRadius: 190,
    borderWidth: 1,
  },
  astrolabeRingInner: {
    position: 'absolute',
    top: 215,
    width: 300,
    height: 300,
    borderRadius: 150,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  headerBlock: {
    gap: 12,
    zIndex: 10,
  },
  headerBlockFloating: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitles: {
    flex: 1,
  },
  headerTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 22,
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    marginTop: 2,
  },
  topStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  topStatusPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  modeSwitcher: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 999,
  },
  modeTabText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginTop: 14,
  },
  bannerText: {
    flex: 1,
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    lineHeight: 17,
  },
  cueSection: {
    alignItems: 'center',
    marginTop: 16,
  },
  cuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: '#0B2E20',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 4,
  },
  cuePillText: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 13,
    letterSpacing: -0.2,
  },
  compassStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  goldBezel: {
    width: DIAL_SIZE + 22,
    height: DIAL_SIZE + 22,
    borderRadius: (DIAL_SIZE + 22) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 8,
  },
  dialFace: {
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    borderRadius: DIAL_CENTER,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dialInnerDashedRing: {
    position: 'absolute',
    width: 172,
    height: 172,
    borderRadius: 86,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  dialCenterDish: {
    position: 'absolute',
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 1.2,
  },
  topNotch: {
    position: 'absolute',
    top: 4,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    zIndex: 8,
  },
  rotatingRose: {
    position: 'absolute',
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickWrap: {
    position: 'absolute',
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    alignItems: 'center',
  },
  tickMark: {
    width: 1.4,
    height: 7,
    marginTop: 10,
    borderRadius: 1,
    opacity: 0.7,
  },
  tickMarkMajor: {
    width: 2,
    height: 11,
    opacity: 0.95,
  },
  cardinal: {
    position: 'absolute',
    fontFamily: 'Unbounded-Bold',
    fontSize: 11,
  },
  cardinalN: {
    top: 24,
  },
  cardinalE: {
    right: 24,
  },
  cardinalS: {
    bottom: 24,
  },
  cardinalW: {
    left: 24,
  },
  kaabaRimArm: {
    position: 'absolute',
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    alignItems: 'center',
  },
  kaabaRimBadge: {
    marginTop: 6,
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#0E6B4E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#15803D',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 4,
  },
  kaabaGlyph: {
    width: 14,
    height: 14,
    borderRadius: 2,
    backgroundColor: '#111315',
    borderWidth: 1.4,
    borderColor: '#F59E0B',
    overflow: 'hidden',
  },
  kaabaGoldBand: {
    width: '100%',
    height: 2,
    backgroundColor: '#F59E0B',
    marginTop: 3,
  },
  needleWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    height: 150,
    zIndex: 6,
  },
  needleTip: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 78,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  needleTail: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 42,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  pivotOuter: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9,
  },
  pivotInner: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
  },
  readoutBearing: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 20,
    letterSpacing: -0.3,
  },
  readoutDistance: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
  postureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginTop: 14,
  },
  postureGraphic: {
    width: 54,
    height: 36,
    position: 'relative',
  },
  postureGraphicCompact: {
    transform: [{ scale: 0.86 }],
  },
  personHead: {
    position: 'absolute',
    top: 3,
    left: 6,
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  personTorso: {
    position: 'absolute',
    top: 14,
    left: 3,
    width: 15,
    height: 19,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  personArm: {
    position: 'absolute',
    top: 20,
    left: 14,
    width: 16,
    height: 3.5,
    borderRadius: 2,
  },
  flatPhoneBody: {
    position: 'absolute',
    top: 18,
    left: 28,
    width: 22,
    height: 6,
    borderRadius: 2,
    borderWidth: 1.6,
  },
  levelDashRow: {
    position: 'absolute',
    top: 28,
    left: 26,
    flexDirection: 'row',
    gap: 3,
  },
  levelDash: {
    width: 6,
    height: 2,
    borderRadius: 1,
  },
  fig8Graphic: {
    width: 44,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  fig8Phone: {
    position: 'absolute',
    width: 8,
    height: 12,
    borderRadius: 2,
    borderWidth: 1.2,
  },
  postureText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
  calibrationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
  },
  calibrationCardCompact: {
    paddingVertical: 12,
  },
  calibrationLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  accuracyStatusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  calibrationTextWrap: {
    flex: 1,
  },
  calibrationTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
  calibrationSub: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
    marginTop: 2,
  },
  calibrateBtn: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  calibrateBtnText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  // Map Mode Styles
  mapRoot: {
    flex: 1,
  },
  mapOverlaySafe: {
    flex: 1,
    justifyContent: 'space-between',
  },
  mapFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 8,
  },
  mapFallbackTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 16,
    marginTop: 4,
  },
  mapFallbackSub: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
    textAlign: 'center',
  },
  mapMarkerWrap: {
    alignItems: 'center',
    gap: 4,
  },
  mapCityPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  mapCityPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
  },
  mapUserDotHalo: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(22,163,74,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapUserDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#16A34A',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  mapKaabaHalo: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(22,163,74,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapKaabaBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#0E6B4E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kaabaGlyphSmall: {
    width: 10,
    height: 10,
    borderRadius: 2,
    backgroundColor: '#111315',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  kaabaGoldBandSmall: {
    width: '100%',
    height: 1.5,
    backgroundColor: '#F59E0B',
    marginTop: 2,
  },
  mapBottomWrap: {
    paddingHorizontal: 20,
    paddingBottom: 124,
    gap: 10,
  },
  mapLegendBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  mapLegendRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  mapLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  mapLegendMeta: {
    flex: 1,
    fontFamily: 'Syne-Bold',
    fontSize: 11,
    textAlign: 'right',
  },
  mapCompassSwitchBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Calibration Modal Styles
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 20, 14, 0.56)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 32,
  },
  modalHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  modalHeaderText: {
    flex: 1,
  },
  modalTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 18,
    letterSpacing: -0.3,
  },
  modalSubtitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    marginTop: 4,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalAccuracyPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 14,
    marginBottom: 18,
  },
  modalAccuracyText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  modalStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  modalStepIcon: {
    width: 56,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  modalStepBody: {
    flex: 1,
  },
  modalStepNum: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 11,
  },
  modalStepTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 14,
    marginTop: 2,
  },
  modalStepDesc: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  modalDivider: {
    height: 1,
    marginVertical: 16,
  },
  modalDoneBtn: {
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  modalDoneBtnText: {
    fontFamily: 'Syne-Bold',
    fontSize: 14,
  },
});
