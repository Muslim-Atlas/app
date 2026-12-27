import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import PrayerTrackerScreen from '../../src/screens/PrayerTrackerScreen';
import { lightTheme } from '../../src/context/ThemeContext';
import {
  createDayLog,
  PRAYER_STATUSES,
  TIMING_ZONES,
  TRACKER_MODES,
} from '../../src/utils/prayerTracker';

const mockSetSelectedDate = jest.fn();
const mockSetPrayerStatus = jest.fn();
const mockSetTrackerMode = jest.fn();
const mockApplyExcusedDay = jest.fn();

let mockSelectedDate = '2026-12-27';
let mockTrackerMode = TRACKER_MODES.NORMAL;
let mockLogsByDate = {};
let mockStreak = 12;

jest.mock('../../src/context/ThemeContext', () => {
  const actual = jest.requireActual('../../src/context/ThemeContext');
  return {
    ...actual,
    useTheme: () => ({ theme: actual.lightTheme, activeMode: 'light', themeMode: 'light', setTheme: jest.fn() }),
  };
});

jest.mock('../../src/context/PrayerTrackerContext', () => ({
  usePrayerTracker: () => {
    const { calculateDailySummary, createDayLog: makeLog } = jest.requireActual('../../src/utils/prayerTracker');
    const getDayLog = (date = mockSelectedDate) => mockLogsByDate[date] || makeLog(date);
    return {
      selectedDate: mockSelectedDate,
      setSelectedDate: mockSetSelectedDate,
      trackerMode: mockTrackerMode,
      setTrackerMode: mockSetTrackerMode,
      applyExcusedDay: mockApplyExcusedDay,
      getDayLog,
      getDailySummary: (date = mockSelectedDate) => calculateDailySummary(getDayLog(date)),
      getStreak: () => mockStreak,
      setPrayerStatus: mockSetPrayerStatus,
    };
  },
}));

const mockCalculatePrayerTimes = jest.fn((_lat, _lng, dateObj) => {
  const isTomorrow = dateObj && dateObj.getDate() === 28;
  return {
    Fajr: isTomorrow ? '05:20' : '05:12',
    Sunrise: '06:48',
    Dhuhr: '12:04',
    Asr: '14:03',
    Maghrib: '15:49',
    Isha: '17:22',
  };
});

jest.mock('../../src/context/PrayerSettingsContext', () => ({
  usePrayerSettings: () => ({
    asrMethod: 'hanafi',
    prayerOffsets: { Fajr: 0, Sunrise: 0, Dhuhr: 10, Asr: 0, Maghrib: 0, Isha: 0 },
    calculationMethod: 'MuslimWorldLeague',
    highLatitudeRule: 'MiddleOfTheNight',
  }),
}));

jest.mock('../../src/utils/prayerEngine', () => ({
  calculatePrayerTimes: (...args) => mockCalculatePrayerTimes(...args),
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
    MaterialCommunityIcons: ({ name }) => <Text>{name}</Text>,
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
    mockSelectedDate = '2026-12-27';
    mockTrackerMode = TRACKER_MODES.NORMAL;
    mockStreak = 12;

    const todayLog = createDayLog('2026-12-27');
    todayLog.fard = {
      Fajr: PRAYER_STATUSES.IN_JAMAAH,
      Dhuhr: PRAYER_STATUSES.ON_TIME,
      Asr: null,
      Maghrib: PRAYER_STATUSES.IN_JAMAAH,
      Isha: PRAYER_STATUSES.LATE_QADA,
    };
    todayLog.fardTiming = {
      Fajr: TIMING_ZONES.EARLY,
      Dhuhr: TIMING_ZONES.EARLY,
      Asr: null,
      Maghrib: TIMING_ZONES.EARLY,
      Isha: null,
    };
    todayLog.sunnah.FajrBefore = PRAYER_STATUSES.ON_TIME;
    todayLog.sunnah.DhuhrBefore = PRAYER_STATUSES.ON_TIME;
    todayLog.sunnah.DhuhrAfter = PRAYER_STATUSES.ON_TIME;
    todayLog.sunnah.MaghribAfter = PRAYER_STATUSES.ON_TIME;
    todayLog.witr = PRAYER_STATUSES.ON_TIME;

    mockLogsByDate = {
      '2026-12-27': todayLog,
    };
  });

  it('renders Stitch 1:1 layout: header, countdown pill, golden streak card, 110 / 100 scatter card, 5-day water bowls, courtyard artwork, and fard + night card', () => {
    const now = new Date(2026, 11, 27, 12, 48, 38); // Asr starts in ~01:14:22
    const { getByText, getByTestId, queryByTestId, queryByText } = render(<PrayerTrackerScreen now={now} />);

    expect(getByText('Prayer Tracker')).toBeTruthy();
    expect(getByTestId('tracker-mode-label').props.children).toBe('Mode');
    expect(getByTestId('tracker-countdown-pill')).toBeTruthy();
    expect(getByTestId('tracker-countdown-next-prayer').props.children).toBe('Asr');
    expect(getByTestId('streak-count-num').props.children).toBe(12);
    expect(getByTestId('streak-progress-dots')).toBeTruthy();

    expect(getByTestId('prayer-score-card')).toBeTruthy();
    expect(within(getByTestId('prayer-score-card')).getByTestId('header-date-label')).toBeTruthy();
    expect(getByTestId('prayer-score-value').props.children).toBe(110);
    expect(getByText(' / 100')).toBeTruthy();
    ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].forEach((prayer) => {
      expect(getByTestId(`scatter-dot-${prayer}`)).toBeTruthy();
      expect(getByTestId(`fard-circle-${prayer}`)).toBeTruthy();
    });

    // Sunnah golden S badge shown for Fajr, Dhuhr, Maghrib
    expect(getByTestId('sunnah-badge-Fajr')).toBeTruthy();
    expect(getByTestId('sunnah-badge-Dhuhr')).toBeTruthy();
    expect(getByTestId('sunnah-badge-Maghrib')).toBeTruthy();

    // 5-day glass water bowls & Courtyard card
    expect(getByTestId('five-day-water-strip')).toBeTruthy();
    expect(getByTestId('water-bowl-2026-12-27')).toBeTruthy();
    expect(getByTestId('courtyard-card')).toBeTruthy();
    expect(getByTestId('courtyard-artwork')).toBeTruthy();
    expect(getByTestId('courtyard-theme-pill')).toBeTruthy();

    // Witr & Tahajjud strip: "Night" removed, only shows "Logged" when logged
    expect(getByTestId('night-status-Witr').props.children).toBe('Logged');
    expect(queryByTestId('night-status-Tahajjud')).toBeNull();
    expect(queryByText('Night')).toBeNull();
    expect(lightTheme.brandEmerald).toBe('#0E8953');
  });

  it('switches selectedDate when tapping a 5-day water bowl and toggles Witr/Tahajjud', () => {
    const now = new Date(2026, 11, 27, 12, 48, 0);
    const { getByTestId } = render(<PrayerTrackerScreen now={now} />);

    fireEvent.press(getByTestId('water-bowl-2026-12-25'));
    expect(mockSetSelectedDate).toHaveBeenCalledWith('2026-12-25');

    fireEvent.press(getByTestId('night-toggle-Witr'));
    expect(mockSetPrayerStatus).toHaveBeenCalledWith('2026-12-27', 'witr', 'Witr', null);

    fireEvent.press(getByTestId('night-toggle-Tahajjud'));
    expect(mockSetPrayerStatus).toHaveBeenCalledWith(
      '2026-12-27',
      'sunnah',
      'Tahajjud',
      PRAYER_STATUSES.ON_TIME
    );
  });

  it('blocks logging future prayers before their start time', () => {
    const now = new Date(2026, 11, 27, 12, 48, 0); // Before Asr (14:03)
    const { getByTestId, queryByTestId } = render(<PrayerTrackerScreen now={now} />);

    expect(getByTestId('fard-circle-Asr').props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(getByTestId('fard-circle-Asr'));
    expect(queryByTestId('log-prayer-modal')).toBeNull();
  });

  it('opens Modal 1 (Log Prayer), hides Sunnah row for Asr, shows simplified Sunnah labels, and opens Modal 2 (Hour:Minute drum picker)', async () => {
    const now = new Date(2026, 11, 27, 14, 15, 0); // After Asr start (14:03)
    const { getByTestId, queryByTestId } = render(<PrayerTrackerScreen now={now} />);

    // Tap Fajr -> simplified Sunnah label "2 before"
    fireEvent.press(getByTestId('fard-circle-Fajr'));
    expect(getByTestId('sunnah-prayer-subtitle').props.children).toBe('2 before');
    fireEvent.press(getByTestId('log-modal-close'));

    // Tap Dhuhr -> simplified Sunnah label "4 before · 2 after"
    fireEvent.press(getByTestId('fard-circle-Dhuhr'));
    expect(getByTestId('sunnah-prayer-subtitle').props.children).toBe('4 before · 2 after');
    fireEvent.press(getByTestId('log-modal-close'));

    // Tap Asr circle -> opens Modal 1, Sunnah Prayers row is HIDDEN
    fireEvent.press(getByTestId('fard-circle-Asr'));
    expect(getByTestId('log-prayer-modal')).toBeTruthy();
    expect(getByTestId('log-modal-title').props.children).toBe('Log Asr');
    expect(getByTestId('log-modal-window').props.children).toBe('Window · 14:03 - 15:49');
    expect(queryByTestId('sunnah-prayer-row')).toBeNull();

    // Tap On Time -> transitions to Modal 2 Hour:Minute Drum Picker
    fireEvent.press(getByTestId('log-option-ontime'));
    expect(getByTestId('ontime-drum-modal')).toBeTruthy();
    expect(getByTestId('ontime-picker-title').props.children).toBe('When did you pray Asr?');
    expect(within(getByTestId('drum-hour-curr')).getByText('14')).toBeTruthy();
    expect(within(getByTestId('drum-min-curr')).getByText('10')).toBeTruthy();

    // Step minutes +5 -> 14:15, then Log Prayer
    fireEvent.press(getByTestId('drum-min-next'));
    expect(within(getByTestId('drum-min-curr')).getByText('15')).toBeTruthy();
    await act(async () => {
      fireEvent.press(getByTestId('ontime-confirm-btn'));
    });
    expect(mockSetPrayerStatus).toHaveBeenCalledWith(
      '2026-12-27',
      'fard',
      'Asr',
      PRAYER_STATUSES.ON_TIME,
      TIMING_ZONES.EARLY,
      '14:15'
    );

    // Re-open Asr -> On Time -> "I don't remember" logs On Time with null timestamp
    fireEvent.press(getByTestId('fard-circle-Asr'));
    fireEvent.press(getByTestId('log-option-ontime'));
    await act(async () => {
      fireEvent.press(getByTestId('ontime-unknown-btn'));
    });
    expect(mockSetPrayerStatus).toHaveBeenCalledWith(
      '2026-12-27',
      'fard',
      'Asr',
      PRAYER_STATUSES.ON_TIME,
      TIMING_ZONES.MID,
      null
    );

    // Re-open Asr -> In Masjid logs directly
    fireEvent.press(getByTestId('fard-circle-Asr'));
    await act(async () => {
      fireEvent.press(getByTestId('log-option-masjid'));
    });
    expect(mockSetPrayerStatus).toHaveBeenCalledWith(
      '2026-12-27',
      'fard',
      'Asr',
      PRAYER_STATUSES.IN_JAMAAH,
      null,
      null
    );
  });

  it('opens Tracker Mode sheet, confirms overwriting recorded prayers on Excused Pause, names selectedDate, and surfaces save errors', async () => {
    const now = new Date(2026, 11, 27, 12, 48, 0);
    const { getByTestId, queryByTestId } = render(<PrayerTrackerScreen now={now} />);

    fireEvent.press(getByTestId('tracker-mode-btn'));
    expect(getByTestId('tracker-mode-modal')).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId('mode-option-travel'));
    });
    expect(mockSetTrackerMode).toHaveBeenCalledWith(TRACKER_MODES.TRAVEL);

    // Since today has recorded prayers, Excused Pause shows inline confirmation first
    fireEvent.press(getByTestId('tracker-mode-btn'));
    fireEvent.press(getByTestId('mode-option-excused'));
    expect(getByTestId('excused-overwrite-confirm')).toBeTruthy();
    expect(getByTestId('excused-overwrite-list').props.children).toContain('Fajr, Dhuhr, Maghrib, Isha');
    expect(mockApplyExcusedDay).not.toHaveBeenCalled();

    // Cancel returns without overwriting
    fireEvent.press(getByTestId('excused-overwrite-cancel'));
    expect(queryByTestId('excused-overwrite-confirm')).toBeNull();

    // Confirm applies Excused Pause
    fireEvent.press(getByTestId('mode-option-excused'));
    await act(async () => {
      fireEvent.press(getByTestId('excused-overwrite-proceed'));
    });
    expect(mockApplyExcusedDay).toHaveBeenCalledWith('2026-12-27');

    // Failed mode save keeps sheet open and shows visible error
    mockSetTrackerMode.mockRejectedValueOnce(new Error('storage fail'));
    fireEvent.press(getByTestId('tracker-mode-btn'));
    await act(async () => {
      fireEvent.press(getByTestId('mode-option-travel'));
    });
    expect(getByTestId('mode-save-error')).toBeTruthy();
  });

  it('unlocks Asr during Travel (Qasr) mode and names non-today selectedDate in Excused Pause subtitle', () => {
    mockTrackerMode = TRACKER_MODES.TRAVEL;
    mockSelectedDate = '2026-12-25';
    const now = new Date(2026, 11, 27, 12, 48, 0);
    const { getByTestId } = render(<PrayerTrackerScreen now={now} />);

    expect(getByTestId('fard-circle-Asr').props.accessibilityState?.disabled).toBe(false);
    fireEvent.press(getByTestId('tracker-mode-btn'));
    expect(getByTestId('mode-option-excused-subtitle').props.children).not.toContain('today');
    expect(getByTestId('mode-option-excused-subtitle').props.children).toContain('25');
  });

  it('shows urgency banner when active prayer has less than 30 minutes left and is unlogged', () => {
    // Asr window is 14:03 - 15:49 and Asr is unlogged; 15:34 = 15m left
    const now = new Date(2026, 11, 27, 15, 34, 0);
    const { getByTestId, getByText } = render(<PrayerTrackerScreen now={now} />);

    expect(getByTestId('urgency-banner')).toBeTruthy();
    expect(getByText('Asr ends in 15m')).toBeTruthy();
  });

  it('passes saved prayer settings to calculatePrayerTimes and uses tomorrow Fajr for overnight countdown', () => {
    // 23:00 is after Isha (17:22); tomorrow (Dec 28) Fajr is 05:20 -> 06h 20m remaining (not 06h 12m)
    const now = new Date(2026, 11, 27, 23, 0, 0);
    const { getByTestId } = render(<PrayerTrackerScreen now={now} />);

    expect(mockCalculatePrayerTimes).toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
      now,
      expect.objectContaining({
        asrMethod: 'hanafi',
        prayerOffsets: expect.objectContaining({ Dhuhr: 10 }),
        calculationMethod: 'MuslimWorldLeague',
      })
    );
    expect(getByTestId('tracker-countdown-next-prayer').props.children).toBe('Fajr');
    const pill = getByTestId('tracker-countdown-pill');
    expect(within(pill).getByText('06')).toBeTruthy();
    expect(within(pill).getByText('20')).toBeTruthy();
  });
});
