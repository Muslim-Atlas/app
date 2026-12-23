import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import PrayerTrackerScreen from '../../src/screens/PrayerTrackerScreen';
import { lightTheme } from '../../src/context/ThemeContext';
import { PRAYER_STATUSES } from '../../src/utils/prayerTracker';

const mockToggleFardPrayer = jest.fn();
const mockSetPrayerStatus = jest.fn();

let mockDayLog = {
  date: '2026-12-21',
  fard: { Fajr: null, Dhuhr: null, Asr: null, Maghrib: null, Isha: null },
  sunnah: {
    FajrBefore: null,
    DhuhrBefore: null,
    DhuhrAfter: null,
    MaghribAfter: null,
    IshaAfter: null,
    Duha: null,
    Tahajjud: null,
  },
  witr: null,
};

let mockSummary = {
  fardLoggedCount: 0,
  fardRemainingCount: 5,
  fardComplete: false,
  sunnahLoggedCount: 0,
  sunnahTotalCount: 7,
  witrLogged: false,
};

let mockStreak = 3;

jest.mock('../../src/context/ThemeContext', () => {
  const actual = jest.requireActual('../../src/context/ThemeContext');
  return {
    ...actual,
    useTheme: () => ({ theme: actual.lightTheme, activeMode: 'light', themeMode: 'light', setTheme: jest.fn() }),
  };
});

jest.mock('../../src/context/PrayerTrackerContext', () => ({
  usePrayerTracker: () => ({
    selectedDate: '2026-12-21',
    getDayLog: () => mockDayLog,
    getDailySummary: () => mockSummary,
    getStreak: () => mockStreak,
    toggleFardPrayer: mockToggleFardPrayer,
    setPrayerStatus: mockSetPrayerStatus,
  }),
}));

jest.mock('../../src/utils/prayerEngine', () => ({
  calculatePrayerTimes: () => ({
    Fajr: '06:00',
    Sunrise: '08:00',
    Dhuhr: '12:00',
    Asr: '14:00',
    Maghrib: '16:00',
    Isha: '18:00',
  }),
}));

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, ...props }) => <View {...props}>{children}</View>,
  };
});

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Ionicons: ({ name }) => <Text>{name}</Text>,
  };
});

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }) => <View {...props}>{children}</View>,
  };
});

describe('PrayerTrackerScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStreak = 3;
    mockDayLog = {
      date: '2026-12-21',
      fard: { Fajr: 'on_time', Dhuhr: null, Asr: null, Maghrib: null, Isha: null },
      sunnah: {
        FajrBefore: null,
        DhuhrBefore: null,
        DhuhrAfter: null,
        MaghribAfter: null,
        IshaAfter: null,
        Duha: null,
        Tahajjud: null,
      },
      witr: null,
    };
    mockSummary = {
      fardLoggedCount: 1,
      fardRemainingCount: 4,
      fardComplete: false,
      sunnahLoggedCount: 0,
      sunnahTotalCount: 7,
      witrLogged: false,
    };
  });

  it('renders header, streak pill, summary card, and all 5 fard prayers', () => {
    const now = new Date(2026, 11, 21, 10, 0, 0);
    const { getByText, getByTestId } = render(<PrayerTrackerScreen now={now} />);

    expect(getByText('Prayer Tracker')).toBeTruthy();
    expect(getByText('Streak: 3 days')).toBeTruthy();
    expect(getByTestId('summary-count').props.children).toBe('Today · 1 / 5 Fard logged');
    ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].forEach((prayer) => {
      expect(getByTestId(`fard-row-${prayer}`)).toBeTruthy();
    });
    expect(lightTheme.brandEmerald).toBe('#0E8953');
  });

  it('toggles a fard prayer on tap and opens status picker from chip', () => {
    const now = new Date(2026, 11, 21, 10, 0, 0);
    const { getByTestId } = render(<PrayerTrackerScreen now={now} />);

    fireEvent.press(getByTestId('fard-row-Dhuhr'));
    expect(mockToggleFardPrayer).toHaveBeenCalledWith('2026-12-21', 'Dhuhr');

    fireEvent.press(getByTestId('status-chip-Dhuhr'));
    fireEvent.press(getByTestId(`picker-option-${PRAYER_STATUSES.IN_JAMAAH}`));
    expect(mockSetPrayerStatus).toHaveBeenCalledWith(
      '2026-12-21',
      'fard',
      'Dhuhr',
      PRAYER_STATUSES.IN_JAMAAH
    );
  });

  it('shows urgency banner when active prayer has less than 30 minutes left and is unlogged', () => {
    const now = new Date(2026, 11, 21, 13, 45, 0); // 15m before Asr (14:00)
    const { getByTestId, getByText } = render(<PrayerTrackerScreen now={now} />);

    expect(getByTestId('urgency-banner')).toBeTruthy();
    expect(getByText('Dhuhr ends in 15m')).toBeTruthy();
  });

  it('expands collapsible Sunnah & Witr section and toggles items', () => {
    const now = new Date(2026, 11, 21, 10, 0, 0);
    const { getByTestId, queryByTestId } = render(<PrayerTrackerScreen now={now} />);

    expect(queryByTestId('sunnah-row-FajrBefore')).toBeNull();
    fireEvent.press(getByTestId('sunnah-toggle'));
    expect(getByTestId('sunnah-row-FajrBefore')).toBeTruthy();

    fireEvent.press(getByTestId('sunnah-row-FajrBefore'));
    expect(mockSetPrayerStatus).toHaveBeenCalledWith(
      '2026-12-21',
      'sunnah',
      'FajrBefore',
      PRAYER_STATUSES.ON_TIME
    );

    fireEvent.press(getByTestId('witr-row'));
    expect(mockSetPrayerStatus).toHaveBeenCalledWith(
      '2026-12-21',
      'witr',
      'Witr',
      PRAYER_STATUSES.ON_TIME
    );
  });
});
