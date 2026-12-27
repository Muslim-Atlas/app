import React from 'react';
import { StyleSheet } from 'react-native';
import { render, waitFor, fireEvent } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import HomeScreen from '../../src/screens/HomeScreen';
import { MosqueContext } from '../../src/context/MosqueContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { PrayerSettingsProvider } from '../../src/context/PrayerSettingsContext';
import * as prayerEngine from '../../src/utils/prayerEngine';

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

    await waitFor(
      () => {
        expect(getByText(/London/)).toBeTruthy();
      },
      { timeout: 5000 }
    );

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

describe('HomeScreen prayer day navigation (MA-16)', () => {
  const originalFetch = global.fetch;

  const baseContextValue = {
    userLocation: {
      coords: { latitude: 51.5074, longitude: -0.1278 },
    },
    userLocationName: 'London',
    searchOrigin: null,
    searchLocationName: '',
    isRefreshing: false,
    forceRefreshData: jest.fn(),
  };

  const renderHome = () =>
    render(
      <ThemeProvider>
        <PrayerSettingsProvider>
          <MosqueContext.Provider value={baseContextValue}>
            <HomeScreen navigation={{ navigate: jest.fn() }} />
          </MosqueContext.Provider>
        </PrayerSettingsProvider>
      </ThemeProvider>
    );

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
              date: {
                hijri: { day: '10', month: { en: 'Rajab' }, year: '1448' },
                gregorian: { day: '20', month: { en: 'December' } },
              },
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
    jest.restoreAllMocks();
  });

  it('steps forward and backward, opens picker to jump/reset, and enforces -7..+14 limits', async () => {
    const { getByTestId, queryByTestId } = renderHome();

    await waitFor(() => {
      expect(getByTestId('prayer-day-label')).toHaveTextContent('Today');
    }, { timeout: 5000 });
    expect(queryByTestId('prayer-day-reset')).toBeNull();

    // Step forward via >
    fireEvent.press(getByTestId('prayer-day-next'));
    await waitFor(() => {
      expect(getByTestId('prayer-day-label')).toHaveTextContent('Tomorrow');
    });

    // Open calendar picker and reset to Today
    fireEvent.press(getByTestId('prayer-day-picker-trigger'));
    await waitFor(() => {
      expect(getByTestId('prayer-day-reset')).toBeTruthy();
    });
    fireEvent.press(getByTestId('prayer-day-reset'));
    await waitFor(() => {
      expect(getByTestId('prayer-day-label')).toHaveTextContent('Today');
    }, { timeout: 5000 });

    // Jump directly to -7 via calendar picker -> prev button disabled
    fireEvent.press(getByTestId('prayer-day-picker-trigger'));
    if (!queryByTestId('prayer-day-option--7')) {
      fireEvent.press(getByTestId('calendar-prev-month'));
    }
    fireEvent.press(getByTestId('prayer-day-option--7'));
    await waitFor(() => {
      expect(getByTestId('prayer-day-prev').props.accessibilityState.disabled).toBe(true);
      expect(getByTestId('prayer-day-next').props.accessibilityState.disabled).toBe(false);
    });

    // Jump directly to +14 via calendar picker -> next button disabled
    fireEvent.press(getByTestId('prayer-day-picker-trigger'));
    if (!queryByTestId('prayer-day-option-14')) {
      fireEvent.press(getByTestId('calendar-next-month'));
    }
    fireEvent.press(getByTestId('prayer-day-option-14'));
    await waitFor(() => {
      expect(getByTestId('prayer-day-next').props.accessibilityState.disabled).toBe(true);
      expect(getByTestId('prayer-day-prev').props.accessibilityState.disabled).toBe(false);
    });
  });

  it('passes apiTimings: null when calculating prayer times for non-today dates', async () => {
    const calcSpy = jest.spyOn(prayerEngine, 'calculatePrayerTimes');
    const { getByTestId } = renderHome();

    await waitFor(() => {
      expect(getByTestId('prayer-day-next')).toBeTruthy();
    }, { timeout: 5000 });

    calcSpy.mockClear();
    fireEvent.press(getByTestId('prayer-day-next'));

    await waitFor(() => {
      expect(calcSpy).toHaveBeenCalled();
    });

    const nonTodayCall = calcSpy.mock.calls.find(
      ([, , , opts]) => opts && opts.apiTimings === null
    );
    expect(nonTodayCall).toBeTruthy();
  });

  it('suppresses active-prayer highlight on non-today dates and keeps it on Today', async () => {
    const { getByTestId } = renderHome();

    await waitFor(() => {
      expect(getByTestId('prayer-pill-fajr')).toBeTruthy();
    }, { timeout: 5000 });

    const hasActiveHighlight = () =>
      ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].some((name) => {
        const flat = StyleSheet.flatten(getByTestId(`prayer-pill-${name}`).props.style);
        return flat && flat.backgroundColor === 'rgba(11,46,32,0.22)';
      });

    expect(hasActiveHighlight()).toBe(true);

    fireEvent.press(getByTestId('prayer-day-next'));
    await waitFor(() => {
      expect(getByTestId('prayer-day-label')).toHaveTextContent('Tomorrow');
    });
    expect(hasActiveHighlight()).toBe(false);

    fireEvent.press(getByTestId('prayer-day-picker-trigger'));
    fireEvent.press(getByTestId('prayer-day-reset'));
    await waitFor(() => {
      expect(getByTestId('prayer-day-label')).toHaveTextContent('Today');
    }, { timeout: 5000 });
    expect(hasActiveHighlight()).toBe(true);
  });

  it('keeps the live countdown card anchored to today and shows "Live for today" when previewing another day', async () => {
    const calcSpy = jest.spyOn(prayerEngine, 'calculatePrayerTimes');
    const { getByTestId, queryByTestId, getByText } = renderHome();

    await waitFor(() => {
      expect(getByTestId('countdown-next-prayer')).toBeTruthy();
    }, { timeout: 5000 });

    const todayNextPrayerName = getByTestId('countdown-next-prayer').props.children[0];
    expect(queryByTestId('countdown-live-label')).toBeNull();

    // Even if another day returns dramatically different times, countdown stays anchored to today
    calcSpy.mockImplementation((lat, lng, date, opts) => {
      if (opts && opts.apiTimings === null) {
        return {
          Fajr: '01:00',
          Sunrise: '02:00',
          Dhuhr: '03:00',
          Asr: '04:00',
          Maghrib: '05:00',
          Isha: '06:00',
        };
      }
      return {
        Fajr: '05:00',
        Sunrise: '06:30',
        Dhuhr: '12:15',
        Asr: '15:30',
        Maghrib: '18:00',
        Isha: '19:30',
      };
    });

    fireEvent.press(getByTestId('prayer-day-next'));
    await waitFor(() => {
      expect(getByTestId('countdown-live-label')).toBeTruthy();
    });
    expect(getByText('Live for today')).toBeTruthy();
    expect(getByTestId('countdown-next-prayer')).toHaveTextContent(`${todayNextPrayerName} starts in`);
  });

  it('recalculates prayer times immediately when MosqueContext.userLocation changes (MA-24)', async () => {
    Location.getLastKnownPositionAsync.mockResolvedValue({
      coords: { latitude: 51.5074, longitude: -0.1278 },
    });
    const baseCtx = {
      userLocation: { coords: { latitude: 51.5074, longitude: -0.1278 } },
      userLocationName: 'London',
      searchLocationName: 'London',
      isLocationLoading: false,
      isRefreshing: false,
      forceRefreshData: jest.fn(() => Promise.resolve()),
      refreshUserLocation: jest.fn(() => Promise.resolve()),
    };
    const navigation = { navigate: jest.fn() };
    prayerEngine.calculatePrayerTimes.mockClear();

    const { rerender } = render(
      <ThemeProvider>
        <PrayerSettingsProvider>
          <MosqueContext.Provider value={baseCtx}>
            <HomeScreen navigation={navigation} />
          </MosqueContext.Provider>
        </PrayerSettingsProvider>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(prayerEngine.calculatePrayerTimes).toHaveBeenCalledWith(
        51.5074,
        -0.1278,
        expect.any(Date),
        expect.any(Object)
      );
    });

    prayerEngine.calculatePrayerTimes.mockClear();
    rerender(
      <ThemeProvider>
        <PrayerSettingsProvider>
          <MosqueContext.Provider
            value={{
              ...baseCtx,
              userLocation: { coords: { latitude: 52.4862, longitude: -1.8904 } },
              userLocationName: 'Birmingham',
            }}
          >
            <HomeScreen navigation={navigation} />
          </MosqueContext.Provider>
        </PrayerSettingsProvider>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(prayerEngine.calculatePrayerTimes).toHaveBeenCalledWith(
        52.4862,
        -1.8904,
        expect.any(Date),
        expect.any(Object)
      );
    });
  });
});
