import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addDays,
  calculateDailySummary,
  calculateStreak,
  createDayLog,
  getLocalDateKey,
  PRAYER_TRACKER_STORAGE_KEY,
  setPrayerStatus as updatePrayerStatus,
  toggleFardPrayer as toggleFardStatus,
} from '../utils/prayerTracker';

const PrayerTrackerContext = createContext(null);

export const PrayerTrackerProvider = ({ children }) => {
  const [logs, setLogs] = useState({});
  const logsRef = useRef(logs);
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateKey());
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const loadLogs = async () => {
      try {
        const stored = await AsyncStorage.getItem(PRAYER_TRACKER_STORAGE_KEY);
        if (stored && isMounted) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            logsRef.current = parsed;
            setLogs(parsed);
          }
        }
      } catch (error) {
        console.warn('Failed to load prayer tracker logs:', error);
      } finally {
        if (isMounted) setIsReady(true);
      }
    };
    loadLogs();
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

  const setPrayerStatus = useCallback(async (date, group, prayer, status, timingZone) => {
    const dayLog = logsRef.current[date] || createDayLog(date);
    const nextDay = updatePrayerStatus(dayLog, group, prayer, status, timingZone);
    await persistLogs({ ...logsRef.current, [date]: nextDay });
    return nextDay;
  }, [persistLogs]);

  const toggleFardPrayer = useCallback(async (date, prayer) => {
    const dayLog = logsRef.current[date] || createDayLog(date);
    const nextDay = toggleFardStatus(dayLog, prayer);
    await persistLogs({ ...logsRef.current, [date]: nextDay });
    return nextDay;
  }, [persistLogs]);

  const getDayLog = useCallback((date = selectedDate) => logsRef.current[date] || createDayLog(date), [selectedDate]);
  const getDailySummary = useCallback((date = selectedDate) => calculateDailySummary(getDayLog(date)), [getDayLog, selectedDate]);
  const getStreak = useCallback((date = selectedDate) => calculateStreak(logsRef.current, date), [selectedDate]);
  const moveSelectedDate = useCallback((days) => {
    setSelectedDate((date) => addDays(date, days));
  }, []);

  return (
    <PrayerTrackerContext.Provider value={{
      logs,
      selectedDate,
      setSelectedDate,
      moveSelectedDate,
      isReady,
      getDayLog,
      getDailySummary,
      getStreak,
      setPrayerStatus,
      toggleFardPrayer,
    }}>
      {children}
    </PrayerTrackerContext.Provider>
  );
};

export const usePrayerTracker = () => {
  const context = useContext(PrayerTrackerContext);
  if (!context) throw new Error('usePrayerTracker must be used within PrayerTrackerProvider');
  return context;
};
