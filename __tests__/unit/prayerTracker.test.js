import {
  addDays,
  calculateDailyScore,
  calculateDailySummary,
  calculateStreak,
  createDayLog,
  getUrgentPrayer,
  PRAYER_STATUSES,
  setPrayerStatus,
  TIMING_ZONES,
  toggleFardPrayer,
} from '../../src/utils/prayerTracker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { PrayerTrackerProvider, usePrayerTracker } from '../../src/context/PrayerTrackerContext';

const completeDay = (date, status = PRAYER_STATUSES.ON_TIME, timing = TIMING_ZONES.EARLY) => ({
  ...createDayLog(date),
  fard: Object.fromEntries(['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map((prayer) => [prayer, status])),
  fardTiming: Object.fromEntries(['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map((prayer) => [prayer, timing])),
});

describe('prayer tracker domain helpers', () => {
  it('creates date-keyed Fard, timing, Sunnah and Witr state and toggles a Fard prayer', () => {
    const day = createDayLog('2027-02-01');
    expect(day).toEqual({
      date: '2027-02-01',
      fard: { Fajr: null, Dhuhr: null, Asr: null, Maghrib: null, Isha: null },
      fardTiming: { Fajr: null, Dhuhr: null, Asr: null, Maghrib: null, Isha: null },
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
    expect(prayed.fardTiming.Fajr).toBe('early');
    expect(toggleFardPrayer(prayed, 'Fajr').fard.Fajr).toBeNull();
    expect(toggleFardPrayer(prayed, 'Fajr').fardTiming.Fajr).toBeNull();
    expect(day.fard.Fajr).toBeNull();
  });

  it('sets Fard with timing zone, Sunnah and Witr statuses without mutating the original log', () => {
    const day = createDayLog('2027-02-01');
    const withFard = setPrayerStatus(day, 'fard', 'Asr', 'in_jamaah', 'mid');
    const withSunnah = setPrayerStatus(withFard, 'sunnah', 'FajrBefore', 'on_time');
    const withWitr = setPrayerStatus(withSunnah, 'witr', null, 'on_time');

    expect(withWitr.fard.Asr).toBe('in_jamaah');
    expect(withWitr.fardTiming.Asr).toBe('mid');
    expect(withWitr.sunnah.FajrBefore).toBe('on_time');
    expect(withWitr.witr).toBe('on_time');
    expect(day.fard.Asr).toBeNull();
    expect(day.sunnah.FajrBefore).toBeNull();
  });

  it('calculates daily score: 100 for 5 on-time fard, >100 with Jamaat/Sunnah, lowest for late, 0 for missed', () => {
    const fiveOnTime = completeDay('2027-02-01', PRAYER_STATUSES.ON_TIME);
    expect(calculateDailyScore(fiveOnTime).totalScore).toBe(100);

    const withJamaat = setPrayerStatus(fiveOnTime, 'fard', 'Fajr', PRAYER_STATUSES.IN_JAMAAH, TIMING_ZONES.EARLY);
    expect(calculateDailyScore(withJamaat).totalScore).toBeGreaterThan(100);
    expect(calculateDailyScore(withJamaat).jamaahBonus).toBe(4);

    const withSunnah = setPrayerStatus(fiveOnTime, 'sunnah', 'FajrBefore', PRAYER_STATUSES.ON_TIME);
    expect(calculateDailyScore(withSunnah).totalScore).toBeGreaterThan(100);
    expect(calculateDailyScore(withSunnah).sunnahBonus).toBe(2);

    const withLate = setPrayerStatus(createDayLog('2027-02-01'), 'fard', 'Fajr', PRAYER_STATUSES.LATE_QADA);
    const withMissed = setPrayerStatus(createDayLog('2027-02-01'), 'fard', 'Fajr', PRAYER_STATUSES.MISSED);
    expect(calculateDailyScore(withLate).totalScore).toBe(5);
    expect(calculateDailyScore(withMissed).totalScore).toBe(0);
  });

  it('summarizes Fard completion and optional tracking', () => {
    const day = setPrayerStatus(createDayLog('2027-02-01'), 'fard', 'Fajr', 'on_time', 'close');
    const withSunnah = setPrayerStatus(day, 'sunnah', 'FajrBefore', 'on_time');
    const summary = calculateDailySummary(withSunnah);

    expect(summary).toMatchObject({
      fardLoggedCount: 1,
      fardOnTimeCount: 1,
      fardRemainingCount: 4,
      fardComplete: false,
      allOnTime: false,
      sunnahLoggedCount: 1,
      sunnahTotalCount: 7,
      witrLogged: false,
    });
  });

  it('counts consecutive days where all 5 fard are on time and resets to 0 if any fard is late or missed', () => {
    const day1 = completeDay('2027-02-01', PRAYER_STATUSES.ON_TIME);
    const day2 = completeDay('2027-02-02', PRAYER_STATUSES.IN_JAMAAH);
    const day3InProgress = setPrayerStatus(createDayLog('2027-02-03'), 'fard', 'Fajr', PRAYER_STATUSES.ON_TIME);

    expect(calculateStreak({ [day1.date]: day1, [day2.date]: day2, [day3InProgress.date]: day3InProgress }, '2027-02-03')).toBe(2);
    expect(calculateStreak({ [day1.date]: day1, [day2.date]: day2 }, '2027-02-02')).toBe(2);

    // Late today resets streak to 0 immediately
    const day3Late = setPrayerStatus(day3InProgress, 'fard', 'Dhuhr', PRAYER_STATUSES.LATE_QADA);
    expect(calculateStreak({ [day1.date]: day1, [day2.date]: day2, [day3Late.date]: day3Late }, '2027-02-03')).toBe(0);

    // Missed today resets streak to 0 immediately
    const day3Missed = setPrayerStatus(day3InProgress, 'fard', 'Dhuhr', PRAYER_STATUSES.MISSED);
    expect(calculateStreak({ [day1.date]: day1, [day2.date]: day2, [day3Missed.date]: day3Missed }, '2027-02-03')).toBe(0);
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

  it('loads saved date logs, persists changes with timing zones and supports previous/next day browsing', async () => {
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
      await result.current.setPrayerStatus(activeDate, 'fard', 'Fajr', 'in_jamaah', 'close');
    });
    expect(result.current.getDayLog(activeDate).fard.Fajr).toBe('in_jamaah');
    expect(result.current.getDayLog(activeDate).fardTiming.Fajr).toBe('close');
    expect(JSON.parse(await AsyncStorage.getItem('@prayer_tracker_logs_v1'))[activeDate].fard.Fajr)
      .toBe('in_jamaah');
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
