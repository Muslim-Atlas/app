import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, Image, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, RefreshControl, Alert, Platform, AppState, PanResponder, Modal, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { MosqueContext } from '../context/MosqueContext';
import { useTheme } from '../context/ThemeContext';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { calculatePrayerTimes, adjustTimeString } from '../utils/prayerEngine';
import {
  MIN_DAY_OFFSET,
  MAX_DAY_OFFSET,
  clampDayOffset,
  addDaysToDate,
  formatHijriDate,
  formatGregorianDate,
  formatDayNavLabel,
} from '../utils/prayerDayNav';
import { usePrayerSettings } from '../context/PrayerSettingsContext';
import { updateAppWidgets } from '../../widget-task-handler';
import {
  requestNotificationPermissions,
  scheduleAllPrayerNotifications,
  cancelAllPrayerNotifications,
} from '../utils/notificationService';
import { registerBackgroundNotificationTask } from '../utils/backgroundNotificationTask';

export default function HomeScreen({ navigation }) {
  const { userLocation, userLocationName, isRefreshing, forceRefreshData } = React.useContext(MosqueContext);
  const { theme } = useTheme();
  const { asrMethod, prayerOffsets, calculationMethod, highLatitudeRule, notificationSettings } = usePrayerSettings();
  const [location, setLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [todayPrayerTimes, setTodayPrayerTimes] = useState(null);
  const [prayerDate, setPrayerDate] = useState(null);
  const [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [apiTimings, setApiTimings] = useState(null);
  const [selectedDateOffset, setSelectedDateOffset] = useState(0);
  const [dayPickerVisible, setDayPickerVisible] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1, 12, 0, 0);
  });

  // Real-time tick for prayer logic & UI clock
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleRefresh = async () => {
    const activeCoords = userLocation?.coords || location?.coords;
    if (activeCoords) {
      await fetchPrayerTimes(activeCoords.latitude, activeCoords.longitude);
    }
    await forceRefreshData();
  };

  const lastPrayerFetchedCoords = useRef(null);

  useEffect(() => {
    const active = userLocation || location;
    if (!active?.coords) return;
    const lat = active.coords.latitude;
    const lng = active.coords.longitude;

    const prev = lastPrayerFetchedCoords.current;
    const isNewLocation = !prev || Math.abs(prev.lat - lat) > 0.01 || Math.abs(prev.lng - lng) > 0.01;

    if (isNewLocation) {
      lastPrayerFetchedCoords.current = { lat, lng };
      fetchPrayerTimes(lat, lng);
    }
  }, [userLocation, location]);

  useEffect(() => {
    (async () => {
      try {
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setErrorMsg('Permission to access location was denied');
          return;
        }
        const lastKnown = await Promise.race([
          Location.getLastKnownPositionAsync().catch(() => null),
          new Promise(resolve => setTimeout(() => resolve(null), 500)),
        ]);
        const loc = lastKnown ?? await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null),
          new Promise(resolve => setTimeout(() => resolve(null), 10000)),
        ]);
        if (loc) {
          setLocation(loc);
        }
      } catch (err) {
        console.error(err);
        setErrorMsg('Failed to initialize location data');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Recalculate local prayer times whenever location, custom settings or the date changes
  useEffect(() => {
    const activeLoc = location || userLocation;
    if (activeLoc) {
      const lat = activeLoc.coords.latitude;
      const lng = activeLoc.coords.longitude;
      const times = calculatePrayerTimes(lat, lng, currentTime, {
        asrMethod,
        prayerOffsets,
        calculationMethod,
        highLatitudeRule,
        timeZone: timezone,
        apiTimings,
      });
      setTodayPrayerTimes(times);
      updateAppWidgets().catch(console.error);
    }
  }, [location, userLocation, asrMethod, prayerOffsets, calculationMethod, highLatitudeRule, timezone, apiTimings, currentTime.getDate()]);

  // ---------------------------------------------------------------------------
  // Prayer notifications: request permission once + reschedule on any change
  // ---------------------------------------------------------------------------

  // Request permission when notifications are first enabled
  useEffect(() => {
    if (notificationSettings?.enabled) {
      requestNotificationPermissions();
    }
  }, [notificationSettings?.enabled]);

  // Register the headless background task once on mount.
  // stopOnTerminate: false + startOnBoot: true means the OS will:
  //  - Keep running the task even after the app is force-killed
  //  - Re-run the task automatically after a device reboot
  // This is what ensures notifications survive without the app being open.
  useEffect(() => {
    registerBackgroundNotificationTask();
  }, []);

  // Reschedule whenever coordinates, prayer settings, or notification settings change.
  // This covers: toggling a prayer on/off, changing pre-reminder minutes,
  // changing calculation method / offsets, or moving to a new location.
  const activeCoords = location?.coords || userLocation?.coords;
  const activeLat = activeCoords?.latitude ?? null;
  const activeLng = activeCoords?.longitude ?? null;

  const currentYear = currentTime.getFullYear();
  const currentMonth = currentTime.getMonth();
  const currentDay = currentTime.getDate();

  const isTodaySelected = selectedDateOffset === 0;
  const isAtMinDay = selectedDateOffset <= MIN_DAY_OFFSET;
  const isAtMaxDay = selectedDateOffset >= MAX_DAY_OFFSET;

  const selectedDate = useMemo(
    () => addDaysToDate(new Date(currentYear, currentMonth, currentDay, 12, 0, 0), selectedDateOffset),
    [currentYear, currentMonth, currentDay, selectedDateOffset]
  );

  const calendarData = useMemo(() => {
    const todayNoon = new Date(currentYear, currentMonth, currentDay, 12, 0, 0);
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1, 12, 0, 0);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Monday-first column index: Sun(0)->6, Mon(1)->0, ..., Sat(6)->5
    const startOffset = (firstDay.getDay() + 6) % 7;

    const cells = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push({ key: `empty-${i}`, empty: true });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const cellDate = new Date(year, month, day, 12, 0, 0);
      const offset = Math.round((cellDate.getTime() - todayNoon.getTime()) / 86400000);
      const inRange = offset >= MIN_DAY_OFFSET && offset <= MAX_DAY_OFFSET;
      cells.push({
        key: `${year}-${month}-${day}`,
        empty: false,
        day,
        offset,
        inRange,
        isToday: offset === 0,
        isSelected: offset === selectedDateOffset,
      });
    }

    const monthLabel = calendarMonth.toLocaleDateString('en-GB', {
      month: 'long',
      year: 'numeric',
    });

    return { monthLabel, cells };
  }, [calendarMonth, currentYear, currentMonth, currentDay, selectedDateOffset]);

  const prayerRowPanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gestureState) =>
          Math.abs(gestureState.dx) > 12 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5,
        onPanResponderRelease: (_evt, gestureState) => {
          if (gestureState.dx <= -35) {
            setSelectedDateOffset((prev) => clampDayOffset(prev + 1));
          } else if (gestureState.dx >= 35) {
            setSelectedDateOffset((prev) => clampDayOffset(prev - 1));
          }
        },
      }),
    []
  );

  // Strictly separate todayPrayerTimes (countdown) from displayedPrayerTimes (card).
  // For non-today dates, pass apiTimings: null so adhan computes accurate Sunrise/Maghrib
  // instead of reusing today's API timings in LondonUnifiedDefault mode.
  const displayedPrayerTimes = useMemo(() => {
    if (isTodaySelected) {
      return todayPrayerTimes;
    }
    if (activeLat == null || activeLng == null) {
      return null;
    }
    return calculatePrayerTimes(activeLat, activeLng, selectedDate, {
      asrMethod,
      prayerOffsets,
      calculationMethod,
      highLatitudeRule,
      timeZone: timezone,
      apiTimings: null,
    });
  }, [
    isTodaySelected,
    todayPrayerTimes,
    activeLat,
    activeLng,
    selectedDate,
    asrMethod,
    prayerOffsets,
    calculationMethod,
    highLatitudeRule,
    timezone,
  ]);

  useEffect(() => {
    if (!notificationSettings?.enabled) {
      // If notifications turned off, cancel everything immediately
      cancelAllPrayerNotifications();
      return;
    }
    if (activeLat == null || activeLng == null) return;

    const prayerSettings = { asrMethod, prayerOffsets, calculationMethod, highLatitudeRule, timeZone: timezone };
    scheduleAllPrayerNotifications({ latitude: activeLat, longitude: activeLng }, prayerSettings, notificationSettings);
  }, [
    activeLat,
    activeLng,
    notificationSettings,
    asrMethod,
    prayerOffsets,
    calculationMethod,
    highLatitudeRule,
    timezone,
  ]);

  // Re-schedule when app returns to foreground (covers overnight date change &
  // ensures the 7-day window stays topped up)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        if (activeLat == null || activeLng == null || !notificationSettings?.enabled) return;
        const prayerSettings = { asrMethod, prayerOffsets, calculationMethod, highLatitudeRule, timeZone: timezone };
        scheduleAllPrayerNotifications({ latitude: activeLat, longitude: activeLng }, prayerSettings, notificationSettings);
      }
    });
    return () => subscription.remove();
  }, [activeLat, activeLng, notificationSettings, asrMethod, prayerOffsets, calculationMethod, highLatitudeRule, timezone]);

  const fetchPrayerTimes = async (lat, lng) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let data = null;
    try {
      const today = new Date();
      const day = String(today.getDate()).padStart(2, '0');
      const month = String(today.getMonth() + 1).padStart(2, '0');
      const year = today.getFullYear();
      const dateStr = `${day}-${month}-${year}`;

      const res = await fetch(
        `https://api.aladhan.com/v1/timings/${dateStr}?latitude=${lat}&longitude=${lng}&method=2`,
        { signal: controller.signal }
      );
      data = await res.json();
      if (data && data.data) {
        if (data.data.date) setPrayerDate(data.data.date);
        if (data.data.timings) setApiTimings(data.data.timings);
        if (data.data.meta?.timezone) {
          setTimezone(data.data.meta.timezone);
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error('Prayer times error:', err);
      }
    } finally {
      clearTimeout(timeout);
      const times = calculatePrayerTimes(lat, lng, currentTime, {
        asrMethod,
        prayerOffsets,
        calculationMethod,
        highLatitudeRule,
        timeZone: timezone,
        apiTimings: (data?.data?.timings) || apiTimings,
      });
      setTodayPrayerTimes(times);
    }
  };

  const renderPrayerCard = () => {
    if (!displayedPrayerTimes) return null;

    // In 'LondonUnifiedDefault' mode use Google API Sunrise/Maghrib WITH user manual corrections ONLY for today;
    // for other dates use pure adhan values calculated offline for selectedDate.
    const activeSunrise = (isTodaySelected && calculationMethod === 'LondonUnifiedDefault' && apiTimings?.Sunrise)
      ? adjustTimeString(apiTimings.Sunrise, prayerOffsets?.Sunrise || 0)
      : (displayedPrayerTimes.Sunrise ? displayedPrayerTimes.Sunrise.split(' ')[0] : '--:--');
    const activeMaghrib = (isTodaySelected && calculationMethod === 'LondonUnifiedDefault' && apiTimings?.Maghrib)
      ? adjustTimeString(apiTimings.Maghrib, prayerOffsets?.Maghrib || 0)
      : (displayedPrayerTimes.Maghrib ? displayedPrayerTimes.Maghrib.split(' ')[0] : '--:--');

    const prayers = [
      { name: 'Fajr', time: displayedPrayerTimes.Fajr },
      { name: 'Dhuhr', time: displayedPrayerTimes.Dhuhr },
      { name: 'Asr', time: displayedPrayerTimes.Asr },
      { name: 'Maghrib', time: activeMaghrib },
      { name: 'Isha', time: displayedPrayerTimes.Isha }
    ];

    const currentMs = currentTime.getHours() * 60 + currentTime.getMinutes();
    const getMs = (timeString) => {
        if (!timeString) return 0;
        const timeStr = timeString.split(' ')[0];
        if (!timeStr || !timeStr.includes(':')) return 0;
        const [h, m] = timeStr.split(':').map(Number);
        return (isNaN(h) || isNaN(m)) ? 0 : h * 60 + m;
    };

    const fajrMs = getMs(displayedPrayerTimes.Fajr);
    const dhuhrMs = getMs(displayedPrayerTimes.Dhuhr);
    const asrMs = getMs(displayedPrayerTimes.Asr);
    const maghribMs = getMs(activeMaghrib);
    const ishaMs = getMs(displayedPrayerTimes.Isha);

    let activeIndex = -1;
    if (isTodaySelected) {
      if (currentMs >= fajrMs && currentMs < dhuhrMs) activeIndex = 0;
      else if (currentMs >= dhuhrMs && currentMs < asrMs) activeIndex = 1;
      else if (currentMs >= asrMs && currentMs < maghribMs) activeIndex = 2;
      else if (currentMs >= maghribMs && currentMs < ishaMs) activeIndex = 3;
      else if (currentMs >= ishaMs || currentMs < fajrMs) activeIndex = 4;
    }

    const previewHijri = isTodaySelected ? null : formatHijriDate(selectedDate);
    const previewGregorian = isTodaySelected ? null : formatGregorianDate(selectedDate);
    const dayNavLabel = formatDayNavLabel(selectedDate, selectedDateOffset);

    return (
      <LinearGradient 
        testID="prayer-times-card"
        colors={theme.prayerCardGradient} 
        start={{ x: 0, y: 0 }} 
        end={{ x: 1, y: 1 }} 
        style={styles.prayerCard}
      >
        <View style={styles.prayerCardHeader}>
          <View style={styles.prayerCardMeta}>
            <Text style={styles.prayerCardTitle}>Prayer Times</Text>
            {userLocationName ? (
              <Text style={styles.prayerCardLocation}>
                <Ionicons name="location-sharp" size={13} color="#FFFFFF" /> {userLocationName}
              </Text>
            ) : null}
            {isTodaySelected && prayerDate && (
              <Text style={styles.prayerCardDate}>
                {prayerDate.hijri?.day} {prayerDate.hijri?.month?.en} {prayerDate.hijri?.year} AH
                {'\n'}{prayerDate.gregorian?.day} {prayerDate.gregorian?.month?.en}
              </Text>
            )}
            {!isTodaySelected && (
              <Text style={styles.prayerCardDate} testID="prayer-preview-date">
                {previewHijri ? `${previewHijri}\n` : ''}{previewGregorian}
              </Text>
            )}
          </View>
          <View style={styles.prayerCardClockMeta}>
            <Text style={styles.prayerCardClock}>
              {currentTime.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit' })}
            </Text>
            <View style={[styles.sunrisePill, { backgroundColor: theme.prayerCardPillBg }]}>
              <Text style={styles.sunriseText}>
                <Ionicons name="sunny-outline" size={12} color="#FFFFFF" /> Sunrise {activeSunrise}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.dayNavDividerRow}>
          <View style={[styles.dayNavDividerLine, { backgroundColor: 'rgba(255,255,255,0.2)' }]} />
          <View style={[styles.dayNavPill, { backgroundColor: theme.prayerCardPillBg }]}>
            <TouchableOpacity
              testID="prayer-day-prev"
              accessibilityRole="button"
              accessibilityLabel="Previous day"
              accessibilityState={{ disabled: isAtMinDay }}
              disabled={isAtMinDay}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
              activeOpacity={0.75}
              style={[styles.dayNavPillButton, isAtMinDay && styles.dayNavPillButtonDisabled]}
              onPress={() => setSelectedDateOffset((prev) => clampDayOffset(prev - 1))}
            >
              <Ionicons name="chevron-back" size={14} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              testID="prayer-day-picker-trigger"
              accessibilityRole="button"
              accessibilityLabel={`Select day, currently ${dayNavLabel}`}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              activeOpacity={0.75}
              style={styles.dayNavPillLabelBtn}
              onPress={() => {
                setCalendarMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1, 12, 0, 0));
                setDayPickerVisible(true);
              }}
            >
              <Text style={styles.dayNavLabel} testID="prayer-day-label" numberOfLines={1}>
                {dayNavLabel}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="prayer-day-next"
              accessibilityRole="button"
              accessibilityLabel="Next day"
              accessibilityState={{ disabled: isAtMaxDay }}
              disabled={isAtMaxDay}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
              activeOpacity={0.75}
              style={[styles.dayNavPillButton, isAtMaxDay && styles.dayNavPillButtonDisabled]}
              onPress={() => setSelectedDateOffset((prev) => clampDayOffset(prev + 1))}
            >
              <Ionicons name="chevron-forward" size={14} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
          <View style={[styles.dayNavDividerLine, { backgroundColor: 'rgba(255,255,255,0.2)' }]} />
        </View>

        <View
          testID="prayer-row"
          style={styles.prayerRow}
          {...prayerRowPanResponder.panHandlers}
        >
          {prayers.map((p, i) => {
            const isActive = i === activeIndex;
            return (
              <View
                key={i}
                testID={`prayer-pill-${p.name.toLowerCase()}`}
                style={[
                  styles.prayerItem,
                  isActive && [styles.prayerItemActive, { backgroundColor: theme.prayerCardActiveBg }],
                ]}
              >
                <Text 
                  style={[styles.prayerName, isActive && styles.prayerNameActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {p.name}
                </Text>
                <Text 
                  style={[styles.prayerTime, isActive && styles.prayerTimeActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {p.time.split(' ')[0]}
                </Text>
              </View>
            );
          })}
        </View>

        <Modal
          visible={dayPickerVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setDayPickerVisible(false)}
        >
          <Pressable
            testID="prayer-day-picker-backdrop"
            style={styles.dayPickerBackdrop}
            onPress={() => setDayPickerVisible(false)}
          >
            <Pressable
              style={[
                styles.dayPickerSheet,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
              onPress={() => {}}
            >
              <View style={styles.calendarHeader}>
                <TouchableOpacity
                  testID="calendar-prev-month"
                  accessibilityRole="button"
                  accessibilityLabel="Previous month"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() =>
                    setCalendarMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1, 12, 0, 0)
                    )
                  }
                  style={styles.calendarArrowBtn}
                >
                  <Ionicons name="chevron-back" size={18} color={theme.text} />
                </TouchableOpacity>
                <Text style={[styles.calendarMonthTitle, { color: theme.text }]}>
                  {calendarData.monthLabel}
                </Text>
                <TouchableOpacity
                  testID="calendar-next-month"
                  accessibilityRole="button"
                  accessibilityLabel="Next month"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() =>
                    setCalendarMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1, 12, 0, 0)
                    )
                  }
                  style={styles.calendarArrowBtn}
                >
                  <Ionicons name="chevron-forward" size={18} color={theme.text} />
                </TouchableOpacity>
              </View>

              <View style={styles.calendarWeekRow}>
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, idx) => (
                  <Text
                    key={`wd-${idx}`}
                    style={[styles.calendarWeekLabel, { color: theme.textSecondary }]}
                  >
                    {d}
                  </Text>
                ))}
              </View>

              <View style={styles.calendarGrid}>
                {calendarData.cells.map((cell) => {
                  if (cell.empty) {
                    return <View key={cell.key} style={styles.calendarCell} />;
                  }
                  return (
                    <TouchableOpacity
                      key={cell.key}
                      testID={`prayer-day-option-${cell.offset}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: cell.isSelected, disabled: !cell.inRange }}
                      disabled={!cell.inRange}
                      onPress={() => {
                        setSelectedDateOffset(cell.offset);
                        setDayPickerVisible(false);
                      }}
                      style={styles.calendarCell}
                    >
                      <View
                        style={[
                          styles.calendarDayCircle,
                          cell.isToday && !cell.isSelected && {
                            borderWidth: 1.5,
                            borderColor: theme.primary,
                          },
                          cell.isSelected && {
                            backgroundColor: theme.primary,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.calendarDayText,
                            { color: theme.text },
                            !cell.inRange && styles.calendarDayTextDisabled,
                            cell.isSelected && styles.calendarDayTextSelected,
                          ]}
                        >
                          {cell.day}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {!isTodaySelected && (
                <TouchableOpacity
                  testID="prayer-day-reset"
                  accessibilityRole="button"
                  accessibilityLabel="Reset to Today"
                  onPress={() => {
                    setSelectedDateOffset(0);
                    setDayPickerVisible(false);
                  }}
                  style={[styles.calendarResetBtn, { backgroundColor: theme.primary }]}
                >
                  <Text style={styles.dayPickerResetText}>Reset to Today</Text>
                </TouchableOpacity>
              )}
            </Pressable>
          </Pressable>
        </Modal>
      </LinearGradient>
    );
  };

  const renderCountdownCard = () => {
    if (!todayPrayerTimes) return null;

    const getMs = (timeString) => {
      if (!timeString) return 0;
      const timeStr = timeString.split(' ')[0];
      if (!timeStr || !timeStr.includes(':')) return 0;
      const [h, m] = timeStr.split(':').map(Number);
      return (isNaN(h) || isNaN(m)) ? 0 : h * 60 + m;
    };

    const activeMaghrib = (calculationMethod === 'LondonUnifiedDefault' && apiTimings?.Maghrib)
      ? adjustTimeString(apiTimings.Maghrib, prayerOffsets?.Maghrib || 0)
      : (todayPrayerTimes.Maghrib ? todayPrayerTimes.Maghrib.split(' ')[0] : '--:--');
    
    const currentMs = currentTime.getHours() * 60 + currentTime.getMinutes();
    const fajrMs = getMs(todayPrayerTimes.Fajr);
    const dhuhrMs = getMs(todayPrayerTimes.Dhuhr);
    const asrMs = getMs(todayPrayerTimes.Asr);
    const maghribMs = getMs(activeMaghrib);
    const ishaMs = getMs(todayPrayerTimes.Isha);

    let nextName = '';
    let nextMs = 0;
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

    const now = new Date();
    const target = new Date(now);
    target.setHours(Math.floor(nextMs / 60));
    target.setMinutes(nextMs % 60);
    target.setSeconds(0);
    target.setMilliseconds(0);
    if (isTomorrow) {
      target.setDate(target.getDate() + 1);
    }

    const diffMs = target.getTime() - now.getTime();
    if (diffMs <= 0) return null;

    const diffSecs = Math.floor(diffMs / 1000);
    const h = Math.floor(diffSecs / 3600);
    const m = Math.floor((diffSecs % 3600) / 60);
    const s = diffSecs % 60;

    const pad = (num) => String(num).padStart(2, '0');

    const getInterpolatedColors = (s) => {
      const GreenStart = [5, 150, 105];
      const GreenEnd = [4, 120, 87];
      const YellowStart = [217, 119, 6];
      const YellowEnd = [180, 83, 9];
      const RedStart = [220, 38, 38];
      const RedEnd = [153, 27, 27];
      
      const interpolate = (c1, c2, p) => [
        Math.round(c1[0] * (1 - p) + c2[0] * p),
        Math.round(c1[1] * (1 - p) + c2[1] * p),
        Math.round(c1[2] * (1 - p) + c2[2] * p)
      ];
      
      let startRgb, endRgb;
      if (s >= 4500) {
        startRgb = GreenStart;
        endRgb = GreenEnd;
      } else if (s > 3600) {
        const p = (s - 3600) / 900;
        startRgb = interpolate(YellowStart, GreenStart, p);
        endRgb = interpolate(YellowEnd, GreenEnd, p);
      } else if (s > 2700) {
        startRgb = YellowStart;
        endRgb = YellowEnd;
      } else if (s > 1800) {
        const p = (s - 1800) / 900;
        startRgb = interpolate(RedStart, YellowStart, p);
        endRgb = interpolate(RedEnd, YellowEnd, p);
      } else {
        startRgb = RedStart;
        endRgb = RedEnd;
      }
      return [
        `rgb(${startRgb[0]}, ${startRgb[1]}, ${startRgb[2]})`,
        `rgb(${endRgb[0]}, ${endRgb[1]}, ${endRgb[2]})`
      ];
    };

    const gradientColors = getInterpolatedColors(diffSecs);

    return (
      <LinearGradient 
        colors={gradientColors} 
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
            <Text style={[styles.countdownNextName, { color: '#ffffff' }]} testID="countdown-next-prayer">
              {nextName} <Text style={[styles.countdownStartsIn, { color: 'rgba(255, 255, 255, 0.7)' }]}>starts in</Text>
            </Text>
            {!isTodaySelected && (
              <Text style={styles.countdownLiveLabel} testID="countdown-live-label">
                Live for today
              </Text>
            )}
          </View>
          
          <View style={styles.countdownGrid}>
            <View style={styles.countdownBox}>
              <View style={[styles.digitBg, { backgroundColor: 'rgba(255, 255, 255, 0.1)' }]}>
                <Text style={[styles.digitText, { color: '#ffffff' }]}>{pad(h)}</Text>
              </View>
              <Text style={[styles.countdownLabel, { color: 'rgba(255, 255, 255, 0.7)' }]}>HOURS</Text>
            </View>
            
            <View style={styles.countdownBox}>
              <View style={[styles.digitBg, { backgroundColor: 'rgba(255, 255, 255, 0.1)' }]}>
                <Text style={[styles.digitText, { color: '#ffffff' }]}>{pad(m)}</Text>
              </View>
              <Text style={[styles.countdownLabel, { color: 'rgba(255, 255, 255, 0.7)' }]}>MINS</Text>
            </View>
            
            <View style={styles.countdownBox}>
              <View style={[styles.digitBg, { backgroundColor: 'rgba(255, 255, 255, 0.1)' }]}>
                <Text style={[styles.digitText, { color: '#ffffff' }]}>{pad(s)}</Text>
              </View>
              <Text style={[styles.countdownLabel, { color: 'rgba(255, 255, 255, 0.7)' }]}>SECS</Text>
            </View>
          </View>
        </View>
      </LinearGradient>
    );
  };



  if (loading) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: theme.background }]} edges={['top']}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={[styles.loadingText, { color: theme.text }]}>Loading Hub...</Text>
      </SafeAreaView>
    );
  }

  if (errorMsg) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: theme.background }]} edges={['top']}>
        <Text style={[styles.errorText, { color: theme.danger }]}>{errorMsg}</Text>
      </SafeAreaView>
    );
  }

  const utilities = [
    { id: 'qibla', title: 'Qibla', image: require('../../assets/icons/qibla.png'), action: () => Alert.alert('Coming Soon', 'Qibla compass is under development.') },
    { id: 'quran', title: 'Quran', image: require('../../assets/icons/quran.png'), action: () => Alert.alert('Coming Soon', 'Quran reading features are under development.') },
    { id: 'tracker', title: 'Tracker', image: require('../../assets/icons/tracker.png'), action: () => Alert.alert('Coming Soon', 'Track your daily prayers in an upcoming update.') },
    { id: 'tasbih', title: 'Tasbih', image: require('../../assets/icons/tasbih.png'), action: () => Alert.alert('Coming Soon', 'Digital Tasbih counter coming soon.') },
  ];

  const utilityShadow = { 
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: theme.mode === 'dark' ? 0.3 : 0.05,
    shadowRadius: 8,
    elevation: 2,
  };

  const primaryShadow = {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 6,
  };


  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView 
        contentContainerStyle={styles.scrollContent} 
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Muslim Atlas</Text>
        </View>

        {(displayedPrayerTimes || todayPrayerTimes) && (
          <View style={styles.prayerTimesContainer}>
            {renderPrayerCard()}
            <View style={{ height: 1, backgroundColor: 'rgba(255, 255, 255, 0.12)' }} />
            {renderCountdownCard()}
          </View>
        )}

        <View style={styles.utilityGrid}>
          {utilities.map(u => (
            <TouchableOpacity 
              key={u.id} 
              testID={`utility-card-${u.id}`}
              style={[
                styles.utilityCard, 
                utilityShadow,
                { 
                  backgroundColor: theme.utilityCardBg, 
                  borderColor: theme.utilityCardBorder,
                  borderWidth: 1,
                }
              ]} 
              activeOpacity={0.8}
              onPress={u.action}
            >
              <Image
                testID={`utility-icon-${u.id}`}
                source={u.image}
                style={styles.utilityIconImage}
                resizeMode="contain"
                accessibilityLabel={`${u.title} icon`}
              />
              <Text 
                style={[
                  styles.utilityTitle, 
                  { color: theme.utilityCardText }
                ]} 
                numberOfLines={1}
              >
                {u.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.primaryStack}>
          <TouchableOpacity 
            activeOpacity={0.9}
            style={[styles.primaryCardContainer, primaryShadow]}
            onPress={() => navigation.navigate('Map', { viewMode: 'list', activeCategory: 'mosque' })}
          >
            <LinearGradient
              colors={['#059669', '#0F766E']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryGradient}
            >
              <MaterialCommunityIcons 
                name="mosque" 
                size={150} 
                color="rgba(255,255,255,0.12)" 
                style={styles.cardWatermark} 
              />
              <View style={styles.primaryIconContainer}>
                <View style={[styles.whiteIconBg, { backgroundColor: '#A7F3D0' }]}>
                  <MaterialCommunityIcons name="mosque" size={30} color="#065F46" />
                </View>
              </View>
              <View style={styles.primaryTextContainer}>
                <Text style={styles.primaryTitle}>Find Mosques</Text>
                <Text style={styles.primarySubtitle}>Locate nearby prayer spaces</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity 
            activeOpacity={0.9}
            style={[styles.primaryCardContainer, primaryShadow]}
            onPress={() => navigation.navigate('Map', { viewMode: 'list', activeCategory: 'food' })}
          >
            <LinearGradient
              colors={['#EA580C', '#C2410C']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryGradient}
            >
              <MaterialCommunityIcons 
                name="silverware-fork-knife" 
                size={150} 
                color="rgba(255,255,255,0.12)" 
                style={styles.cardWatermark} 
              />
              <View style={styles.primaryIconContainer}>
                <View style={[styles.whiteIconBg, { backgroundColor: '#FFEDD5' }]}>
                  <MaterialCommunityIcons name="silverware-fork-knife" size={30} color="#9A3412" />
                </View>
              </View>
              <View style={styles.primaryTextContainer}>
                <Text style={styles.primaryTitle}>Find Halal Food</Text>
                <Text style={styles.primarySubtitle}>Discover local halal eateries</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
            </LinearGradient>
          </TouchableOpacity>
        </View>


        
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, fontSize: 16, fontFamily: 'Syne-Bold' },
  errorText: { fontSize: 16, fontFamily: 'Syne-Bold', textAlign: 'center', padding: 20 },
  scrollContent: { paddingBottom: 20 },
  header: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 26, fontFamily: 'Unbounded-Bold', textAlign: 'center' },
  
  prayerTimesContainer: {
    marginHorizontal: 20,
    borderRadius: 24,
    overflow: 'hidden',
    marginBottom: 24,
    ...Platform.select({
      ios: {
        shadowColor: '#0B2E20',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.2,
        shadowRadius: 15,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  prayerCard: {
    padding: 24,
    minHeight: 120, // Safety
  },
  prayerCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  prayerCardMeta: { flex: 1, paddingRight: 10 },
  prayerCardTitle: { fontSize: 22, fontFamily: 'Unbounded-Bold', color: '#FFFFFF', marginBottom: 4 },
  prayerCardLocation: { fontSize: 13, color: '#FFFFFF', fontFamily: 'Syne-Bold', marginBottom: 6 },
  prayerCardDate: { fontSize: 13, color: '#FFFFFF', lineHeight: 20 },
  prayerCardClockMeta: { alignItems: 'flex-end', justifyContent: 'center' },
  prayerCardClock: {
    fontSize: 32,
    fontFamily: 'Unbounded-Bold',
    color: '#FFFFFF',
    marginBottom: 8,
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  sunrisePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  sunriseText: { fontSize: 12, fontWeight: 'bold', color: '#FFFFFF' },
  prayerCardDivider: { height: 1, marginVertical: 12 },
  prayerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  prayerItem: {
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent',
    flex: 1,
  },
  prayerItemActive: { borderColor: 'rgba(255,255,255,0.28)', borderRadius: 14, overflow: 'hidden' },
  prayerName: { fontSize: 11.5, color: '#FFFFFF', marginBottom: 4, fontFamily: 'Syne-Bold' },
  prayerNameActive: { color: '#FFFFFF' },
  prayerTime: { fontSize: 14, fontWeight: 'bold', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  prayerTimeActive: { color: '#FFFFFF', fontSize: 14.5, fontWeight: 'bold', fontVariant: ['tabular-nums'] },
  dayNavDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 12,
    gap: 8,
  },
  dayNavDividerLine: {
    flex: 1,
    height: 1,
  },
  dayNavPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingHorizontal: 4,
    paddingVertical: 3,
    gap: 4,
  },
  dayNavPillButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNavPillButtonDisabled: {
    opacity: 0.32,
  },
  dayNavPillLabelBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  dayNavLabel: {
    fontSize: 12,
    fontFamily: 'Syne-Bold',
    color: '#FFFFFF',
  },
  dayPickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dayPickerSheet: {
    width: '100%',
    maxWidth: 320,
    maxHeight: '65%',
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  dayPickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  dayPickerTitle: {
    fontSize: 16,
    fontFamily: 'Syne-Bold',
  },
  dayPickerResetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  dayPickerResetText: {
    fontSize: 13,
    fontFamily: 'Syne-Bold',
    color: '#FFFFFF',
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  calendarArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarMonthTitle: {
    fontSize: 15,
    fontFamily: 'Syne-Bold',
  },
  calendarWeekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  calendarWeekLabel: {
    width: '14.2857%',
    textAlign: 'center',
    fontSize: 11,
    fontFamily: 'Syne-Bold',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calendarCell: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDayText: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  calendarDayTextDisabled: {
    opacity: 0.28,
  },
  calendarDayTextSelected: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  calendarResetBtn: {
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  countdownLiveLabel: {
    fontSize: 11,
    fontFamily: 'Syne-Bold',
    color: 'rgba(255, 255, 255, 0.78)',
    marginTop: 2,
  },
  
  primaryStack: {
    paddingHorizontal: 20,
    gap: 16,
    marginBottom: 24,
  },
  primaryCardContainer: {
    borderRadius: 24,
    overflow: 'hidden',
    width: '100%',
    alignSelf: 'stretch',
  },
  primaryGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 24,
    borderRadius: 24,
    minHeight: 110, // Safety
  },
  cardWatermark: {
    position: 'absolute',
    right: -30,
    bottom: -40,
  },
  primaryIconContainer: {
    marginRight: 18,
  },
  whiteIconBg: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryTextContainer: {
    flex: 1,
  },
  primaryTitle: {
    fontSize: 22,
    fontFamily: 'Unbounded-Bold',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  primarySubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.8)',
  },
  utilityGrid: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
    justifyContent: 'space-between',
    marginBottom: 20, // Final spacing refinement
  },
  utilityCard: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  utilityIconImage: {
    width: 44,
    height: 44,
    marginBottom: 6,
  },
  utilityTitle: {
    fontSize: 11,
    fontFamily: 'Syne-Bold',
    textAlign: 'center',
  },
  countdownCard: {
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  countdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  countdownTextCol: {
    flexShrink: 1,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  countdownNextName: {
    fontSize: 24,
    fontFamily: 'Unbounded-Bold',
    letterSpacing: -0.5,
  },
  countdownStartsIn: {
    fontSize: 16,
    fontFamily: 'Syne-Regular',
    lineHeight: 22,
  },
  countdownGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countdownBox: {
    alignItems: 'center',
    width: 52,
  },
  digitBg: {
    width: '100%',
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  digitText: {
    fontSize: 18,
    fontFamily: 'Unbounded-Bold',
    fontVariant: ['tabular-nums'],
  },
  countdownLabel: {
    fontSize: 8,
    fontFamily: 'Syne-Bold',
    letterSpacing: 0.5,
  },
});
