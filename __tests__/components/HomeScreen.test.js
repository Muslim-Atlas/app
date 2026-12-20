import React from 'react';
import { StyleSheet } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import HomeScreen from '../../src/screens/HomeScreen';
import { MosqueContext } from '../../src/context/MosqueContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { PrayerSettingsProvider } from '../../src/context/PrayerSettingsContext';

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children }) => React.createElement(React.Fragment, null, children),
    SafeAreaConsumer: ({ children }) => children(inset),
    SafeAreaView: ({ children, ...props }) => React.createElement(View, props, children),
    useSafeAreaInsets: () => inset,
  };
});

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getLastKnownPositionAsync: jest.fn(async () => ({
    coords: { latitude: 51.5074, longitude: -0.1278 },
  })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 51.5074, longitude: -0.1278 },
  })),
  Accuracy: { High: 4, Balanced: 3 },
}));

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, colors, start, end, testID, style }) =>
      React.createElement(
        View,
        {
          testID,
          style,
          accessibilityValue: { text: JSON.stringify({ colors, start, end }) },
        },
        children
      ),
  };
});

jest.mock('../../widget-task-handler', () => ({
  updateAppWidgets: jest.fn(() => Promise.resolve()),
}));

jest.mock('../../src/utils/notificationService', () => ({
  requestNotificationPermissions: jest.fn(() => Promise.resolve(true)),
  scheduleAllPrayerNotifications: jest.fn(() => Promise.resolve()),
  cancelAllPrayerNotifications: jest.fn(() => Promise.resolve()),
}));

jest.mock('../../src/utils/backgroundNotificationTask', () => ({
  registerBackgroundNotificationTask: jest.fn(() => Promise.resolve()),
}));

jest.mock('../../src/utils/prayerEngine', () => ({
  calculatePrayerTimes: jest.fn(() => ({
    Fajr: '05:00',
    Sunrise: '06:30',
    Dhuhr: '12:15',
    Asr: '15:30',
    Maghrib: '18:00',
    Isha: '19:30',
  })),
  adjustTimeString: jest.fn((value) => value),
}));

const renderHome = (mode = 'light', overrides = {}) => {
  AsyncStorage.getItem.mockResolvedValue(mode);
  const navigation = { navigate: jest.fn() };
  const mosqueContextValue = {
    userLocation: { coords: { latitude: 51.5074, longitude: -0.1278 } },
    userLocationName: 'London',
    searchLocationName: 'London',
    isRefreshing: false,
    forceRefreshData: jest.fn(() => Promise.resolve()),
    ...overrides,
  };

  return render(
    <ThemeProvider>
      <PrayerSettingsProvider>
        <MosqueContext.Provider value={mosqueContextValue}>
          <HomeScreen navigation={navigation} />
        </MosqueContext.Provider>
      </PrayerSettingsProvider>
    </ThemeProvider>
  );
};

describe('HomeScreen (MA-10 & MA-34)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    Location.getLastKnownPositionAsync.mockResolvedValue({
      coords: { latitude: 51.5074, longitude: -0.1278 },
    });
    global.fetch = jest.fn(() =>
      Promise.resolve({
        json: () =>
          Promise.resolve({
            data: {
              timings: {
                Fajr: '05:00',
                Sunrise: '06:30',
                Dhuhr: '12:15',
                Asr: '15:30',
                Maghrib: '18:00',
                Isha: '19:30',
              },
              meta: { timezone: 'Europe/London' },
            },
          }),
      })
    );
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('renders userLocationName even when searchOrigin and searchLocationName point to another city (MA-10)', async () => {
    const { getByText, queryByText } = renderHome('light', {
      userLocationName: 'London',
      searchOrigin: {
        coords: { latitude: 53.4808, longitude: -2.2426 },
      },
      searchLocationName: 'Manchester',
    });

    await waitFor(() => {
      expect(getByText(/London/)).toBeTruthy();
    });

    expect(queryByText(/Manchester/)).toBeNull();
  });

  it.each([
    ['light', '#D8EDD9', '#C2E1C5', '#0B2E20'],
    ['dark', '#12261C', '#334155', '#f8fafc'],
  ])(
    'renders universal Ultra-Light Sage prayer card, active-only pill, and transparent utility icons in %s mode (MA-34)',
    async (mode, expectedCardColor, expectedBorderColor, expectedLabelColor) => {
      const { getByTestId, getByText, unmount } = renderHome(mode);

      await waitFor(() => {
        expect(getByTestId('prayer-times-card')).toBeTruthy();
      });

      const prayerCard = getByTestId('prayer-times-card');
      const gradientMeta = JSON.parse(prayerCard.props.accessibilityValue.text);
      expect(gradientMeta).toEqual({
        colors: ['#58805B', '#507854', '#486F4C'],
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
      });

      expect(StyleSheet.flatten(getByText('Prayer Times').props.style).color).toBe('#FFFFFF');
      expect(StyleSheet.flatten(getByText('Fajr').props.style).color).toBe('#FFFFFF');
      expect(StyleSheet.flatten(getByText('05:00').props.style).color).toBe('#FFFFFF');

      const pillStyles = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].map((name) =>
        StyleSheet.flatten(getByTestId(`prayer-pill-${name}`).props.style)
      );
      const activePills = pillStyles.filter(
        (style) => style.backgroundColor === 'rgba(11,46,32,0.22)'
      );
      const inactivePills = pillStyles.filter(
        (style) => style.backgroundColor === undefined
      );
      expect(activePills).toHaveLength(1);
      expect(activePills[0].borderWidth).toBe(1);
      expect(activePills[0].borderColor).toBe('rgba(255,255,255,0.28)');
      expect(inactivePills).toHaveLength(4);

      for (const [id, title] of [
        ['qibla', 'Qibla'],
        ['quran', 'Quran'],
        ['tracker', 'Tracker'],
        ['tasbih', 'Tasbih'],
      ]) {
        const card = getByTestId(`utility-card-${id}`);
        const cardStyle = StyleSheet.flatten(card.props.style);
        expect(cardStyle.backgroundColor.toLowerCase()).toBe(expectedCardColor.toLowerCase());
        expect(cardStyle.borderColor.toLowerCase()).toBe(expectedBorderColor.toLowerCase());
        expect(StyleSheet.flatten(getByText(title).props.style).color.toLowerCase()).toBe(
          expectedLabelColor.toLowerCase()
        );

        const icon = getByTestId(`utility-icon-${id}`);
        expect(icon.type).toBe('Image');
        expect(icon.props.source).toBeDefined();

        // Confirm no inner colored background box wraps the transparent PNG cutout
        let cursor = icon.parent;
        while (cursor && cursor !== card) {
          const wrapperStyle = StyleSheet.flatten(cursor.props?.style);
          expect(wrapperStyle?.backgroundColor).toBeUndefined();
          cursor = cursor.parent;
        }
      }

      expect(getByText('Find Mosques')).toBeTruthy();
      expect(getByText('Find Halal Food')).toBeTruthy();

      unmount();
    }
  );
});
