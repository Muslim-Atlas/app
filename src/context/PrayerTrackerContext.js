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
  const trackerModeRef = useRef(TRACKER_MODES.NORMAL);
  const localModeChangedRef = useRef(false);
  const modeRequestSeqRef = useRef(0);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const loadState = async () => {
      try {
        const [logsResult, modeResult] = await Promise.allSettled([
          AsyncStorage.getItem(PRAYER_TRACKER_STORAGE_KEY),
          AsyncStorage.getItem(PRAYER_TRACKER_MODE_KEY),
        ]);

        if (logsResult.status === 'fulfilled' && logsResult.value && isMounted) {
          try {
            const parsed = JSON.parse(logsResult.value);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              const merged = { ...parsed, ...logsRef.current };
              logsRef.current = merged;
              setLogs(merged);
            }
          } catch (parseErr) {
            console.warn('Failed to parse prayer tracker logs:', parseErr);
          }
        } else if (logsResult.status === 'rejected') {
          console.warn('Failed to load prayer tracker logs:', logsResult.reason);
        }

        if (
          modeResult.status === 'fulfilled' &&
          modeResult.value &&
          isMounted &&
          !localModeChangedRef.current &&
          Object.values(TRACKER_MODES).includes(modeResult.value)
        ) {
          trackerModeRef.current = modeResult.value;
          setTrackerModeState(modeResult.value);
        } else if (modeResult.status === 'rejected') {
          console.warn('Failed to load prayer tracker mode:', modeResult.reason);
        }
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
    const prevLogs = logsRef.current;
    logsRef.current = nextLogs;
    setLogs(nextLogs);
    try {
      await AsyncStorage.setItem(PRAYER_TRACKER_STORAGE_KEY, JSON.stringify(nextLogs));
    } catch (error) {
      logsRef.current = prevLogs;
      setLogs(prevLogs);
      console.warn('Failed to save prayer tracker logs:', error);
      throw error;
    }
  }, []);

  const setTrackerMode = useCallback(async (mode, existingReqId = null) => {
    const nextMode = Object.values(TRACKER_MODES).includes(mode)
      ? mode
      : TRACKER_MODES.NORMAL;
    const reqId = existingReqId ?? ++modeRequestSeqRef.current;
    if (existingReqId !== null && existingReqId !== modeRequestSeqRef.current) {
      return trackerModeRef.current;
    }
    const prevMode = trackerModeRef.current;
    localModeChangedRef.current = true;
    trackerModeRef.current = nextMode;
    setTrackerModeState(nextMode);
    try {
      await AsyncStorage.setItem(PRAYER_TRACKER_MODE_KEY, nextMode);
      return nextMode;
    } catch (error) {
      if (modeRequestSeqRef.current === reqId) {
        trackerModeRef.current = prevMode;
        setTrackerModeState(prevMode);
      }
      console.warn('Failed to save prayer tracker mode:', error);
      throw error;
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
      const reqId = ++modeRequestSeqRef.current;
      localModeChangedRef.current = true;
      let nextDay = logsRef.current[date] || createDayLog(date);
      FARD_PRAYERS.forEach((prayer) => {
        nextDay = updatePrayerStatus(nextDay, 'fard', prayer, PRAYER_STATUSES.EXCUSED_TRAVEL, null, null);
      });
      await persistLogs({ ...logsRef.current, [date]: nextDay });
      if (modeRequestSeqRef.current === reqId) {
        await setTrackerMode(TRACKER_MODES.EXCUSED, reqId);
      }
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
