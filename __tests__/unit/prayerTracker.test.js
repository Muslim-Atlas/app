import {
  addDays,
  calculateDailyScore,
  calculateDailySummary,
  calculateStreak,
  createDayLog,
  getCountdownGradientColors,
  getCourtyardStage,
  getCourtyardThemeForDate,
  getDotPositionRatio,
  getFiveDayWindow,
  getPrayerWindows,
  getSunnahMetaForPrayer,
  getTimingZoneFromTime,
  getUrgentPrayer,
  hasPrayerSunnah,
  isPrayerInFuture,
  minutesToTime,
  PRAYER_STATUSES,
  PRAYER_TRACKER_MODE_KEY,
  PRAYER_TRACKER_STORAGE_KEY,
  setPrayerStatus,
  TIMING_ZONES,
  toggleFardPrayer,
  TRACKER_MODES,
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
  it('creates date-keyed Fard, timing, loggedTime, Sunnah and Witr state and toggles a Fard prayer', () => {
    const day = createDayLog('2027-02-01');
    expect(day.date).toBe('2027-02-01');
    expect(day.fard).toEqual({ Fajr: null, Dhuhr: null, Asr: null, Maghrib: null, Isha: null });
    expect(day.fardTiming).toEqual({ Fajr: null, Dhuhr: null, Asr: null, Maghrib: null, Isha: null });
    expect(day.fardLoggedTime).toEqual({ Fajr: null, Dhuhr: null, Asr: null, Maghrib: null, Isha: null });
    expect(day.sunnah.FajrBefore).toBeNull();
    expect(day.sunnah.AsrBefore).toBeNull();
    expect(day.sunnah.Tahajjud).toBeNull();
    expect(day.witr).toBeNull();

    const prayed = toggleFardPrayer(day, 'Fajr');
    expect(prayed.fard.Fajr).toBe('on_time');
    expect(prayed.fardTiming.Fajr).toBe('early');
    expect(toggleFardPrayer(prayed, 'Fajr').fard.Fajr).toBeNull();
    expect(toggleFardPrayer(prayed, 'Fajr').fardTiming.Fajr).toBeNull();
    expect(day.fard.Fajr).toBeNull();
  });

  it('sets Fard with timing zone and loggedTime, Rawatib Sunnah and Witr without mutating the original log', () => {
    const day = createDayLog('2027-02-01');
    const withFard = setPrayerStatus(day, 'fard', 'Asr', PRAYER_STATUSES.ON_TIME, TIMING_ZONES.MID, '14:45');
    const withSunnah = setPrayerStatus(withFard, 'sunnah', 'AsrBefore', PRAYER_STATUSES.ON_TIME);
    const withWitr = setPrayerStatus(withSunnah, 'witr', null, PRAYER_STATUSES.ON_TIME);

    expect(withWitr.fard.Asr).toBe('on_time');
    expect(withWitr.fardTiming.Asr).toBe('mid');
    expect(withWitr.fardLoggedTime.Asr).toBe('14:45');
    expect(withWitr.sunnah.AsrBefore).toBe('on_time');
    expect(hasPrayerSunnah(withWitr, 'Asr')).toBe(true);
    expect(hasPrayerSunnah(withWitr, 'Fajr')).toBe(false);
    expect(withWitr.witr).toBe('on_time');
    expect(day.fard.Asr).toBeNull();
    expect(day.sunnah.AsrBefore).toBeNull();
  });

  it('calculates daily score: 100 baseline, Early > Mid > Close > Late > Missed, bonuses push > 100', () => {
    const fiveEarly = completeDay('2027-02-01', PRAYER_STATUSES.ON_TIME, TIMING_ZONES.EARLY);
    const fiveMid = completeDay('2027-02-01', PRAYER_STATUSES.ON_TIME, TIMING_ZONES.MID);
    const fiveClose = completeDay('2027-02-01', PRAYER_STATUSES.ON_TIME, TIMING_ZONES.CLOSE);

    expect(calculateDailyScore(fiveEarly).totalScore).toBe(100);
    expect(calculateDailyScore(fiveEarly).totalScore).toBeGreaterThan(calculateDailyScore(fiveMid).totalScore);
    expect(calculateDailyScore(fiveMid).totalScore).toBeGreaterThan(calculateDailyScore(fiveClose).totalScore);

    const withMasjid = setPrayerStatus(fiveEarly, 'fard', 'Fajr', PRAYER_STATUSES.IN_JAMAAH, TIMING_ZONES.EARLY);
    expect(calculateDailyScore(withMasjid).totalScore).toBe(108);
    expect(calculateDailyScore(withMasjid).jamaahBonus).toBe(8);

    const withSunnah = setPrayerStatus(fiveEarly, 'sunnah', 'FajrBefore', PRAYER_STATUSES.ON_TIME);
    expect(calculateDailyScore(withSunnah).totalScore).toBe(104);

    const withWitrAndTahajjud = setPrayerStatus(
      setPrayerStatus(fiveEarly, 'witr', 'Witr', PRAYER_STATUSES.ON_TIME),
      'sunnah',
      'Tahajjud',
      PRAYER_STATUSES.ON_TIME
    );
    expect(calculateDailyScore(withWitrAndTahajjud).totalScore).toBe(120);

    const withLate = setPrayerStatus(createDayLog('2027-02-01'), 'fard', 'Fajr', PRAYER_STATUSES.LATE_QADA);
    const withMissed = setPrayerStatus(createDayLog('2027-02-01'), 'fard', 'Fajr', PRAYER_STATUSES.MISSED);
    expect(calculateDailyScore(withLate).totalScore).toBe(10);
    expect(calculateDailyScore(withLate).totalScore).toBeLessThan(15);
    expect(calculateDailyScore(withMissed).totalScore).toBe(0);

    // Exact Stitch reference scenario = 110
    let stitchDay = createDayLog('2026-12-25');
    stitchDay = setPrayerStatus(stitchDay, 'fard', 'Fajr', PRAYER_STATUSES.IN_JAMAAH);
    stitchDay = setPrayerStatus(stitchDay, 'fard', 'Dhuhr', PRAYER_STATUSES.ON_TIME, TIMING_ZONES.EARLY);
    stitchDay = setPrayerStatus(stitchDay, 'fard', 'Maghrib', PRAYER_STATUSES.IN_JAMAAH);
    stitchDay = setPrayerStatus(stitchDay, 'fard', 'Isha', PRAYER_STATUSES.LATE_QADA);
    stitchDay = setPrayerStatus(stitchDay, 'sunnah', 'FajrBefore', PRAYER_STATUSES.ON_TIME);
    stitchDay = setPrayerStatus(stitchDay, 'sunnah', 'DhuhrBefore', PRAYER_STATUSES.ON_TIME);
    stitchDay = setPrayerStatus(stitchDay, 'sunnah', 'DhuhrAfter', PRAYER_STATUSES.ON_TIME);
    stitchDay = setPrayerStatus(stitchDay, 'sunnah', 'MaghribAfter', PRAYER_STATUSES.ON_TIME);
    stitchDay = setPrayerStatus(stitchDay, 'witr', 'Witr', PRAYER_STATUSES.ON_TIME);
    expect(calculateDailyScore(stitchDay).totalScore).toBe(110);
  });

  it('summarizes Fard completion, courtyard stage, and daily Andalusian/Ottoman rotation', () => {
    let day = createDayLog('2026-12-25');
    expect(getCourtyardStage(day)).toBe(0);
    day = setPrayerStatus(day, 'fard', 'Fajr', PRAYER_STATUSES.IN_JAMAAH);
    day = setPrayerStatus(day, 'fard', 'Dhuhr', PRAYER_STATUSES.ON_TIME, TIMING_ZONES.CLOSE);
    day = setPrayerStatus(day, 'fard', 'Asr', PRAYER_STATUSES.MISSED);
    day = setPrayerStatus(day, 'sunnah', 'FajrBefore', PRAYER_STATUSES.ON_TIME);
    day = setPrayerStatus(day, 'sunnah', 'Tahajjud', PRAYER_STATUSES.ON_TIME);

    const summary = calculateDailySummary(day);
    expect(summary).toMatchObject({
      fardLoggedCount: 3,
      fardOnTimeCount: 2,
      fardCompletedCount: 2,
      fardMissedCount: 1,
      tahajjudLogged: true,
      witrLogged: false,
    });
    expect(getCourtyardStage(day)).toBe(2);

    const themeDay1 = getCourtyardThemeForDate('2026-12-25');
    const themeDay2 = getCourtyardThemeForDate('2026-12-26');
    expect(['minA', 'minB']).toContain(themeDay1.key);
    expect(themeDay2.key).not.toBe(themeDay1.key);
  });

  it('counts consecutive days with all 5 fard on time/in masjid/exempt and resets to 0 on late or missed', () => {
    const day1 = completeDay('2027-02-01', PRAYER_STATUSES.ON_TIME);
    const day2 = completeDay('2027-02-02', PRAYER_STATUSES.IN_JAMAAH);
    const day3Exempt = completeDay('2027-02-03', PRAYER_STATUSES.EXCUSED_TRAVEL);
    const day4InProgress = setPrayerStatus(createDayLog('2027-02-04'), 'fard', 'Fajr', PRAYER_STATUSES.ON_TIME);

    expect(
      calculateStreak(
        { [day1.date]: day1, [day2.date]: day2, [day3Exempt.date]: day3Exempt, [day4InProgress.date]: day4InProgress },
        '2027-02-04'
      )
    ).toBe(3);

    const day4Late = setPrayerStatus(day4InProgress, 'fard', 'Dhuhr', PRAYER_STATUSES.LATE_QADA);
    expect(
      calculateStreak({ [day1.date]: day1, [day2.date]: day2, [day3Exempt.date]: day3Exempt, [day4Late.date]: day4Late }, '2027-02-04')
    ).toBe(0);

    const day4Missed = setPrayerStatus(day4InProgress, 'fard', 'Dhuhr', PRAYER_STATUSES.MISSED);
    expect(
      calculateStreak({ [day1.date]: day1, [day2.date]: day2, [day3Exempt.date]: day3Exempt, [day4Missed.date]: day4Missed }, '2027-02-04')
    ).toBe(0);
  });

  it('computes 5-day water bowl windows, timing zones, and scatter dot vertical ratios', () => {
    const page0 = getFiveDayWindow('2026-12-27', 0);
    expect(page0.map((d) => d.dateKey)).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
    expect(page0[4].shortLabel).toBe('Today');

    const prevPage = getFiveDayWindow('2026-12-27', -1);
    expect(prevPage[4].dateKey).toBe('2026-12-22');

    expect(getTimingZoneFromTime('14:10', '14:03', '15:49')).toBe(TIMING_ZONES.EARLY);
    expect(getTimingZoneFromTime('14:55', '14:03', '15:49')).toBe(TIMING_ZONES.MID);
    expect(getTimingZoneFromTime('15:40', '14:03', '15:49')).toBe(TIMING_ZONES.CLOSE);

    const masjidY = getDotPositionRatio(PRAYER_STATUSES.IN_JAMAAH, null, null, null);
    const earlyY = getDotPositionRatio(PRAYER_STATUSES.ON_TIME, TIMING_ZONES.EARLY, '14:10', { start: '14:03', end: '15:49' });
    const closeY = getDotPositionRatio(PRAYER_STATUSES.ON_TIME, TIMING_ZONES.CLOSE, '15:40', { start: '14:03', end: '15:49' });
    const lateY = getDotPositionRatio(PRAYER_STATUSES.LATE_QADA, null, null, null);
    const unloggedY = getDotPositionRatio(null, null, null, null);
    expect(masjidY).toBeLessThan(earlyY);
    expect(earlyY).toBeLessThan(closeY);
    expect(closeY).toBeLessThan(lateY);
    expect(lateY).toBeLessThan(unloggedY);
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

  it('matches HomeScreen countdown gradient colors for green, amber, and red thresholds', () => {
    expect(getCountdownGradientColors(5000)).toEqual(['rgb(5, 150, 105)', 'rgb(4, 120, 87)']);
    expect(getCountdownGradientColors(3000)).toEqual(['rgb(217, 119, 6)', 'rgb(180, 83, 9)']);
    expect(getCountdownGradientColors(1200)).toEqual(['rgb(220, 38, 38)', 'rgb(153, 27, 27)']);
  });

  it('blocks future prayers on today and future dates while allowing past dates', () => {
    const times = { Fajr: '05:12', Dhuhr: '12:04', Asr: '14:03', Maghrib: '15:49', Isha: '17:22' };
    const now = new Date(2026, 11, 27, 12, 48, 0);
    expect(isPrayerInFuture('Dhuhr', '2026-12-27', '2026-12-27', times, now)).toBe(false);
    expect(isPrayerInFuture('Asr', '2026-12-27', '2026-12-27', times, now)).toBe(true);
    expect(isPrayerInFuture('Fajr', '2026-12-28', '2026-12-27', times, now)).toBe(true);
    expect(isPrayerInFuture('Isha', '2026-12-26', '2026-12-27', times, now)).toBe(false);
  });

  it('returns simplified Sunnah metadata with null for Asr', () => {
    expect(getSunnahMetaForPrayer('Fajr')).toEqual({ label: '2 before', keys: ['FajrBefore'] });
    expect(getSunnahMetaForPrayer('Dhuhr')).toEqual({
      label: '4 before · 2 after',
      keys: ['DhuhrBefore', 'DhuhrAfter'],
    });
    expect(getSunnahMetaForPrayer('Asr')).toBeNull();
    expect(getSunnahMetaForPrayer('Maghrib')).toEqual({ label: '2 after', keys: ['MaghribAfter'] });
    expect(getSunnahMetaForPrayer('Isha')).toEqual({ label: '2 after', keys: ['IshaAfter'] });
  });
});

describe('PrayerTrackerContext', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  it('loads saved date logs, persists loggedTime and trackerMode, and applies Excused Pause', async () => {
    await AsyncStorage.setItem(PRAYER_TRACKER_STORAGE_KEY, JSON.stringify({
      '2027-02-01': completeDay('2027-02-01'),
    }));
    const { result } = renderHook(() => usePrayerTracker(), { wrapper: PrayerTrackerProvider });

    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.getStreak('2027-02-01')).toBe(1);
    const activeDate = result.current.selectedDate;

    await act(async () => {
      await result.current.setPrayerStatus(activeDate, 'fard', 'Asr', PRAYER_STATUSES.ON_TIME, TIMING_ZONES.EARLY, '14:15');
    });
    expect(result.current.getDayLog(activeDate).fard.Asr).toBe('on_time');
    expect(result.current.getDayLog(activeDate).fardLoggedTime.Asr).toBe('14:15');
    const storedLogs = JSON.parse(await AsyncStorage.getItem(PRAYER_TRACKER_STORAGE_KEY));
    expect(storedLogs[activeDate].fard.Asr).toBe('on_time');
    expect(storedLogs[activeDate].fardLoggedTime.Asr).toBe('14:15');

    await act(async () => {
      await result.current.setTrackerMode(TRACKER_MODES.TRAVEL);
    });
    expect(result.current.trackerMode).toBe(TRACKER_MODES.TRAVEL);
    expect(await AsyncStorage.getItem(PRAYER_TRACKER_MODE_KEY)).toBe(TRACKER_MODES.TRAVEL);

    await act(async () => {
      await result.current.applyExcusedDay(activeDate);
    });
    expect(result.current.trackerMode).toBe(TRACKER_MODES.EXCUSED);
    expect(result.current.getDayLog(activeDate).fard.Fajr).toBe(PRAYER_STATUSES.EXCUSED_TRAVEL);
    expect(result.current.getDayLog(activeDate).fard.Isha).toBe(PRAYER_STATUSES.EXCUSED_TRAVEL);
  });

  it('loads prayer logs independently when tracker mode read rejects', async () => {
    const savedLogs = JSON.stringify({ '2027-02-01': completeDay('2027-02-01') });
    const getItemSpy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => {
      if (key === PRAYER_TRACKER_STORAGE_KEY) return savedLogs;
      if (key === PRAYER_TRACKER_MODE_KEY) throw new Error('mode storage failure');
      return null;
    });
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const { result } = renderHook(() => usePrayerTracker(), { wrapper: PrayerTrackerProvider });
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.getStreak('2027-02-01')).toBe(1);
    expect(result.current.trackerMode).toBe(TRACKER_MODES.NORMAL);

    getItemSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('preserves local mode change if hydration resolves later and reverts on save error', async () => {
    let resolveModeRead;
    const getItemSpy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation((key) => {
      if (key === PRAYER_TRACKER_MODE_KEY) {
        return new Promise((res) => {
          resolveModeRead = res;
        });
      }
      return Promise.resolve(null);
    });

    const { result } = renderHook(() => usePrayerTracker(), { wrapper: PrayerTrackerProvider });
    await act(async () => {
      await result.current.setTrackerMode(TRACKER_MODES.TRAVEL);
    });
    await act(async () => {
      resolveModeRead(TRACKER_MODES.NORMAL);
    });
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.trackerMode).toBe(TRACKER_MODES.TRAVEL);

    getItemSpy.mockRestore();

    const setItemSpy = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(
      act(async () => {
        await result.current.setTrackerMode(TRACKER_MODES.EXCUSED);
      })
    ).rejects.toThrow('disk full');
    expect(result.current.trackerMode).toBe(TRACKER_MODES.TRAVEL);

    setItemSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('supports overnight Isha windows after midnight and Travel combined Jam windows', () => {
    const times = {
      Fajr: '05:12',
      Sunrise: '06:48',
      Dhuhr: '12:04',
      Asr: '14:03',
      Maghrib: '15:49',
      Isha: '17:22',
    };
    const normalWin = getPrayerWindows(times, TRACKER_MODES.NORMAL);
    expect(normalWin.Isha).toEqual({ start: '17:22', end: '05:12' });
    expect(getTimingZoneFromTime('00:30', normalWin.Isha.start, normalWin.Isha.end)).toBe(TIMING_ZONES.MID);
    const ratioAfterMidnight = getDotPositionRatio(
      PRAYER_STATUSES.ON_TIME,
      TIMING_ZONES.MID,
      '00:30',
      normalWin.Isha
    );
    expect(ratioAfterMidnight).toBeGreaterThan(0.45);
    expect(minutesToTime(1470)).toBe('00:30');

    const travelWin = getPrayerWindows(times, TRACKER_MODES.TRAVEL);
    expect(travelWin.Asr).toEqual({ start: '12:04', end: '15:49' });
    expect(travelWin.Isha).toEqual({ start: '15:49', end: '05:12' });
    const at1248 = new Date(2026, 11, 27, 12, 48, 0);
    expect(isPrayerInFuture('Asr', '2026-12-27', '2026-12-27', times, at1248, TRACKER_MODES.NORMAL)).toBe(true);
    expect(isPrayerInFuture('Asr', '2026-12-27', '2026-12-27', times, at1248, TRACKER_MODES.TRAVEL)).toBe(false);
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
