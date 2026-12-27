import React, { useContext, useEffect, useMemo, useState } from 'react';
import {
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
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { MosqueContext } from '../context/MosqueContext';
import { usePrayerTracker } from '../context/PrayerTrackerContext';
import { calculatePrayerTimes } from '../utils/prayerEngine';
import {
  FARD_PRAYERS,
  PRAYER_STATUSES,
  SUNNAH_PRAYERS,
  TIMING_ZONES,
  calculateDailyScore,
  getLocalDateKey,
  getUrgentPrayer,
  isOnTimeStatus,
} from '../utils/prayerTracker';

const DEFAULT_COORDS = { latitude: 51.5074, longitude: -0.1278 };

const STATUS_META = {
  [PRAYER_STATUSES.ON_TIME]: {
    label: 'On Time',
    shortLabel: 'On Time',
    icon: 'checkmark-circle',
    color: '#0E8953',
  },
  [PRAYER_STATUSES.IN_JAMAAH]: {
    label: 'In Jamaat',
    shortLabel: 'Jamaat',
    icon: 'people',
    color: '#059669',
  },
  [PRAYER_STATUSES.LATE_QADA]: {
    label: 'Late',
    shortLabel: 'Late',
    icon: 'time',
    color: '#D97706',
  },
  [PRAYER_STATUSES.MISSED]: {
    label: 'Missed',
    shortLabel: 'Missed',
    icon: 'close-circle',
    color: '#DC2626',
  },
};

const TIMING_ZONE_OPTIONS = [
  { key: TIMING_ZONES.EARLY, label: 'Early', color: '#10B981' },
  { key: TIMING_ZONES.MID, label: 'Mid', color: '#0EA5E9' },
  { key: TIMING_ZONES.CLOSE, label: 'Close', color: '#F59E0B' },
];

const SCATTER_ROWS = [
  { key: TIMING_ZONES.EARLY, label: 'Early', tintLight: 'rgba(16, 185, 129, 0.10)', tintDark: 'rgba(16, 185, 129, 0.14)', dotColor: '#10B981' },
  { key: TIMING_ZONES.MID, label: 'Mid', tintLight: 'rgba(14, 165, 233, 0.10)', tintDark: 'rgba(14, 165, 233, 0.14)', dotColor: '#0EA5E9' },
  { key: TIMING_ZONES.CLOSE, label: 'Close', tintLight: 'rgba(245, 158, 11, 0.10)', tintDark: 'rgba(245, 158, 11, 0.14)', dotColor: '#F59E0B' },
  { key: 'late_missed', label: 'Late / 0', tintLight: 'rgba(239, 68, 68, 0.08)', tintDark: 'rgba(239, 68, 68, 0.12)', dotColor: '#EA580C' },
];

const SUNNAH_LABELS = {
  FajrBefore: '2 Before Fajr',
  DhuhrBefore: '4 Before Dhuhr',
  DhuhrAfter: '2 After Dhuhr',
  MaghribAfter: '2 After Maghrib',
  IshaAfter: '2 After Isha',
  Duha: 'Duha',
  Tahajjud: 'Tahajjud',
};

const parseTimeToMinutes = (timeString) => {
  if (!timeString) return 0;
  const timeStr = String(timeString).split(' ')[0];
  if (!timeStr || !timeStr.includes(':')) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return Number.isNaN(h) || Number.isNaN(m) ? 0 : h * 60 + m;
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

const getActivePrayerWindow = (times, now = new Date()) => {
  const ordered = FARD_PRAYERS.map((name) => ({
    name,
    startTime: parseTimeToDate(times[name], now),
  })).filter((item) => item.startTime);

  if (ordered.length === 0) return null;

  for (let i = 0; i < ordered.length; i += 1) {
    const current = ordered[i];
    const next = ordered[i + 1];
    const endTime = next
      ? next.startTime
      : new Date(ordered[0].startTime.getTime() + 24 * 60 * 60 * 1000);

    if (now >= current.startTime && now < endTime) {
      return { name: current.name, startTime: current.startTime, endTime };
    }
  }

  return null;
};

const getInterpolatedCountdownColors = (diffSecs) => {
  const GreenStart = [5, 150, 105];
  const GreenEnd = [4, 120, 87];
  const YellowStart = [217, 119, 6];
  const YellowEnd = [180, 83, 9];
  const RedStart = [220, 38, 38];
  const RedEnd = [153, 27, 27];

  const interpolate = (c1, c2, p) => [
    Math.round(c1[0] * (1 - p) + c2[0] * p),
    Math.round(c1[1] * (1 - p) + c2[1] * p),
    Math.round(c1[2] * (1 - p) + c2[2] * p),
  ];

  let startRgb;
  let endRgb;
  if (diffSecs >= 4500) {
    startRgb = GreenStart;
    endRgb = GreenEnd;
  } else if (diffSecs > 3600) {
    const p = (diffSecs - 3600) / 900;
    startRgb = interpolate(YellowStart, GreenStart, p);
    endRgb = interpolate(YellowEnd, GreenEnd, p);
  } else if (diffSecs > 2700) {
    startRgb = YellowStart;
    endRgb = YellowEnd;
  } else if (diffSecs > 1800) {
    const p = (diffSecs - 1800) / 900;
    startRgb = interpolate(RedStart, YellowStart, p);
    endRgb = interpolate(RedEnd, YellowEnd, p);
  } else {
    startRgb = RedStart;
    endRgb = RedEnd;
  }

  return [
    `rgb(${startRgb[0]}, ${startRgb[1]}, ${startRgb[2]})`,
    `rgb(${endRgb[0]}, ${endRgb[1]}, ${endRgb[2]})`,
  ];
};

const getNextPrayerCountdown = (times, now) => {
  if (!times) return null;

  const currentMs = now.getHours() * 60 + now.getMinutes();
  const fajrMs = parseTimeToMinutes(times.Fajr);
  const dhuhrMs = parseTimeToMinutes(times.Dhuhr);
  const asrMs = parseTimeToMinutes(times.Asr);
  const maghribMs = parseTimeToMinutes(times.Maghrib);
  const ishaMs = parseTimeToMinutes(times.Isha);

  let nextName = 'Fajr';
  let nextMs = fajrMs;
  let isTomorrow = false;

  if (currentMs < fajrMs) {
    nextName = 'Fajr';
    nextMs = fajrMs;
  } else if (currentMs < dhuhrMs) {
    nextName = 'Dhuhr';
    nextMs = dhuhrMs;
  } else if (currentMs < asrMs) {
    nextName = 'Asr';
    nextMs = asrMs;
  } else if (currentMs < maghribMs) {
    nextName = 'Maghrib';
    nextMs = maghribMs;
  } else if (currentMs < ishaMs) {
    nextName = 'Isha';
    nextMs = ishaMs;
  } else {
    nextName = 'Fajr';
    nextMs = fajrMs;
    isTomorrow = true;
  }

  const target = new Date(now);
  target.setHours(Math.floor(nextMs / 60), nextMs % 60, 0, 0);
  if (isTomorrow) {
    target.setDate(target.getDate() + 1);
  }

  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) return null;

  const diffSecs = Math.floor(diffMs / 1000);
  const pad = (num) => String(num).padStart(2, '0');

  return {
    nextName,
    hours: pad(Math.floor(diffSecs / 3600)),
    mins: pad(Math.floor((diffSecs % 3600) / 60)),
    secs: pad(diffSecs % 60),
    gradientColors: getInterpolatedCountdownColors(diffSecs),
  };
};

const formatDisplayDate = (dateKey, isToday) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  const dateObj = new Date(year, month - 1, day, 12, 0, 0);
  const formatted = dateObj.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return isToday ? `Today · ${formatted}` : formatted;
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
    selectedDate,
    moveSelectedDate,
    getDayLog,
    getDailySummary,
    getStreak,
    setPrayerStatus,
    toggleFardPrayer,
  } = usePrayerTracker();

  const [sunnahExpanded, setSunnahExpanded] = useState(false);
  const [pickerTarget, setPickerTarget] = useState(null);
  const [selectedTiming, setSelectedTiming] = useState(TIMING_ZONES.EARLY);
  const [jamaahEnabled, setJamaahEnabled] = useState(false);
  const [liveTime, setLiveTime] = useState(() => nowProp || new Date());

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
  const activeLat = latitude ?? mosqueContext?.userLocation?.coords?.latitude ?? DEFAULT_COORDS.latitude;
  const activeLng = longitude ?? mosqueContext?.userLocation?.coords?.longitude ?? DEFAULT_COORDS.longitude;

  const todayKey = getLocalDateKey(now);
  const isToday = selectedDate === todayKey;

  const prayerTimes = useMemo(
    () => calculatePrayerTimes(activeLat, activeLng, now),
    [activeLat, activeLng, now]
  );

  const dayLog = getDayLog(selectedDate);
  const summary = getDailySummary(selectedDate);
  const score = useMemo(() => calculateDailyScore(dayLog), [dayLog]);
  const streak = getStreak(selectedDate);

  const countdown = useMemo(
    () => getNextPrayerCountdown(prayerTimes, now),
    [prayerTimes, now]
  );

  const activeWindow = useMemo(
    () => (isToday ? getActivePrayerWindow(prayerTimes, now) : null),
    [isToday, prayerTimes, now]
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

  const isDark = theme.mode === 'dark';

  const handleOpenPicker = (prayer) => {
    const currentStatus = dayLog.fard?.[prayer];
    const currentTiming = dayLog.fardTiming?.[prayer] || TIMING_ZONES.EARLY;
    setSelectedTiming(currentTiming);
    setJamaahEnabled(currentStatus === PRAYER_STATUSES.IN_JAMAAH);
    setPickerTarget({ group: 'fard', prayer });
  };

  const handleSaveOnTime = async () => {
    if (!pickerTarget) return;
    const status = jamaahEnabled ? PRAYER_STATUSES.IN_JAMAAH : PRAYER_STATUSES.ON_TIME;
    await setPrayerStatus(selectedDate, 'fard', pickerTarget.prayer, status, selectedTiming);
    setPickerTarget(null);
  };

  const handleSelectDirectStatus = async (status) => {
    if (!pickerTarget) return;
    await setPrayerStatus(selectedDate, 'fard', pickerTarget.prayer, status, null);
    setPickerTarget(null);
  };

  const handleToggleSunnah = async (prayer) => {
    const current = dayLog.sunnah?.[prayer];
    await setPrayerStatus(
      selectedDate,
      'sunnah',
      prayer,
      current ? null : PRAYER_STATUSES.ON_TIME
    );
  };

  const handleToggleWitr = async () => {
    const current = dayLog.witr;
    await setPrayerStatus(
      selectedDate,
      'witr',
      'Witr',
      current ? null : PRAYER_STATUSES.ON_TIME
    );
  };

  const styles = createStyles(theme, isDark);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerTitleWrap}>
            {navigation?.canGoBack?.() ? (
              <TouchableOpacity
                onPress={() => navigation.goBack()}
                style={styles.backButton}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Ionicons name="chevron-back" size={22} color={theme.text} />
              </TouchableOpacity>
            ) : null}
            <Text style={styles.headerTitle}>Prayer Tracker</Text>
          </View>

          <View style={styles.streakPill} testID="streak-pill">
            <Ionicons name="flame" size={14} color={theme.brandForestInk} />
            <Text style={styles.streakText}>
              {`Streak: ${streak} ${streak === 1 ? 'day' : 'days'}`}
            </Text>
          </View>
        </View>

        {/* Date Bar (kept separate from the header title) */}
        <View style={styles.dateBar} testID="date-bar">
          <TouchableOpacity
            testID="date-prev-btn"
            style={styles.dateNavBtn}
            onPress={() => moveSelectedDate?.(-1)}
            accessibilityRole="button"
            accessibilityLabel="Previous day"
          >
            <Ionicons name="chevron-back" size={16} color={theme.text} />
          </TouchableOpacity>

          <Text style={styles.dateBarLabel} testID="date-bar-label">
            {formatDisplayDate(selectedDate, isToday)}
          </Text>

          <TouchableOpacity
            testID="date-next-btn"
            style={[styles.dateNavBtn, isToday && styles.dateNavBtnDisabled]}
            onPress={() => !isToday && moveSelectedDate?.(1)}
            disabled={isToday}
            accessibilityRole="button"
            accessibilityLabel="Next day"
          >
            <Ionicons name="chevron-forward" size={16} color={theme.text} />
          </TouchableOpacity>
        </View>

        {/* Home Countdown Widget in Rounded Pill Shell */}
        {countdown ? (
          <View style={styles.countdownPillShell} testID="tracker-countdown-pill">
            <LinearGradient
              colors={countdown.gradientColors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.countdownCard}
            >
              <LinearGradient
                colors={['rgba(15, 23, 42, 0.75)', 'rgba(15, 23, 42, 0.15)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.countdownRow}>
                <View style={styles.countdownTextCol}>
                  <Text
                    style={styles.countdownNextName}
                    testID="tracker-countdown-next-prayer"
                    numberOfLines={1}
                  >
                    {countdown.nextName}{' '}
                    <Text style={styles.countdownStartsIn}>starts in</Text>
                  </Text>
                </View>

                <View style={styles.countdownGrid}>
                  <View style={styles.countdownBox}>
                    <View style={styles.digitBg}>
                      <Text style={styles.digitText}>{countdown.hours}</Text>
                    </View>
                    <Text style={styles.countdownLabel}>HOURS</Text>
                  </View>

                  <View style={styles.countdownBox}>
                    <View style={styles.digitBg}>
                      <Text style={styles.digitText}>{countdown.mins}</Text>
                    </View>
                    <Text style={styles.countdownLabel}>MINS</Text>
                  </View>

                  <View style={styles.countdownBox}>
                    <View style={styles.digitBg}>
                      <Text style={styles.digitText}>{countdown.secs}</Text>
                    </View>
                    <Text style={styles.countdownLabel}>SECS</Text>
                  </View>
                </View>
              </View>
            </LinearGradient>
          </View>
        ) : null}

        {/* Prayer Score Scatter Card */}
        <View style={styles.scoreCard} testID="prayer-score-card">
          <View style={styles.scoreHeader}>
            <View>
              <Text style={styles.scoreEyebrow}>PRAYER SCORE</Text>
              <View style={styles.scoreValueRow}>
                <Text style={styles.scoreValue} testID="prayer-score-value">
                  {score.totalScore}
                </Text>
                <Text style={styles.scoreUnit}>pts</Text>
              </View>
            </View>

            <View style={styles.scoreBadgesCol}>
              <View style={styles.scoreSummaryPill}>
                <Text style={styles.scoreSummaryText} testID="summary-count">
                  {`${summary.fardOnTimeCount} / 5 On Time`}
                </Text>
              </View>
              {score.bonusPoints > 0 ? (
                <View style={styles.bonusPill} testID="score-bonus-pill">
                  <Text style={styles.bonusPillText}>
                    {`+${score.bonusPoints} bonus`}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {urgentPrayer ? (
            <View style={styles.urgencyBanner} testID="urgency-banner">
              <Ionicons name="alert-circle" size={15} color={isDark ? '#FEF3C7' : '#92400E'} />
              <Text style={styles.urgencyBannerText}>
                {`${urgentPrayer.name} ends in ${urgentPrayer.minutesRemaining}m`}
              </Text>
            </View>
          ) : null}

          {/* 3 On-Time Zones + Late/Missed Scatter Graph */}
          <View style={styles.scatterGrid} testID="prayer-scatter-graph">
            {SCATTER_ROWS.map((row) => (
              <View
                key={row.key}
                style={[
                  styles.scatterBand,
                  { backgroundColor: isDark ? row.tintDark : row.tintLight },
                ]}
              >
                <Text style={styles.scatterYLabel}>{row.label}</Text>
                <View style={styles.scatterColumns}>
                  {FARD_PRAYERS.map((prayer) => {
                    const status = dayLog.fard?.[prayer];
                    const timing = dayLog.fardTiming?.[prayer] || TIMING_ZONES.EARLY;
                    const isJamaah = status === PRAYER_STATUSES.IN_JAMAAH;

                    let showDot = false;
                    let dotType = 'empty';

                    if (row.key === 'late_missed') {
                      if (status === PRAYER_STATUSES.LATE_QADA) {
                        showDot = true;
                        dotType = 'late';
                      } else if (status === PRAYER_STATUSES.MISSED) {
                        showDot = true;
                        dotType = 'missed';
                      }
                    } else if (isOnTimeStatus(status) && timing === row.key) {
                      showDot = true;
                      dotType = isJamaah ? 'jamaah' : 'on_time';
                    }

                    return (
                      <View key={`${row.key}-${prayer}`} style={styles.scatterCell}>
                        {showDot ? (
                          <View
                            testID={`scatter-dot-${prayer}-${row.key}`}
                            style={[
                              styles.scatterDot,
                              dotType === 'on_time' && { backgroundColor: row.dotColor },
                              dotType === 'jamaah' && [
                                styles.scatterDotJamaah,
                                { backgroundColor: row.dotColor, borderColor: isDark ? '#F8FAFC' : '#0B2E20' },
                              ],
                              dotType === 'late' && { backgroundColor: '#EA580C' },
                              dotType === 'missed' && styles.scatterDotMissed,
                            ]}
                          >
                            {dotType === 'missed' ? (
                              <Ionicons name="close" size={10} color="#DC2626" />
                            ) : null}
                          </View>
                        ) : (
                          <View style={styles.scatterEmptyDot} />
                        )}
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}

            {/* X-axis prayer labels */}
            <View style={styles.scatterXRow}>
              <View style={styles.scatterYSpacer} />
              <View style={styles.scatterColumns}>
                {FARD_PRAYERS.map((prayer) => (
                  <Text key={`x-${prayer}`} style={styles.scatterXLabel} numberOfLines={1}>
                    {prayer.slice(0, 3)}
                  </Text>
                ))}
              </View>
            </View>
          </View>

          <Text style={styles.scoreFootnote}>
            5 on-time Fard = 100 pts · Jamaat & Sunnah add bonus · Late/Missed resets streak
          </Text>
        </View>

        {/* Interactive Daily Fard Logging List */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Daily Fard Prayers</Text>
          <Text style={styles.sectionHint}>Tap to log · Chip for details</Text>
        </View>

        <View style={styles.listCard}>
          {FARD_PRAYERS.map((prayer, index) => {
            const status = dayLog.fard?.[prayer];
            const timing = dayLog.fardTiming?.[prayer];
            const meta = status ? STATUS_META[status] : null;
            const isUrgent = urgentPrayer?.name === prayer;
            const isActive = activeWindow?.name === prayer;
            const isLast = index === FARD_PRAYERS.length - 1;

            const timingLabel =
              isOnTimeStatus(status) && timing
                ? TIMING_ZONE_OPTIONS.find((z) => z.key === timing)?.label
                : null;

            return (
              <Pressable
                key={prayer}
                testID={`fard-row-${prayer}`}
                onPress={() => toggleFardPrayer(selectedDate, prayer)}
                onLongPress={() => handleOpenPicker(prayer)}
                style={({ pressed }) => [
                  styles.prayerRow,
                  !isLast && styles.rowDivider,
                  isUrgent && styles.urgentRow,
                  isActive && !isUrgent && styles.activeRow,
                  pressed && styles.pressedRow,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${prayer}, ${prayerTimes[prayer] || '--:--'}, ${meta ? meta.label : 'not logged'}`}
              >
                <View style={styles.prayerLeft}>
                  <Ionicons
                    name={meta ? meta.icon : 'ellipse-outline'}
                    size={24}
                    color={meta ? meta.color : isUrgent ? '#D97706' : theme.subText}
                  />
                  <View>
                    <Text style={styles.prayerName}>{prayer}</Text>
                    <Text style={styles.prayerTime}>
                      {prayerTimes[prayer] || '--:--'}
                      {timingLabel ? ` · ${timingLabel}` : ''}
                      {isUrgent ? ` · ${urgentPrayer.minutesRemaining}m left` : ''}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  testID={`status-chip-${prayer}`}
                  onPress={() => handleOpenPicker(prayer)}
                  style={[
                    styles.statusChip,
                    meta && { backgroundColor: `${meta.color}1A`, borderColor: meta.color },
                    !meta && isUrgent && styles.urgentChip,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Log status for ${prayer}`}
                >
                  <Text
                    style={[
                      styles.statusChipText,
                      meta && { color: meta.color },
                      !meta && isUrgent && styles.urgentChipText,
                    ]}
                  >
                    {meta ? meta.shortLabel : isUrgent ? 'Urgent' : 'Log'}
                  </Text>
                </TouchableOpacity>
              </Pressable>
            );
          })}
        </View>

        {/* Collapsible Sunnah & Witr Bonus Section */}
        <View style={styles.sunnahContainer}>
          <TouchableOpacity
            testID="sunnah-toggle"
            style={styles.sunnahHeader}
            onPress={() => setSunnahExpanded((prev) => !prev)}
            accessibilityRole="button"
            accessibilityState={{ expanded: sunnahExpanded }}
          >
            <View>
              <Text style={styles.sunnahTitle}>Sunnah & Witr (Bonus)</Text>
              <Text style={styles.sunnahSubtitle}>
                {`${summary.sunnahLoggedCount} / ${summary.sunnahTotalCount} Sunnah${summary.witrLogged ? ' · Witr logged' : ''}`}
              </Text>
            </View>
            <Ionicons
              name={sunnahExpanded ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={theme.subText}
            />
          </TouchableOpacity>

          {sunnahExpanded ? (
            <View style={styles.sunnahList}>
              {SUNNAH_PRAYERS.map((prayer) => {
                const logged = Boolean(dayLog.sunnah?.[prayer]);
                return (
                  <TouchableOpacity
                    key={prayer}
                    testID={`sunnah-row-${prayer}`}
                    style={styles.sunnahRow}
                    onPress={() => handleToggleSunnah(prayer)}
                    accessibilityRole="button"
                  >
                    <Ionicons
                      name={logged ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={logged ? theme.brandEmerald : theme.subText}
                    />
                    <Text style={styles.sunnahRowText}>{SUNNAH_LABELS[prayer] || prayer}</Text>
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                testID="witr-row"
                style={[styles.sunnahRow, styles.witrRow]}
                onPress={handleToggleWitr}
                accessibilityRole="button"
              >
                <Ionicons
                  name={dayLog.witr ? 'checkmark-circle' : 'ellipse-outline'}
                  size={20}
                  color={dayLog.witr ? theme.brandEmerald : theme.subText}
                />
                <Text style={styles.sunnahRowText}>Witr (+3 pts)</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Interactive Prayer Logging Modal */}
      <Modal
        visible={Boolean(pickerTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerTarget(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerTarget(null)}>
          <Pressable
            style={styles.modalSheet}
            testID="status-picker-modal"
            onPress={() => {}}
          >
            <Text style={styles.modalTitle}>
              {pickerTarget ? `Log ${pickerTarget.prayer}` : 'Log Prayer'}
            </Text>

            {/* On Time Section */}
            <View style={styles.modalOnTimeBox}>
              <Text style={styles.modalSectionLabel}>On Time Window</Text>
              <View style={styles.timingPillRow}>
                {TIMING_ZONE_OPTIONS.map((zone) => {
                  const active = selectedTiming === zone.key;
                  return (
                    <TouchableOpacity
                      key={zone.key}
                      testID={`timing-option-${zone.key}`}
                      style={[
                        styles.timingPill,
                        active && { backgroundColor: zone.color, borderColor: zone.color },
                      ]}
                      onPress={() => setSelectedTiming(zone.key)}
                      accessibilityRole="button"
                    >
                      <Text
                        style={[
                          styles.timingPillText,
                          active && styles.timingPillTextActive,
                        ]}
                      >
                        {zone.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.jamaahToggleRow}>
                <View style={styles.jamaahToggleLabelWrap}>
                  <Ionicons name="people" size={18} color={theme.primary} />
                  <Text style={styles.jamaahToggleText}>Prayed in Jamaat (+4 pts)</Text>
                </View>
                <Switch
                  testID="jamaah-toggle"
                  value={jamaahEnabled}
                  onValueChange={setJamaahEnabled}
                  trackColor={{ false: theme.border, true: theme.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <TouchableOpacity
                testID="picker-save-on-time"
                style={styles.saveOnTimeBtn}
                onPress={handleSaveOnTime}
                accessibilityRole="button"
              >
                <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                <Text style={styles.saveOnTimeBtnText}>
                  {jamaahEnabled ? 'Save On Time (Jamaat)' : 'Save On Time'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Late & Missed Options */}
            <TouchableOpacity
              testID={`picker-option-${PRAYER_STATUSES.LATE_QADA}`}
              style={styles.modalOption}
              onPress={() => handleSelectDirectStatus(PRAYER_STATUSES.LATE_QADA)}
              accessibilityRole="button"
            >
              <Ionicons name="time" size={20} color="#D97706" />
              <Text style={styles.modalOptionText}>Late (+5 pts · resets streak)</Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID={`picker-option-${PRAYER_STATUSES.MISSED}`}
              style={styles.modalOption}
              onPress={() => handleSelectDirectStatus(PRAYER_STATUSES.MISSED)}
              accessibilityRole="button"
            >
              <Ionicons name="close-circle" size={20} color="#DC2626" />
              <Text style={styles.modalOptionText}>Missed (0 pts · resets streak)</Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="picker-option-clear"
              style={[styles.modalOption, styles.modalClearOption]}
              onPress={() => handleSelectDirectStatus(null)}
              accessibilityRole="button"
            >
              <Ionicons name="trash-outline" size={18} color={theme.subText} />
              <Text style={styles.modalClearText}>Clear log</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (theme, isDark) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.background,
    },
    container: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 120,
      gap: 14,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    headerTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },
    backButton: {
      padding: 4,
      marginLeft: -4,
    },
    headerTitle: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 19,
      color: theme.text,
    },
    streakPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: theme.brandLightGreen,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
    },
    streakText: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: theme.brandForestInk,
      fontVariant: ['tabular-nums'],
    },
    dateBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: theme.card,
      borderColor: theme.border,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 6,
    },
    dateNavBtn: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dateNavBtnDisabled: {
      opacity: 0.3,
    },
    dateBarLabel: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: theme.text,
    },
    countdownPillShell: {
      borderRadius: 24,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)',
    },
    countdownCard: {
      paddingVertical: 14,
      paddingHorizontal: 18,
    },
    countdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    countdownTextCol: {
      flexShrink: 1,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },
    countdownNextName: {
      fontSize: 22,
      fontFamily: 'Unbounded-Bold',
      letterSpacing: -0.5,
      color: '#FFFFFF',
    },
    countdownStartsIn: {
      fontSize: 15,
      fontFamily: 'Syne-Regular',
      lineHeight: 20,
      color: 'rgba(255, 255, 255, 0.72)',
    },
    countdownGrid: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    countdownBox: {
      alignItems: 'center',
      width: 48,
    },
    digitBg: {
      width: '100%',
      height: 36,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 3,
      backgroundColor: 'rgba(255, 255, 255, 0.12)',
    },
    digitText: {
      fontSize: 16,
      fontFamily: 'Unbounded-Bold',
      fontVariant: ['tabular-nums'],
      color: '#FFFFFF',
    },
    countdownLabel: {
      fontSize: 8,
      fontFamily: 'Syne-Bold',
      letterSpacing: 0.5,
      color: 'rgba(255, 255, 255, 0.72)',
    },
    scoreCard: {
      backgroundColor: theme.card,
      borderColor: theme.border,
      borderWidth: 1,
      borderRadius: 22,
      padding: 16,
      gap: 12,
    },
    scoreHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    scoreEyebrow: {
      fontFamily: 'Syne-Bold',
      fontSize: 11,
      letterSpacing: 0.8,
      color: theme.subText,
    },
    scoreValueRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 5,
      marginTop: 2,
    },
    scoreValue: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 28,
      color: theme.text,
      fontVariant: ['tabular-nums'],
    },
    scoreUnit: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: theme.subText,
    },
    scoreBadgesCol: {
      alignItems: 'flex-end',
      gap: 6,
    },
    scoreSummaryPill: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.16)' : '#ECFDF5',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    scoreSummaryText: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: theme.primary,
      fontVariant: ['tabular-nums'],
    },
    bonusPill: {
      backgroundColor: isDark ? 'rgba(14, 165, 233, 0.18)' : '#E0F2FE',
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
    },
    bonusPillText: {
      fontFamily: 'Syne-Bold',
      fontSize: 11,
      color: isDark ? '#7DD3FC' : '#0369A1',
      fontVariant: ['tabular-nums'],
    },
    urgencyBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: isDark ? 'rgba(217, 119, 6, 0.25)' : '#FEF3C7',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(254, 243, 199, 0.35)' : '#F59E0B',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      alignSelf: 'flex-start',
    },
    urgencyBannerText: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: isDark ? '#FEF3C7' : '#92400E',
    },
    scatterGrid: {
      gap: 6,
    },
    scatterBand: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 10,
      paddingVertical: 8,
      paddingHorizontal: 10,
    },
    scatterYLabel: {
      width: 52,
      fontFamily: 'Syne-Bold',
      fontSize: 10,
      color: theme.subText,
    },
    scatterYSpacer: {
      width: 52,
    },
    scatterColumns: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
    },
    scatterCell: {
      width: 24,
      height: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scatterDot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scatterDotJamaah: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 2.5,
    },
    scatterDotMissed: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 1.5,
      borderColor: '#DC2626',
      backgroundColor: isDark ? 'rgba(220, 38, 38, 0.2)' : '#FEE2E2',
    },
    scatterEmptyDot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.22)',
    },
    scatterXRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingTop: 2,
    },
    scatterXLabel: {
      width: 34,
      textAlign: 'center',
      fontFamily: 'Syne-Bold',
      fontSize: 10,
      color: theme.subText,
    },
    scoreFootnote: {
      fontFamily: 'Syne-Regular',
      fontSize: 11,
      color: theme.subText,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionTitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 14,
      color: theme.text,
    },
    sectionHint: {
      fontFamily: 'Syne-Regular',
      fontSize: 11,
      color: theme.subText,
    },
    listCard: {
      backgroundColor: theme.utilityCardBg,
      borderColor: theme.utilityCardBorder,
      borderWidth: 1,
      borderRadius: 18,
      overflow: 'hidden',
    },
    prayerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 14,
    },
    rowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: theme.utilityCardBorder,
    },
    activeRow: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.10)' : 'rgba(14, 137, 83, 0.08)',
    },
    urgentRow: {
      backgroundColor: isDark ? 'rgba(217, 119, 6, 0.18)' : '#FEF3C7',
    },
    pressedRow: {
      opacity: 0.75,
    },
    prayerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    prayerName: {
      fontFamily: 'Syne-Bold',
      fontSize: 15,
      color: theme.text,
    },
    prayerTime: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: theme.subText,
      marginTop: 2,
    },
    statusChip: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.45)' : '#FFFFFF',
    },
    statusChipText: {
      fontFamily: 'Syne-Bold',
      fontSize: 11,
      color: theme.subText,
    },
    urgentChip: {
      borderColor: '#D97706',
      backgroundColor: isDark ? 'rgba(217, 119, 6, 0.25)' : '#FDE68A',
    },
    urgentChipText: {
      color: isDark ? '#FDE68A' : '#92400E',
    },
    sunnahContainer: {
      backgroundColor: theme.card,
      borderColor: theme.border,
      borderWidth: 1,
      borderRadius: 18,
      overflow: 'hidden',
    },
    sunnahHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 14,
    },
    sunnahTitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 14,
      color: theme.text,
    },
    sunnahSubtitle: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: theme.subText,
      marginTop: 2,
    },
    sunnahList: {
      borderTopWidth: 1,
      borderTopColor: theme.border,
      paddingHorizontal: 14,
      paddingVertical: 8,
      gap: 4,
    },
    sunnahRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 8,
    },
    witrRow: {
      borderTopWidth: 1,
      borderTopColor: theme.border,
      marginTop: 4,
      paddingTop: 12,
    },
    sunnahRowText: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: theme.text,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: theme.modalBackdrop,
      justifyContent: 'center',
      padding: 20,
    },
    modalSheet: {
      backgroundColor: theme.card,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 18,
      gap: 8,
    },
    modalTitle: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 16,
      color: theme.text,
      marginBottom: 4,
    },
    modalOnTimeBox: {
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.4)' : '#F8FAFC',
      borderColor: theme.border,
      borderWidth: 1,
      borderRadius: 16,
      padding: 12,
      gap: 12,
      marginBottom: 4,
    },
    modalSectionLabel: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: theme.subText,
    },
    timingPillRow: {
      flexDirection: 'row',
      gap: 8,
    },
    timingPill: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: 'center',
      backgroundColor: theme.card,
    },
    timingPillText: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: theme.text,
    },
    timingPillTextActive: {
      color: '#FFFFFF',
    },
    jamaahToggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    jamaahToggleLabelWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    jamaahToggleText: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: theme.text,
    },
    saveOnTimeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: theme.primary,
      paddingVertical: 11,
      borderRadius: 12,
    },
    saveOnTimeBtnText: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: '#FFFFFF',
    },
    modalOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 11,
      paddingHorizontal: 10,
      borderRadius: 12,
    },
    modalOptionText: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: theme.text,
    },
    modalClearOption: {
      borderTopWidth: 1,
      borderTopColor: theme.border,
      marginTop: 2,
      paddingTop: 12,
    },
    modalClearText: {
      fontFamily: 'Syne-Bold',
      fontSize: 13,
      color: theme.subText,
    },
  });
