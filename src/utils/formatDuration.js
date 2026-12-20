const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

/**
 * Formats a duration in minutes into a human-readable string using days, hours, and minutes.
 * @param {number|null|undefined} totalMinutes
 * @param {{ compact?: boolean, maxUnits?: number }} [options]
 * @returns {string}
 */
export function formatDuration(totalMinutes, options = {}) {
  const { compact = false, maxUnits } = options;

  if (
    typeof totalMinutes !== 'number' ||
    !Number.isFinite(totalMinutes) ||
    totalMinutes < 1
  ) {
    return compact ? '0m' : '0 mins';
  }

  const total = Math.floor(totalMinutes);
  const days = Math.floor(total / MINUTES_PER_DAY);
  const hours = Math.floor((total % MINUTES_PER_DAY) / MINUTES_PER_HOUR);
  const mins = total % MINUTES_PER_HOUR;

  const parts = [];
  if (days > 0) {
    parts.push(compact ? `${days}d` : `${days} ${days === 1 ? 'day' : 'days'}`);
  }
  if (hours > 0) {
    parts.push(compact ? `${hours}h` : `${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  }
  if (mins > 0) {
    parts.push(compact ? `${mins}m` : `${mins} ${mins === 1 ? 'min' : 'mins'}`);
  }

  const limited =
    typeof maxUnits === 'number' && Number.isFinite(maxUnits) && maxUnits > 0
      ? parts.slice(0, Math.floor(maxUnits))
      : parts;

  return limited.join(' ');
}
