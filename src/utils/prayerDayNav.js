/**
 * Adds a signed integer number of days to a base Date.
 * Anchors the result at local noon (12:00:00.000) so DST spring-forward and
 * fall-back transitions never skip or repeat a calendar day.
 * Does not mutate `baseDate`.
 *
 * @param {Date} baseDate
 * @param {number} offsetDays
 * @returns {Date}
 */
export function addDaysToDate(baseDate, offsetDays = 0) {
  const result = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    12,
    0,
    0,
    0
  );
  result.setDate(result.getDate() + offsetDays);
  return result;
}

/**
 * Formats a Date into a Hijri calendar string (e.g. "10 Rajab 1448 AH")
 * using `Intl.DateTimeFormat('en-u-ca-islamic-umalqura', ...)`.
 * Returns `null` if the runtime lacks Islamic calendar support or falls back
 * to Gregorian.
 *
 * @param {Date} date
 * @returns {string|null}
 */
export function formatHijriDate(date) {
  try {
    const formatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    const resolved = formatter.resolvedOptions?.();
    if (resolved?.calendar && !resolved.calendar.toLowerCase().includes('islamic')) {
      return null;
    }

    const parts = formatter.formatToParts(date);
    const day = parts.find((p) => p.type === 'day')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const year = parts.find((p) => p.type === 'year')?.value;

    if (!day || !month || !year) {
      return null;
    }

    return `${day} ${month} ${year} AH`;
  } catch {
    return null;
  }
}

/**
 * Formats a Date as "<day> <full month>" (e.g. "20 December") to match the
 * Prayer Times card header format.
 *
 * @param {Date} date
 * @returns {string}
 */
export function formatGregorianDate(date) {
  const monthNames = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return `${date.getDate()} ${monthNames[date.getMonth()]}`;
}

export const MIN_DAY_OFFSET = -7;
export const MAX_DAY_OFFSET = 14;

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FULL_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Clamps a signed day offset to the supported navigation range [-7, +14].
 *
 * @param {number} offsetDays
 * @returns {number}
 */
export function clampDayOffset(offsetDays) {
  return Math.max(MIN_DAY_OFFSET, Math.min(MAX_DAY_OFFSET, offsetDays));
}

/**
 * Formats the full-word label shown inside the Prayer Times card divider pill.
 * - `-1` -> "Yesterday"
 * - `0`  -> "Today"
 * - `+1` -> "Tomorrow"
 * - `+2` to `+6` -> full weekday ("Friday", "Saturday", ...)
 * - `+7` to `+14` (and `-2` to `-7`) -> short weekday + date ("Wed 30 Dec", ...)
 *
 * @param {Date} date
 * @param {number} offsetDays
 * @returns {string}
 */
export function formatDayNavLabel(date, offsetDays = 0) {
  if (offsetDays === 0) return 'Today';
  if (offsetDays === 1) return 'Tomorrow';
  if (offsetDays === -1) return 'Yesterday';
  if (offsetDays >= 2 && offsetDays <= 6) {
    return FULL_WEEKDAYS[date.getDay()];
  }

  return `${SHORT_WEEKDAYS[date.getDay()]} ${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
}
