import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  advanceTasbihCount,
  DEFAULT_TASBIH_STATE,
  normalizeTasbihState,
  TASBIH_MATERIALS,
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
          stateRef.current = restored;
          setState(restored);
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
    const next = advanceTasbihCount(stateRef.current);
    commit(next);
    return { count: next.count, milestoneReached: next.milestoneReached };
  }, [commit]);

  const reset = useCallback(() => commit((current) => ({ ...current, count: 0 })), [commit]);
  const setTarget = useCallback((target) => commit((current) => ({ ...current, target })), [commit]);
  const setMaterial = useCallback((material) => {
    if (TASBIH_MATERIALS.includes(material)) commit((current) => ({ ...current, material }));
  }, [commit]);
  const setPocketMode = useCallback((pocketMode) => {
    commit((current) => ({ ...current, pocketMode: Boolean(pocketMode) }));
  }, [commit]);
  const setSoundEnabled = useCallback((soundEnabled) => {
    commit((current) => ({ ...current, soundEnabled: Boolean(soundEnabled) }));
  }, [commit]);
  const setHapticsEnabled = useCallback((hapticsEnabled) => {
    commit((current) => ({ ...current, hapticsEnabled: Boolean(hapticsEnabled) }));
  }, [commit]);

  return (
    <TasbihContext.Provider value={{
      ...state,
      isReady,
      increment,
      reset,
      setTarget,
      setMaterial,
      setPocketMode,
      setSoundEnabled,
      setHapticsEnabled,
    }}>
      {children}
    </TasbihContext.Provider>
  );
}

export function useTasbih() {
  const context = useContext(TasbihContext);
  if (!context) throw new Error('useTasbih must be used within a TasbihProvider');
  return context;
}
