import { renderHook, act, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PrayerSettingsProvider, usePrayerSettings } from '../../src/context/PrayerSettingsContext';
import * as notificationService from '../../src/utils/notificationService';

describe('PrayerSettingsContext Unit Tests', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  it('initializes with default values after loading', async () => {
    const { result } = renderHook(() => usePrayerSettings(), {
      wrapper: PrayerSettingsProvider,
    });

    await waitFor(() => expect(result.current).not.toBeNull());

    expect(result.current.asrMethod).toBe('standard');
    expect(result.current.calculationMethod).toBe('MuslimWorldLeague');
    expect(result.current.highLatitudeRule).toBe('Auto');
  });

  it('updates calculation method and persists to AsyncStorage', async () => {
    const { result } = renderHook(() => usePrayerSettings(), {
      wrapper: PrayerSettingsProvider,
    });

    await waitFor(() => expect(result.current).not.toBeNull());

    await act(async () => {
      await result.current.setCalculationMethod('LondonUnifiedDefault');
    });

    expect(result.current.calculationMethod).toBe('LondonUnifiedDefault');
    const stored = await AsyncStorage.getItem('@muslimatlas_calc_method');
    expect(stored).toBe('LondonUnifiedDefault');
  });

  it('updates asr method to hanafi and persists to AsyncStorage', async () => {
    const { result } = renderHook(() => usePrayerSettings(), {
      wrapper: PrayerSettingsProvider,
    });

    await waitFor(() => expect(result.current).not.toBeNull());

    await act(async () => {
      await result.current.setAsrMethod('hanafi');
    });

    expect(result.current.asrMethod).toBe('hanafi');
    const stored = await AsyncStorage.getItem('@muslimatlas_asr_method');
    expect(stored).toBe('hanafi');
  });

  it('updates prayer offsets and persists them', async () => {
    const { result } = renderHook(() => usePrayerSettings(), {
      wrapper: PrayerSettingsProvider,
    });

    await waitFor(() => expect(result.current).not.toBeNull());

    await act(async () => {
      await result.current.updatePrayerOffset('Maghrib', 7);
    });

    expect(result.current.prayerOffsets.Maghrib).toBe(7);
    const stored = await AsyncStorage.getItem('@muslimatlas_prayer_offsets');
    const parsed = JSON.parse(stored);
    expect(parsed.Maghrib).toBe(7);
  });

  it('delegates notification rescheduling to HomeScreen instead of firing duplicate calls on setting updates', async () => {
    const scheduleSpy = jest.spyOn(notificationService, 'scheduleAllPrayerNotifications').mockResolvedValue(0);
    const cancelSpy = jest.spyOn(notificationService, 'cancelAllPrayerNotifications').mockResolvedValue();

    await AsyncStorage.setItem('@cached_location', JSON.stringify({ latitude: 51.5074, longitude: -0.1278 }));
    await AsyncStorage.setItem('@muslimatlas_notification_settings', JSON.stringify({ enabled: true }));

    const { result } = renderHook(() => usePrayerSettings(), {
      wrapper: PrayerSettingsProvider,
    });

    await waitFor(() => expect(result.current).not.toBeNull());

    await act(async () => {
      await result.current.setCalculationMethod('MuslimWorldLeague');
      await result.current.updatePrayerPreReminder('Dhuhr', { enabled: true, minutes: 10 });
      await result.current.setNotificationsEnabled(false);
    });

    expect(scheduleSpy).not.toHaveBeenCalled();
    expect(cancelSpy).not.toHaveBeenCalled();

    scheduleSpy.mockRestore();
    cancelSpy.mockRestore();
  });

  it('sets enabled to false and minutes to 0 without clamping when 0 is selected', async () => {
    const { result } = renderHook(() => usePrayerSettings(), {
      wrapper: PrayerSettingsProvider,
    });

    await waitFor(() => expect(result.current).not.toBeNull());

    await act(async () => {
      await result.current.updatePrayerPreReminder('Fajr', { minutes: 15 });
    });

    expect(result.current.notificationSettings.preReminders.Fajr).toEqual({
      enabled: true,
      minutes: 15,
    });

    await act(async () => {
      await result.current.updatePrayerPreReminder('Fajr', { minutes: 0 });
    });

    expect(result.current.notificationSettings.preReminders.Fajr).toEqual({
      enabled: false,
      minutes: 0,
    });

    const stored = JSON.parse(await AsyncStorage.getItem('@muslimatlas_notification_settings'));
    expect(stored.preReminders.Fajr).toEqual({ enabled: false, minutes: 0 });
  });

  it('enables pre-reminder when a positive minute value is passed', async () => {
    const { result } = renderHook(() => usePrayerSettings(), {
      wrapper: PrayerSettingsProvider,
    });

    await waitFor(() => expect(result.current).not.toBeNull());

    await act(async () => {
      await result.current.updatePrayerPreReminder('Asr', { minutes: 60 });
    });

    expect(result.current.notificationSettings.preReminders.Asr).toEqual({
      enabled: true,
      minutes: 60,
    });
  });
});
