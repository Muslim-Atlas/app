import React, { useContext, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { MosqueContext } from '../context/MosqueContext';
import { usePrayerSettings } from '../context/PrayerSettingsContext';
import { usePrayerTracker } from '../context/PrayerTrackerContext';
import { calculatePrayerTimes } from '../utils/prayerEngine';
import {
  COURTYARD_THEMES,
  FARD_PRAYERS,
  PRAYER_STATUSES,
  TIMING_ZONES,
  TRACKER_MODES,
  calculateDailyScore,
  diffDays,
  getCountdownGradientColors,
  getCourtyardStage,
  getCourtyardThemeForDate,
  getDotPositionRatio,
  getFiveDayWindow,
  getLocalDateKey,
  getPrayerWindows,
  getSunnahMetaForPrayer,
  getTimingZoneFromTime,
  getUrgentPrayer,
  hasPrayerSunnah,
  isPrayerInFuture,
  minutesToTime,
  normalizeMinutesInWindow,
  resolveWindowBounds,
  timeToMinutes,
} from '../utils/prayerTracker';

const DEFAULT_COORDS = { latitude: 51.5074, longitude: -0.1278 };
const SCATTER_HEIGHT = 136;
const DOT_SIZE = 15;

// Static require map for all 12 shadow-free 5-section architectural Courtyard PNGs (Stage 0 sketch -> Stage 5 complete)
const COURTYARD_IMAGES = {
  minA: [
    require('../../assets/courtyard/courtyard_minA_s0_transparent.png'),
    require('../../assets/courtyard/courtyard_minA_s1_transparent.png'),
    require('../../assets/courtyard/courtyard_minA_s2_transparent.png'),
    require('../../assets/courtyard/courtyard_minA_s3_transparent.png'),
    require('../../assets/courtyard/courtyard_minA_s4_transparent.png'),
    require('../../assets/courtyard/courtyard_minA_s5_transparent.png'),
  ],
  minB: [
    require('../../assets/courtyard/courtyard_minB_s0_transparent.png'),
    require('../../assets/courtyard/courtyard_minB_s1_transparent.png'),
    require('../../assets/courtyard/courtyard_minB_s2_transparent.png'),
    require('../../assets/courtyard/courtyard_minB_s3_transparent.png'),
    require('../../assets/courtyard/courtyard_minB_s4_transparent.png'),
    require('../../assets/courtyard/courtyard_minB_s5_transparent.png'),
  ],
};

const STATUS_VISUALS = {
  [PRAYER_STATUSES.IN_JAMAAH]: {
    label: 'In Masjid',
    subtitle: 'Mosque congregation',
    bg: '#0E6B4E',
    dotFill: '#0E6B4E',
    iconSet: 'mci',
    iconName: 'mosque',
  },
  [PRAYER_STATUSES.ON_TIME]: {
    label: 'On Time',
    subtitle: 'Within prayer window',
    bg: '#15803D',
    dotFill: '#15803D',
    iconSet: 'ion',
    iconName: 'checkmark-circle-outline',
  },
  [PRAYER_STATUSES.LATE_QADA]: {
    label: 'Late (Qada)',
    subtitle: 'Made up after window',
    bg: '#B45309',
    dotFill: '#B45309',
    iconSet: 'mci',
    iconName: 'history',
  },
  [PRAYER_STATUSES.MISSED]: {
    label: 'Missed',
    subtitle: 'Not prayed',
    bg: '#BA1A1A',
    dotFill: '#BA1A1A',
    iconSet: 'ion',
    iconName: 'close-circle-outline',
  },
  [PRAYER_STATUSES.EXCUSED_TRAVEL]: {
    label: 'Exempt',
    subtitle: 'Streak preserved',
    bg: '#6B7280',
    dotFill: '#6B7280',
    iconSet: 'ion',
    iconName: 'shield-checkmark-outline',
  },
};

const parseTimeToDate = (timeStr, baseDate = new Date()) => {
  if (!timeStr || !String(timeStr).includes(':')) return null;
  const clean = String(timeStr).split(' ')[0];
  const [hStr, mStr] = clean.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const dt = new Date(baseDate);
  dt.setHours(h, m, 0, 0);
  return dt;
};

const getActivePrayerWindow = (times, now = new Date(), tomorrowTimes = null) => {
  const ordered = FARD_PRAYERS.map((name) => ({
    name,
    startTime: parseTimeToDate(times[name], now),
  })).filter((item) => item.startTime);

  if (ordered.length === 0) return null;

  for (let i = 0; i < ordered.length; i += 1) {
    const current = ordered[i];
    const next = ordered[i + 1];
    let endTime;
    if (next) {
      endTime = next.startTime;
    } else {
      const tomorrowBase = new Date(now);
      tomorrowBase.setDate(tomorrowBase.getDate() + 1);
      endTime =
        (tomorrowTimes?.Fajr && parseTimeToDate(tomorrowTimes.Fajr, tomorrowBase)) ||
        new Date(ordered[0].startTime.getTime() + 24 * 60 * 60 * 1000);
    }

    if (now >= current.startTime && now < endTime) {
      return { name: current.name, startTime: current.startTime, endTime };
    }
  }

  return null;
};

const getNextPrayerCountdown = (times, now, tomorrowTimes = null) => {
  if (!times) return null;

  const currentMins = now.getHours() * 60 + now.getMinutes();
  const schedule = [
    { name: 'Fajr', mins: timeToMinutes(times.Fajr) },
    { name: 'Dhuhr', mins: timeToMinutes(times.Dhuhr) },
    { name: 'Asr', mins: timeToMinutes(times.Asr) },
    { name: 'Maghrib', mins: timeToMinutes(times.Maghrib) },
    { name: 'Isha', mins: timeToMinutes(times.Isha) },
  ];

  let next = schedule.find((item) => currentMins < item.mins);
  let isTomorrow = false;
  if (!next) {
    const tomorrowFajrMins = tomorrowTimes?.Fajr
      ? timeToMinutes(tomorrowTimes.Fajr)
      : schedule[0].mins;
    next = { name: 'Fajr', mins: tomorrowFajrMins };
    isTomorrow = true;
  }

  const target = new Date(now);
  target.setHours(Math.floor(next.mins / 60), next.mins % 60, 0, 0);
  if (isTomorrow) {
    target.setDate(target.getDate() + 1);
  }

  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) return null;

  const diffSecs = Math.floor(diffMs / 1000);
  const pad = (num) => String(num).padStart(2, '0');

  return {
    nextName: next.name,
    diffSecs,
    hours: pad(Math.floor(diffSecs / 3600)),
    mins: pad(Math.floor((diffSecs % 3600) / 60)),
    secs: pad(diffSecs % 60),
  };
};

const formatHeaderDate = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  const dateObj = new Date(year, month - 1, day, 12, 0, 0);
  const weekday = dateObj.toLocaleDateString('en-GB', { weekday: 'short' });
  const monthShort = dateObj.toLocaleDateString('en-GB', { month: 'short' });
  return `${weekday}, ${day} ${monthShort}`;
};

const pad2 = (n) => String(n).padStart(2, '0');

const renderStatusGlyph = (status, size, color) => {
  const visual = status ? STATUS_VISUALS[status] : null;
  if (!visual) {
    return <Ionicons name="add" size={size} color={color} />;
  }
  if (visual.iconSet === 'mci') {
    return <MaterialCommunityIcons name={visual.iconName} size={size} color={color} />;
  }
  return <Ionicons name={visual.iconName} size={size} color={color} />;
};

export default function PrayerTrackerScreen({
  navigation,
  latitude,
  longitude,
  now: nowProp,
}) {
  const { theme } = useTheme();
  const mosqueContext = useContext(MosqueContext);
  const {
    asrMethod,
    prayerOffsets,
    calculationMethod,
    highLatitudeRule,
  } = usePrayerSettings() || {};
  const {
    selectedDate,
    setSelectedDate,
    trackerMode = TRACKER_MODES.NORMAL,
    setTrackerMode,
    applyExcusedDay,
    getDayLog,
    getDailySummary,
    getStreak,
    setPrayerStatus,
  } = usePrayerTracker();

  const [liveTime, setLiveTime] = useState(() => nowProp || new Date());
  const [pageOffset, setPageOffset] = useState(0);
  const [themeOverrideKey, setThemeOverrideKey] = useState(null);

  // Modal state: single modal for Log Prayer <-> On Time Drum Picker to avoid nested Modal issues on iOS
  const [activePrayer, setActivePrayer] = useState(null);
  const [modalStep, setModalStep] = useState('log'); // 'log' | 'ontime'
  const [drumMins, setDrumMins] = useState(14 * 60 + 3);
  const [modeModalVisible, setModeModalVisible] = useState(false);
  const [modeSaving, setModeSaving] = useState(false);
  const [modeError, setModeError] = useState(null);
  const [confirmExcusedOverwrite, setConfirmExcusedOverwrite] = useState(false);

  useEffect(() => {
    if (nowProp) {
      setLiveTime(nowProp);
      return undefined;
    }
    const timer = setInterval(() => {
      setLiveTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, [nowProp]);

  const now = nowProp || liveTime;
  const activeLat =
    latitude ?? mosqueContext?.userLocation?.coords?.latitude ?? DEFAULT_COORDS.latitude;
  const activeLng =
    longitude ?? mosqueContext?.userLocation?.coords?.longitude ?? DEFAULT_COORDS.longitude;

  const todayKey = getLocalDateKey(now);
  const isToday = selectedDate === todayKey;

  // Keep 5-day pagination aligned if selectedDate moves outside visible page
  useEffect(() => {
    const daysBehindToday = diffDays(selectedDate, todayKey);
    if (daysBehindToday >= 0) {
      const neededPage = -Math.floor(daysBehindToday / 5);
      setPageOffset((prev) => (prev === neededPage ? prev : neededPage));
    }
  }, [selectedDate, todayKey]);

  const prayerCalcOptions = useMemo(
    () => ({
      asrMethod,
      prayerOffsets,
      calculationMethod,
      highLatitudeRule,
    }),
    [asrMethod, prayerOffsets, calculationMethod, highLatitudeRule]
  );

  const prayerTimes = useMemo(
    () => calculatePrayerTimes(activeLat, activeLng, now, prayerCalcOptions),
    [activeLat, activeLng, now, prayerCalcOptions]
  );

  const tomorrowPrayerTimes = useMemo(() => {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return calculatePrayerTimes(activeLat, activeLng, tomorrow, prayerCalcOptions);
  }, [activeLat, activeLng, now, prayerCalcOptions]);

  const prayerWindows = useMemo(
    () => getPrayerWindows(prayerTimes, trackerMode),
    [prayerTimes, trackerMode]
  );

  const dayLog = getDayLog(selectedDate);
  const summary = getDailySummary(selectedDate);
  const score = useMemo(() => calculateDailyScore(dayLog), [dayLog]);
  const streak = getStreak(selectedDate);
  const courtyardStage = useMemo(() => getCourtyardStage(dayLog), [dayLog]);

  const defaultCourtyardTheme = useMemo(
    () => getCourtyardThemeForDate(selectedDate),
    [selectedDate]
  );
  const courtyardTheme = useMemo(() => {
    if (!themeOverrideKey) return defaultCourtyardTheme;
    return COURTYARD_THEMES.find((t) => t.key === themeOverrideKey) || defaultCourtyardTheme;
  }, [themeOverrideKey, defaultCourtyardTheme]);

  const courtyardSource = COURTYARD_IMAGES[courtyardTheme.key][courtyardStage] || COURTYARD_IMAGES.minA[0];

  const countdown = useMemo(
    () => getNextPrayerCountdown(prayerTimes, now, tomorrowPrayerTimes),
    [prayerTimes, now, tomorrowPrayerTimes]
  );

  const activeWindow = useMemo(
    () => (isToday ? getActivePrayerWindow(prayerTimes, now, tomorrowPrayerTimes) : null),
    [isToday, prayerTimes, now, tomorrowPrayerTimes]
  );

  const urgentPrayer = useMemo(() => {
    if (!activeWindow) return null;
    return getUrgentPrayer(
      {
        name: activeWindow.name,
        endTime: activeWindow.endTime,
        status: dayLog.fard?.[activeWindow.name],
      },
      now
    );
  }, [activeWindow, dayLog.fard, now]);

  const fiveDays = useMemo(
    () => getFiveDayWindow(todayKey, pageOffset),
    [todayKey, pageOffset]
  );

  const isDark = theme.mode === 'dark';
  const styles = useMemo(() => createStyles(isDark), [isDark]);

  const modePillLabel =
    trackerMode === TRACKER_MODES.TRAVEL
      ? 'Qasr'
      : trackerMode === TRACKER_MODES.EXCUSED
        ? 'Paused'
        : 'Mode';

  const handleOpenLogModal = (prayer) => {
    if (isPrayerInFuture(prayer, selectedDate, todayKey, prayerTimes, now, trackerMode)) {
      return;
    }
    setActivePrayer(prayer);
    setModalStep('log');
  };

  const handleClosePrayerModal = () => {
    setActivePrayer(null);
    setModalStep('log');
  };

  const handleSelectFardStatus = async (status) => {
    if (!activePrayer) return;
    await setPrayerStatus(selectedDate, 'fard', activePrayer, status, null, null);
    handleClosePrayerModal();
  };

  const handleOpenOntimePicker = () => {
    if (!activePrayer) return;
    const win = prayerWindows[activePrayer];
    const { startM, endM } = resolveWindowBounds(win.start, win.end);
    const existingTime = dayLog.fardLoggedTime?.[activePrayer];
    let initialM = startM;
    if (existingTime) {
      initialM = normalizeMinutesInWindow(existingTime, startM, endM);
    } else if (isToday) {
      const nowMinus5 = now.getHours() * 60 + now.getMinutes() - 5;
      const candidateM =
        endM > 1440 && nowMinus5 < startM && nowMinus5 + 1440 <= endM
          ? nowMinus5 + 1440
          : nowMinus5;
      if (candidateM >= startM && candidateM <= endM) {
        initialM = candidateM;
      }
    }
    setDrumMins(initialM);
    setModalStep('ontime');
  };

  const activePrayerWindow = activePrayer ? prayerWindows[activePrayer] : null;
  const activeBounds = activePrayerWindow
    ? resolveWindowBounds(activePrayerWindow.start, activePrayerWindow.end)
    : { startM: 0, endM: 1439, isOvernight: false };
  const activeStartM = activeBounds.startM;
  const activeEndM = activeBounds.endM;

  const clampToActiveWindow = (mins) => Math.max(activeStartM, Math.min(activeEndM, mins));

  const handleStepHour = (delta) => {
    setDrumMins((prev) => clampToActiveWindow(prev + delta * 60));
  };

  const handleStepMin = (delta) => {
    setDrumMins((prev) => clampToActiveWindow(prev + delta));
  };

  const handleConfirmOntime = async () => {
    if (!activePrayer || !activePrayerWindow) return;
    const loggedTime = minutesToTime(drumMins);
    const zone = getTimingZoneFromTime(
      loggedTime,
      activePrayerWindow.start,
      activePrayerWindow.end
    );
    await setPrayerStatus(selectedDate, 'fard', activePrayer, PRAYER_STATUSES.ON_TIME, zone, loggedTime);
    handleClosePrayerModal();
  };

  const handleOntimeUnknown = async () => {
    if (!activePrayer) return;
    await setPrayerStatus(
      selectedDate,
      'fard',
      activePrayer,
      PRAYER_STATUSES.ON_TIME,
      TIMING_ZONES.MID,
      null
    );
    handleClosePrayerModal();
  };

  const handleToggleSunnahPrayer = async () => {
    if (!activePrayer) return;
    const meta = getSunnahMetaForPrayer(activePrayer);
    if (!meta) return;
    const currentlyLogged = meta.keys.some((k) => Boolean(dayLog.sunnah?.[k]));
    const nextStatus = currentlyLogged ? null : PRAYER_STATUSES.ON_TIME;
    for (const key of meta.keys) {
      await setPrayerStatus(selectedDate, 'sunnah', key, nextStatus);
    }
  };

  const handleToggleWitr = async () => {
    const currentlyLogged = Boolean(dayLog.witr);
    await setPrayerStatus(
      selectedDate,
      'witr',
      'Witr',
      currentlyLogged ? null : PRAYER_STATUSES.ON_TIME
    );
  };

  const handleToggleTahajjud = async () => {
    const currentlyLogged = Boolean(dayLog.sunnah?.Tahajjud);
    await setPrayerStatus(
      selectedDate,
      'sunnah',
      'Tahajjud',
      currentlyLogged ? null : PRAYER_STATUSES.ON_TIME
    );
  };

  const recordedFardForSelectedDay = useMemo(
    () =>
      FARD_PRAYERS.filter((prayer) => {
        const st = dayLog.fard?.[prayer];
        return Boolean(st && st !== PRAYER_STATUSES.EXCUSED_TRAVEL);
      }),
    [dayLog.fard]
  );

  const excusedDateLabel = isToday ? 'today' : formatHeaderDate(selectedDate);

  const handleOpenModeModal = () => {
    setModeError(null);
    setConfirmExcusedOverwrite(false);
    setModeModalVisible(true);
  };

  const handleCloseModeModal = () => {
    if (modeSaving) return;
    setModeError(null);
    setConfirmExcusedOverwrite(false);
    setModeModalVisible(false);
  };

  const handleToggleTravelMode = async () => {
    if (modeSaving) return;
    const nextMode =
      trackerMode === TRACKER_MODES.TRAVEL ? TRACKER_MODES.NORMAL : TRACKER_MODES.TRAVEL;
    setModeSaving(true);
    setModeError(null);
    setConfirmExcusedOverwrite(false);
    try {
      await setTrackerMode?.(nextMode);
      setModeModalVisible(false);
    } catch {
      setModeError('Could not save Travel mode. Please try again.');
    } finally {
      setModeSaving(false);
    }
  };

  const commitExcusedMode = async () => {
    if (modeSaving) return;
    setModeSaving(true);
    setModeError(null);
    try {
      if (trackerMode === TRACKER_MODES.EXCUSED) {
        await setTrackerMode?.(TRACKER_MODES.NORMAL);
      } else if (applyExcusedDay) {
        await applyExcusedDay(selectedDate);
      } else {
        await setTrackerMode?.(TRACKER_MODES.EXCUSED);
      }
      setConfirmExcusedOverwrite(false);
      setModeModalVisible(false);
    } catch {
      setModeError('Could not update Excused Pause. Please try again.');
    } finally {
      setModeSaving(false);
    }
  };

  const handleToggleExcusedMode = async () => {
    if (modeSaving) return;
    if (trackerMode !== TRACKER_MODES.EXCUSED && recordedFardForSelectedDay.length > 0) {
      setModeError(null);
      setConfirmExcusedOverwrite(true);
      return;
    }
    await commitExcusedMode();
  };

  const handleCycleCourtyardTheme = () => {
    const nextTheme =
      courtyardTheme.key === COURTYARD_THEMES[0].key
        ? COURTYARD_THEMES[1].key
        : COURTYARD_THEMES[0].key;
    setThemeOverrideKey(nextTheme);
  };

  const rawDrumHour = Math.floor(drumMins / 60);
  const drumHour = ((rawDrumHour % 24) + 24) % 24;
  const drumMinute = drumMins % 60;
  const startHour = Math.floor(activeStartM / 60);
  const endHour = Math.floor(activeEndM / 60);
  const prevHourText = rawDrumHour > startHour ? pad2((((rawDrumHour - 1) % 24) + 24) % 24) : '—';
  const nextHourText = rawDrumHour < endHour ? pad2((((rawDrumHour + 1) % 24) + 24) % 24) : '—';
  const prevMinText = pad2((drumMinute - 5 + 60) % 60);
  const nextMinText = pad2((drumMinute + 5) % 60);

  const activeSunnahMeta = activePrayer ? getSunnahMetaForPrayer(activePrayer) : null;
  const activeSunnahLogged = activeSunnahMeta
    ? activeSunnahMeta.keys.some((k) => Boolean(dayLog.sunnah?.[k]))
    : false;
  const activeStatus = activePrayer ? dayLog.fard?.[activePrayer] : null;

  const courtyardTitle = isToday
    ? "Today's Courtyard"
    : `${formatHeaderDate(selectedDate)} Courtyard`;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Compact Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            {navigation?.canGoBack?.() ? (
              <TouchableOpacity
                onPress={() => navigation.goBack()}
                style={styles.backButton}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Ionicons
                  name="chevron-back"
                  size={20}
                  color={isDark ? '#FAF9F6' : '#0B2E20'}
                />
              </TouchableOpacity>
            ) : null}
            <Text style={styles.headerTitle} numberOfLines={1}>
              Prayer Tracker
            </Text>
          </View>

          <TouchableOpacity
            testID="tracker-mode-btn"
            style={[
              styles.modePill,
              trackerMode !== TRACKER_MODES.NORMAL && styles.modePillActive,
            ]}
            onPress={handleOpenModeModal}
            accessibilityRole="button"
            accessibilityLabel="Open Travel and Excused Pause Menu"
          >
            <Ionicons
              name="options-outline"
              size={14}
              color={
                trackerMode !== TRACKER_MODES.NORMAL
                  ? isDark
                    ? '#55BF83'
                    : '#0E6B4E'
                  : isDark
                    ? '#A4ABA5'
                    : '#3E4A41'
              }
            />
            <Text
              style={[
                styles.modePillText,
                trackerMode !== TRACKER_MODES.NORMAL && styles.modePillTextActive,
              ]}
              testID="tracker-mode-label"
            >
              {modePillLabel}
            </Text>
          </TouchableOpacity>
        </View>

        {/* 2. Hero Strip: Dark Botanical Emerald Countdown Pill + Warm Golden Streak Card */}
        <View style={styles.heroRow}>
          {countdown ? (
            <LinearGradient
              colors={getCountdownGradientColors(countdown.diffSecs)}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.countdownPill}
              testID="tracker-countdown-pill"
            >
              <View style={styles.countdownTitleCol}>
                <Text
                  style={styles.countdownPrayerName}
                  testID="tracker-countdown-next-prayer"
                  numberOfLines={1}
                >
                  {countdown.nextName}
                </Text>
                <Text style={styles.countdownSubLabel} numberOfLines={1}>
                  starts in
                </Text>
              </View>

              <View style={styles.countdownCirclesRow}>
                {[
                  { value: countdown.hours, unit: 'HRS' },
                  { value: countdown.mins, unit: 'MIN' },
                  { value: countdown.secs, unit: 'SEC' },
                ].map((unitItem) => (
                  <View key={unitItem.unit} style={styles.countdownUnitCol}>
                    <View style={styles.countdownCircle}>
                      <Text style={styles.countdownDigits}>{unitItem.value}</Text>
                    </View>
                    <Text style={styles.countdownUnitLabel}>{unitItem.unit}</Text>
                  </View>
                ))}
              </View>
            </LinearGradient>
          ) : null}

          <LinearGradient
            colors={
              isDark
                ? ['#2A2111', '#3A2A10', '#4A3512']
                : ['#FFFDF5', '#FEF3C7', '#FDE68A']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.streakCard}
            testID="streak-pill"
          >
            <View style={styles.streakTopRow}>
              <LinearGradient
                colors={['#F59E0B', '#D97706']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.streakFlameCircle}
              >
                <Ionicons name="flame" size={16} color="#FFFFFF" />
              </LinearGradient>

              <View style={styles.streakCountCol}>
                <Text style={styles.streakCountNum} testID="streak-count-num">
                  {streak}
                </Text>
                <Text style={styles.streakCountLabel}>DAYS</Text>
              </View>
            </View>

            <View style={styles.streakDotsRow} testID="streak-progress-dots">
              {FARD_PRAYERS.map((prayer, idx) => {
                const filled = idx < summary.fardStreakSafeCount;
                return (
                  <View
                    key={`sdot-${prayer}`}
                    style={[
                      styles.streakDot,
                      filled ? styles.streakDotFilled : styles.streakDotEmpty,
                    ]}
                  />
                );
              })}
            </View>
          </LinearGradient>
        </View>

        {/* 3. Card 2: PRAYER SCORE Atmospheric Gradient Scatter Card */}
        <View style={styles.card} testID="prayer-score-card">
          <View style={styles.scoreHeaderRow}>
            <View style={styles.scoreTitleWrap}>
              <Text style={styles.scoreTitle}>PRAYER SCORE</Text>
              <Text style={styles.scoreDate} testID="header-date-label">
                {formatHeaderDate(selectedDate)}
              </Text>
            </View>
            <View style={styles.scoreValueWrap}>
              <Text style={styles.scoreNum} testID="prayer-score-value">
                {score.totalScore}
              </Text>
              <Text style={styles.scoreOutOf}> / 100</Text>
            </View>
          </View>

          {urgentPrayer ? (
            <View style={styles.urgencyBanner} testID="urgency-banner">
              <Ionicons
                name="alert-circle"
                size={14}
                color={isDark ? '#FDE68A' : '#92400E'}
              />
              <Text style={styles.urgencyBannerText}>
                {`${urgentPrayer.name} ends in ${urgentPrayer.minutesRemaining}m`}
              </Text>
            </View>
          ) : null}

          <View style={styles.scatterWrap} testID="prayer-scatter-graph">
            <LinearGradient
              colors={
                isDark
                  ? [
                      'rgba(85, 191, 131, 0.26)',
                      'rgba(21, 128, 61, 0.14)',
                      'rgba(25, 28, 31, 0.36)',
                      'rgba(245, 158, 11, 0.18)',
                      'rgba(186, 26, 26, 0.14)',
                    ]
                  : [
                      'rgba(14, 107, 78, 0.24)',
                      '#EDF6F0',
                      '#F5FAF7',
                      'rgba(245, 158, 11, 0.18)',
                      'rgba(186, 26, 26, 0.08)',
                    ]
              }
              locations={[0, 0.28, 0.54, 0.80, 1]}
              style={styles.scatterCanvas}
            >
              {/* Subtle horizontal dashed threshold lines */}
              <View style={[styles.scatterThresholdLine, { top: 36 }]} />
              <View style={[styles.scatterThresholdLineSubtle, { top: 88 }]} />

              <View style={styles.scatterDotsRow}>
                {FARD_PRAYERS.map((prayer) => {
                  const status = dayLog.fard?.[prayer];
                  const timing = dayLog.fardTiming?.[prayer];
                  const loggedTime = dayLog.fardLoggedTime?.[prayer];
                  const ratio = getDotPositionRatio(
                    status,
                    timing,
                    loggedTime,
                    prayerWindows[prayer]
                  );
                  const topOffset = Math.round(
                    ratio * (SCATTER_HEIGHT - DOT_SIZE - 12) + 6
                  );
                  const visual = status ? STATUS_VISUALS[status] : null;
                  const isUnlogged = !status;
                  const isFuture = isPrayerInFuture(prayer, selectedDate, todayKey, prayerTimes, now, trackerMode);

                  return (
                    <Pressable
                      key={`scatter-${prayer}`}
                      style={[styles.scatterCol, isFuture && styles.fardFuture]}
                      onPress={() => handleOpenLogModal(prayer)}
                      disabled={isFuture}
                      accessibilityRole="button"
                      accessibilityLabel={`${prayer} timing dot`}
                      accessibilityState={{ disabled: isFuture }}
                    >
                      <View
                        key={`${prayer}-${isUnlogged ? 'unlogged' : 'logged'}`}
                        testID={`scatter-dot-${prayer}`}
                        style={[
                          styles.scatterDot,
                          { top: topOffset },
                          isUnlogged
                            ? styles.scatterDotUnlogged
                            : {
                                backgroundColor: visual.dotFill,
                                borderColor: isDark ? '#191C1F' : '#FFFFFF',
                                borderStyle: 'solid',
                              },
                        ]}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </LinearGradient>

            <View style={styles.scatterLabelsRow}>
              {FARD_PRAYERS.map((prayer) => {
                const isActivePrayer = activeWindow?.name === prayer;
                return (
                  <Text
                    key={`xlabel-${prayer}`}
                    style={[
                      styles.scatterLabel,
                      isActivePrayer && styles.scatterLabelActive,
                    ]}
                    numberOfLines={1}
                  >
                    {prayer}
                  </Text>
                );
              })}
            </View>
          </View>
        </View>

        {/* 4. Card 3: 5-Day Glossy Glass Water Bowls Strip */}
        <View style={styles.waterStripCard} testID="five-day-water-strip">
          <TouchableOpacity
            testID="day-page-prev"
            style={styles.pageArrowBtn}
            onPress={() => setPageOffset((prev) => prev - 1)}
            accessibilityRole="button"
            accessibilityLabel="Previous 5 days"
          >
            <Ionicons
              name="chevron-back"
              size={16}
              color={isDark ? '#A4ABA5' : '#3E4A41'}
            />
          </TouchableOpacity>

          <View style={styles.waterBowlsRow}>
            {fiveDays.map((dayItem) => {
              const itemLog = getDayLog(dayItem.dateKey);
              const stageCount = getCourtyardStage(itemLog);
              const fillPct = Math.round((stageCount / 5) * 100);
              const isSelected = dayItem.dateKey === selectedDate;
              const lightNum = fillPct >= 55;

              return (
                <TouchableOpacity
                  key={dayItem.dateKey}
                  testID={`water-bowl-${dayItem.dateKey}`}
                  style={styles.waterBowlItem}
                  onPress={() => setSelectedDate?.(dayItem.dateKey)}
                  accessibilityRole="button"
                  accessibilityLabel={`${dayItem.shortLabel} ${dayItem.dayNum}, ${stageCount} of 5 prayers logged`}
                  accessibilityState={{ selected: isSelected }}
                >
                  <View
                    style={[
                      styles.waterBowlRing,
                      isSelected && styles.waterBowlRingActive,
                    ]}
                  >
                    <View style={styles.waterBowlGlass}>
                      {fillPct > 0 ? (
                        <LinearGradient
                          colors={isDark ? ['#55BF83', '#0E6B4E'] : ['#10B981', '#065F46']}
                          start={{ x: 0.5, y: 0 }}
                          end={{ x: 0.5, y: 1 }}
                          style={[styles.waterFill, { height: `${fillPct}%` }]}
                        >
                          {fillPct < 100 ? <View style={styles.waterMeniscus} /> : null}
                        </LinearGradient>
                      ) : null}

                      {/* Soft glass specular highlight */}
                      <View style={styles.waterGlossArc} />
                      <View style={styles.waterGlossDot} />

                      <Text
                        style={[
                          styles.waterDayNum,
                          lightNum ? styles.waterDayNumOnFill : styles.waterDayNumOnGlass,
                        ]}
                      >
                        {dayItem.dayNum}
                      </Text>
                    </View>
                  </View>

                  <Text
                    style={[
                      styles.waterDayLabel,
                      isSelected && styles.waterDayLabelActive,
                    ]}
                    numberOfLines={1}
                  >
                    {dayItem.shortLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            testID="day-page-next"
            style={[styles.pageArrowBtn, pageOffset >= 0 && styles.pageArrowDisabled]}
            onPress={() => pageOffset < 0 && setPageOffset((prev) => Math.min(0, prev + 1))}
            disabled={pageOffset >= 0}
            accessibilityRole="button"
            accessibilityLabel="Next 5 days"
          >
            <Ionicons
              name="chevron-forward"
              size={16}
              color={isDark ? '#A4ABA5' : '#3E4A41'}
            />
          </TouchableOpacity>
        </View>

        {/* 5. Card 4: Today's Courtyard with Real 3D Transparent PNG Artwork */}
        <View style={styles.courtyardCard} testID="courtyard-card">
          <View style={styles.courtyardHeader}>
            <Text style={styles.courtyardTitle} testID="courtyard-title">
              {courtyardTitle}
            </Text>
            <TouchableOpacity
              testID="courtyard-theme-pill"
              style={styles.courtyardBadge}
              onPress={handleCycleCourtyardTheme}
              accessibilityRole="button"
              accessibilityLabel={`Courtyard style ${courtyardTheme.label}`}
            >
              <Text style={styles.courtyardBadgeText}>{courtyardTheme.label}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.courtyardStageWrap}>
            <Image
              testID="courtyard-artwork"
              source={courtyardSource}
              style={styles.courtyardImage}
              resizeMode="contain"
              accessibilityLabel={`${courtyardTheme.label} courtyard stage ${courtyardStage} of 5`}
            />
          </View>
        </View>

        {/* 6. Card 5: 5 Circular Fard Buttons + 2-Column Witr / Tahajjud Night Strip */}
        <View style={styles.fardCard} testID="daily-fard-card">
          <View style={styles.fardCirclesRow}>
            {FARD_PRAYERS.map((prayer) => {
              const status = dayLog.fard?.[prayer];
              const visual = status ? STATUS_VISUALS[status] : null;
              const showSunnahBadge = hasPrayerSunnah(dayLog, prayer);
              const isFuture = isPrayerInFuture(prayer, selectedDate, todayKey, prayerTimes, now, trackerMode);

              return (
                <TouchableOpacity
                  key={`fard-${prayer}`}
                  testID={`fard-circle-${prayer}`}
                  style={[styles.fardCircleItem, isFuture && styles.fardFuture]}
                  onPress={() => handleOpenLogModal(prayer)}
                  disabled={isFuture}
                  accessibilityRole="button"
                  accessibilityLabel={`Log ${prayer} prayer, ${visual ? visual.label : 'not logged'}`}
                  accessibilityState={{ disabled: isFuture }}
                >
                  <View style={styles.fardCircleWrap}>
                    <View
                      style={[
                        styles.fardCircle,
                        visual
                          ? { backgroundColor: visual.bg }
                          : styles.fardCircleUnlogged,
                      ]}
                    >
                      {renderStatusGlyph(
                        status,
                        visual ? 22 : 21,
                        visual ? '#FFFFFF' : isDark ? '#A4ABA5' : '#3E4A41'
                      )}
                    </View>

                    {showSunnahBadge ? (
                      <View
                        style={styles.sunnahCornerBadge}
                        testID={`sunnah-badge-${prayer}`}
                      >
                        <Text style={styles.sunnahCornerText}>S</Text>
                      </View>
                    ) : null}
                  </View>

                  <Text style={styles.fardCircleLabel} numberOfLines={1}>
                    {prayer}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.nightDivider} />

          <View style={styles.nightStripRow}>
            <TouchableOpacity
              testID="night-toggle-Witr"
              style={styles.nightStripLeft}
              onPress={handleToggleWitr}
              accessibilityRole="button"
              accessibilityLabel={summary.witrLogged ? 'Witr prayer, Logged' : 'Witr prayer'}
            >
              <View>
                <Text style={styles.nightTitle}>Witr</Text>
                {summary.witrLogged ? (
                  <Text
                    style={[styles.nightStatus, styles.nightStatusActive]}
                    testID="night-status-Witr"
                  >
                    Logged
                  </Text>
                ) : null}
              </View>
              <View
                style={[
                  styles.nightCheckCircle,
                  summary.witrLogged && styles.nightCheckCircleActive,
                ]}
              >
                {summary.witrLogged ? (
                  <Ionicons
                    name="checkmark"
                    size={15}
                    color={isDark ? '#002110' : '#FFFFFF'}
                  />
                ) : null}
              </View>
            </TouchableOpacity>

            <View style={styles.nightVerticalDivider} />

            <TouchableOpacity
              testID="night-toggle-Tahajjud"
              style={styles.nightStripRight}
              onPress={handleToggleTahajjud}
              accessibilityRole="button"
              accessibilityLabel={summary.tahajjudLogged ? 'Tahajjud prayer, Logged' : 'Tahajjud prayer'}
            >
              <View>
                <Text style={styles.nightTitle}>Tahajjud</Text>
                {summary.tahajjudLogged ? (
                  <Text
                    style={[styles.nightStatus, styles.nightStatusActive]}
                    testID="night-status-Tahajjud"
                  >
                    Logged
                  </Text>
                ) : null}
              </View>
              <View
                style={[
                  styles.nightCheckCircle,
                  summary.tahajjudLogged && styles.nightCheckCircleActive,
                ]}
              >
                {summary.tahajjudLogged ? (
                  <Ionicons
                    name="checkmark"
                    size={15}
                    color={isDark ? '#002110' : '#FFFFFF'}
                  />
                ) : null}
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* Modal 1 & Modal 2: Log <Prayer> Bottom Sheet -> On-Time Hour:Minute Drum Picker */}
      <Modal
        visible={Boolean(activePrayer)}
        transparent
        animationType="slide"
        onRequestClose={handleClosePrayerModal}
      >
        <Pressable style={styles.modalBackdrop} onPress={handleClosePrayerModal}>
          <Pressable
            style={styles.modalSheet}
            onPress={() => {}}
            testID={modalStep === 'log' ? 'log-prayer-modal' : 'ontime-drum-modal'}
          >
            <View style={styles.sheetHandle} />

            {modalStep === 'log' ? (
              <View style={styles.sheetBody}>
                {/* Modal 1 Header */}
                <View style={styles.sheetHeaderRow}>
                  <View>
                    <Text style={styles.sheetTitle} testID="log-modal-title">
                      {activePrayer ? `Log ${activePrayer}` : 'Log Prayer'}
                    </Text>
                    <Text style={styles.sheetSubtitle} testID="log-modal-window">
                      {activePrayerWindow
                        ? `Window · ${activePrayerWindow.start} - ${activePrayerWindow.end}`
                        : ''}
                    </Text>
                  </View>

                  <TouchableOpacity
                    testID="log-modal-close"
                    style={styles.sheetCloseBtn}
                    onPress={handleClosePrayerModal}
                    accessibilityRole="button"
                    accessibilityLabel="Close modal"
                  >
                    <Ionicons
                      name="close"
                      size={18}
                      color={isDark ? '#A4ABA5' : '#3E4A41'}
                    />
                  </TouchableOpacity>
                </View>

                {/* Simplified Sunnah Prayers Toggle Row (hidden for Asr) */}
                {activeSunnahMeta ? (
                  <View style={styles.rawatibCard} testID="sunnah-prayer-row">
                    <View style={styles.rawatibTextCol}>
                      <Text style={styles.rawatibTitle}>Sunnah Prayers</Text>
                      <Text style={styles.rawatibSubtitle} testID="sunnah-prayer-subtitle">
                        {activeSunnahMeta.label}
                      </Text>
                    </View>

                    <Switch
                      testID="sunnah-prayer-toggle"
                      value={activeSunnahLogged}
                      onValueChange={handleToggleSunnahPrayer}
                      trackColor={{
                        false: isDark ? '#2A2F35' : '#DCE2DC',
                        true: isDark ? '#55BF83' : '#0E6B4E',
                      }}
                      thumbColor="#FFFFFF"
                      accessibilityLabel={`Toggle Sunnah Prayers (${activeSunnahMeta.label})`}
                    />
                  </View>
                ) : null}

                {/* 2x3 Status Card Grid */}
                <View style={styles.statusGrid}>
                  <View style={styles.statusGridRow}>
                    <TouchableOpacity
                      testID="log-option-masjid"
                      style={[
                        styles.statusOptionCard,
                        activeStatus === PRAYER_STATUSES.IN_JAMAAH &&
                          styles.statusOptionSelectedEmerald,
                      ]}
                      onPress={() => handleSelectFardStatus(PRAYER_STATUSES.IN_JAMAAH)}
                      accessibilityRole="button"
                    >
                      <View style={[styles.optionIconCircle, { backgroundColor: '#0E6B4E' }]}>
                        <MaterialCommunityIcons name="mosque" size={18} color="#FFFFFF" />
                      </View>
                      <View style={styles.optionTextCol}>
                        <Text style={styles.optionTitle}>In Masjid</Text>
                        <Text style={styles.optionSubtitle}>Mosque congregation</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      testID="log-option-ontime"
                      style={[
                        styles.statusOptionCard,
                        activeStatus === PRAYER_STATUSES.ON_TIME &&
                          styles.statusOptionSelectedEmerald,
                      ]}
                      onPress={handleOpenOntimePicker}
                      accessibilityRole="button"
                    >
                      <View style={[styles.optionIconCircle, { backgroundColor: '#15803D' }]}>
                        <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
                      </View>
                      <View style={styles.optionTextCol}>
                        <Text style={styles.optionTitle}>On Time</Text>
                        <Text style={styles.optionSubtitle}>Within prayer window</Text>
                      </View>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.statusGridRow}>
                    <TouchableOpacity
                      testID="log-option-late"
                      style={[
                        styles.statusOptionCard,
                        activeStatus === PRAYER_STATUSES.LATE_QADA &&
                          styles.statusOptionSelectedAmber,
                      ]}
                      onPress={() => handleSelectFardStatus(PRAYER_STATUSES.LATE_QADA)}
                      accessibilityRole="button"
                    >
                      <View style={[styles.optionIconCircle, { backgroundColor: '#B45309' }]}>
                        <MaterialCommunityIcons name="history" size={19} color="#FFFFFF" />
                      </View>
                      <View style={styles.optionTextCol}>
                        <Text style={styles.optionTitle}>Late (Qada)</Text>
                        <Text style={styles.optionSubtitle}>Made up after window</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      testID="log-option-missed"
                      style={[
                        styles.statusOptionCard,
                        activeStatus === PRAYER_STATUSES.MISSED &&
                          styles.statusOptionSelectedCrimson,
                      ]}
                      onPress={() => handleSelectFardStatus(PRAYER_STATUSES.MISSED)}
                      accessibilityRole="button"
                    >
                      <View style={[styles.optionIconCircle, { backgroundColor: '#BA1A1A' }]}>
                        <Ionicons name="close-circle-outline" size={20} color="#FFFFFF" />
                      </View>
                      <View style={styles.optionTextCol}>
                        <Text style={styles.optionTitle}>Missed</Text>
                        <Text style={styles.optionSubtitle}>Not prayed</Text>
                      </View>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.statusGridRow}>
                    <TouchableOpacity
                      testID="log-option-exempt"
                      style={[
                        styles.statusOptionCard,
                        activeStatus === PRAYER_STATUSES.EXCUSED_TRAVEL &&
                          styles.statusOptionSelectedSlate,
                      ]}
                      onPress={() => handleSelectFardStatus(PRAYER_STATUSES.EXCUSED_TRAVEL)}
                      accessibilityRole="button"
                    >
                      <View style={[styles.optionIconCircle, { backgroundColor: '#6B7280' }]}>
                        <Ionicons name="shield-checkmark-outline" size={18} color="#FFFFFF" />
                      </View>
                      <View style={styles.optionTextCol}>
                        <Text style={styles.optionTitle}>Exempt</Text>
                        <Text style={styles.optionSubtitle}>Streak preserved</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      testID="log-option-unlogged"
                      style={styles.statusOptionCard}
                      onPress={() => handleSelectFardStatus(null)}
                      accessibilityRole="button"
                    >
                      <View style={styles.optionIconCircleDashed}>
                        <Ionicons
                          name="add"
                          size={18}
                          color={isDark ? '#A4ABA5' : '#3E4A41'}
                        />
                      </View>
                      <View style={styles.optionTextCol}>
                        <Text style={styles.optionTitle}>Not Logged</Text>
                        <Text style={styles.optionSubtitle}>Clear entry</Text>
                      </View>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : (
              /* Modal 2: "When did you pray <Prayer>?" Hour:Minute Drum Picker */
              <View style={styles.sheetBody}>
                <View style={styles.sheetHeaderRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.sheetTitle} testID="ontime-picker-title">
                      {`When did you pray ${activePrayer}?`}
                    </Text>
                    <Text style={styles.sheetSubtitle} testID="ontime-picker-window">
                      {activePrayerWindow
                        ? `${activePrayer} window · ${activePrayerWindow.start} - ${activePrayerWindow.end}`
                        : ''}
                    </Text>
                  </View>

                  <TouchableOpacity
                    testID="ontime-picker-close"
                    style={styles.sheetCloseBtn}
                    onPress={handleClosePrayerModal}
                    accessibilityRole="button"
                    accessibilityLabel="Close time picker"
                  >
                    <Ionicons
                      name="close"
                      size={18}
                      color={isDark ? '#A4ABA5' : '#3E4A41'}
                    />
                  </TouchableOpacity>
                </View>

                {/* Two-Column Hour : Minute Drum Housing */}
                <LinearGradient
                  colors={
                    isDark
                      ? ['#111315', '#191C1F', '#23272B', '#191C1F', '#111315']
                      : ['#EDEAE2', '#FAF9F6', '#FFFFFF', '#FAF9F6', '#EDEAE2']
                  }
                  locations={[0, 0.25, 0.5, 0.75, 1]}
                  style={styles.drumHousing}
                >
                  {/* Soft Sage Selection Pill Center Band */}
                  <View style={styles.drumLensPill} pointerEvents="none" />

                  <View style={styles.drumColumnsRow}>
                    {/* Hour Drum Column */}
                    <View style={styles.drumColumn}>
                      <TouchableOpacity
                        testID="drum-hour-prev"
                        style={styles.drumSideBtn}
                        onPress={() => handleStepHour(-1)}
                        accessibilityRole="button"
                        accessibilityLabel="Previous hour"
                      >
                        <Text style={styles.drumSideDigit}>{prevHourText}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        testID="drum-hour-curr"
                        style={styles.drumCenterBtn}
                        onPress={() => handleStepHour(1)}
                        accessibilityRole="button"
                        accessibilityLabel={`Hour ${pad2(drumHour)}`}
                      >
                        <Text style={styles.drumCenterDigit}>{pad2(drumHour)}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        testID="drum-hour-next"
                        style={styles.drumSideBtn}
                        onPress={() => handleStepHour(1)}
                        accessibilityRole="button"
                        accessibilityLabel="Next hour"
                      >
                        <Text style={styles.drumSideDigit}>{nextHourText}</Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.drumColon}>:</Text>

                    {/* Minute Drum Column */}
                    <View style={styles.drumColumn}>
                      <TouchableOpacity
                        testID="drum-min-prev"
                        style={styles.drumSideBtn}
                        onPress={() => handleStepMin(-5)}
                        accessibilityRole="button"
                        accessibilityLabel="Subtract 5 minutes"
                      >
                        <Text style={styles.drumSideDigit}>{prevMinText}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        testID="drum-min-curr"
                        style={styles.drumCenterBtn}
                        onPress={() => handleStepMin(1)}
                        accessibilityRole="button"
                        accessibilityLabel={`Minute ${pad2(drumMinute)}`}
                      >
                        <Text style={styles.drumCenterDigit}>{pad2(drumMinute)}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        testID="drum-min-next"
                        style={styles.drumSideBtn}
                        onPress={() => handleStepMin(5)}
                        accessibilityRole="button"
                        accessibilityLabel="Add 5 minutes"
                      >
                        <Text style={styles.drumSideDigit}>{nextMinText}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </LinearGradient>

                <TouchableOpacity
                  testID="ontime-unknown-btn"
                  style={styles.unknownTimeBtn}
                  onPress={handleOntimeUnknown}
                  accessibilityRole="button"
                >
                  <Text style={styles.unknownTimeText}>I don't remember</Text>
                </TouchableOpacity>

                <View style={styles.drumFooterRow}>
                  <TouchableOpacity
                    testID="ontime-back-btn"
                    style={styles.drumBackBtn}
                    onPress={() => setModalStep('log')}
                    accessibilityRole="button"
                  >
                    <Text style={styles.drumBackText}>Back</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    testID="ontime-confirm-btn"
                    style={styles.drumConfirmBtn}
                    onPress={handleConfirmOntime}
                    accessibilityRole="button"
                  >
                    <Text style={styles.drumConfirmText}>Log Prayer</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal 3: Travel (Qasr) & Excused Pause Menu */}
      <Modal
        visible={modeModalVisible}
        transparent
        animationType="slide"
        onRequestClose={handleCloseModeModal}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={handleCloseModeModal}
        >
          <Pressable
            style={styles.modeSheet}
            onPress={() => {}}
            testID="tracker-mode-modal"
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeaderRow}>
              <View>
                <Text style={styles.sheetTitle}>Tracker Mode</Text>
                <Text style={styles.sheetSubtitle}>
                  Adjust for travel or excused days
                </Text>
              </View>
              <TouchableOpacity
                testID="tracker-mode-close"
                style={styles.sheetCloseBtn}
                onPress={handleCloseModeModal}
                disabled={modeSaving}
                accessibilityRole="button"
                accessibilityLabel="Close tracker mode menu"
              >
                <Ionicons
                  name="close"
                  size={18}
                  color={isDark ? '#A4ABA5' : '#3E4A41'}
                />
              </TouchableOpacity>
            </View>

            {modeError ? (
              <View style={styles.modeErrorBox} testID="mode-save-error">
                <Text style={styles.modeErrorText}>{modeError}</Text>
              </View>
            ) : null}

            {confirmExcusedOverwrite ? (
              <View style={styles.modeConfirmBox} testID="excused-overwrite-confirm">
                <Text style={styles.modeConfirmTitle}>
                  {`Replace recorded prayers for ${excusedDateLabel}?`}
                </Text>
                <Text style={styles.modeConfirmBody} testID="excused-overwrite-list">
                  {`This will mark ${recordedFardForSelectedDay.join(', ')} as Exempt and clear their logged times.`}
                </Text>
                <View style={styles.modeConfirmActions}>
                  <TouchableOpacity
                    testID="excused-overwrite-cancel"
                    style={styles.drumBackBtn}
                    onPress={() => setConfirmExcusedOverwrite(false)}
                    disabled={modeSaving}
                    accessibilityRole="button"
                  >
                    <Text style={styles.drumBackText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="excused-overwrite-proceed"
                    style={styles.drumConfirmBtn}
                    onPress={commitExcusedMode}
                    disabled={modeSaving}
                    accessibilityRole="button"
                  >
                    <Text style={styles.drumConfirmText}>Confirm Excused</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <>
                <TouchableOpacity
                  testID="mode-option-travel"
                  style={[
                    styles.modeOptionCard,
                    trackerMode === TRACKER_MODES.TRAVEL && styles.modeOptionCardSelected,
                  ]}
                  onPress={handleToggleTravelMode}
                  disabled={modeSaving}
                  accessibilityRole="button"
                >
                  <View style={styles.modeOptionTextCol}>
                    <Text style={styles.modeOptionTitle}>Travelling (Qasr)</Text>
                    <Text style={styles.modeOptionSubtitle}>
                      Shortened prayers &amp; combined Jam&apos; windows
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.modeRadio,
                      trackerMode === TRACKER_MODES.TRAVEL && styles.modeRadioActive,
                    ]}
                  >
                    {trackerMode === TRACKER_MODES.TRAVEL ? (
                      <View style={styles.modeRadioDot} />
                    ) : null}
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="mode-option-excused"
                  style={[
                    styles.modeOptionCard,
                    trackerMode === TRACKER_MODES.EXCUSED && styles.modeOptionCardSelected,
                  ]}
                  onPress={handleToggleExcusedMode}
                  disabled={modeSaving}
                  accessibilityRole="button"
                >
                  <View style={styles.modeOptionTextCol}>
                    <Text style={styles.modeOptionTitle}>Excused Pause</Text>
                    <Text style={styles.modeOptionSubtitle} testID="mode-option-excused-subtitle">
                      {`Mark ${excusedDateLabel} exempt & protect ${streak}d streak`}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.modeRadio,
                      trackerMode === TRACKER_MODES.EXCUSED && styles.modeRadioActive,
                    ]}
                  >
                    {trackerMode === TRACKER_MODES.EXCUSED ? (
                      <View style={styles.modeRadioDot} />
                    ) : null}
                  </View>
                </TouchableOpacity>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (isDark) => {
  const surfaceBg = isDark ? '#111315' : '#FAF9F6';
  const cardBg = isDark ? '#191C1F' : '#FFFFFF';
  const subSurfaceBg = isDark ? '#15181B' : '#FAF9F6';
  const elevatedBg = isDark ? '#23272B' : '#F2F0EB';
  const hairline = isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(11, 46, 32, 0.08)';
  const ink = isDark ? '#FAF9F6' : '#0B2E20';
  const inkMuted = isDark ? '#A4ABA5' : '#3E4A41';
  const emeraldAccent = isDark ? '#55BF83' : '#0E6B4E';

  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: surfaceBg,
    },
    container: {
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 128,
      gap: 10,
    },

    /* 1. Header */
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 8,
      flexShrink: 1,
    },
    backButton: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -2,
    },
    headerTitle: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 16,
      color: ink,
      letterSpacing: -0.3,
    },
    headerDate: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: inkMuted,
    },
    modePill: {
      height: 36,
      paddingHorizontal: 12,
      borderRadius: 999,
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: hairline,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    modePillActive: {
      borderColor: emeraldAccent,
    },
    modePillText: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: inkMuted,
    },
    modePillTextActive: {
      color: emeraldAccent,
    },

    /* 2. Hero Strip */
    heroRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 8,
    },
    countdownPill: {
      flex: 1,
      borderRadius: 32,
      paddingHorizontal: 14,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? 'rgba(85, 191, 131, 0.22)' : 'transparent',
    },
    countdownTitleCol: {
      justifyContent: 'center',
      flexShrink: 1,
    },
    countdownPrayerName: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 15,
      color: '#FFFFFF',
      lineHeight: 19,
    },
    countdownSubLabel: {
      fontFamily: 'Syne-Regular',
      fontSize: 11,
      color: 'rgba(255, 255, 255, 0.82)',
      marginTop: 1,
    },
    countdownCirclesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    countdownUnitCol: {
      alignItems: 'center',
      gap: 2,
    },
    countdownCircle: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? 'rgba(17, 19, 21, 0.36)' : 'rgba(255, 255, 255, 0.16)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.16)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    countdownDigits: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 12,
      color: '#FFFFFF',
      fontVariant: ['tabular-nums'],
    },
    countdownUnitLabel: {
      fontFamily: 'Syne-Bold',
      fontSize: 8,
      color: 'rgba(255, 255, 255, 0.82)',
      letterSpacing: 0.5,
    },

    streakCard: {
      width: 112,
      borderRadius: 30,
      paddingHorizontal: 10,
      paddingVertical: 9,
      alignItems: 'center',
      justifyContent: 'space-between',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(245, 158, 11, 0.34)' : 'rgba(217, 119, 6, 0.28)',
    },
    streakTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    streakFlameCircle: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    streakCountCol: {
      alignItems: 'center',
    },
    streakCountNum: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 16,
      color: isDark ? '#FDE68A' : '#78350F',
      lineHeight: 18,
      fontVariant: ['tabular-nums'],
    },
    streakCountLabel: {
      fontFamily: 'Syne-Bold',
      fontSize: 8.5,
      color: isDark ? '#F59E0B' : '#92400E',
      letterSpacing: 1,
      marginTop: 1,
    },
    streakDotsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 6,
    },
    streakDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
    },
    streakDotFilled: {
      backgroundColor: isDark ? '#F59E0B' : '#D97706',
    },
    streakDotEmpty: {
      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.24)' : 'rgba(180, 83, 9, 0.22)',
    },

    /* 3. Prayer Score Scatter Card */
    card: {
      backgroundColor: cardBg,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: hairline,
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 8,
    },
    scoreHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    scoreTitleWrap: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 8,
    },
    scoreTitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 11.5,
      color: inkMuted,
      letterSpacing: 0.9,
      textTransform: 'uppercase',
    },
    scoreDate: {
      fontFamily: 'Syne-Regular',
      fontSize: 11.5,
      color: inkMuted,
      opacity: 0.85,
    },
    scoreValueWrap: {
      flexDirection: 'row',
      alignItems: 'baseline',
    },
    scoreNum: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 20,
      color: ink,
      fontVariant: ['tabular-nums'],
    },
    scoreOutOf: {
      fontFamily: 'Syne-Regular',
      fontSize: 12,
      color: inkMuted,
      fontVariant: ['tabular-nums'],
    },
    urgencyBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(245, 158, 11, 0.32)' : '#FDE68A',
    },
    urgencyBannerText: {
      fontFamily: 'Syne-Bold',
      fontSize: 11.5,
      color: isDark ? '#FDE68A' : '#92400E',
    },
    scatterWrap: {
      gap: 6,
    },
    scatterCanvas: {
      height: SCATTER_HEIGHT,
      borderRadius: 14,
      overflow: 'hidden',
      position: 'relative',
    },
    scatterThresholdLine: {
      position: 'absolute',
      left: 10,
      right: 10,
      height: 1,
      borderBottomWidth: 1,
      borderStyle: 'dashed',
      borderColor: isDark ? 'rgba(85, 191, 131, 0.24)' : 'rgba(14, 107, 78, 0.18)',
    },
    scatterThresholdLineSubtle: {
      position: 'absolute',
      left: 10,
      right: 10,
      height: 1,
      borderBottomWidth: 1,
      borderStyle: 'dashed',
      borderColor: isDark ? 'rgba(245, 158, 11, 0.16)' : 'rgba(217, 119, 6, 0.12)',
    },
    scatterDotsRow: {
      flex: 1,
      flexDirection: 'row',
    },
    scatterCol: {
      flex: 1,
      alignItems: 'center',
      position: 'relative',
    },
    scatterDot: {
      position: 'absolute',
      width: DOT_SIZE,
      height: DOT_SIZE,
      borderRadius: DOT_SIZE / 2,
      borderWidth: 2.2,
    },
    scatterDotUnlogged: {
      backgroundColor: isDark ? '#191C1F' : '#FAF9F6',
      borderWidth: 2,
      borderStyle: 'dashed',
      borderColor: isDark ? '#566158' : '#889489',
    },
    scatterLabelsRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    scatterLabel: {
      flex: 1,
      textAlign: 'center',
      fontFamily: 'Syne-Bold',
      fontSize: 11,
      color: inkMuted,
    },
    scatterLabelActive: {
      color: isDark ? '#55BF83' : '#0B2E20',
    },

    /* 4. 5-Day Glass Water Bowls Strip */
    waterStripCard: {
      backgroundColor: cardBg,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: hairline,
      paddingHorizontal: 8,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    pageArrowBtn: {
      width: 26,
      height: 40,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pageArrowDisabled: {
      opacity: 0.3,
    },
    waterBowlsRow: {
      flex: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    waterBowlItem: {
      flex: 1,
      alignItems: 'center',
      gap: 4,
    },
    waterBowlRing: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: 'transparent',
    },
    waterBowlRingActive: {
      borderColor: emeraldAccent,
    },
    waterBowlGlass: {
      width: 38,
      height: 38,
      borderRadius: 19,
      overflow: 'hidden',
      backgroundColor: isDark ? '#23272B' : '#EEF3EF',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(11, 46, 32, 0.10)',
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    waterFill: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
    },
    waterMeniscus: {
      height: 3,
      width: '100%',
      backgroundColor: isDark
        ? 'rgba(167, 243, 208, 0.50)'
        : 'rgba(167, 243, 208, 0.72)',
    },
    waterGlossArc: {
      position: 'absolute',
      top: 4,
      left: 6,
      width: 15,
      height: 5,
      borderRadius: 4,
      backgroundColor: isDark
        ? 'rgba(255, 255, 255, 0.30)'
        : 'rgba(255, 255, 255, 0.65)',
      transform: [{ rotate: '-28deg' }],
    },
    waterGlossDot: {
      position: 'absolute',
      top: 10,
      left: 5,
      width: 3,
      height: 3,
      borderRadius: 1.5,
      backgroundColor: isDark
        ? 'rgba(255, 255, 255, 0.35)'
        : 'rgba(255, 255, 255, 0.8)',
    },
    waterDayNum: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 10.5,
      fontVariant: ['tabular-nums'],
    },
    waterDayNumOnFill: {
      color: '#FFFFFF',
    },
    waterDayNumOnGlass: {
      color: ink,
    },
    waterDayLabel: {
      fontFamily: 'Syne-Bold',
      fontSize: 10,
      color: inkMuted,
    },
    waterDayLabelActive: {
      color: isDark ? '#55BF83' : '#0B2E20',
    },

    /* 5. Courtyard 3D Card */
    courtyardCard: {
      backgroundColor: cardBg,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: hairline,
      overflow: 'hidden',
      paddingTop: 12,
      paddingBottom: 6,
    },
    courtyardHeader: {
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 2,
    },
    courtyardTitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: ink,
    },
    courtyardBadge: {
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
      backgroundColor: isDark ? '#23272B' : '#D8EDD9',
      borderWidth: isDark ? 1 : 0,
      borderColor: isDark ? '#2A2F35' : 'transparent',
    },
    courtyardBadgeText: {
      fontFamily: 'Syne-Bold',
      fontSize: 10.5,
      color: isDark ? '#55BF83' : '#0B2E20',
    },
    courtyardStageWrap: {
      width: '100%',
      height: 162,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: cardBg,
      position: 'relative',
      overflow: 'hidden',
    },
    courtyardImage: {
      width: '100%',
      height: 160,
    },
    courtyardImageBlueprint: {
      opacity: 0.2,
    },
    courtyardRevealClip: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      overflow: 'hidden',
      justifyContent: 'center',
    },
    courtyardImageOverlay: {
      height: 160,
    },

    /* 6. Fard Circles + Witr & Tahajjud Night Strip */
    fardCard: {
      backgroundColor: cardBg,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: hairline,
      paddingHorizontal: 12,
      paddingVertical: 14,
    },
    fardCirclesRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    fardCircleItem: {
      flex: 1,
      alignItems: 'center',
      gap: 6,
    },
    fardFuture: {
      opacity: 0.4,
    },
    fardCircleWrap: {
      position: 'relative',
    },
    fardCircle: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fardCircleUnlogged: {
      backgroundColor: subSurfaceBg,
      borderWidth: 2,
      borderStyle: 'dashed',
      borderColor: isDark ? '#566158' : '#889489',
    },
    sunnahCornerBadge: {
      position: 'absolute',
      top: -2,
      right: -2,
      width: 17,
      height: 17,
      borderRadius: 8.5,
      backgroundColor: '#F59E0B',
      borderWidth: 2,
      borderColor: cardBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sunnahCornerText: {
      fontFamily: 'Syne-Bold',
      fontSize: 8.5,
      color: '#FFFFFF',
      lineHeight: 10,
    },
    fardCircleLabel: {
      fontFamily: 'Syne-Bold',
      fontSize: 11.5,
      color: ink,
    },
    nightDivider: {
      height: 1,
      backgroundColor: isDark ? '#2A2F35' : '#E8ECE8',
      marginVertical: 12,
    },
    nightStripRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    nightStripLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingRight: 12,
      paddingVertical: 2,
    },
    nightVerticalDivider: {
      width: 1,
      height: 30,
      backgroundColor: isDark ? '#2A2F35' : '#E8ECE8',
    },
    nightStripRight: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: 12,
      paddingVertical: 2,
    },
    nightTitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: ink,
    },
    nightStatus: {
      fontFamily: 'Syne-Regular',
      fontSize: 11,
      color: inkMuted,
      marginTop: 1,
    },
    nightStatusActive: {
      color: emeraldAccent,
    },
    nightCheckCircle: {
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: isDark ? '#2A2F35' : '#DCE2DC',
      backgroundColor: subSurfaceBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    nightCheckCircleActive: {
      backgroundColor: emeraldAccent,
      borderColor: emeraldAccent,
    },

    /* Modals Shared */
    modalBackdrop: {
      flex: 1,
      backgroundColor: isDark ? 'rgba(0, 0, 0, 0.70)' : 'rgba(11, 46, 32, 0.42)',
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: cardBg,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      borderTopWidth: 1,
      borderColor: hairline,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 28,
    },
    modeSheet: {
      backgroundColor: cardBg,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      borderTopWidth: 1,
      borderColor: hairline,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 30,
      gap: 12,
    },
    sheetHandle: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: isDark ? '#2A2F35' : '#DCE2DC',
      alignSelf: 'center',
      marginBottom: 12,
    },
    sheetBody: {
      gap: 14,
    },
    sheetHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sheetTitle: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 17,
      color: ink,
    },
    sheetSubtitle: {
      fontFamily: 'Syne-Regular',
      fontSize: 12,
      color: inkMuted,
      marginTop: 2,
    },
    sheetCloseBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: isDark ? '#23272B' : '#F4F3EE',
      alignItems: 'center',
      justifyContent: 'center',
    },

    /* Modal 1: Rawatib Sunnah + 2x3 Grid */
    rawatibCard: {
      borderRadius: 16,
      backgroundColor: subSurfaceBg,
      borderWidth: 1,
      borderColor: hairline,
      paddingHorizontal: 12,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    rawatibTextCol: {
      flexShrink: 1,
    },
    rawatibTitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: ink,
    },
    rawatibSubtitle: {
      fontFamily: 'Syne-Regular',
      fontSize: 10.5,
      color: inkMuted,
    },
    rawatibPillsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    rawatibPill: {
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: isDark ? '#566158' : '#889489',
    },
    rawatibPillActive: {
      backgroundColor: '#0E6B4E',
      borderColor: '#0E6B4E',
    },
    rawatibPillText: {
      fontFamily: 'Syne-Bold',
      fontSize: 11,
      color: inkMuted,
    },
    rawatibPillTextActive: {
      color: '#FFFFFF',
    },

    statusGrid: {
      gap: 10,
    },
    statusGridRow: {
      flexDirection: 'row',
      gap: 10,
    },
    statusOptionCard: {
      flex: 1,
      borderRadius: 18,
      backgroundColor: subSurfaceBg,
      borderWidth: 1,
      borderColor: hairline,
      paddingHorizontal: 10,
      paddingVertical: 11,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    statusOptionSelectedEmerald: {
      borderColor: emeraldAccent,
      borderWidth: 1.5,
    },
    statusOptionSelectedAmber: {
      borderColor: '#B45309',
      borderWidth: 1.5,
    },
    statusOptionSelectedCrimson: {
      borderColor: '#BA1A1A',
      borderWidth: 1.5,
    },
    statusOptionSelectedSlate: {
      borderColor: '#6B7280',
      borderWidth: 1.5,
    },
    optionIconCircle: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionIconCircleDashed: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 2,
      borderStyle: 'dashed',
      borderColor: isDark ? '#566158' : '#889489',
      backgroundColor: cardBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionTextCol: {
      flex: 1,
    },
    optionTitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 12.5,
      color: ink,
    },
    optionSubtitle: {
      fontFamily: 'Syne-Regular',
      fontSize: 10,
      color: inkMuted,
      marginTop: 1,
    },

    /* Modal 2: Drum Time Picker */
    drumHousing: {
      height: 174,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: hairline,
      justifyContent: 'center',
      paddingHorizontal: 20,
      overflow: 'hidden',
      position: 'relative',
    },
    drumLensPill: {
      position: 'absolute',
      left: 14,
      right: 14,
      height: 58,
      borderRadius: 20,
      backgroundColor: isDark
        ? 'rgba(85, 191, 131, 0.16)'
        : 'rgba(216, 237, 217, 0.62)',
      borderWidth: 1.5,
      borderColor: isDark
        ? 'rgba(85, 191, 131, 0.42)'
        : 'rgba(14, 107, 78, 0.26)',
    },
    drumColumnsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
    },
    drumColumn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    drumSideBtn: {
      height: 40,
      minWidth: 64,
      alignItems: 'center',
      justifyContent: 'center',
    },
    drumSideDigit: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 18,
      color: isDark ? 'rgba(164, 171, 165, 0.55)' : 'rgba(136, 148, 137, 0.8)',
      fontVariant: ['tabular-nums'],
    },
    drumCenterBtn: {
      height: 56,
      minWidth: 76,
      alignItems: 'center',
      justifyContent: 'center',
    },
    drumCenterDigit: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 32,
      color: ink,
      fontVariant: ['tabular-nums'],
    },
    drumColon: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 28,
      color: emeraldAccent,
      paddingHorizontal: 8,
    },
    unknownTimeBtn: {
      alignSelf: 'center',
      paddingVertical: 4,
      paddingHorizontal: 12,
    },
    unknownTimeText: {
      fontFamily: 'Syne-Bold',
      fontSize: 12.5,
      color: inkMuted,
      textDecorationLine: 'underline',
    },
    drumFooterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    drumBackBtn: {
      flex: 1,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: hairline,
      backgroundColor: cardBg,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    drumBackText: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: inkMuted,
    },
    drumConfirmBtn: {
      flex: 2,
      borderRadius: 999,
      backgroundColor: isDark ? '#55BF83' : '#0E6B4E',
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    drumConfirmText: {
      fontFamily: 'Syne-Bold',
      fontSize: 13.5,
      color: isDark ? '#002110' : '#FFFFFF',
    },

    /* Modal 3: Tracker Mode Sheet */
    modeOptionCard: {
      borderRadius: 16,
      backgroundColor: subSurfaceBg,
      borderWidth: 1,
      borderColor: hairline,
      padding: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    modeOptionCardSelected: {
      borderColor: emeraldAccent,
      borderWidth: 1.5,
      backgroundColor: elevatedBg,
    },
    modeOptionTextCol: {
      flex: 1,
    },
    modeOptionTitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 14,
      color: ink,
    },
    modeOptionSubtitle: {
      fontFamily: 'Syne-Regular',
      fontSize: 12,
      color: inkMuted,
      marginTop: 2,
    },
    modeRadio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 2,
      borderColor: isDark ? '#566158' : '#889489',
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeRadioActive: {
      borderColor: emeraldAccent,
    },
    modeRadioDot: {
      width: 11,
      height: 11,
      borderRadius: 5.5,
      backgroundColor: emeraldAccent,
    },
    modeErrorBox: {
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(186, 26, 26, 0.18)' : '#FEF2F2',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(248, 113, 113, 0.35)' : '#FECACA',
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    modeErrorText: {
      fontFamily: 'Syne-Regular',
      fontSize: 12,
      color: isDark ? '#FCA5A5' : '#991B1B',
    },
    modeConfirmBox: {
      borderRadius: 16,
      backgroundColor: subSurfaceBg,
      borderWidth: 1,
      borderColor: hairline,
      padding: 14,
      gap: 10,
    },
    modeConfirmTitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 14,
      color: ink,
    },
    modeConfirmBody: {
      fontFamily: 'Syne-Regular',
      fontSize: 12.5,
      lineHeight: 18,
      color: inkMuted,
    },
    modeConfirmActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 4,
    },
  });
};
