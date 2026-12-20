import React, { createContext, useState, useEffect, useContext } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'react-native';

const THEME_STORAGE_KEY = '@mosquemap_theme_preference';

const BRAND_TOKENS = {
  brandLightGreen: '#9DD1A1',
  brandEmerald: '#0E8953',
  brandDeepGreen: '#0E6B4E',
  brandForestInk: '#0B2E20',
  brandSky: '#75C5EA',
  prayerCardGradient: ['#58805B', '#507854', '#486F4C'],
  prayerCardPillBg: 'rgba(11,46,32,0.16)',
  prayerCardActiveBg: 'rgba(11,46,32,0.22)',
};

export const lightTheme = {
  mode: 'light',
  background: '#f8fafc',
  card: '#ffffff',
  text: '#0f172a',
  subText: '#64748b',
  border: '#e2e8f0',
  tint: '#059669', // Emerald
  primary: '#059669', // Emerald
  danger: '#ef4444',
  chipBg: '#f1f5f9',
  chipText: '#334155',
  utilityCardBg: '#D8EDD9',
  utilityCardBorder: '#C2E1C5',
  utilityCardText: '#0B2E20',
  modalBackdrop: 'rgba(0,0,0,0.6)',
  mapboxStyle: 'mapbox://styles/mapbox/streets-v12',
  ...BRAND_TOKENS,
};

export const darkTheme = {
  mode: 'dark',
  background: '#0f172a',
  card: '#12261C',
  text: '#f8fafc',
  subText: '#94a3b8',
  border: '#334155',
  tint: '#10b981', // Emerald Lighter
  primary: '#10b981', // Emerald (lighter)
  danger: '#f87171',
  chipBg: '#334155',
  chipText: '#f1f5f9',
  utilityCardBg: '#12261C',
  utilityCardBorder: '#334155',
  utilityCardText: '#f8fafc',
  modalBackdrop: 'rgba(0,0,0,0.8)',
  mapboxStyle: 'mapbox://styles/mapbox/dark-v11',
  ...BRAND_TOKENS,
};

const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
  const systemColorScheme = useColorScheme(); // 'light' or 'dark'
  const [themeMode, setThemeMode] = useState('system'); // 'light', 'dark', or 'system'
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const loadTheme = async () => {
      try {
        const stored = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (stored) {
          setThemeMode(stored);
        }
      } catch (e) {
        console.warn('Failed to load theme preference:', e);
      } finally {
        setIsReady(true);
      }
    };
    loadTheme();
  }, []);

  const setTheme = async (mode) => {
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, mode);
      setThemeMode(mode);
    } catch (e) {
      console.warn('Failed to save theme preference:', e);
    }
  };

  const activeMode = themeMode === 'system' ? (systemColorScheme || 'light') : themeMode;
  const theme = activeMode === 'dark' ? darkTheme : lightTheme;

  // Don't render until theme is loaded to prevent flash of wrong colors
  if (!isReady) return null;

  return (
    <ThemeContext.Provider value={{ theme, themeMode, setTheme, activeMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
