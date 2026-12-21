import {
  addDays,
  calculateDailySummary,
  calculateStreak,
  createDayLog,
  getUrgentPrayer,
  setPrayerStatus,
  toggleFardPrayer,
} from '../../src/utils/prayerTracker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { PrayerTrackerProvider, usePrayerTracker } from '../../src/context/PrayerTrackerContext';

const completeDay = (date, status = 'on_time') => ({
  ...createDayLog(date),
  fard: Object.fromEntries(['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map((prayer) => [prayer, status])),
});

describe('prayer tracker domain helpers', () => {
  it('creates date-keyed Fard, Sunnah and Witr state and toggles a Fard prayer', () => {
    const day = createDayLog('2027-02-01');
    expect(day).toEqual({
      date: '2027-02-01',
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
    });

    const prayed = toggleFardPrayer(day, 'Fajr');
    expect(prayed.fard.Fajr).toBe('on_time');
    expect(toggleFardPrayer(prayed, 'Fajr').fard.Fajr).toBeNull();
    expect(day.fard.Fajr).toBeNull();
  });

  it('sets Fard, Sunnah and Witr statuses without mutating the original log', () => {
    const day = createDayLog('2027-02-01');
    const withFard = setPrayerStatus(day, 'fard', 'Asr', 'in_jamaah');
    const withSunnah = setPrayerStatus(withFard, 'sunnah', 'FajrBefore', 'on_time');
    const withWitr = setPrayerStatus(withSunnah, 'witr', null, 'late_qada');

    expect(withWitr.fard.Asr).toBe('in_jamaah');
    expect(withWitr.sunnah.FajrBefore).toBe('on_time');
    expect(withWitr.witr).toBe('late_qada');
    expect(day.fard.Asr).toBeNull();
    expect(day.sunnah.FajrBefore).toBeNull();
  });

  it('summarizes Fard completion and optional tracking', () => {
    const day = setPrayerStatus(createDayLog('2027-02-01'), 'fard', 'Fajr', 'excused_travel');
    const withSunnah = setPrayerStatus(day, 'sunnah', 'FajrBefore', 'on_time');
    const summary = calculateDailySummary(withSunnah);

    expect(summary).toMatchObject({
      fardLoggedCount: 1,
      fardRemainingCount: 4,
      fardComplete: false,
      sunnahLoggedCount: 1,
      sunnahTotalCount: 7,
      witrLogged: false,
    });
  });

  it('counts Excused/Travel as complete for streaks and lets an in-progress day continue yesterday', () => {
    const day1 = completeDay('2027-02-01');
    const day2 = completeDay('2027-02-02', 'excused_travel');
    const day3 = setPrayerStatus(createDayLog('2027-02-03'), 'fard', 'Fajr', 'on_time');
    const logs = { [day1.date]: day1, [day2.date]: day2, [day3.date]: day3 };

    expect(calculateStreak(logs, '2027-02-03')).toBe(2);
    expect(calculateStreak({ [day1.date]: day1, [day2.date]: day2 }, '2027-02-02')).toBe(2);
  });

  it('detects urgency only for unlogged active prayers with less than 30 minutes remaining', () => {
    const now = new Date('2027-02-01T12:00:00Z');
    expect(getUrgentPrayer({ name: 'Asr', endTime: '2027-02-01T12:29:00Z', status: null }, now))
      .toEqual({ name: 'Asr', minutesRemaining: 29 });
    expect(getUrgentPrayer({ name: 'Asr', endTime: '2027-02-01T12:30:00Z', status: null }, now)).toBeNull();
    expect(getUrgentPrayer({ name: 'Asr', endTime: '2027-02-01T12:10:00Z', status: 'on_time' }, now)).toBeNull();
    expect(getUrgentPrayer({ name: 'Asr', endTime: '2027-02-01T11:59:00Z', status: null }, now)).toBeNull();
  });

  it('switches dates with local calendar arithmetic across month and year boundaries', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });
});

describe('PrayerTrackerContext', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  it('loads saved date logs, persists changes and supports previous/next day browsing', async () => {
    await AsyncStorage.setItem('@prayer_tracker_logs_v1', JSON.stringify({
      '2027-02-01': completeDay('2027-02-01'),
    }));
    const { result } = renderHook(() => usePrayerTracker(), { wrapper: PrayerTrackerProvider });

    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.getStreak('2027-02-01')).toBe(1);
    const activeDate = result.current.selectedDate;

    act(() => result.current.moveSelectedDate(-1));
    expect(result.current.selectedDate).toBe(addDays(activeDate, -1));
    act(() => result.current.moveSelectedDate(1));
    expect(result.current.selectedDate).toBe(activeDate);

    await act(async () => {
      await result.current.setPrayerStatus(activeDate, 'fard', 'Fajr', 'excused_travel');
    });
    expect(result.current.getDayLog(activeDate).fard.Fajr).toBe('excused_travel');
    expect(JSON.parse(await AsyncStorage.getItem('@prayer_tracker_logs_v1'))[activeDate].fard.Fajr)
      .toBe('excused_travel');
  });

  it('persists the one-tap Fard toggle for the selected date', async () => {
    const { result } = renderHook(() => usePrayerTracker(), { wrapper: PrayerTrackerProvider });
    await waitFor(() => expect(result.current.isReady).toBe(true));

    await act(async () => {
      await result.current.toggleFardPrayer(result.current.selectedDate, 'Isha');
    });
    expect(result.current.getDayLog().fard.Isha).toBe('on_time');
    expect(result.current.getDailySummary().fardLoggedCount).toBe(1);
  });
});
