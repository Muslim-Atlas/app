import { parseOpeningHours, getTodayOpeningHours } from '../../src/utils/openingHours';

const SAMPLE_WEEK = [
  'Monday: 5:00 AM – 10:00 PM',
  'Tuesday: 5:00 AM – 10:00 PM',
  'Wednesday: 5:00 AM – 10:00 PM',
  'Thursday: 5:00 AM – 10:00 PM',
  'Friday: 5:00 AM – 10:30 PM',
  'Saturday: 6:00 AM – 9:30 PM',
  'Sunday: Closed',
];

describe('openingHours utility', () => {
  describe('parseOpeningHours', () => {
    test.each([null, undefined, '', {}, 123, []])(
      'returns empty array for invalid or empty input %p',
      (input) => {
        expect(parseOpeningHours(input)).toEqual([]);
      }
    );

    test('parses weekdayDescriptions into { day, hours, raw } objects', () => {
      const result = parseOpeningHours(SAMPLE_WEEK);
      expect(result).toHaveLength(7);
      expect(result[0]).toEqual({
        day: 'Monday',
        hours: '5:00 AM – 10:00 PM',
        raw: 'Monday: 5:00 AM – 10:00 PM',
      });
      expect(result[6]).toEqual({
        day: 'Sunday',
        hours: 'Closed',
        raw: 'Sunday: Closed',
      });
    });

    test('preserves colons inside hours description', () => {
      const result = parseOpeningHours(['Friday: Open 24 hours: Note: Jummah at 1:30 PM']);
      expect(result).toEqual([
        {
          day: 'Friday',
          hours: 'Open 24 hours: Note: Jummah at 1:30 PM',
          raw: 'Friday: Open 24 hours: Note: Jummah at 1:30 PM',
        },
      ]);
    });

    test('handles entries without a colon separator', () => {
      const result = parseOpeningHours(['Monday']);
      expect(result).toEqual([{ day: 'Monday', hours: '', raw: 'Monday' }]);
    });

    test('filters out non-string entries', () => {
      const result = parseOpeningHours([null, 'Monday: 9:00 AM – 5:00 PM', undefined, 42]);
      expect(result).toEqual([
        {
          day: 'Monday',
          hours: '9:00 AM – 5:00 PM',
          raw: 'Monday: 9:00 AM – 5:00 PM',
        },
      ]);
    });
  });

  describe('getTodayOpeningHours', () => {
    test.each([null, undefined, [], 'invalid'])('returns null for empty or invalid %p', (input) => {
      expect(getTodayOpeningHours(input)).toBeNull();
    });

    test('returns matching day entry for a provided date', () => {
      const parsed = parseOpeningHours(SAMPLE_WEEK);
      // 2026-12-18 is a Friday
      const friday = new Date(2026, 11, 18, 12, 0, 0);
      expect(getTodayOpeningHours(parsed, friday)).toEqual({
        day: 'Friday',
        hours: '5:00 AM – 10:30 PM',
        raw: 'Friday: 5:00 AM – 10:30 PM',
      });

      // 2026-12-20 is a Sunday
      const sunday = new Date(2026, 11, 20, 12, 0, 0);
      expect(getTodayOpeningHours(parsed, sunday)).toEqual({
        day: 'Sunday',
        hours: 'Closed',
        raw: 'Sunday: Closed',
      });
    });

    test('matches day names case-insensitively', () => {
      const parsed = parseOpeningHours(['monday: 8:00 AM – 4:00 PM']);
      const monday = new Date(2026, 11, 14, 12, 0, 0);
      expect(getTodayOpeningHours(parsed, monday)).toEqual({
        day: 'monday',
        hours: '8:00 AM – 4:00 PM',
        raw: 'monday: 8:00 AM – 4:00 PM',
      });
    });

    test('falls back to first entry when current day is not present', () => {
      const parsed = parseOpeningHours(['Monday: 9:00 AM – 5:00 PM']);
      const sunday = new Date(2026, 11, 20, 12, 0, 0);
      expect(getTodayOpeningHours(parsed, sunday)).toEqual(parsed[0]);
    });

    test('falls back to current date when date argument is invalid', () => {
      const parsed = parseOpeningHours(SAMPLE_WEEK);
      const result = getTodayOpeningHours(parsed, new Date('invalid'));
      expect(result).toBeTruthy();
      expect(parsed).toContainEqual(result);
    });
  });
});
