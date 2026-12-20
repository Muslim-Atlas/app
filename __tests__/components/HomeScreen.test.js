import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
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

describe('HomeScreen location decoupling (MA-10)', () => {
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

  it('renders userLocationName even when searchOrigin and searchLocationName point to another city', async () => {
    const contextValue = {
      userLocation: {
        coords: { latitude: 51.5074, longitude: -0.1278 },
      },
      userLocationName: 'London',
      searchOrigin: {
        coords: { latitude: 53.4808, longitude: -2.2426 },
      },
      searchLocationName: 'Manchester',
      isRefreshing: false,
      forceRefreshData: jest.fn(),
    };

    const { getByText, queryByText } = render(
      <ThemeProvider>
        <PrayerSettingsProvider>
          <MosqueContext.Provider value={contextValue}>
            <HomeScreen navigation={{ navigate: jest.fn() }} />
          </MosqueContext.Provider>
        </PrayerSettingsProvider>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(getByText(/London/)).toBeTruthy();
    });

    expect(queryByText(/Manchester/)).toBeNull();
  });
});
