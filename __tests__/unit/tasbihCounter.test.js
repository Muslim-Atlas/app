import {
  advanceTasbihCount,
  getTasbihProgress,
  isTasbihMilestone,
  normalizeTasbihState,
} from '../../src/utils/tasbihCounter';

describe('tasbihCounter', () => {
  it('normalizes invalid saved values to safe defaults', () => {
    expect(normalizeTasbihState({ count: -2, target: 0.5, material: 'unknown' })).toEqual({
      count: 0,
      target: 33,
      material: 'emerald-jade',
      pocketMode: false,
      soundEnabled: false,
      hapticsEnabled: true,
    });
  });

  it.each([33, 66, 99, 100])('detects standard milestone %i', (count) => {
    expect(isTasbihMilestone(count)).toBe(true);
  });

  it('detects a custom target milestone', () => {
    expect(isTasbihMilestone(41, 41)).toBe(true);
    expect(isTasbihMilestone(41, 99)).toBe(false);
  });

  it('advances the count without resetting and reports the milestone', () => {
    const next = advanceTasbihCount({ count: 32, target: 33 });
    expect(next).toMatchObject({ count: 33, target: 33, milestoneReached: true });
    expect(advanceTasbihCount(next).count).toBe(34);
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
});
