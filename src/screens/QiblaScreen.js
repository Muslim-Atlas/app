import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { MosqueContext } from '../context/MosqueContext';
import { useTheme } from '../context/ThemeContext';
import {
  calculateQiblaBearing,
  getAlignmentStatus,
  getShortestAngleDelta,
} from '../utils/qiblaCalculator';

const CARDINAL_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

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

export default function QiblaScreen({ navigation }) {
  const { userLocation, userLocationName } = useContext(MosqueContext);
  const { theme } = useTheme();

  const [heading, setHeading] = useState(null);
  const [accuracy, setAccuracy] = useState(null);
  const [sensorUnavailable, setSensorUnavailable] = useState(false);

  const dialRotation = useRef(new Animated.Value(0)).current;
  const lastRotationRef = useRef(0);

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

  const roundedBearing = qiblaBearing != null ? Math.round(qiblaBearing) : null;
  const bearingCardinal = qiblaBearing != null ? getCardinalDirection(qiblaBearing) : '';

  const delta = useMemo(() => {
    if (qiblaBearing == null || heading == null) return null;
    return getShortestAngleDelta(heading, qiblaBearing);
  }, [heading, qiblaBearing]);

  const alignmentStatus = useMemo(() => {
    if (qiblaBearing == null || heading == null) return null;
    return getAlignmentStatus(heading, qiblaBearing);
  }, [heading, qiblaBearing]);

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
          const nextHeading = getHeadingDegrees(headingData);
          if (nextHeading == null) {
            setSensorUnavailable(true);
            return;
          }
          setSensorUnavailable(false);
          setHeading(nextHeading);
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

  useEffect(() => {
    if (delta == null) return;
    // Animate along the shortest circular path so the needle never spins 350° across North.
    const currentNormalized = ((lastRotationRef.current % 360) + 360) % 360;
    const targetNormalized = ((delta % 360) + 360) % 360;
    const step = ((targetNormalized - currentNormalized + 540) % 360) - 180;
    const nextValue = lastRotationRef.current + step;
    lastRotationRef.current = nextValue;

    Animated.timing(dialRotation, {
      toValue: nextValue,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [delta, dialRotation]);

  const animatedNeedleStyle = {
    transform: [
      {
        rotate: dialRotation.interpolate({
          inputRange: [-720, 720],
          outputRange: ['-720deg', '720deg'],
        }),
      },
    ],
  };

  const isAligned = alignmentStatus === 'aligned';
  const needsCalibration = !sensorUnavailable && accuracy !== null && accuracy <= 1;
  const displayLocationName = userLocationName || 'Your Location';

  let cueText = 'Hold your phone flat to align';
  if (sensorUnavailable) {
    cueText = roundedBearing != null
      ? `Face ${roundedBearing}° ${bearingCardinal} manually`
      : 'Compass unavailable';
  } else if (!hasLocation) {
    cueText = 'Waiting for your location…';
  } else if (alignmentStatus === 'aligned') {
    cueText = 'Aligned with Qibla';
  } else if (alignmentStatus === 'left' && delta != null) {
    cueText = `Turn left ${Math.abs(Math.round(delta))}°`;
  } else if (alignmentStatus === 'right' && delta != null) {
    cueText = `Turn right ${Math.abs(Math.round(delta))}°`;
  }

  const isDark = theme.mode === 'dark';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          {navigation?.canGoBack?.() ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => navigation.goBack()}
              style={[
                styles.backButton,
                {
                  backgroundColor: theme.utilityCardBg,
                  borderColor: theme.utilityCardBorder,
                },
              ]}
            >
              <Ionicons name="chevron-back" size={20} color={theme.utilityCardText} />
            </TouchableOpacity>
          ) : (
            <View style={styles.headerSpacer} />
          )}

          <Text style={[styles.title, { color: theme.text }]}>Qibla</Text>

          <View style={styles.headerSpacer} />
        </View>

        {/* Hero Bearing Card */}
        <LinearGradient
          colors={theme.prayerCardGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroTopRow}>
            <Text style={styles.heroEyebrow}>QIBLA BEARING</Text>
            <View style={[styles.bearingPill, { backgroundColor: theme.prayerCardActiveBg }]}>
              <MaterialCommunityIcons name="compass-rose" size={14} color="#FFFFFF" />
              <Text testID="qibla-bearing-pill" style={styles.bearingPillText}>
                {roundedBearing != null ? `${roundedBearing}° ${bearingCardinal}` : '--°'}
              </Text>
            </View>
          </View>

          <Text style={styles.heroValue}>
            {roundedBearing != null ? `${roundedBearing}°` : '--°'}
          </Text>
          <Text style={styles.heroSubtitle}>
            From true north toward Makkah
          </Text>
        </LinearGradient>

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

        {/* Location & Accuracy Card */}
        <View
          style={[
            styles.locationCard,
            {
              backgroundColor: theme.utilityCardBg,
              borderColor: theme.utilityCardBorder,
            },
          ]}
        >
          <View style={styles.locationRow}>
            <View style={styles.locationInfo}>
              <Ionicons name="location-sharp" size={18} color={theme.brandEmerald} />
              <View style={styles.locationTextWrap}>
                <Text style={[styles.locationLabel, { color: theme.subText }]}>
                  Your Location
                </Text>
                <Text
                  testID="qibla-location-name"
                  style={[styles.locationName, { color: theme.utilityCardText }]}
                  numberOfLines={1}
                >
                  {displayLocationName}
                </Text>
              </View>
            </View>

            {!sensorUnavailable && accuracy !== null && (
              <View
                testID="qibla-accuracy-badge"
                style={[
                  styles.accuracyBadge,
                  {
                    backgroundColor: needsCalibration
                      ? (isDark ? '#3F2D12' : '#FEF3C7')
                      : (isDark ? 'rgba(14,137,83,0.22)' : '#FFFFFF'),
                    borderColor: needsCalibration
                      ? (isDark ? '#92400E' : '#F59E0B')
                      : theme.brandEmerald,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.accuracyBadgeText,
                    {
                      color: needsCalibration
                        ? (isDark ? '#FBBF24' : '#B45309')
                        : theme.brandEmerald,
                    },
                  ]}
                >
                  {needsCalibration ? 'Low Accuracy' : 'High Accuracy'}
                </Text>
              </View>
            )}
          </View>

          {needsCalibration && (
            <View testID="qibla-calibration-tip" style={styles.calibrationTip}>
              <Ionicons
                name="refresh-circle-outline"
                size={16}
                color={isDark ? '#FBBF24' : '#B45309'}
              />
              <Text
                style={[
                  styles.calibrationTipText,
                  { color: isDark ? '#FDE68A' : '#92400E' },
                ]}
              >
                Move your phone in a gentle figure-8 motion to calibrate the compass.
              </Text>
            </View>
          )}
        </View>

        {/* Compass Dial */}
        <View style={styles.compassSection}>
          <View
            style={[
              styles.compassOuterRing,
              {
                backgroundColor: theme.card,
                borderColor: isAligned ? theme.brandEmerald : theme.utilityCardBorder,
              },
            ]}
          >
            <View
              style={[
                styles.compassInnerRing,
                {
                  backgroundColor: theme.utilityCardBg,
                  borderColor: theme.utilityCardBorder,
                },
              ]}
            >
              <Text style={[styles.cardinal, styles.cardinalN, { color: theme.brandEmerald }]}>
                N
              </Text>
              <Text style={[styles.cardinal, styles.cardinalE, { color: theme.subText }]}>
                E
              </Text>
              <Text style={[styles.cardinal, styles.cardinalS, { color: theme.subText }]}>
                S
              </Text>
              <Text style={[styles.cardinal, styles.cardinalW, { color: theme.subText }]}>
                W
              </Text>

              <Animated.View
                testID="qibla-compass-needle"
                style={[styles.needleContainer, animatedNeedleStyle]}
              >
                <View style={styles.needleTipWrap}>
                  <MaterialCommunityIcons
                    name="arrow-up-bold"
                    size={40}
                    color={isAligned ? theme.brandEmerald : theme.brandForestInk}
                  />
                  <View
                    style={[
                      styles.needleShaft,
                      {
                        backgroundColor: isAligned ? theme.brandEmerald : theme.brandForestInk,
                      },
                    ]}
                  />
                </View>
                <View style={styles.needleTail} />
              </Animated.View>

              <View
                style={[
                  styles.centerHub,
                  {
                    backgroundColor: isAligned ? theme.brandEmerald : theme.brandForestInk,
                    borderColor: theme.card,
                  },
                ]}
              >
                <MaterialCommunityIcons name="cube" size={16} color="#FFFFFF" />
              </View>
            </View>
          </View>

          {/* Alignment Cue Pill */}
          <View
            testID="qibla-cue-pill"
            style={[
              styles.cuePill,
              {
                backgroundColor: isAligned
                  ? theme.brandEmerald
                  : theme.utilityCardBg,
                borderColor: isAligned
                  ? theme.brandEmerald
                  : theme.utilityCardBorder,
              },
            ]}
          >
            <Ionicons
              name={
                isAligned
                  ? 'checkmark-circle'
                  : sensorUnavailable
                    ? 'compass-outline'
                    : alignmentStatus === 'left'
                      ? 'arrow-back-circle'
                      : alignmentStatus === 'right'
                        ? 'arrow-forward-circle'
                        : 'navigate-outline'
              }
              size={20}
              color={isAligned ? '#FFFFFF' : theme.brandForestInk}
            />
            <Text
              style={[
                styles.cuePillText,
                {
                  color: isAligned ? '#FFFFFF' : theme.utilityCardText,
                },
              ]}
            >
              {cueText}
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 36,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: {
    width: 38,
  },
  title: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 20,
    letterSpacing: -0.3,
  },
  heroCard: {
    borderRadius: 22,
    padding: 20,
    marginTop: 4,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroEyebrow: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
    letterSpacing: 1.2,
    color: 'rgba(255,255,255,0.8)',
  },
  bearingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  bearingPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
    color: '#FFFFFF',
  },
  heroValue: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 40,
    color: '#FFFFFF',
    marginTop: 10,
  },
  heroSubtitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 4,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 14,
  },
  bannerText: {
    flex: 1,
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    lineHeight: 17,
  },
  locationCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    marginTop: 14,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  locationInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  locationTextWrap: {
    flex: 1,
  },
  locationLabel: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
  },
  locationName: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 14,
    marginTop: 2,
  },
  accuracyBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  accuracyBadgeText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
  },
  calibrationTip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(11,46,32,0.12)',
  },
  calibrationTipText: {
    flex: 1,
    fontFamily: 'Syne-Bold',
    fontSize: 11,
    lineHeight: 16,
  },
  compassSection: {
    alignItems: 'center',
    marginTop: 28,
  },
  compassOuterRing: {
    width: 268,
    height: 268,
    borderRadius: 134,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B2E20',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  compassInnerRing: {
    width: 236,
    height: 236,
    borderRadius: 118,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cardinal: {
    position: 'absolute',
    fontFamily: 'Unbounded-Bold',
    fontSize: 14,
  },
  cardinalN: {
    top: 12,
  },
  cardinalE: {
    right: 16,
  },
  cardinalS: {
    bottom: 12,
  },
  cardinalW: {
    left: 16,
  },
  needleContainer: {
    width: 48,
    height: 176,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  needleTipWrap: {
    alignItems: 'center',
  },
  needleShaft: {
    width: 6,
    height: 52,
    borderRadius: 3,
    marginTop: -12,
  },
  needleTail: {
    width: 4,
    height: 44,
    borderRadius: 2,
    backgroundColor: 'rgba(11,46,32,0.18)',
    marginTop: 18,
  },
  centerHub: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 24,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  cuePillText: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 13,
  },
});
