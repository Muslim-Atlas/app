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
  useWindowDimensions,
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
const DIAL_SIZE = 220;
const DIAL_OUTER_SIZE = DIAL_SIZE + 36;
const DIAL_CENTER = DIAL_SIZE / 2;
const TICK_ANGLES = Array.from({ length: 24 }, (_, index) => index * 15);
const HEADING_NOISE_THRESHOLD_DEG = 0.7;
const CLOSE_ALIGNMENT_THRESHOLD_DEG = 20;
const ALIGNMENT_HAPTIC_COOLDOWN_MS = 1500;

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
 * Custom 84x58 animated posture diagram showing a person holding a smartphone
 * that tilts smoothly from -28° down into a flat 0° horizontal position above
 * 3 glowing emerald level dashes.
 */
function HoldPhoneFlatIllustration({ isDark, compact = false }) {
  const tiltAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(tiltAnim, {
          toValue: 1,
          duration: 1150,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(650),
        Animated.timing(tiltAnim, {
          toValue: 0,
          duration: 1050,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(450),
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
        translateX: tiltAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [-2, 0],
        }),
      },
      {
        translateY: tiltAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [-6, 2],
        }),
      },
      {
        rotate: tiltAnim.interpolate({
          inputRange: [0, 1],
          outputRange: ['-28deg', '0deg'],
        }),
      },
    ],
  };

  const dashGlowOpacity = tiltAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.3, 0.65, 1],
  });

  const headColor = isDark ? '#FAF9F6' : '#0B2E20';
  const bodyColor = isDark ? '#8B9890' : '#2E473B';
  const phoneFill = isDark ? '#111518' : '#FFFFFF';
  const phoneStroke = isDark ? '#FAF9F6' : '#0B2E20';
  const screenBg = isDark ? '#163524' : '#DCFCE7';
  const emeraldColor = isDark ? '#55BF83' : '#0E8953';

  return (
    <View
      testID={compact ? 'hold-flat-illustration-modal' : 'hold-flat-illustration'}
      style={[styles.postureGraphic, compact && styles.postureGraphicCompact]}
    >
      {/* Person Head */}
      <View style={[styles.personHead, { backgroundColor: headColor }]} />
      {/* Neck */}
      <View style={[styles.personNeck, { backgroundColor: headColor }]} />
      {/* Curved Shoulders & Torso */}
      <View style={[styles.personTorso, { backgroundColor: bodyColor }]} />
      {/* Articulated Upper Arm */}
      <View style={[styles.personUpperArm, { backgroundColor: headColor }]} />
      {/* Articulated Forearm */}
      <View style={[styles.personForearm, { backgroundColor: headColor }]} />
      {/* Hand */}
      <View style={[styles.personHand, { backgroundColor: headColor }]} />

      {/* Animated Smartphone with Screen & Emerald Qibla Arrow */}
      <Animated.View style={[styles.flatPhoneGroup, phoneTransform]}>
        <View style={styles.flatPhoneArrowWrap}>
          <Ionicons name="navigate" size={11} color={emeraldColor} style={styles.flatPhoneArrowIcon} />
        </View>
        <View
          style={[
            styles.flatPhoneBody,
            {
              backgroundColor: phoneFill,
              borderColor: phoneStroke,
            },
          ]}
        >
          <View style={[styles.flatPhoneScreen, { backgroundColor: screenBg }]}>
            <View style={[styles.flatPhoneScreenLine, { backgroundColor: emeraldColor }]} />
          </View>
        </View>
      </Animated.View>

      {/* 3 Glowing Emerald Horizontal Level Dashes */}
      <Animated.View style={[styles.levelDashRow, { opacity: dashGlowOpacity }]}>
        <View style={[styles.levelDash, { backgroundColor: emeraldColor }]} />
        <View style={[styles.levelDash, styles.levelDashCenter, { backgroundColor: emeraldColor }]} />
        <View style={[styles.levelDash, { backgroundColor: emeraldColor }]} />
      </Animated.View>
    </View>
  );
}

/**
 * Larger 76x48 animated Figure-8 calibration diagram: an infinity track with
 * a miniature smartphone smoothly gliding along the figure-8 loop.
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
          outputRange: [-19, 0, 19, 0, -19],
        }),
      },
      {
        translateY: progress.interpolate({
          inputRange: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1],
          outputRange: [0, -9, 0, 9, 0, -9, 0, 9, 0],
        }),
      },
      {
        rotate: progress.interpolate({
          inputRange: [0, 0.25, 0.5, 0.75, 1],
          outputRange: ['-16deg', '16deg', '-16deg', '16deg', '-16deg'],
        }),
      },
    ],
  };

  const accentColor = isDark ? '#55BF83' : '#0E6B4E';
  const phoneFill = isDark ? '#FAF9F6' : '#111315';
  const phoneBorder = isDark ? '#111315' : '#FFFFFF';
  const phoneScreen = isDark ? '#163524' : '#55BF83';

  return (
    <View testID="figure-eight-illustration" style={styles.fig8Graphic}>
      <MaterialCommunityIcons name="infinity" size={54} color={accentColor} />
      <Animated.View
        style={[
          styles.fig8Phone,
          {
            backgroundColor: phoneFill,
            borderColor: phoneBorder,
          },
          phoneGlideStyle,
        ]}
      >
        <View style={[styles.fig8PhoneScreen, { backgroundColor: phoneScreen }]} />
      </Animated.View>
    </View>
  );
}

export default function QiblaScreen({ navigation }) {
  const { userLocation, userLocationName } = useContext(MosqueContext);
  const { theme } = useTheme();
  const isDark = theme.mode === 'dark';
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const dialScale = useMemo(() => {
    const widthFit = (windowWidth - 40) / DIAL_OUTER_SIZE;
    const heightFit = (windowHeight - 440) / DIAL_OUTER_SIZE;
    return Math.min(1, Math.max(0.72, Math.min(widthFit, heightFit)));
  }, [windowWidth, windowHeight]);
  const dialDisplaySize = Math.round(DIAL_OUTER_SIZE * dialScale);

  const [mode, setMode] = useState('compass');
  const [heading, setHeading] = useState(null);
  const [accuracy, setAccuracy] = useState(null);
  const [sensorUnavailable, setSensorUnavailable] = useState(false);
  const [calibrationVisible, setCalibrationVisible] = useState(false);
  const [isScreenFocused, setIsScreenFocused] = useState(() => (
    typeof navigation?.isFocused === 'function' ? navigation.isFocused() : true
  ));

  const lastHeadingRef = useRef(null);
  const dialRotation = useRef(new Animated.Value(0)).current;
  const lastDialRotationRef = useRef(0);
  const needleRotation = useRef(new Animated.Value(0)).current;
  const lastNeedleRotationRef = useRef(0);
  const wasAlignedRef = useRef(false);
  const lastAlignmentHapticAtRef = useRef(0);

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
    if (sensorUnavailable || qiblaBearing == null || heading == null) return null;
    return getShortestAngleDelta(heading, qiblaBearing);
  }, [sensorUnavailable, heading, qiblaBearing]);

  const alignmentStatus = useMemo(() => {
    if (sensorUnavailable || qiblaBearing == null || heading == null) return null;
    return getAlignmentStatus(heading, qiblaBearing);
  }, [sensorUnavailable, heading, qiblaBearing]);

  const isAligned = alignmentStatus === 'aligned';
  const isHighAccuracy = !sensorUnavailable && accuracy !== null && accuracy > 1;
  const needsCalibration = !sensorUnavailable && accuracy !== null && accuracy <= 1;
  const isConfirmedAligned = isAligned && !needsCalibration;
  const isWaitingAccuracy = !sensorUnavailable && accuracy === null;
  const displayLocationName = userLocationName?.trim() || 'Your Location';

  // 3-state peripheral-vision alignment tone: off (Red) -> close (Amber, <=20° or uncalibrated) -> aligned (Emerald)
  let alignmentTone = 'neutral';
  if (heading !== null && !sensorUnavailable && alignmentStatus !== null && delta !== null) {
    if (isConfirmedAligned) {
      alignmentTone = 'aligned';
    } else if (isAligned && needsCalibration) {
      alignmentTone = 'close';
    } else if (Math.abs(delta) <= CLOSE_ALIGNMENT_THRESHOLD_DEG) {
      alignmentTone = 'close';
    } else {
      alignmentTone = 'off';
    }
  }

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
            lastHeadingRef.current = null;
            setHeading(null);
            setAccuracy(null);
            return;
          }
          setSensorUnavailable(false);

          // Ignore sub-degree sensor micro-jitter while preserving exact real-time
          // heading so alignment never lags behind when the phone stops moving.
          // Visual rotation stays smooth via Animated.timing on dialRotation / needleRotation.
          const normalizedRaw = ((rawHeading % 360) + 360) % 360;
          if (lastHeadingRef.current != null) {
            const diff = getShortestAngleDelta(lastHeadingRef.current, normalizedRaw);
            if (Math.abs(diff) < HEADING_NOISE_THRESHOLD_DEG) {
              if (typeof headingData?.accuracy === 'number') {
                setAccuracy(headingData.accuracy);
              }
              return;
            }
          }
          lastHeadingRef.current = normalizedRaw;
          setHeading(normalizedRaw);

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

  // Trigger a single debounced haptic pulse on unaligned -> confirmed aligned transition while focused.
  useEffect(() => {
    if (!isScreenFocused) {
      wasAlignedRef.current = false;
      return;
    }
    if (isConfirmedAligned && !wasAlignedRef.current) {
      const now = Date.now();
      if (now - lastAlignmentHapticAtRef.current >= ALIGNMENT_HAPTIC_COOLDOWN_MS) {
        triggerAlignmentHaptic();
        lastAlignmentHapticAtRef.current = now;
      }
    }
    wasAlignedRef.current = isConfirmedAligned;
  }, [isConfirmedAligned, isScreenFocused]);

  // Smooth shortest-path rotation for the compass rose (-heading); resets North-up when heading is unavailable.
  useEffect(() => {
    if (sensorUnavailable || heading == null) {
      dialRotation.setValue(0);
      lastDialRotationRef.current = 0;
      return;
    }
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
  }, [sensorUnavailable, heading, dialRotation]);

  // Smooth shortest-path rotation for the Qibla needle (delta = qiblaBearing - heading).
  useEffect(() => {
    if (sensorUnavailable || delta == null) {
      needleRotation.setValue(0);
      lastNeedleRotationRef.current = 0;
      return;
    }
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
  }, [sensorUnavailable, delta, needleRotation]);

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
    if (sensorUnavailable || !hasLocation || heading == null) return null;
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
  }, [sensorUnavailable, hasLocation, latitude, longitude, heading, distanceToKaabaKm]);

  const facingMarkerCoordinate = useMemo(() => {
    const coords = facingLineGeoJson?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return null;
    const targetIdx = Math.min(coords.length - 1, Math.max(1, Math.floor(coords.length * 0.35)));
    return coords[targetIdx];
  }, [facingLineGeoJson]);

  const facingBeamGeoJson = useMemo(() => {
    if (sensorUnavailable || !hasLocation || heading == null) return null;
    try {
      const beamDistance = distanceToKaabaKm
        ? Math.min(2400, Math.max(250, distanceToKaabaKm * 0.45))
        : 1800;
      return computeFacingBeamPolygon(latitude, longitude, heading, beamDistance, 12);
    } catch {
      return null;
    }
  }, [sensorUnavailable, hasLocation, latitude, longitude, heading, distanceToKaabaKm]);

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
      paddingTop: 155,
      paddingBottom: 345,
      paddingLeft: 44,
      paddingRight: 44,
    };
  }, [geodesicGeoJson]);

  // Unified direction cue text (placed inside the Unified Bottom Card, never flickering degrees)
  let cueText = 'Hold phone flat';
  if (sensorUnavailable) {
    cueText = roundedBearing != null
      ? `Face ${roundedBearing}° ${bearingCardinal} manually`
      : 'Compass unavailable';
  } else if (!hasLocation) {
    cueText = 'Waiting for your location…';
  } else if (isConfirmedAligned) {
    cueText = 'You are facing Makkah ✓';
  } else if (isAligned && needsCalibration) {
    cueText = 'Calibrate compass to confirm';
  } else if (alignmentTone === 'close') {
    cueText = alignmentStatus === 'right'
      ? 'Almost there — turn right →'
      : 'Almost there — turn left ←';
  } else if (alignmentStatus === 'right') {
    cueText = 'Slowly turn right →';
  } else if (alignmentStatus === 'left') {
    cueText = 'Slowly turn left ←';
  }

  // Minimal, zero-fluff accuracy status
  let accuracyStatusLabel = 'Checking…';
  let accuracyDotColor = isDark ? '#9CA3AF' : '#6B7280';
  if (sensorUnavailable) {
    accuracyStatusLabel = 'Compass Unavailable';
    accuracyDotColor = '#F59E0B';
  } else if (isHighAccuracy) {
    accuracyStatusLabel = 'High Accuracy';
    accuracyDotColor = isDark ? '#55BF83' : '#0E8953';
  } else if (needsCalibration) {
    accuracyStatusLabel = 'Low Accuracy';
    accuracyDotColor = '#F59E0B';
  }

  const headerTitleColor = isDark ? '#FAF9F6' : '#111315';
  const headerSubColor = isDark ? '#A4ABA5' : '#3E4A41';
  const accentEmerald = isDark ? '#55BF83' : '#0E6B4E';

  // Alignment tone visual tokens (Red -> Amber -> Emerald, or calm Botanical Sage when neutral)
  const tonePalette = useMemo(() => {
    if (alignmentTone === 'off') {
      return {
        bgGradient: isDark
          ? ['#1C0D0F', '#291114', '#16090B']
          : ['#FCE8E8', '#F8D5D5', '#F2C1C1'],
        archOuterBorder: isDark ? 'rgba(248,113,113,0.24)' : 'rgba(220,38,38,0.22)',
        archOuterBg: isDark ? 'rgba(54,18,22,0.28)' : 'rgba(255,250,250,0.34)',
        archInnerBorder: isDark ? 'rgba(248,113,113,0.16)' : 'rgba(220,38,38,0.18)',
        haloBorder: isDark ? 'rgba(239,68,68,0.75)' : 'rgba(220,38,38,0.58)',
        haloBg: isDark ? 'rgba(239,68,68,0.18)' : 'rgba(220,38,38,0.12)',
        needleColor: isDark ? '#F87171' : '#DC2626',
        facingLineColor: isDark ? '#F87171' : '#DC2626',
        mapBorderGlow: isDark ? 'rgba(239,68,68,0.72)' : 'rgba(220,38,38,0.62)',
        mapTopTint: ['rgba(220,38,38,0.22)', 'rgba(220,38,38,0.06)', 'rgba(220,38,38,0)'],
        mapBottomTint: ['rgba(220,38,38,0)', 'rgba(220,38,38,0.08)', 'rgba(220,38,38,0.22)'],
        cueBg: isDark ? '#DC2626' : '#DC2626',
        cueTextColor: '#FFFFFF',
        cueIconColor: '#FFFFFF',
      };
    }

    if (alignmentTone === 'close') {
      return {
        bgGradient: isDark
          ? ['#1B150A', '#261D0D', '#151008']
          : ['#FEF7E0', '#FDECC0', '#FBE09F'],
        archOuterBorder: isDark ? 'rgba(251,191,36,0.24)' : 'rgba(217,119,6,0.24)',
        archOuterBg: isDark ? 'rgba(54,39,14,0.28)' : 'rgba(255,252,242,0.34)',
        archInnerBorder: isDark ? 'rgba(251,191,36,0.16)' : 'rgba(217,119,6,0.2)',
        haloBorder: isDark ? 'rgba(245,158,11,0.78)' : 'rgba(217,119,6,0.62)',
        haloBg: isDark ? 'rgba(245,158,11,0.18)' : 'rgba(217,119,6,0.14)',
        needleColor: isDark ? '#FBBF24' : '#D97706',
        facingLineColor: isDark ? '#F59E0B' : '#D97706',
        mapBorderGlow: isDark ? 'rgba(245,158,11,0.72)' : 'rgba(217,119,6,0.62)',
        mapTopTint: ['rgba(217,119,6,0.22)', 'rgba(217,119,6,0.06)', 'rgba(217,119,6,0)'],
        mapBottomTint: ['rgba(217,119,6,0)', 'rgba(217,119,6,0.08)', 'rgba(217,119,6,0.22)'],
        cueBg: isDark ? '#F59E0B' : '#D97706',
        cueTextColor: isDark ? '#1A1100' : '#FFFFFF',
        cueIconColor: isDark ? '#1A1100' : '#FFFFFF',
      };
    }

    if (alignmentTone === 'aligned') {
      return {
        bgGradient: isDark
          ? ['#0A1910', '#0F2A1A', '#08140C']
          : ['#D4F3DD', '#BEEAC9', '#A3DFB3'],
        archOuterBorder: isDark ? 'rgba(85,191,131,0.28)' : 'rgba(14,137,83,0.26)',
        archOuterBg: isDark ? 'rgba(18,52,33,0.3)' : 'rgba(246,255,248,0.34)',
        archInnerBorder: isDark ? 'rgba(85,191,131,0.2)' : 'rgba(14,137,83,0.22)',
        haloBorder: isDark ? 'rgba(85,191,131,0.9)' : 'rgba(22,163,74,0.72)',
        haloBg: isDark ? 'rgba(85,191,131,0.22)' : 'rgba(22,163,74,0.16)',
        needleColor: isDark ? '#55BF83' : '#0E8953',
        facingLineColor: isDark ? '#55BF83' : '#16A34A',
        mapBorderGlow: isDark ? 'rgba(85,191,131,0.82)' : 'rgba(22,163,74,0.75)',
        mapTopTint: ['rgba(22,163,74,0.24)', 'rgba(22,163,74,0.07)', 'rgba(22,163,74,0)'],
        mapBottomTint: ['rgba(22,163,74,0)', 'rgba(22,163,74,0.08)', 'rgba(22,163,74,0.24)'],
        cueBg: isDark ? '#55BF83' : '#0E8953',
        cueTextColor: isDark ? '#002110' : '#FFFFFF',
        cueIconColor: isDark ? '#002110' : '#FFFFFF',
      };
    }

    return {
      bgGradient: isDark
        ? ['#0C120E', '#0F1D14', '#0B140E']
        : ['#D9F1DF', '#CBEAD4', '#B9E1C4'],
      archOuterBorder: isDark ? 'rgba(85,191,131,0.22)' : 'rgba(14,107,78,0.2)',
      archOuterBg: isDark ? 'rgba(25,40,34,0.28)' : 'rgba(250,249,246,0.28)',
      archInnerBorder: isDark ? 'rgba(85,191,131,0.16)' : 'rgba(88,128,91,0.24)',
      haloBorder: 'transparent',
      haloBg: 'transparent',
      needleColor: isDark ? '#55BF83' : '#0E8953',
      facingLineColor: isDark ? '#F87171' : '#DC2626',
      mapBorderGlow: 'transparent',
      mapTopTint: null,
      mapBottomTint: null,
      cueBg: isDark ? '#262E29' : '#0E1511',
      cueTextColor: '#FAF9F6',
      cueIconColor: '#F59E0B',
    };
  }, [alignmentTone, isDark]);

  const renderMapBackground = () => {
    const canRenderMapbox = Boolean(
      Mapbox
      && Mapbox.MapView
      && Mapbox.Camera
      && Mapbox.ShapeSource
      && Mapbox.LineLayer,
    );

    const mapStyleUrl = isDark
      ? (Mapbox?.StyleURL?.Dark || 'mapbox://styles/mapbox/dark-v11')
      : (Mapbox?.StyleURL?.Street || 'mapbox://styles/mapbox/streets-v12');

    const lineCasingColor = isDark ? '#111315' : '#FFFFFF';

    return (
      <View testID="qibla-map-container" style={StyleSheet.absoluteFill}>
        {canRenderMapbox && hasLocation ? (
          <Mapbox.MapView
            testID="qibla-mapbox-view"
            style={StyleSheet.absoluteFill}
            styleURL={mapStyleUrl}
            compassEnabled={false}
            logoEnabled
            logoPosition={{ bottom: 336, left: 20 }}
            attributionEnabled
            attributionPosition={{ bottom: 336, right: 20 }}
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
                    fillColor: tonePalette.facingLineColor,
                    fillOpacity: isConfirmedAligned ? 0.22 : 0.14,
                  }}
                />
              </Mapbox.ShapeSource>
            )}

            {/* Target Qibla Geodesic Line (Emerald Green with Halo Casing) */}
            {geodesicGeoJson && (
              <Mapbox.ShapeSource id="qibla-geodesic-source" shape={geodesicGeoJson}>
                <Mapbox.LineLayer
                  id="qibla-geodesic-casing"
                  style={{
                    lineColor: lineCasingColor,
                    lineWidth: 6.5,
                    lineCap: 'round',
                    lineJoin: 'round',
                    lineOpacity: 0.92,
                  }}
                />
                <Mapbox.LineLayer
                  testID="qibla-geodesic-line"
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

            {/* Live Facing Direction Line (Red -> Amber when close -> Emerald when aligned) */}
            {facingLineGeoJson && (
              <Mapbox.ShapeSource id="qibla-facing-line-source" shape={facingLineGeoJson}>
                <Mapbox.LineLayer
                  id="qibla-facing-line-casing"
                  style={{
                    lineColor: lineCasingColor,
                    lineWidth: 6.5,
                    lineCap: 'round',
                    lineJoin: 'round',
                    lineOpacity: 0.92,
                  }}
                />
                <Mapbox.LineLayer
                  testID="qibla-facing-line"
                  id="qibla-facing-line"
                  style={{
                    lineColor: tonePalette.facingLineColor,
                    lineWidth: 3.5,
                    lineCap: 'round',
                    lineJoin: 'round',
                  }}
                />
              </Mapbox.ShapeSource>
            )}

            {/* Self-explanatory directional pill along live heading line when not confirmed aligned */}
            {!isConfirmedAligned && facingMarkerCoordinate && Mapbox.MarkerView && (
              <Mapbox.MarkerView coordinate={facingMarkerCoordinate}>
                <View
                  testID="qibla-facing-marker"
                  style={[
                    styles.mapFacingPill,
                    {
                      backgroundColor: tonePalette.facingLineColor,
                      borderColor: isDark ? '#111315' : '#FFFFFF',
                    },
                  ]}
                >
                  <Ionicons name="navigate" size={10} color="#FFFFFF" />
                  <Text style={styles.mapFacingPillText}>Your heading</Text>
                </View>
              </Mapbox.MarkerView>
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

        {/* Subtle top readability scrim over Street/Dark map tiles */}
        <LinearGradient
          pointerEvents="none"
          colors={
            isDark
              ? ['rgba(12,18,14,0.88)', 'rgba(12,18,14,0.42)', 'rgba(12,18,14,0)']
              : ['rgba(255,255,255,0.9)', 'rgba(255,255,255,0.48)', 'rgba(255,255,255,0)']
          }
          style={styles.mapTopScrim}
        />

        {/* Peripheral-vision 3-state ambient tint & 4px inner border glow */}
        <View
          testID="qibla-map-ambient-overlay"
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.mapAmbientOverlay,
            { borderColor: tonePalette.mapBorderGlow },
          ]}
        >
          {tonePalette.mapTopTint && (
            <LinearGradient
              pointerEvents="none"
              colors={tonePalette.mapTopTint}
              style={styles.mapAmbientTopWash}
            />
          )}
          {tonePalette.mapBottomTint && (
            <LinearGradient
              pointerEvents="none"
              colors={tonePalette.mapBottomTint}
              style={styles.mapAmbientBottomWash}
            />
          )}
        </View>
      </View>
    );
  };

  const renderCompassBackground = () => (
    <LinearGradient
      testID="qibla-compass-gradient"
      colors={tonePalette.bgGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={StyleSheet.absoluteFill}
    >
      {/* Subtle Architectural Mihrab Arch & Astrolabe Drafting Lines */}
      <View style={styles.mihrabBackdrop} pointerEvents="none">
        <View
          style={[
            styles.mihrabOuterArch,
            {
              borderColor: tonePalette.archOuterBorder,
              backgroundColor: tonePalette.archOuterBg,
            },
          ]}
        />
        <View
          style={[
            styles.mihrabInnerArch,
            {
              borderColor: tonePalette.archInnerBorder,
            },
          ]}
        />
        <View
          style={[
            styles.astrolabeRingOuter,
            {
              borderColor: tonePalette.archInnerBorder,
            },
          ]}
        />
        <View
          style={[
            styles.astrolabeRingInner,
            {
              borderColor: tonePalette.archOuterBorder,
            },
          ]}
        />
      </View>
    </LinearGradient>
  );

  const renderCompassDial = () => {
    const kaabaAngle = qiblaBearing != null ? qiblaBearing : 0;

    return (
      <View
        testID="qibla-compass-stage"
        style={[
          styles.compassStage,
          { width: dialDisplaySize, height: dialDisplaySize },
        ]}
      >
        <View
          testID="qibla-compass-halo"
          style={[
            styles.compassOuterHalo,
            {
              borderColor: tonePalette.haloBorder,
              backgroundColor: tonePalette.haloBg,
              transform: dialScale < 1 ? [{ scale: dialScale }] : undefined,
            },
          ]}
        >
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

              {/* Rotating Compass Rose (-heading; North-up when heading unavailable) */}
              <Animated.View testID="qibla-compass-rose" style={[styles.rotatingRose, animatedDialStyle]}>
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

              {/* Dual-Tone Qibla Needle (hidden until live heading is available) */}
              {!sensorUnavailable && heading != null && (
                <Animated.View
                  testID="qibla-compass-needle"
                  style={[styles.needleWrap, animatedNeedleStyle]}
                >
                  <View
                    testID="qibla-needle-tip"
                    style={[
                      styles.needleTip,
                      {
                        borderBottomColor: tonePalette.needleColor,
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
              )}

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
      </View>
    );
  };

  const sharedChromeContent = (
    <>
      {/* TOP CHROME (Clean Header + Mode Switcher only — no top direction pill clutter) */}
      <View style={styles.topChrome} pointerEvents="box-none">
          <View style={styles.headerRow}>
            {navigation?.canGoBack?.() && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Go back"
                onPress={() => navigation.goBack()}
                style={[
                  styles.backButton,
                  {
                    backgroundColor: isDark ? 'rgba(25,28,31,0.88)' : 'rgba(255,255,255,0.88)',
                    borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(11,46,32,0.12)',
                  },
                ]}
              >
                <Ionicons name="chevron-back" size={18} color={headerTitleColor} />
              </TouchableOpacity>
            )}
            <View style={styles.headerTitles}>
              <Text
                testID="qibla-header-title"
                style={[styles.headerTitle, { color: headerTitleColor }]}
              >
                Qibla
              </Text>
              <Text
                testID="qibla-location-name"
                style={[styles.headerSubtitle, { color: headerSubColor }]}
                numberOfLines={1}
              >
                {displayLocationName}
              </Text>
            </View>
          </View>

          {/* 2-Segment Mode Switcher: Compass | Map */}
          <View
            accessibilityRole="tablist"
            style={[
              styles.modeSwitcher,
              {
                backgroundColor: isDark ? 'rgba(25,28,31,0.92)' : 'rgba(255,255,255,0.92)',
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

          {/* Compass Unavailable Fallback Notice */}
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
                size={16}
                color={isDark ? '#FBBF24' : '#B45309'}
              />
              <Text
                style={[
                  styles.bannerText,
                  { color: isDark ? '#FDE68A' : '#92400E' },
                ]}
              >
                Compass sensor unavailable on this device. Use the bearing below to face Qibla.
              </Text>
            </View>
          )}
        </View>

        {/* CENTER INSTRUMENT (Compass dial in Compass mode; pass-through interactive Map in Map mode) */}
        <View
          testID="qibla-center-stage"
          style={[
            styles.centerStage,
            mode === 'compass' && { minHeight: dialDisplaySize + 16, paddingVertical: 8 },
          ]}
          pointerEvents="box-none"
        >
          {mode === 'compass' ? renderCompassDial() : null}
        </View>

        {/* UNIFIED BOTTOM INFO CARD (Identical on Compass & Map, above floating navbar) */}
        <View style={styles.bottomCardWrap} pointerEvents="box-none">
          <View
            testID="qibla-bottom-card"
            style={[
              styles.unifiedBottomCard,
              {
                backgroundColor: isDark ? '#191C1F' : '#FFFFFF',
                borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(11,46,32,0.08)',
              },
            ]}
          >
            {/* Row 0: 3-State Color-Coded Direction Cue Badge (Red -> Amber -> Emerald) */}
            <View
              testID="qibla-cue-pill"
              style={[
                styles.cardCueBadge,
                { backgroundColor: tonePalette.cueBg },
              ]}
            >
              <Ionicons
                name={
                  isConfirmedAligned
                    ? 'checkmark-circle'
                    : isAligned && needsCalibration
                      ? 'alert-circle-outline'
                      : alignmentStatus === 'left'
                        ? 'return-up-back'
                        : alignmentStatus === 'right'
                          ? 'return-up-forward'
                          : 'compass-outline'
                }
                size={17}
                color={tonePalette.cueIconColor}
              />
              <Text
                testID="qibla-cue-pill-text"
                style={[styles.cardCueText, { color: tonePalette.cueTextColor }]}
              >
                {cueText}
              </Text>
            </View>

            {/* Row 1: Bearing & Distance (shown ONCE across the entire screen) */}
            <View style={styles.cardBearingRow}>
              <Text
                testID="qibla-bearing-value"
                style={[styles.cardBearingText, { color: headerTitleColor }]}
              >
                {roundedBearing != null ? `${roundedBearing}° ${bearingCardinal}` : '--°'}
              </Text>
              <Text
                testID="qibla-distance-text"
                style={[styles.cardDistanceText, { color: headerSubColor }]}
                numberOfLines={1}
              >
                · {formattedDistance} km to Makkah
              </Text>
            </View>

            {/* Row 2: Large 84x58 Animated "Hold Phone Flat" Person Diagram */}
            <View style={styles.cardPostureRow}>
              <View
                style={[
                  styles.cardPostureVisualBox,
                  {
                    backgroundColor: isDark ? 'rgba(85,191,131,0.08)' : '#F2F9F4',
                  },
                ]}
              >
                <HoldPhoneFlatIllustration isDark={isDark} />
              </View>
              <View style={styles.cardPostureCopy}>
                <Text style={[styles.cardPostureTitle, { color: headerTitleColor }]}>
                  Hold phone flat
                </Text>
                <Text style={[styles.cardPostureTip, { color: headerSubColor }]}>
                  Screen facing up
                </Text>
              </View>
            </View>

            {/* Row 3: Hairline Divider + Minimal Accuracy Status & Calibrate Footer */}
            <View
              style={[
                styles.cardDivider,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(11,46,32,0.08)' },
              ]}
            />
            <View testID="qibla-accuracy-card" style={styles.cardFooterRow}>
              <View style={styles.accuracyStatusRow}>
                <View
                  testID="qibla-accuracy-dot"
                  style={[styles.accuracyStatusDot, { backgroundColor: accuracyDotColor }]}
                />
                <Text
                  testID="qibla-accuracy-card-title"
                  style={[styles.accuracyStatusText, { color: headerTitleColor }]}
                >
                  {accuracyStatusLabel}
                </Text>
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
          </View>
        </View>
    </>
  );

  return (
    <View style={styles.root}>
      {/* Background / Full-Bleed Surface (Compass 3-State Gradient OR Mapbox Street/Dark Map) */}
      {mode === 'map' ? renderMapBackground() : renderCompassBackground()}

      {/* Shared Unified Peer Chrome: Scrollable on short screens in Compass mode, interactive pass-through in Map mode */}
      <SafeAreaView style={styles.sharedOverlay} edges={['top']} pointerEvents="box-none">
        {mode === 'compass' ? (
          <ScrollView
            testID="qibla-compass-scroll"
            style={styles.compassScroll}
            contentContainerStyle={styles.compassScrollContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {sharedChromeContent}
          </ScrollView>
        ) : (
          sharedChromeContent
        )}
      </SafeAreaView>

      {/* Calibration Modal */}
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
              let modalAccuracyLabel = 'Low Accuracy';
              if (sensorUnavailable) {
                modalAccuracyLabel = 'Compass Unavailable';
              } else if (isWaitingAccuracy) {
                modalAccuracyLabel = 'Checking…';
              } else if (isHighAccuracy) {
                modalAccuracyLabel = 'High Accuracy';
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
                  <Text
                    testID="qibla-accuracy-badge-text"
                    style={[styles.modalAccuracyText, { color: pillColor }]}
                  >
                    {modalAccuracyLabel}
                  </Text>
                </View>
              );
            })()}

            {/* Step 01: Larger Animated Figure-8 (76x48) */}
            <View style={styles.modalStepRow}>
              <View
                style={[
                  styles.modalStepIcon,
                  { backgroundColor: isDark ? 'rgba(85,191,131,0.12)' : '#F0FDF4' },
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

            {/* Step 02: Larger Animated Hold Flat */}
            <View style={styles.modalStepRow}>
              <View
                style={[
                  styles.modalStepIcon,
                  { backgroundColor: isDark ? 'rgba(85,191,131,0.12)' : '#F0FDF4' },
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
  sharedOverlay: {
    flex: 1,
    justifyContent: 'space-between',
  },
  compassScroll: {
    flex: 1,
  },
  compassScrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  topChrome: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 10,
    zIndex: 10,
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomCardWrap: {
    paddingHorizontal: 20,
    paddingBottom: 104,
    zIndex: 10,
  },
  mihrabBackdrop: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    overflow: 'hidden',
  },
  mihrabOuterArch: {
    position: 'absolute',
    top: 104,
    width: 334,
    height: 760,
    borderTopLeftRadius: 167,
    borderTopRightRadius: 167,
    borderWidth: 1.2,
  },
  mihrabInnerArch: {
    position: 'absolute',
    top: 124,
    width: 302,
    height: 740,
    borderTopLeftRadius: 151,
    borderTopRightRadius: 151,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  astrolabeRingOuter: {
    position: 'absolute',
    top: 148,
    width: 356,
    height: 356,
    borderRadius: 178,
    borderWidth: 1,
  },
  astrolabeRingInner: {
    position: 'absolute',
    top: 186,
    width: 280,
    height: 280,
    borderRadius: 140,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  headerRow: {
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
    marginTop: 1,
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
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bannerText: {
    flex: 1,
    fontFamily: 'Syne-Bold',
    fontSize: 11.5,
    lineHeight: 16,
  },
  // Compass Dial
  compassStage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  compassOuterHalo: {
    width: DIAL_SIZE + 36,
    height: DIAL_SIZE + 36,
    borderRadius: (DIAL_SIZE + 36) / 2,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldBezel: {
    width: DIAL_SIZE + 20,
    height: DIAL_SIZE + 20,
    borderRadius: (DIAL_SIZE + 20) / 2,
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
    width: 152,
    height: 152,
    borderRadius: 76,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  dialCenterDish: {
    position: 'absolute',
    width: 68,
    height: 68,
    borderRadius: 34,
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
    marginTop: 9,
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
    top: 22,
  },
  cardinalE: {
    right: 22,
  },
  cardinalS: {
    bottom: 22,
  },
  cardinalW: {
    left: 22,
  },
  kaabaRimArm: {
    position: 'absolute',
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    alignItems: 'center',
  },
  kaabaRimBadge: {
    marginTop: 5,
    width: 26,
    height: 26,
    borderRadius: 7,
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
    width: 13,
    height: 13,
    borderRadius: 2,
    backgroundColor: '#111315',
    borderWidth: 1.3,
    borderColor: '#F59E0B',
    overflow: 'hidden',
  },
  kaabaGoldBand: {
    width: '100%',
    height: 2,
    backgroundColor: '#F59E0B',
    marginTop: 2.5,
  },
  needleWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    height: 134,
    zIndex: 6,
  },
  needleTip: {
    width: 0,
    height: 0,
    borderLeftWidth: 6.5,
    borderRightWidth: 6.5,
    borderBottomWidth: 70,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  needleTail: {
    width: 0,
    height: 0,
    borderLeftWidth: 4.5,
    borderRightWidth: 4.5,
    borderTopWidth: 36,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  pivotOuter: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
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
  // Unified Bottom Card
  unifiedBottomCard: {
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 6,
  },
  cardCueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginBottom: 10,
  },
  cardCueText: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 12.5,
    letterSpacing: -0.2,
  },
  cardBearingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  cardBearingText: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 18,
    letterSpacing: -0.3,
  },
  cardDistanceText: {
    flex: 1,
    fontFamily: 'Syne-Regular',
    fontSize: 13,
  },
  cardPostureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 10,
  },
  cardPostureVisualBox: {
    borderRadius: 14,
    paddingHorizontal: 4,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardPostureCopy: {
    flex: 1,
  },
  cardPostureTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 14,
  },
  cardPostureTip: {
    fontFamily: 'Syne-Regular',
    fontSize: 11,
    marginTop: 2,
  },
  cardDivider: {
    height: 1,
    marginVertical: 10,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  accuracyStatusRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  accuracyStatusDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  accuracyStatusText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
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
  // Larger 84x58 Animated "Hold Phone Flat" Diagram
  postureGraphic: {
    width: 84,
    height: 58,
    position: 'relative',
  },
  postureGraphicCompact: {
    transform: [{ scale: 0.88 }],
  },
  personHead: {
    position: 'absolute',
    top: 6,
    left: 10,
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  personNeck: {
    position: 'absolute',
    top: 19,
    left: 14.5,
    width: 5,
    height: 4,
  },
  personTorso: {
    position: 'absolute',
    top: 22,
    left: 6,
    width: 22,
    height: 28,
    borderTopLeftRadius: 11,
    borderTopRightRadius: 11,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  personUpperArm: {
    position: 'absolute',
    top: 27,
    left: 17,
    width: 13,
    height: 5.5,
    borderRadius: 3,
    transform: [{ rotate: '28deg' }],
  },
  personForearm: {
    position: 'absolute',
    top: 32,
    left: 25,
    width: 16,
    height: 5,
    borderRadius: 2.5,
  },
  personHand: {
    position: 'absolute',
    top: 31.5,
    left: 38,
    width: 8,
    height: 5,
    borderRadius: 2.5,
  },
  flatPhoneGroup: {
    position: 'absolute',
    top: 16,
    left: 41,
    width: 38,
    alignItems: 'center',
  },
  flatPhoneArrowWrap: {
    marginBottom: 1,
  },
  flatPhoneArrowIcon: {
    transform: [{ rotate: '45deg' }],
  },
  flatPhoneBody: {
    width: 36,
    height: 10,
    borderRadius: 3.5,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flatPhoneScreen: {
    width: 26,
    height: 4.5,
    borderRadius: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flatPhoneScreenLine: {
    width: 14,
    height: 2,
    borderRadius: 1,
  },
  levelDashRow: {
    position: 'absolute',
    top: 44,
    left: 43,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  levelDash: {
    width: 8,
    height: 2.5,
    borderRadius: 1.5,
  },
  levelDashCenter: {
    width: 11,
  },
  // Larger 76x48 Animated Figure-8 Diagram
  fig8Graphic: {
    width: 76,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  fig8Phone: {
    position: 'absolute',
    width: 12,
    height: 18,
    borderRadius: 3,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fig8PhoneScreen: {
    width: 7,
    height: 10,
    borderRadius: 1.5,
  },
  // Map Mode Styles
  mapTopScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 175,
  },
  mapAmbientOverlay: {
    borderWidth: 4,
  },
  mapAmbientTopWash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 150,
  },
  mapAmbientBottomWash: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 180,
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
  mapFacingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1.5,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
    elevation: 3,
  },
  mapFacingPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 10,
    color: '#FFFFFF',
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
    width: 84,
    height: 60,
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
