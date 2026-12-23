import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { usePrayerTracker } from '../context/PrayerTrackerContext';
import { calculatePrayerTimes } from '../utils/prayerEngine';
import {
  FARD_PRAYERS,
  PRAYER_STATUSES,
  SUNNAH_PRAYERS,
  getLocalDateKey,
  getUrgentPrayer,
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
    label: "In Jama'ah",
    shortLabel: "Jama'ah",
    icon: 'people',
    color: '#0E6B4E',
  },
  [PRAYER_STATUSES.LATE_QADA]: {
    label: 'Late',
    shortLabel: 'Late',
    icon: 'time',
    color: '#D97706',
  },
  [PRAYER_STATUSES.EXCUSED_TRAVEL]: {
    label: 'Excused',
    shortLabel: 'Excused',
    icon: 'airplane',
    color: '#64748B',
  },
};

const SUNNAH_LABELS = {
  FajrBefore: '2 Before Fajr',
  DhuhrBefore: '4 Before Dhuhr',
  DhuhrAfter: '2 After Dhuhr',
  MaghribAfter: '2 After Maghrib',
  IshaAfter: '2 After Isha',
  Duha: 'Duha',
  Tahajjud: 'Tahajjud',
};

const parseTimeToDate = (timeStr, baseDate = new Date()) => {
  if (!timeStr || !String(timeStr).includes(':')) return null;
  const [hStr, mStr] = String(timeStr).split(':');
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

export default function PrayerTrackerScreen({
  navigation,
  latitude = DEFAULT_COORDS.latitude,
  longitude = DEFAULT_COORDS.longitude,
  now: nowProp,
}) {
  const { theme } = useTheme();
  const {
    selectedDate,
    getDayLog,
    getDailySummary,
    getStreak,
    setPrayerStatus,
    toggleFardPrayer,
  } = usePrayerTracker();

  const [sunnahExpanded, setSunnahExpanded] = useState(false);
  const [pickerTarget, setPickerTarget] = useState(null);

  const now = useMemo(() => nowProp || new Date(), [nowProp]);
  const isToday = selectedDate === getLocalDateKey(now);

  const prayerTimes = useMemo(
    () => calculatePrayerTimes(latitude, longitude, now),
    [latitude, longitude, now]
  );

  const dayLog = getDayLog(selectedDate);
  const summary = getDailySummary(selectedDate);
  const streak = getStreak(selectedDate);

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

  const handleOpenPicker = (group, prayer) => {
    setPickerTarget({ group, prayer });
  };

  const handleSelectStatus = async (status) => {
    if (!pickerTarget) return;
    await setPrayerStatus(selectedDate, pickerTarget.group, pickerTarget.prayer, status);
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
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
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
            <Text style={styles.streakText}>{`Streak: ${streak} ${streak === 1 ? 'day' : 'days'}`}</Text>
          </View>
        </View>

        <LinearGradient
          colors={theme.prayerCardGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.summaryCard}
        >
          <View style={styles.summaryTopRow}>
            <Text style={styles.summaryEyebrow}>{isToday ? 'Today' : selectedDate}</Text>
            {activeWindow ? (
              <View style={styles.windowPill}>
                <Text style={styles.windowPillText}>{`Now: ${activeWindow.name}`}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.summaryCount} testID="summary-count">
            {`${isToday ? 'Today' : selectedDate} · ${summary.fardLoggedCount} / 5 Fard logged`}
          </Text>

          {urgentPrayer ? (
            <View style={styles.urgencyBanner} testID="urgency-banner">
              <Ionicons name="alert-circle" size={16} color="#FEF3C7" />
              <Text style={styles.urgencyBannerText}>
                {`${urgentPrayer.name} ends in ${urgentPrayer.minutesRemaining}m`}
              </Text>
            </View>
          ) : (
            <Text style={styles.summarySubtext}>
              {summary.fardComplete
                ? 'All 5 Fard prayers logged for today.'
                : `${summary.fardRemainingCount} remaining · Tap a row to log, long-press for status.`}
            </Text>
          )}
        </LinearGradient>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Fard Prayers</Text>
        </View>

        <View style={styles.listCard}>
          {FARD_PRAYERS.map((prayer, index) => {
            const status = dayLog.fard?.[prayer];
            const meta = status ? STATUS_META[status] : null;
            const isUrgent = urgentPrayer?.name === prayer;
            const isActive = activeWindow?.name === prayer;
            const isLast = index === FARD_PRAYERS.length - 1;

            return (
              <Pressable
                key={prayer}
                testID={`fard-row-${prayer}`}
                onPress={() => toggleFardPrayer(selectedDate, prayer)}
                onLongPress={() => handleOpenPicker('fard', prayer)}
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
                      {isUrgent ? ` · ${urgentPrayer.minutesRemaining}m left` : ''}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  testID={`status-chip-${prayer}`}
                  onPress={() => handleOpenPicker('fard', prayer)}
                  style={[
                    styles.statusChip,
                    meta && { backgroundColor: `${meta.color}1A`, borderColor: meta.color },
                    !meta && isUrgent && styles.urgentChip,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Change status for ${prayer}`}
                >
                  <Text
                    style={[
                      styles.statusChipText,
                      meta && { color: meta.color },
                      !meta && isUrgent && styles.urgentChipText,
                    ]}
                  >
                    {meta ? meta.shortLabel : isUrgent ? 'Urgent' : 'Status'}
                  </Text>
                </TouchableOpacity>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.sunnahContainer}>
          <TouchableOpacity
            testID="sunnah-toggle"
            style={styles.sunnahHeader}
            onPress={() => setSunnahExpanded((prev) => !prev)}
            accessibilityRole="button"
            accessibilityState={{ expanded: sunnahExpanded }}
          >
            <View>
              <Text style={styles.sunnahTitle}>Sunnah & Witr (optional)</Text>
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
                <Text style={styles.sunnahRowText}>Witr</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <Modal
        visible={Boolean(pickerTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerTarget(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerTarget(null)}>
          <View style={styles.modalSheet} testID="status-picker-modal">
            <Text style={styles.modalTitle}>
              {pickerTarget ? `Log ${pickerTarget.prayer}` : 'Log Prayer'}
            </Text>

            {Object.entries(STATUS_META).map(([statusKey, meta]) => (
              <TouchableOpacity
                key={statusKey}
                testID={`picker-option-${statusKey}`}
                style={styles.modalOption}
                onPress={() => handleSelectStatus(statusKey)}
                accessibilityRole="button"
              >
                <Ionicons name={meta.icon} size={20} color={meta.color} />
                <Text style={styles.modalOptionText}>{meta.label}</Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              testID="picker-option-clear"
              style={[styles.modalOption, styles.modalClearOption]}
              onPress={() => handleSelectStatus(null)}
              accessibilityRole="button"
            >
              <Ionicons name="close-circle-outline" size={20} color={theme.subText} />
              <Text style={styles.modalClearText}>Clear log</Text>
            </TouchableOpacity>
          </View>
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
      padding: 16,
      paddingBottom: 32,
      gap: 16,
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
      fontSize: 18,
      color: theme.text,
    },
    streakPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: theme.brandLightGreen,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
    },
    streakText: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: theme.brandForestInk,
    },
    summaryCard: {
      borderRadius: 20,
      padding: 18,
      gap: 8,
    },
    summaryTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    summaryEyebrow: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    windowPill: {
      backgroundColor: theme.prayerCardPillBg,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    windowPillText: {
      fontFamily: 'Syne-Bold',
      fontSize: 11,
      color: '#FFFFFF',
    },
    summaryCount: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 17,
      color: '#FFFFFF',
    },
    summarySubtext: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    urgencyBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(217, 119, 6, 0.35)',
      borderWidth: 1,
      borderColor: 'rgba(254, 243, 199, 0.45)',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      alignSelf: 'flex-start',
    },
    urgencyBannerText: {
      fontFamily: 'Syne-Bold',
      fontSize: 12,
      color: '#FEF3C7',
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
      paddingHorizontal: 10,
      paddingVertical: 5,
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
      padding: 24,
    },
    modalSheet: {
      backgroundColor: theme.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 18,
      gap: 6,
    },
    modalTitle: {
      fontFamily: 'Unbounded-Bold',
      fontSize: 15,
      color: theme.text,
      marginBottom: 8,
    },
    modalOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 10,
      borderRadius: 12,
    },
    modalOptionText: {
      fontFamily: 'Syne-Bold',
      fontSize: 14,
      color: theme.text,
    },
    modalClearOption: {
      borderTopWidth: 1,
      borderTopColor: theme.border,
      marginTop: 4,
      paddingTop: 14,
    },
    modalClearText: {
      fontFamily: 'Syne-Bold',
      fontSize: 14,
      color: theme.subText,
    },
  });
