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

/**
 * Formats the concise label shown inside the Prayer Times card day-nav row.
 *
 * @param {Date} date
 * @param {number} offsetDays
 * @returns {string}
 */
export function formatDayNavLabel(date, offsetDays = 0) {
  if (offsetDays === 0) return 'Today';
  if (offsetDays === 1) return 'Tomorrow';
  if (offsetDays === -1) return 'Yesterday';

  try {
    return date.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return formatGregorianDate(date);
  }
}
