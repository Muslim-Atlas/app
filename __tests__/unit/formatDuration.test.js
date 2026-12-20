import { formatDuration } from '../../src/utils/formatDuration';

describe('formatDuration utility', () => {
  describe('defensive guards for invalid or sub-minute inputs', () => {
    test.each([0, 0.5, 0.9, -1, -120, null, undefined, NaN, Infinity, -Infinity, '90'])(
      'returns "0 mins" for %p',
      (input) => {
        expect(formatDuration(input)).toBe('0 mins');
      }
    );

    test.each([0, 0.5, -5, null, undefined, NaN])(
      'returns "0m" in compact mode for %p',
      (input) => {
        expect(formatDuration(input, { compact: true })).toBe('0m');
      }
    );
  });

  describe('default (long) formatting with singular/plural grammar', () => {
    test('formats minutes under one hour', () => {
      expect(formatDuration(1)).toBe('1 min');
      expect(formatDuration(1.9)).toBe('1 min');
      expect(formatDuration(45)).toBe('45 mins');
      expect(formatDuration(59)).toBe('59 mins');
    });

    test('formats hours and minutes between 60 and 1439 minutes', () => {
      expect(formatDuration(60)).toBe('1 hour');
      expect(formatDuration(61)).toBe('1 hour 1 min');
      expect(formatDuration(90)).toBe('1 hour 30 mins');
      expect(formatDuration(120)).toBe('2 hours');
      expect(formatDuration(121)).toBe('2 hours 1 min');
      expect(formatDuration(125)).toBe('2 hours 5 mins');
      expect(formatDuration(1439)).toBe('23 hours 59 mins');
    });

    test('formats days, hours, and minutes at or above 1440 minutes', () => {
      expect(formatDuration(1440)).toBe('1 day');
      expect(formatDuration(1441)).toBe('1 day 1 min');
      expect(formatDuration(1500)).toBe('1 day 1 hour');
      expect(formatDuration(1560)).toBe('1 day 2 hours');
      expect(formatDuration(2880)).toBe('2 days');
      expect(formatDuration(2945)).toBe('2 days 1 hour 5 mins');
      expect(formatDuration(3075)).toBe('2 days 3 hours 15 mins');
    });
  });

  describe('compact formatting', () => {
    test('uses d, h, m suffixes without pluralization', () => {
      expect(formatDuration(1, { compact: true })).toBe('1m');
      expect(formatDuration(45, { compact: true })).toBe('45m');
      expect(formatDuration(59, { compact: true })).toBe('59m');
      expect(formatDuration(60, { compact: true })).toBe('1h');
      expect(formatDuration(90, { compact: true })).toBe('1h 30m');
      expect(formatDuration(121, { compact: true })).toBe('2h 1m');
      expect(formatDuration(1440, { compact: true })).toBe('1d');
      expect(formatDuration(1500, { compact: true })).toBe('1d 1h');
      expect(formatDuration(1560, { compact: true })).toBe('1d 2h');
      expect(formatDuration(2945, { compact: true })).toBe('2d 1h 5m');
    });
  });

  describe('maxUnits option', () => {
    test('limits the number of displayed non-zero units', () => {
      expect(formatDuration(90, { maxUnits: 1 })).toBe('1 hour');
      expect(formatDuration(2945, { maxUnits: 1 })).toBe('2 days');
      expect(formatDuration(2945, { maxUnits: 2 })).toBe('2 days 1 hour');
      expect(formatDuration(2945, { maxUnits: 3 })).toBe('2 days 1 hour 5 mins');
      expect(formatDuration(2945, { compact: true, maxUnits: 2 })).toBe('2d 1h');
      expect(formatDuration(1500, { compact: true, maxUnits: 2 })).toBe('1d 1h');
    });

    test('ignores non-positive or non-finite maxUnits values', () => {
      expect(formatDuration(2945, { maxUnits: 0 })).toBe('2 days 1 hour 5 mins');
      expect(formatDuration(2945, { maxUnits: -1 })).toBe('2 days 1 hour 5 mins');
      expect(formatDuration(2945, { maxUnits: NaN })).toBe('2 days 1 hour 5 mins');
      expect(formatDuration(2945, { maxUnits: Infinity })).toBe('2 days 1 hour 5 mins');
    });
  });
});
