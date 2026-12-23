import {
  MIN_DAY_OFFSET,
  MAX_DAY_OFFSET,
  clampDayOffset,
  addDaysToDate,
  formatHijriDate,
  formatGregorianDate,
  formatDayNavLabel,
} from '../../src/utils/prayerDayNav';

describe('prayerDayNav helpers (MA-16)', () => {
  describe('addDaysToDate', () => {
    it('steps forward and backward without mutating the base date', () => {
      const base = new Date(2026, 11, 20, 14, 30, 0); // 20 Dec 2026
      const next = addDaysToDate(base, 1);
      const prev = addDaysToDate(base, -1);

      expect(next.getFullYear()).toBe(2026);
      expect(next.getMonth()).toBe(11);
      expect(next.getDate()).toBe(21);

      expect(prev.getFullYear()).toBe(2026);
      expect(prev.getMonth()).toBe(11);
      expect(prev.getDate()).toBe(19);

      // Original date unchanged
      expect(base.getDate()).toBe(20);
      expect(base.getHours()).toBe(14);
    });

    it('crosses month boundaries cleanly (end of month and leap year)', () => {
      const jan31 = new Date(2026, 0, 31, 23, 55, 0);
      const feb1 = addDaysToDate(jan31, 1);
      expect(feb1.getFullYear()).toBe(2026);
      expect(feb1.getMonth()).toBe(1);
      expect(feb1.getDate()).toBe(1);

      const backToJan31 = addDaysToDate(feb1, -1);
      expect(backToJan31.getMonth()).toBe(0);
      expect(backToJan31.getDate()).toBe(31);

      // Leap year Feb 28 -> Feb 29 -> Mar 1
      const feb28Leap = new Date(2024, 1, 28, 0, 10, 0);
      expect(addDaysToDate(feb28Leap, 1).getDate()).toBe(29);
      expect(addDaysToDate(feb28Leap, 2).getMonth()).toBe(2);
      expect(addDaysToDate(feb28Leap, 2).getDate()).toBe(1);
    });

    it('crosses year boundaries cleanly', () => {
      const dec31 = new Date(2026, 11, 31, 23, 59, 0);
      const jan1 = addDaysToDate(dec31, 1);
      expect(jan1.getFullYear()).toBe(2027);
      expect(jan1.getMonth()).toBe(0);
      expect(jan1.getDate()).toBe(1);

      const backToDec31 = addDaysToDate(jan1, -1);
      expect(backToDec31.getFullYear()).toBe(2026);
      expect(backToDec31.getMonth()).toBe(11);
      expect(backToDec31.getDate()).toBe(31);
    });

    it('anchors at local noon to stay immune to DST spring-forward and fall-back transitions', () => {
      // UK clocks spring forward on 29 March 2026 at 01:00 GMT -> 02:00 BST
      const springDay = new Date(2026, 2, 28, 0, 30, 0);
      const acrossSpring = addDaysToDate(springDay, 1);
      expect(acrossSpring.getMonth()).toBe(2);
      expect(acrossSpring.getDate()).toBe(29);
      expect(acrossSpring.getHours()).toBe(12);

      const dayAfterSpring = addDaysToDate(springDay, 2);
      expect(dayAfterSpring.getMonth()).toBe(2);
      expect(dayAfterSpring.getDate()).toBe(30);

      // UK clocks fall back on 25 October 2026 at 02:00 BST -> 01:00 GMT
      const autumnDay = new Date(2026, 9, 25, 0, 30, 0);
      const acrossAutumn = addDaysToDate(autumnDay, 1);
      expect(acrossAutumn.getMonth()).toBe(9);
      expect(acrossAutumn.getDate()).toBe(26);
      expect(acrossAutumn.getHours()).toBe(12);

      const beforeAutumn = addDaysToDate(autumnDay, -1);
      expect(beforeAutumn.getMonth()).toBe(9);
      expect(beforeAutumn.getDate()).toBe(24);
    });
  });

  describe('formatHijriDate', () => {
    it('returns an AH Hijri date string when Intl islamic-umalqura is available', () => {
      const date = new Date(2026, 11, 20, 12, 0, 0);
      const result = formatHijriDate(date);
      if (result !== null) {
        expect(result).toMatch(/^\d+\s+.+\s+\d+\s+AH$/);
      }
    });

    it('returns null gracefully when Intl.DateTimeFormat throws', () => {
      const spy = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
        throw new Error('Unsupported locale');
      });
      try {
        expect(formatHijriDate(new Date(2026, 11, 20))).toBeNull();
      } finally {
        spy.mockRestore();
      }
    });

    it('returns null when Intl silently falls back to the gregorian calendar', () => {
      const spy = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => ({
        resolvedOptions: () => ({ calendar: 'gregory' }),
        formatToParts: () => [
          { type: 'day', value: '20' },
          { type: 'month', value: 'December' },
          { type: 'year', value: '2026' },
        ],
      }));
      try {
        expect(formatHijriDate(new Date(2026, 11, 20))).toBeNull();
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('formatGregorianDate', () => {
    it('formats date as day and full month name', () => {
      const date = new Date(2026, 11, 20, 12, 0, 0);
      expect(formatGregorianDate(date)).toBe('20 December');
    });
  });

  describe('clampDayOffset', () => {
    it('clamps offsets to [-7, +14]', () => {
      expect(MIN_DAY_OFFSET).toBe(-7);
      expect(MAX_DAY_OFFSET).toBe(14);
      expect(clampDayOffset(-10)).toBe(-7);
      expect(clampDayOffset(-7)).toBe(-7);
      expect(clampDayOffset(0)).toBe(0);
      expect(clampDayOffset(14)).toBe(14);
      expect(clampDayOffset(20)).toBe(14);
    });
  });

  describe('formatDayNavLabel', () => {
    it('returns full-word labels for -1..+6 and short weekday + date for +7..+14', () => {
      const base = new Date(2026, 11, 23, 12, 0, 0); // Wed 23 Dec 2026
      expect(formatDayNavLabel(addDaysToDate(base, -1), -1)).toBe('Yesterday');
      expect(formatDayNavLabel(base, 0)).toBe('Today');
      expect(formatDayNavLabel(addDaysToDate(base, 1), 1)).toBe('Tomorrow');

      // +2 to +6 -> full weekday
      expect(formatDayNavLabel(addDaysToDate(base, 2), 2)).toBe('Friday');
      expect(formatDayNavLabel(addDaysToDate(base, 3), 3)).toBe('Saturday');
      expect(formatDayNavLabel(addDaysToDate(base, 6), 6)).toBe('Tuesday');

      // +7 to +14 -> short weekday + date (no abbreviations like Tmrw)
      expect(formatDayNavLabel(addDaysToDate(base, 7), 7)).toBe('Wed 30 Dec');
      expect(formatDayNavLabel(addDaysToDate(base, 8), 8)).toBe('Thu 31 Dec');
      expect(formatDayNavLabel(addDaysToDate(base, 14), 14)).toBe('Wed 6 Jan');

      // -2 to -7 -> short weekday + date
      expect(formatDayNavLabel(addDaysToDate(base, -2), -2)).toBe('Mon 21 Dec');
      expect(formatDayNavLabel(addDaysToDate(base, -7), -7)).toBe('Wed 16 Dec');
    });
  });
});
