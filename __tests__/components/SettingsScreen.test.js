import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SettingsScreen from '../../src/components/SettingsScreen';
import { PrayerSettingsProvider } from '../../src/context/PrayerSettingsContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { AuthProvider } from '../../src/context/AuthContext';
import { PreferencesProvider } from '../../src/context/PreferencesContext';
import { MosqueContext } from '../../src/context/MosqueContext';
import { calculatePrayerTimes } from '../../src/utils/prayerEngine';

jest.mock('../../src/utils/prayerEngine', () => ({
  calculatePrayerTimes: jest.fn((_latitude, _longitude, _date, options = {}) => ({
    Fajr: `05:${String(12 + (options.prayerOffsets?.Fajr || 0)).padStart(2, '0')}`,
    Sunrise: '06:30',
    Dhuhr: '12:15',
    Asr: '15:45',
    Maghrib: '18:20',
    Isha: '19:40',
  })),
}));

// Wrap with all required app contexts
const renderSettings = (userLocation = { coords: { latitude: 51.5, longitude: -0.1 } }) => {
  return render(
    <AuthProvider>
      <ThemeProvider>
        <PrayerSettingsProvider>
          <PreferencesProvider>
            <MosqueContext.Provider value={{ userLocation }}>
              <SettingsScreen />
            </MosqueContext.Provider>
          </PreferencesProvider>
        </PrayerSettingsProvider>
      </ThemeProvider>
    </AuthProvider>
  );
};

describe('SettingsScreen Component Tests', () => {
  it('renders settings title and primary section headers', async () => {
    const { getByText } = renderSettings();

    await waitFor(() => {
      expect(getByText('Settings')).toBeTruthy();
      expect(getByText('Prayer Times Calculation')).toBeTruthy();
      expect(getByText('Appearance')).toBeTruthy();
      expect(getByText('Notifications')).toBeTruthy();
      expect(getByText('Support')).toBeTruthy();
    });
  });

  it('renders prayer calculation rows including Method and Hanafi Asr', async () => {
    const { getByText } = renderSettings();

    await waitFor(() => {
      expect(getByText('Method')).toBeTruthy();
      expect(getByText('Hanafi Asr')).toBeTruthy();
      expect(getByText('Shadow length factor 2')).toBeTruthy();
      expect(getByText('High Latitude')).toBeTruthy();
    });
  });

  it('shows calculated prayer times in brackets in Manual Adjustments', async () => {
    const { getByText } = renderSettings();

    await waitFor(() => expect(getByText('Manual Adjustments')).toBeTruthy());
    fireEvent.press(getByText('Manual Adjustments'));

    await waitFor(() => {
      expect(getByText('Fajr (05:12)')).toBeTruthy();
      expect(getByText('Sunrise (06:30)')).toBeTruthy();
      expect(getByText('Isha (19:40)')).toBeTruthy();
    });
  });

  it('reflects saved manual offsets in the displayed prayer times', async () => {
    await AsyncStorage.setItem('@muslimatlas_prayer_offsets', JSON.stringify({ Fajr: 2 }));
    const { getByText } = renderSettings();

    await waitFor(() => expect(getByText('Manual Adjustments')).toBeTruthy());
    fireEvent.press(getByText('Manual Adjustments'));

    await waitFor(() => {
      expect(getByText('Fajr (05:14)')).toBeTruthy();
    });
  });

  it('keeps prayer names unchanged when no location is available', async () => {
    const { getByText, queryByText } = renderSettings(null);

    await waitFor(() => expect(getByText('Manual Adjustments')).toBeTruthy());
    fireEvent.press(getByText('Manual Adjustments'));

    await waitFor(() => {
      expect(getByText('Fajr')).toBeTruthy();
      expect(queryByText('Fajr (05:12)')).toBeNull();
    });
  });

  it('does not throw and preserves base prayer labels when MosqueContext.Provider is missing', async () => {
    const { getAllByText, getByText, queryByText } = render(
      <AuthProvider>
        <ThemeProvider>
          <PrayerSettingsProvider>
            <PreferencesProvider>
              <SettingsScreen />
            </PreferencesProvider>
          </PrayerSettingsProvider>
        </ThemeProvider>
      </AuthProvider>
    );

    await waitFor(() => expect(getByText('Manual Adjustments')).toBeTruthy());
    fireEvent.press(getByText('Manual Adjustments'));

    await waitFor(() => {
      expect(getAllByText('Fajr').length).toBeGreaterThan(0);
      expect(getByText('Sunrise')).toBeTruthy();
      expect(queryByText('Fajr (05:12)')).toBeNull();
    });
  });

  it('falls back gracefully without calling calculatePrayerTimes for non-finite coordinates', async () => {
    calculatePrayerTimes.mockClear();
    const { getAllByText, getByText, queryByText } = renderSettings({
      coords: { latitude: undefined, longitude: NaN },
    });

    await waitFor(() => expect(getByText('Manual Adjustments')).toBeTruthy());
    fireEvent.press(getByText('Manual Adjustments'));

    await waitFor(() => {
      expect(getAllByText('Fajr').length).toBeGreaterThan(0);
      expect(getByText('Sunrise')).toBeTruthy();
      expect(queryByText('Fajr (05:12)')).toBeNull();
    });
    expect(calculatePrayerTimes).not.toHaveBeenCalled();
  });

  it('does not crash and retains base prayer labels when calculatePrayerTimes throws', async () => {
    const defaultImpl = calculatePrayerTimes.getMockImplementation();
    calculatePrayerTimes.mockImplementation(() => {
      throw new Error('Calculation failure');
    });

    try {
      const { getAllByText, getByText, queryByText } = renderSettings();

      await waitFor(() => expect(getByText('Manual Adjustments')).toBeTruthy());
      fireEvent.press(getByText('Manual Adjustments'));

      await waitFor(() => {
        expect(getAllByText('Fajr').length).toBeGreaterThan(0);
        expect(getByText('Sunrise')).toBeTruthy();
        expect(queryByText('Fajr (05:12)')).toBeNull();
      });
    } finally {
      calculatePrayerTimes.mockImplementation(defaultImpl);
    }
  });

  it('recalculates adjustedPrayerTimes on midnight rollover and clears timeout on unmount', async () => {
    const defaultImpl = calculatePrayerTimes.getMockImplementation();
    jest.useFakeTimers();
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
    try {
      jest.setSystemTime(new Date(2026, 11, 25, 23, 59, 50, 0));
      calculatePrayerTimes.mockImplementation((_latitude, _longitude, date) => {
        const day = date.getDate();
        return {
          Fajr: day === 26 ? '05:15' : '05:12',
          Sunrise: '06:30',
          Dhuhr: '12:15',
          Asr: '15:45',
          Maghrib: '18:20',
          Isha: '19:40',
        };
      });

      const { getByText, unmount } = renderSettings();

      await waitFor(() => expect(getByText('Manual Adjustments')).toBeTruthy());
      fireEvent.press(getByText('Manual Adjustments'));

      await waitFor(() => {
        expect(getByText('Fajr (05:12)')).toBeTruthy();
      });

      act(() => {
        jest.advanceTimersByTime(11000);
      });

      await waitFor(() => {
        expect(getByText('Fajr (05:15)')).toBeTruthy();
      });

      clearTimeoutSpy.mockClear();
      unmount();
      expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
    } finally {
      clearTimeoutSpy.mockRestore();
      calculatePrayerTimes.mockImplementation(defaultImpl);
      jest.useRealTimers();
    }
  });

  it('allows toggling Hanafi Asr switch', async () => {
    const { getByText, getAllByRole } = renderSettings();

    await waitFor(() => {
      expect(getByText('Hanafi Asr')).toBeTruthy();
    });

    const switches = getAllByRole('switch');
    expect(switches.length).toBeGreaterThan(0);

    // Toggle switch
    fireEvent(switches[1], 'valueChange', true);
  });

  it('allows expanding calculation method picker and selecting Muslim Atlas (Default)', async () => {
    const { getByText, getAllByText } = renderSettings();

    await waitFor(() => {
      expect(getByText('Method')).toBeTruthy();
    });

    // Press the Method row to expand the picker
    fireEvent.press(getByText('Method'));

    // Verify the expanded picker shows the options
    await waitFor(() => {
      expect(getByText('Muslim Atlas (Default)')).toBeTruthy();
      expect(getByText('London Unified (UK)')).toBeTruthy();
      expect(getAllByText('Muslim World League').length).toBeGreaterThan(0);
    });

    // Tap to select Muslim Atlas (Default)
    fireEvent.press(getByText('Muslim Atlas (Default)'));
  });

  it('allows expanding distance units picker and selecting Kilometers (km)', async () => {
    const { getByText, getAllByText } = renderSettings();

    await waitFor(() => {
      expect(getByText('Preferences')).toBeTruthy();
      expect(getByText('Distance Units')).toBeTruthy();
    });

    // Press the Distance Units row to expand the picker
    fireEvent.press(getByText('Distance Units'));

    // Verify the expanded picker shows Miles and Kilometers
    await waitFor(() => {
      expect(getByText('Miles (UK / US)')).toBeTruthy();
      expect(getByText('Kilometers (Metric)')).toBeTruthy();
    });

    // Tap to select Kilometers (Metric)
    fireEvent.press(getByText('Kilometers (Metric)'));
  });

  it('shows None dropdown without a pre-reminder switch and handles legacy disabled state', async () => {
    await AsyncStorage.setItem(
      '@muslimatlas_notification_settings',
      JSON.stringify({
        enabled: true,
        prayers: { Fajr: true, Dhuhr: true, Asr: true, Maghrib: true, Isha: true },
        preReminders: {
          Fajr: { enabled: false, minutes: 15 },
          Dhuhr: { enabled: false, minutes: 0 },
          Asr: { enabled: false, minutes: 15 },
          Maghrib: { enabled: false, minutes: 15 },
          Isha: { enabled: false, minutes: 15 },
        },
      })
    );

    const { getAllByRole, getAllByText, getByText } = renderSettings();

    await waitFor(() => {
      expect(getByText('Fajr')).toBeTruthy();
      expect(getAllByText('None')).toHaveLength(5);
    });

    // Switches: Dark Mode (1) + Hanafi Asr (1) + Allow Notifications (1) + 5 Prayers (5) = 8
    // No per-prayer pre-reminder switches should exist.
    expect(getAllByRole('switch')).toHaveLength(8);
  });

  it('allows selecting 15 mins and then None in the pre-reminder dropdown modal', async () => {
    await AsyncStorage.setItem(
      '@muslimatlas_notification_settings',
      JSON.stringify({
        enabled: true,
        prayers: { Fajr: true, Dhuhr: false, Asr: false, Maghrib: false, Isha: false },
        preReminders: {
          Fajr: { enabled: false, minutes: 15 },
        },
      })
    );

    const { getByText } = renderSettings();

    await waitFor(() => {
      expect(getByText('None')).toBeTruthy();
    });

    // Open Fajr pre-reminder modal
    fireEvent.press(getByText('None'));

    await waitFor(() => {
      expect(getByText('Fajr Pre-Reminder')).toBeTruthy();
      expect(getByText('15 mins before')).toBeTruthy();
      expect(getByText('1 hour before')).toBeTruthy();
    });

    // Select 15 mins
    fireEvent.press(getByText('15 mins before'));

    await waitFor(() => {
      expect(getByText('15 mins')).toBeTruthy();
    });

    // Re-open modal and select None
    fireEvent.press(getByText('15 mins'));

    await waitFor(() => {
      expect(getByText('Fajr Pre-Reminder')).toBeTruthy();
      expect(getByText('None')).toBeTruthy();
    });

    fireEvent.press(getByText('None'));

    await waitFor(() => {
      expect(getByText('None')).toBeTruthy();
    });

    const stored = JSON.parse(await AsyncStorage.getItem('@muslimatlas_notification_settings'));
    expect(stored.preReminders.Fajr).toEqual({ enabled: false, minutes: 0 });
  });
});

