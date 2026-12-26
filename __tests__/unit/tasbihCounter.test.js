import {
  advanceTasbihCount,
  DHIKR_PRESETS,
  getDhikrPreset,
  getTasbihProgress,
  isTasbihMilestone,
  normalizeTasbihState,
} from '../../src/utils/tasbihCounter';

describe('tasbihCounter', () => {
  it('normalizes invalid saved values to safe defaults', () => {
    expect(
      normalizeTasbihState({
        count: -2,
        target: 0.5,
        material: 'unknown',
        orientation: 'diagonal',
        dhikrId: 'invalid',
        dailyTotal: -5,
      })
    ).toEqual({
      count: 0,
      target: 33,
      material: 'emerald-jade',
      orientation: 'horizontal',
      dhikrId: 'subhanallah',
      dailyTotal: 0,
      dailyDate: null,
      pocketMode: false,
      soundEnabled: false,
      hapticsEnabled: true,
    });
  });

  it('preserves null target for unlimited (infinite) mode', () => {
    const normalized = normalizeTasbihState({ target: null });
    expect(normalized.target).toBeNull();
    expect(getTasbihProgress({ count: 40, target: null })).toEqual({
      count: 40,
      target: null,
      remaining: null,
      progress: (40 % 33) / 33,
      complete: false,
    });
  });

  it.each([33, 66, 99, 100])('detects standard milestone %i', (count) => {
    expect(isTasbihMilestone(count)).toBe(true);
    expect(isTasbihMilestone(count, null)).toBe(true);
  });

  it('detects a custom target milestone', () => {
    expect(isTasbihMilestone(41, 41)).toBe(true);
    expect(isTasbihMilestone(41, 99)).toBe(false);
  });

  it('advances count and tracks daily total across same day and new day', () => {
    const day1 = new Date(2026, 3, 10, 12, 0, 0);
    const day2 = new Date(2026, 3, 11, 9, 0, 0);

    const first = advanceTasbihCount({ count: 32, target: 33, dailyTotal: 10, dailyDate: '2026-04-10' }, day1);
    expect(first).toMatchObject({
      count: 33,
      target: 33,
      dailyTotal: 11,
      dailyDate: '2026-04-10',
      milestoneReached: true,
    });

    const nextDay = advanceTasbihCount(first, day2);
    expect(nextDay).toMatchObject({
      count: 34,
      dailyTotal: 1,
      dailyDate: '2026-04-11',
    });
  });

  it('calculates capped progress and remaining count', () => {
    expect(getTasbihProgress({ count: 40, target: 33 })).toEqual({
      count: 40,
      target: 33,
      remaining: 0,
      progress: 1,
      complete: true,
    });
  });

  it('exposes 5 dhikr presets and falls back safely', () => {
    expect(DHIKR_PRESETS).toHaveLength(5);
    expect(getDhikrPreset('allahu-akbar').transliteration).toBe('Allahu Akbar');
    expect(getDhikrPreset('missing').id).toBe('subhanallah');
  });
});
