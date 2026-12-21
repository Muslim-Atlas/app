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
  EXCUSED_TRAVEL: 'excused_travel',
};

const VALID_STATUSES = new Set(Object.values(PRAYER_STATUSES));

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
  sunnah: Object.fromEntries(SUNNAH_PRAYERS.map((prayer) => [prayer, null])),
  witr: null,
});

const isValidStatus = (status) => status === null || VALID_STATUSES.has(status);

export const setPrayerStatus = (dayLog, group, prayer, status) => {
  if (!isValidStatus(status)) throw new Error(`Unknown prayer status: ${status}`);
  if (group === 'witr') {
    return { ...dayLog, witr: status };
  }
  if (group !== 'fard' && group !== 'sunnah') {
    throw new Error(`Unknown prayer group: ${group}`);
  }
  const prayers = group === 'fard' ? FARD_PRAYERS : SUNNAH_PRAYERS;
  if (!prayers.includes(prayer)) throw new Error(`Unknown ${group} prayer: ${prayer}`);
  return { ...dayLog, [group]: { ...dayLog[group], [prayer]: status } };
};

export const toggleFardPrayer = (dayLog, prayer) => {
  if (!FARD_PRAYERS.includes(prayer)) throw new Error(`Unknown fard prayer: ${prayer}`);
  return setPrayerStatus(dayLog, 'fard', prayer, dayLog.fard?.[prayer] ? null : PRAYER_STATUSES.ON_TIME);
};

export const calculateDailySummary = (dayLog) => {
  const fardLoggedCount = FARD_PRAYERS.filter((prayer) => dayLog?.fard?.[prayer]).length;
  const sunnahLoggedCount = SUNNAH_PRAYERS.filter((prayer) => dayLog?.sunnah?.[prayer]).length;
  return {
    fardLoggedCount,
    fardRemainingCount: FARD_PRAYERS.length - fardLoggedCount,
    fardComplete: fardLoggedCount === FARD_PRAYERS.length,
    sunnahLoggedCount,
    sunnahTotalCount: SUNNAH_PRAYERS.length,
    witrLogged: Boolean(dayLog?.witr),
  };
};

const isCompleteDay = (dayLog) => FARD_PRAYERS.every((prayer) => Boolean(dayLog?.fard?.[prayer]));

export const calculateStreak = (logs, today = getLocalDateKey()) => {
  let date = today;
  if (!isCompleteDay(logs[date])) date = addDays(date, -1);

  let streak = 0;
  while (isCompleteDay(logs[date])) {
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
