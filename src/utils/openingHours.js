const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function parseOpeningHours(weekdayDescriptions) {
  if (!Array.isArray(weekdayDescriptions) || weekdayDescriptions.length === 0) {
    return [];
  }

  return weekdayDescriptions
    .filter((line) => typeof line === 'string')
    .map((line) => {
      const parts = line.split(': ');
      const day = parts[0] || '';
      const hours = parts.slice(1).join(': ') || '';
      return { day, hours, raw: line };
    });
}

export function getTodayOpeningHours(parsedHours, date = new Date()) {
  if (!Array.isArray(parsedHours) || parsedHours.length === 0) {
    return null;
  }

  const validDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const currentDay = DAY_NAMES[validDate.getDay()].toLowerCase();

  return (
    parsedHours.find((entry) => entry?.day?.toLowerCase().includes(currentDay)) || parsedHours[0]
  );
}
