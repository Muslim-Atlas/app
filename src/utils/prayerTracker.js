export const PRAYER_TRACKER_STORAGE_KEY = '@prayer_tracker_logs_v1';
export const PRAYER_TRACKER_MODE_KEY = '@prayer_tracker_mode_v1';

export const FARD_PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

export const RAWATIB_SUNNAH_PRAYERS = [
  'FajrBefore',
  'FajrAfter',
  'DhuhrBefore',
  'DhuhrAfter',
  'AsrBefore',
  'AsrAfter',
  'MaghribBefore',
  'MaghribAfter',
  'IshaBefore',
  'IshaAfter',
];

export const SUNNAH_PRAYERS = [
  ...RAWATIB_SUNNAH_PRAYERS,
  'Duha',
  'Tahajjud',
];

export const PRAYER_STATUSES = {
  ON_TIME: 'on_time',
  IN_JAMAAH: 'in_jamaah',
  LATE_QADA: 'late_qada',
  MISSED: 'missed',
  EXCUSED_TRAVEL: 'excused_travel',
};

export const TIMING_ZONES = {
  EARLY: 'early',
  MID: 'mid',
  CLOSE: 'close',
};

export const TRACKER_MODES = {
  NORMAL: 'normal',
  TRAVEL: 'travel',
  EXCUSED: 'excused',
};

export const COURTYARD_THEMES = [
  { key: 'minA', label: 'Andalusian' },
  { key: 'minB', label: 'Ottoman' },
];

const VALID_STATUSES = new Set(Object.values(PRAYER_STATUSES));
const VALID_TIMING_ZONES = new Set(Object.values(TIMING_ZONES));

export const SCORE_WEIGHTS = {
  FARD_ON_TIME: 20,      // 5 x 20 = 100 baseline pts (Early)
  FARD_ON_TIME_MID: 18,  // Mid-window On Time
  FARD_ON_TIME_CLOSE: 15,// Close-to-deadline On Time
  FARD_EXEMPT: 20,       // Excused / Exempt preserves daily baseline
  FARD_LATE: 10,         // Late (Qada) scores below On Time
  FARD_MISSED: 0,        // Missed scores 0
  JAMAAH_BONUS: 8,       // Bonus per In Masjid congregation prayer (> 100)
  SUNNAH_BONUS: 4,       // Bonus per Rawatib Sunnah toggle (> 100)
  WITR_BONUS: 8,         // Bonus for Witr (> 100)
  TAHAJJUD_BONUS: 12,    // Bonus for Tahajjud (> 100)
};

export const isOnTimeStatus = (status) =>
  status === PRAYER_STATUSES.ON_TIME || status === PRAYER_STATUSES.IN_JAMAAH;

export const isStreakPreservingStatus = (status) =>
  status === PRAYER_STATUSES.ON_TIME ||
  status === PRAYER_STATUSES.IN_JAMAAH ||
  status === PRAYER_STATUSES.EXCUSED_TRAVEL;

export const isPrayedOrExemptStatus = (status) =>
  status === PRAYER_STATUSES.ON_TIME ||
  status === PRAYER_STATUSES.IN_JAMAAH ||
  status === PRAYER_STATUSES.LATE_QADA ||
  status === PRAYER_STATUSES.EXCUSED_TRAVEL;

export const getSunnahKey = (prayer, position) => {
  const suffix = position === 'before' ? 'Before' : 'After';
  return `${prayer}${suffix}`;
};

export const hasPrayerSunnah = (dayLog, prayer) => {
  if (!dayLog?.sunnah) return false;
  return Boolean(
    dayLog.sunnah[getSunnahKey(prayer, 'before')] ||
    dayLog.sunnah[getSunnahKey(prayer, 'after')]
  );
};

export const getLocalDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const addDays = (dateKey, amount) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day, 12, 0, 0);
  date.setDate(date.getDate() + amount);
  return getLocalDateKey(date);
};

export const diffDays = (fromDateKey, toDateKey) => {
  const [y1, m1, d1] = fromDateKey.split('-').map(Number);
  const [y2, m2, d2] = toDateKey.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
};

export const createDayLog = (date) => ({
  date,
  fard: Object.fromEntries(FARD_PRAYERS.map((prayer) => [prayer, null])),
  fardTiming: Object.fromEntries(FARD_PRAYERS.map((prayer) => [prayer, null])),
  fardLoggedTime: Object.fromEntries(FARD_PRAYERS.map((prayer) => [prayer, null])),
  sunnah: Object.fromEntries(SUNNAH_PRAYERS.map((prayer) => [prayer, null])),
  witr: null,
});

const isValidStatus = (status) => status === null || VALID_STATUSES.has(status);
const isValidTimingZone = (zone) =>
  zone === null || zone === undefined || VALID_TIMING_ZONES.has(zone);

export const setPrayerStatus = (dayLog, group, prayer, status, timingZone, loggedTime) => {
  if (!isValidStatus(status)) throw new Error(`Unknown prayer status: ${status}`);
  if (!isValidTimingZone(timingZone)) throw new Error(`Unknown timing zone: ${timingZone}`);
  if (group === 'witr') {
    return { ...dayLog, witr: status };
  }
  if (group !== 'fard' && group !== 'sunnah') {
    throw new Error(`Unknown prayer group: ${group}`);
  }
  const prayers = group === 'fard' ? FARD_PRAYERS : SUNNAH_PRAYERS;
  if (!prayers.includes(prayer)) throw new Error(`Unknown ${group} prayer: ${prayer}`);

  if (group === 'fard') {
    const existingTiming =
      dayLog.fardTiming || Object.fromEntries(FARD_PRAYERS.map((p) => [p, null]));
    const existingLoggedTime =
      dayLog.fardLoggedTime || Object.fromEntries(FARD_PRAYERS.map((p) => [p, null]));
    let nextTiming = null;
    let nextLoggedTime = null;
    if (isOnTimeStatus(status)) {
      nextTiming = timingZone || existingTiming[prayer] || TIMING_ZONES.EARLY;
      if (loggedTime !== undefined) {
        nextLoggedTime = loggedTime;
      } else if (status === PRAYER_STATUSES.ON_TIME) {
        nextLoggedTime = existingLoggedTime[prayer] || null;
      }
    }
    return {
      ...dayLog,
      fard: { ...dayLog.fard, [prayer]: status },
      fardTiming: { ...existingTiming, [prayer]: nextTiming },
      fardLoggedTime: { ...existingLoggedTime, [prayer]: nextLoggedTime },
    };
  }

  return {
    ...dayLog,
    sunnah: { ...(dayLog.sunnah || {}), [prayer]: status },
  };
};

export const toggleFardPrayer = (dayLog, prayer) => {
  if (!FARD_PRAYERS.includes(prayer)) throw new Error(`Unknown fard prayer: ${prayer}`);
  const isCurrentlyLogged = Boolean(dayLog.fard?.[prayer]);
  return setPrayerStatus(
    dayLog,
    'fard',
    prayer,
    isCurrentlyLogged ? null : PRAYER_STATUSES.ON_TIME,
    isCurrentlyLogged ? null : TIMING_ZONES.EARLY,
    null
  );
};

export const calculateDailySummary = (dayLog) => {
  const fardLoggedCount = FARD_PRAYERS.filter((prayer) => dayLog?.fard?.[prayer]).length;
  const fardOnTimeCount = FARD_PRAYERS.filter((prayer) =>
    isOnTimeStatus(dayLog?.fard?.[prayer])
  ).length;
  const fardStreakSafeCount = FARD_PRAYERS.filter((prayer) =>
    isStreakPreservingStatus(dayLog?.fard?.[prayer])
  ).length;
  const fardCompletedCount = FARD_PRAYERS.filter((prayer) =>
    isPrayedOrExemptStatus(dayLog?.fard?.[prayer])
  ).length;
  const fardJamaahCount = FARD_PRAYERS.filter(
    (prayer) => dayLog?.fard?.[prayer] === PRAYER_STATUSES.IN_JAMAAH
  ).length;
  const fardLateCount = FARD_PRAYERS.filter(
    (prayer) => dayLog?.fard?.[prayer] === PRAYER_STATUSES.LATE_QADA
  ).length;
  const fardMissedCount = FARD_PRAYERS.filter(
    (prayer) => dayLog?.fard?.[prayer] === PRAYER_STATUSES.MISSED
  ).length;
  const fardExemptCount = FARD_PRAYERS.filter(
    (prayer) => dayLog?.fard?.[prayer] === PRAYER_STATUSES.EXCUSED_TRAVEL
  ).length;
  const sunnahLoggedCount = SUNNAH_PRAYERS.filter((prayer) => dayLog?.sunnah?.[prayer]).length;

  return {
    fardLoggedCount,
    fardOnTimeCount,
    fardStreakSafeCount,
    fardCompletedCount,
    fardJamaahCount,
    fardLateCount,
    fardMissedCount,
    fardExemptCount,
    fardRemainingCount: FARD_PRAYERS.length - fardLoggedCount,
    fardComplete: fardLoggedCount === FARD_PRAYERS.length,
    allOnTime: fardOnTimeCount === FARD_PRAYERS.length,
    sunnahLoggedCount,
    sunnahTotalCount: SUNNAH_PRAYERS.length,
    witrLogged: Boolean(dayLog?.witr),
    tahajjudLogged: Boolean(dayLog?.sunnah?.Tahajjud),
  };
};

const getOnTimePointsForZone = (zone) => {
  if (zone === TIMING_ZONES.CLOSE) return SCORE_WEIGHTS.FARD_ON_TIME_CLOSE;
  if (zone === TIMING_ZONES.MID) return SCORE_WEIGHTS.FARD_ON_TIME_MID;
  return SCORE_WEIGHTS.FARD_ON_TIME;
};

export const calculateDailyScore = (dayLog) => {
  let fardPoints = 0;
  let jamaahBonus = 0;

  FARD_PRAYERS.forEach((prayer) => {
    const status = dayLog?.fard?.[prayer];
    const timing = dayLog?.fardTiming?.[prayer];
    if (status === PRAYER_STATUSES.ON_TIME) {
      fardPoints += getOnTimePointsForZone(timing);
    } else if (status === PRAYER_STATUSES.IN_JAMAAH) {
      fardPoints += SCORE_WEIGHTS.FARD_ON_TIME;
      jamaahBonus += SCORE_WEIGHTS.JAMAAH_BONUS;
    } else if (status === PRAYER_STATUSES.EXCUSED_TRAVEL) {
      fardPoints += SCORE_WEIGHTS.FARD_EXEMPT;
    } else if (status === PRAYER_STATUSES.LATE_QADA) {
      fardPoints += SCORE_WEIGHTS.FARD_LATE;
    } else if (status === PRAYER_STATUSES.MISSED) {
      fardPoints += SCORE_WEIGHTS.FARD_MISSED;
    }
  });

  const rawatibCount = RAWATIB_SUNNAH_PRAYERS.filter((key) => dayLog?.sunnah?.[key]).length;
  const duhaBonus = dayLog?.sunnah?.Duha ? SCORE_WEIGHTS.SUNNAH_BONUS : 0;
  const tahajjudBonus = dayLog?.sunnah?.Tahajjud ? SCORE_WEIGHTS.TAHAJJUD_BONUS : 0;
  const sunnahBonus = rawatibCount * SCORE_WEIGHTS.SUNNAH_BONUS + duhaBonus + tahajjudBonus;
  const witrBonus = dayLog?.witr ? SCORE_WEIGHTS.WITR_BONUS : 0;
  const bonusPoints = jamaahBonus + sunnahBonus + witrBonus;
  const totalScore = fardPoints + bonusPoints;

  return {
    totalScore,
    fardPoints,
    jamaahBonus,
    sunnahBonus,
    witrBonus,
    tahajjudBonus,
    bonusPoints,
  };
};

const isAllFardStreakSafe = (dayLog) =>
  FARD_PRAYERS.every((prayer) => isStreakPreservingStatus(dayLog?.fard?.[prayer]));

const hasLateOrMissedFard = (dayLog) =>
  FARD_PRAYERS.some((prayer) => {
    const status = dayLog?.fard?.[prayer];
    return status === PRAYER_STATUSES.LATE_QADA || status === PRAYER_STATUSES.MISSED;
  });

export const calculateStreak = (logs, today = getLocalDateKey()) => {
  if (!logs || typeof logs !== 'object' || hasLateOrMissedFard(logs[today])) {
    return 0;
  }

  let date = today;
  if (!isAllFardStreakSafe(logs[date])) {
    date = addDays(date, -1);
  }

  let streak = 0;
  while (isAllFardStreakSafe(logs[date])) {
    streak += 1;
    date = addDays(date, -1);
  }
  return streak;
};

export const getCourtyardStage = (dayLog) => {
  const count = FARD_PRAYERS.filter((prayer) =>
    isPrayedOrExemptStatus(dayLog?.fard?.[prayer])
  ).length;
  return Math.max(0, Math.min(5, count));
};

export const getCourtyardThemeForDate = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  const dayNumber = Math.floor(Date.UTC(year, month - 1, day) / 86400000);
  const idx = ((dayNumber % COURTYARD_THEMES.length) + COURTYARD_THEMES.length) % COURTYARD_THEMES.length;
  return COURTYARD_THEMES[idx];
};

export const getFiveDayWindow = (todayKey, pageOffset = 0) => {
  const clampedOffset = Math.min(0, pageOffset);
  const endDateKey = addDays(todayKey, clampedOffset * 5);
  const days = [];
  for (let i = 4; i >= 0; i -= 1) {
    const dateKey = addDays(endDateKey, -i);
    const [year, month, day] = dateKey.split('-').map(Number);
    const dateObj = new Date(year, month - 1, day, 12, 0, 0);
    const shortWeekday = dateObj.toLocaleDateString('en-GB', { weekday: 'short' });
    days.push({
      dateKey,
      dayNum: String(day),
      shortLabel: dateKey === todayKey ? 'Today' : shortWeekday,
      isToday: dateKey === todayKey,
    });
  }
  return days;
};

export const timeToMinutes = (timeString) => {
  if (!timeString) return 0;
  const clean = String(timeString).split(' ')[0];
  if (!clean.includes(':')) return 0;
  const [h, m] = clean.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return Math.max(0, Math.min(1439, h * 60 + m));
};

export const minutesToTime = (totalMins) => {
  const normalized = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const h = String(Math.floor(normalized / 60)).padStart(2, '0');
  const m = String(normalized % 60).padStart(2, '0');
  return `${h}:${m}`;
};

export const resolveWindowBounds = (startStr, endStr) => {
  const startM = timeToMinutes(startStr);
  const rawEndM = timeToMinutes(endStr);
  const isOvernight = rawEndM <= startM;
  const endM = isOvernight ? rawEndM + 1440 : Math.max(startM + 1, rawEndM);
  return { startM, endM, isOvernight };
};

export const normalizeMinutesInWindow = (timeStr, startM, endM) => {
  let tM = timeToMinutes(timeStr);
  if (endM > 1440 && tM < startM && tM + 1440 <= endM) {
    tM += 1440;
  }
  return Math.max(startM, Math.min(endM, tM));
};

export const getPrayerWindows = (times, trackerMode = TRACKER_MODES.NORMAL) => {
  const fajr = times?.Fajr || '05:12';
  const sunrise = times?.Sunrise || '06:48';
  const dhuhr = times?.Dhuhr || '12:04';
  const asr = times?.Asr || '14:03';
  const maghrib = times?.Maghrib || '15:49';
  const isha = times?.Isha || '17:22';

  if (trackerMode === TRACKER_MODES.TRAVEL) {
    return {
      Fajr: { start: fajr, end: sunrise },
      Dhuhr: { start: dhuhr, end: maghrib },
      Asr: { start: dhuhr, end: maghrib },
      Maghrib: { start: maghrib, end: fajr },
      Isha: { start: maghrib, end: fajr },
    };
  }

  return {
    Fajr: { start: fajr, end: sunrise },
    Dhuhr: { start: dhuhr, end: asr },
    Asr: { start: asr, end: maghrib },
    Maghrib: { start: maghrib, end: isha },
    Isha: { start: isha, end: fajr },
  };
};

export const getTimingZoneFromTime = (timeStr, startStr, endStr) => {
  if (!timeStr) return TIMING_ZONES.MID;
  const { startM, endM } = resolveWindowBounds(startStr, endStr);
  const currentM = normalizeMinutesInWindow(timeStr, startM, endM);
  const ratio = (currentM - startM) / Math.max(1, endM - startM);
  if (ratio <= 0.35) return TIMING_ZONES.EARLY;
  if (ratio <= 0.70) return TIMING_ZONES.MID;
  return TIMING_ZONES.CLOSE;
};

export const getDotPositionRatio = (status, timingZone, loggedTime, windowRange) => {
  if (status === PRAYER_STATUSES.IN_JAMAAH) return 0.12;
  if (status === PRAYER_STATUSES.ON_TIME) {
    if (loggedTime && windowRange?.start && windowRange?.end) {
      const { startM, endM } = resolveWindowBounds(windowRange.start, windowRange.end);
      const tM = normalizeMinutesInWindow(loggedTime, startM, endM);
      const ratio = (tM - startM) / Math.max(1, endM - startM);
      return 0.28 + ratio * 0.36; // Smoothly spans [0.28 .. 0.64]
    }
    if (timingZone === TIMING_ZONES.EARLY) return 0.32;
    if (timingZone === TIMING_ZONES.CLOSE) return 0.62;
    return 0.46;
  }
  if (status === PRAYER_STATUSES.EXCUSED_TRAVEL) return 0.46;
  if (status === PRAYER_STATUSES.LATE_QADA) return 0.74;
  return 0.90; // MISSED or unlogged
};

export const getUrgentPrayer = ({ name, endTime, status }, now = new Date()) => {
  if (!name || status) return null;
  const end = endTime instanceof Date ? endTime.getTime() : new Date(endTime).getTime();
  const remainingMs = end - now.getTime();
  if (!Number.isFinite(end) || remainingMs <= 0 || remainingMs >= 30 * 60 * 1000) return null;
  return { name, minutesRemaining: Math.ceil(remainingMs / 60000) };
};

export const getCountdownGradientColors = (diffSecs) => {
  const GreenStart = [5, 150, 105];
  const GreenEnd = [4, 120, 87];
  const YellowStart = [217, 119, 6];
  const YellowEnd = [180, 83, 9];
  const RedStart = [220, 38, 38];
  const RedEnd = [153, 27, 27];

  const interpolate = (c1, c2, p) => [
    Math.round(c1[0] * (1 - p) + c2[0] * p),
    Math.round(c1[1] * (1 - p) + c2[1] * p),
    Math.round(c1[2] * (1 - p) + c2[2] * p),
  ];

  let startRgb;
  let endRgb;
  if (diffSecs >= 4500) {
    startRgb = GreenStart;
    endRgb = GreenEnd;
  } else if (diffSecs > 3600) {
    const p = (diffSecs - 3600) / 900;
    startRgb = interpolate(YellowStart, GreenStart, p);
    endRgb = interpolate(YellowEnd, GreenEnd, p);
  } else if (diffSecs > 2700) {
    startRgb = YellowStart;
    endRgb = YellowEnd;
  } else if (diffSecs > 1800) {
    const p = (diffSecs - 1800) / 900;
    startRgb = interpolate(RedStart, YellowStart, p);
    endRgb = interpolate(RedEnd, YellowEnd, p);
  } else {
    startRgb = RedStart;
    endRgb = RedEnd;
  }

  return [
    `rgb(${startRgb[0]}, ${startRgb[1]}, ${startRgb[2]})`,
    `rgb(${endRgb[0]}, ${endRgb[1]}, ${endRgb[2]})`,
  ];
};

export const isPrayerInFuture = (
  prayer,
  selectedDate,
  todayKey,
  prayerTimes,
  now = new Date(),
  trackerMode = TRACKER_MODES.NORMAL
) => {
  if (!prayer || !selectedDate || !todayKey) return false;
  if (selectedDate > todayKey) return true;
  if (selectedDate < todayKey) return false;
  if (!prayerTimes?.[prayer]) return false;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const windowStart =
    trackerMode === TRACKER_MODES.TRAVEL
      ? getPrayerWindows(prayerTimes, trackerMode)?.[prayer]?.start || prayerTimes[prayer]
      : prayerTimes[prayer];
  const startMins = timeToMinutes(windowStart);
  return nowMins < startMins;
};

export const SUNNAH_METADATA = {
  Fajr: { label: '2 before', keys: ['FajrBefore'] },
  Dhuhr: { label: '4 before · 2 after', keys: ['DhuhrBefore', 'DhuhrAfter'] },
  Asr: null,
  Maghrib: { label: '2 after', keys: ['MaghribAfter'] },
  Isha: { label: '2 after', keys: ['IshaAfter'] },
};

export const getSunnahMetaForPrayer = (prayer) => SUNNAH_METADATA[prayer] || null;
