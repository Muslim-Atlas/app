export const PRAYER_TRACKER_STORAGE_KEY = '@prayer_tracker_logs_v1';

export const FARD_PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
export const SUNNAH_PRAYERS = [
  'FajrBefore',
  'DhuhrBefore',
  'DhuhrAfter',
  'MaghribAfter',
  'IshaAfter',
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

const VALID_STATUSES = new Set(Object.values(PRAYER_STATUSES));
const VALID_TIMING_ZONES = new Set(Object.values(TIMING_ZONES));

export const SCORE_WEIGHTS = {
  FARD_ON_TIME: 20, // 5 x 20 = 100 pts
  FARD_LATE: 5,     // Late scores lowest among prayed prayers
  FARD_MISSED: 0,   // Missed scores 0
  JAMAAH_BONUS: 4,  // Bonus per Jamaat prayer (> 100)
  SUNNAH_BONUS: 2,  // Bonus per Sunnah prayer (> 100)
  WITR_BONUS: 3,    // Bonus for Witr (> 100)
};

export const isOnTimeStatus = (status) =>
  status === PRAYER_STATUSES.ON_TIME || status === PRAYER_STATUSES.IN_JAMAAH;

export const getLocalDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const addDays = (dateKey, amount) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + amount);
  return getLocalDateKey(date);
};

export const createDayLog = (date) => ({
  date,
  fard: Object.fromEntries(FARD_PRAYERS.map((prayer) => [prayer, null])),
  fardTiming: Object.fromEntries(FARD_PRAYERS.map((prayer) => [prayer, null])),
  sunnah: Object.fromEntries(SUNNAH_PRAYERS.map((prayer) => [prayer, null])),
  witr: null,
});

const isValidStatus = (status) => status === null || VALID_STATUSES.has(status);
const isValidTimingZone = (zone) => zone === null || zone === undefined || VALID_TIMING_ZONES.has(zone);

export const setPrayerStatus = (dayLog, group, prayer, status, timingZone) => {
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
    const existingTiming = dayLog.fardTiming || Object.fromEntries(FARD_PRAYERS.map((p) => [p, null]));
    let nextTiming = null;
    if (isOnTimeStatus(status)) {
      nextTiming = timingZone || existingTiming[prayer] || TIMING_ZONES.EARLY;
    }
    return {
      ...dayLog,
      fard: { ...dayLog.fard, [prayer]: status },
      fardTiming: { ...existingTiming, [prayer]: nextTiming },
    };
  }

  return { ...dayLog, [group]: { ...dayLog[group], [prayer]: status } };
};

export const toggleFardPrayer = (dayLog, prayer) => {
  if (!FARD_PRAYERS.includes(prayer)) throw new Error(`Unknown fard prayer: ${prayer}`);
  const isCurrentlyLogged = Boolean(dayLog.fard?.[prayer]);
  return setPrayerStatus(
    dayLog,
    'fard',
    prayer,
    isCurrentlyLogged ? null : PRAYER_STATUSES.ON_TIME,
    isCurrentlyLogged ? null : TIMING_ZONES.EARLY
  );
};

export const calculateDailySummary = (dayLog) => {
  const fardLoggedCount = FARD_PRAYERS.filter((prayer) => dayLog?.fard?.[prayer]).length;
  const fardOnTimeCount = FARD_PRAYERS.filter((prayer) => isOnTimeStatus(dayLog?.fard?.[prayer])).length;
  const fardJamaahCount = FARD_PRAYERS.filter(
    (prayer) => dayLog?.fard?.[prayer] === PRAYER_STATUSES.IN_JAMAAH
  ).length;
  const fardLateCount = FARD_PRAYERS.filter(
    (prayer) => dayLog?.fard?.[prayer] === PRAYER_STATUSES.LATE_QADA
  ).length;
  const fardMissedCount = FARD_PRAYERS.filter(
    (prayer) => dayLog?.fard?.[prayer] === PRAYER_STATUSES.MISSED
  ).length;
  const sunnahLoggedCount = SUNNAH_PRAYERS.filter((prayer) => dayLog?.sunnah?.[prayer]).length;

  return {
    fardLoggedCount,
    fardOnTimeCount,
    fardJamaahCount,
    fardLateCount,
    fardMissedCount,
    fardRemainingCount: FARD_PRAYERS.length - fardLoggedCount,
    fardComplete: fardLoggedCount === FARD_PRAYERS.length,
    allOnTime: fardOnTimeCount === FARD_PRAYERS.length,
    sunnahLoggedCount,
    sunnahTotalCount: SUNNAH_PRAYERS.length,
    witrLogged: Boolean(dayLog?.witr),
  };
};

export const calculateDailyScore = (dayLog) => {
  let fardPoints = 0;
  let jamaahBonus = 0;

  FARD_PRAYERS.forEach((prayer) => {
    const status = dayLog?.fard?.[prayer];
    if (status === PRAYER_STATUSES.ON_TIME) {
      fardPoints += SCORE_WEIGHTS.FARD_ON_TIME;
    } else if (status === PRAYER_STATUSES.IN_JAMAAH) {
      fardPoints += SCORE_WEIGHTS.FARD_ON_TIME;
      jamaahBonus += SCORE_WEIGHTS.JAMAAH_BONUS;
    } else if (status === PRAYER_STATUSES.LATE_QADA) {
      fardPoints += SCORE_WEIGHTS.FARD_LATE;
    } else if (status === PRAYER_STATUSES.MISSED) {
      fardPoints += SCORE_WEIGHTS.FARD_MISSED;
    }
  });

  const sunnahLoggedCount = SUNNAH_PRAYERS.filter((prayer) => dayLog?.sunnah?.[prayer]).length;
  const sunnahBonus = sunnahLoggedCount * SCORE_WEIGHTS.SUNNAH_BONUS;
  const witrBonus = dayLog?.witr ? SCORE_WEIGHTS.WITR_BONUS : 0;
  const bonusPoints = jamaahBonus + sunnahBonus + witrBonus;
  const totalScore = fardPoints + bonusPoints;

  return {
    totalScore,
    fardPoints,
    jamaahBonus,
    sunnahBonus,
    witrBonus,
    bonusPoints,
  };
};

const isAllFardOnTime = (dayLog) =>
  FARD_PRAYERS.every((prayer) => isOnTimeStatus(dayLog?.fard?.[prayer]));

const hasLateOrMissedFard = (dayLog) =>
  FARD_PRAYERS.some((prayer) => {
    const status = dayLog?.fard?.[prayer];
    return status === PRAYER_STATUSES.LATE_QADA || status === PRAYER_STATUSES.MISSED;
  });

export const calculateStreak = (logs, today = getLocalDateKey()) => {
  if (hasLateOrMissedFard(logs[today])) {
    return 0;
  }

  let date = today;
  if (!isAllFardOnTime(logs[date])) {
    date = addDays(date, -1);
  }

  let streak = 0;
  while (isAllFardOnTime(logs[date])) {
    streak += 1;
    date = addDays(date, -1);
  }
  return streak;
};

export const getUrgentPrayer = ({ name, endTime, status }, now = new Date()) => {
  if (!name || status) return null;
  const end = endTime instanceof Date ? endTime.getTime() : new Date(endTime).getTime();
  const remainingMs = end - now.getTime();
  if (!Number.isFinite(end) || remainingMs <= 0 || remainingMs >= 30 * 60 * 1000) return null;
  return { name, minutesRemaining: Math.ceil(remainingMs / 60000) };
};
