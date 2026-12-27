import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  decrementTasbihState,
  DEFAULT_TASBIH_STATE,
  DHIKR_PRESETS,
  getTodayDateKey,
  incrementTasbihState,
  normalizeTasbihState,
  TASBIH_MATERIALS,
  TASBIH_ORIENTATIONS,
} from '../utils/tasbihCounter';

export const TASBIH_STORAGE_KEY = '@tasbih_state_v1';

const TasbihContext = createContext(null);

export function TasbihProvider({ children }) {
  const [state, setState] = useState(DEFAULT_TASBIH_STATE);
  const [isReady, setIsReady] = useState(false);
  const stateRef = useRef(state);
  const hasLocalChange = useRef(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    let isMounted = true;
    AsyncStorage.getItem(TASBIH_STORAGE_KEY)
      .then((stored) => {
        if (!isMounted || hasLocalChange.current || !stored) return;
        try {
          const restored = normalizeTasbihState(JSON.parse(stored));
          const today = getTodayDateKey();
          const normalizedForToday =
            restored.dailyDate && restored.dailyDate !== today
              ? { ...restored, dailyTotal: 0, dailyDate: today }
              : restored;
          stateRef.current = normalizedForToday;
          setState(normalizedForToday);
        } catch (error) {
          console.warn('Failed to parse saved Tasbih state:', error);
        }
      })
      .catch((error) => console.warn('Failed to load saved Tasbih state:', error))
      .finally(() => {
        if (isMounted) setIsReady(true);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const commit = useCallback((update) => {
    hasLocalChange.current = true;
    const next = normalizeTasbihState(
      typeof update === 'function' ? update(stateRef.current) : update
    );
    stateRef.current = next;
    setState(next);
    AsyncStorage.setItem(TASBIH_STORAGE_KEY, JSON.stringify(next)).catch((error) => {
      console.warn('Failed to save Tasbih state:', error);
    });
    return next;
  }, []);

  const increment = useCallback(() => {
    const { nextState, milestoneReached, limitReached } = incrementTasbihState(stateRef.current);
    if (!limitReached) {
      commit(nextState);
    }
    return {
      count: nextState.count,
      dailyTotal: nextState.dailyTotal,
      milestoneReached,
      limitReached,
    };
  }, [commit]);

  const decrement = useCallback(() => {
    const { nextState, changed } = decrementTasbihState(stateRef.current);
    if (changed) {
      commit(nextState);
    }
    return {
      count: nextState.count,
      changed,
    };
  }, [commit]);

  const reset = useCallback(() => commit((current) => ({ ...current, count: 0 })), [commit]);
  const setTarget = useCallback((target) => {
    commit((current) => {
      if (target === null) {
        return { ...current, target: null };
      }
      const parsed = Math.floor(Number(target));
      if (!Number.isFinite(parsed) || parsed < 1) return current;
      const clampedTarget = Math.min(9999, parsed);
      return {
        ...current,
        target: clampedTarget,
        count: Math.min(current.count, clampedTarget),
      };
    });
  }, [commit]);
  const setMaterial = useCallback((material) => {
    if (TASBIH_MATERIALS.includes(material)) commit((current) => ({ ...current, material }));
  }, [commit]);
  const setOrientation = useCallback((orientation) => {
    if (TASBIH_ORIENTATIONS.includes(orientation)) {
      commit((current) => ({ ...current, orientation }));
    }
  }, [commit]);
  const setDhikr = useCallback((dhikrId) => {
    const preset = DHIKR_PRESETS.find((item) => item.id === dhikrId);
    if (!preset) return;
    commit((current) => ({
      ...current,
      dhikrId: preset.id,
      count: 0,
      target: preset.defaultTarget,
    }));
  }, [commit]);
  const setVoiceMode = useCallback((voiceMode) => {
    commit((current) => ({ ...current, voiceMode: Boolean(voiceMode) }));
  }, [commit]);
  const setSoundEnabled = useCallback((soundEnabled) => {
    commit((current) => ({ ...current, soundEnabled: Boolean(soundEnabled) }));
  }, [commit]);
  const setHapticsEnabled = useCallback((hapticsEnabled) => {
    commit((current) => ({ ...current, hapticsEnabled: Boolean(hapticsEnabled) }));
  }, [commit]);

  return (
    <TasbihContext.Provider
      value={{
        ...state,
        isReady,
        increment,
        decrement,
        reset,
        setTarget,
        setMaterial,
        setOrientation,
        setDhikr,
        setVoiceMode,
        setSoundEnabled,
        setHapticsEnabled,
      }}
    >
      {children}
    </TasbihContext.Provider>
  );
}

export function useTasbih() {
  const context = useContext(TasbihContext);
  if (!context) throw new Error('useTasbih must be used within a TasbihProvider');
  return context;
}
