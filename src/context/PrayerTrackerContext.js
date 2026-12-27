import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addDays,
  calculateDailySummary,
  calculateStreak,
  createDayLog,
  FARD_PRAYERS,
  getLocalDateKey,
  PRAYER_STATUSES,
  PRAYER_TRACKER_MODE_KEY,
  PRAYER_TRACKER_STORAGE_KEY,
  setPrayerStatus as updatePrayerStatus,
  toggleFardPrayer as toggleFardStatus,
  TRACKER_MODES,
} from '../utils/prayerTracker';

const PrayerTrackerContext = createContext(null);

export const PrayerTrackerProvider = ({ children }) => {
  const [logs, setLogs] = useState({});
  const logsRef = useRef(logs);
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateKey());
  const [trackerMode, setTrackerModeState] = useState(TRACKER_MODES.NORMAL);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const loadState = async () => {
      try {
        const [storedLogs, storedMode] = await Promise.all([
          AsyncStorage.getItem(PRAYER_TRACKER_STORAGE_KEY),
          AsyncStorage.getItem(PRAYER_TRACKER_MODE_KEY),
        ]);
        if (storedLogs && isMounted) {
          const parsed = JSON.parse(storedLogs);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            logsRef.current = parsed;
            setLogs(parsed);
          }
        }
        if (storedMode && isMounted && Object.values(TRACKER_MODES).includes(storedMode)) {
          setTrackerModeState(storedMode);
        }
      } catch (error) {
        console.warn('Failed to load prayer tracker logs:', error);
      } finally {
        if (isMounted) setIsReady(true);
      }
    };
    loadState();
    return () => {
      isMounted = false;
    };
  }, []);

  const persistLogs = useCallback(async (nextLogs) => {
    logsRef.current = nextLogs;
    setLogs(nextLogs);
    try {
      await AsyncStorage.setItem(PRAYER_TRACKER_STORAGE_KEY, JSON.stringify(nextLogs));
    } catch (error) {
      console.warn('Failed to save prayer tracker logs:', error);
    }
  }, []);

  const setTrackerMode = useCallback(async (mode) => {
    const nextMode = Object.values(TRACKER_MODES).includes(mode)
      ? mode
      : TRACKER_MODES.NORMAL;
    setTrackerModeState(nextMode);
    try {
      await AsyncStorage.setItem(PRAYER_TRACKER_MODE_KEY, nextMode);
    } catch (error) {
      console.warn('Failed to save prayer tracker mode:', error);
    }
  }, []);

  const setPrayerStatus = useCallback(
    async (date, group, prayer, status, timingZone, loggedTime) => {
      const dayLog = logsRef.current[date] || createDayLog(date);
      const nextDay = updatePrayerStatus(dayLog, group, prayer, status, timingZone, loggedTime);
      await persistLogs({ ...logsRef.current, [date]: nextDay });
      return nextDay;
    },
    [persistLogs]
  );

  const toggleFardPrayer = useCallback(
    async (date, prayer) => {
      const dayLog = logsRef.current[date] || createDayLog(date);
      const nextDay = toggleFardStatus(dayLog, prayer);
      await persistLogs({ ...logsRef.current, [date]: nextDay });
      return nextDay;
    },
    [persistLogs]
  );

  const applyExcusedDay = useCallback(
    async (date = selectedDate) => {
      let nextDay = logsRef.current[date] || createDayLog(date);
      FARD_PRAYERS.forEach((prayer) => {
        nextDay = updatePrayerStatus(nextDay, 'fard', prayer, PRAYER_STATUSES.EXCUSED_TRAVEL, null, null);
      });
      await persistLogs({ ...logsRef.current, [date]: nextDay });
      await setTrackerMode(TRACKER_MODES.EXCUSED);
      return nextDay;
    },
    [persistLogs, selectedDate, setTrackerMode]
  );

  const getDayLog = useCallback(
    (date = selectedDate) => logsRef.current[date] || createDayLog(date),
    [selectedDate]
  );
  const getDailySummary = useCallback(
    (date = selectedDate) => calculateDailySummary(getDayLog(date)),
    [getDayLog, selectedDate]
  );
  const getStreak = useCallback(
    (date = selectedDate) => calculateStreak(logsRef.current, date),
    [selectedDate]
  );
  const moveSelectedDate = useCallback((days) => {
    setSelectedDate((date) => addDays(date, days));
  }, []);

  return (
    <PrayerTrackerContext.Provider
      value={{
        logs,
        selectedDate,
        setSelectedDate,
        moveSelectedDate,
        trackerMode,
        setTrackerMode,
        applyExcusedDay,
        isReady,
        getDayLog,
        getDailySummary,
        getStreak,
        setPrayerStatus,
        toggleFardPrayer,
      }}
    >
      {children}
    </PrayerTrackerContext.Provider>
  );
};

export const usePrayerTracker = () => {
  const context = useContext(PrayerTrackerContext);
  if (!context) throw new Error('usePrayerTracker must be used within PrayerTrackerProvider');
  return context;
};
