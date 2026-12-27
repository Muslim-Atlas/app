import {
  advanceTasbihCount,
  decrementTasbihState,
  DHIKR_PRESETS,
  getDhikrPreset,
  getTasbihProgress,
  incrementTasbihState,
  isTasbihMilestone,
  normalizeMaterialId,
  normalizeTasbihState,
  TASBIH_MATERIALS,
} from '../../src/utils/tasbihCounter';

describe('tasbihCounter', () => {
  it('exposes the 5 Stitch real-world materials with olive as default', () => {
    expect(TASBIH_MATERIALS).toEqual(['olive', 'amber', 'obsidian', 'pearl', 'lapis']);
    expect(normalizeMaterialId('olive-wood')).toBe('olive');
    expect(normalizeMaterialId('mother-of-pearl')).toBe('pearl');
    expect(normalizeMaterialId('matte-obsidian')).toBe('obsidian');
    expect(normalizeMaterialId('emerald-jade')).toBe('olive');
    expect(normalizeMaterialId('unknown')).toBe('olive');
  });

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
      material: 'olive',
      orientation: 'horizontal',
      dhikrId: 'subhanallah',
      dailyTotal: 0,
      dailyDate: null,
      voiceMode: true,
      soundEnabled: false,
      hapticsEnabled: true,
    });
  });

  it('preserves explicit voiceMode false and null target for unlimited mode', () => {
    const normalized = normalizeTasbihState({ target: null, voiceMode: false });
    expect(normalized.target).toBeNull();
    expect(normalized.voiceMode).toBe(false);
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
    expect(isTasbihMilestone(34, 34)).toBe(true);
    expect(isTasbihMilestone(34, 99)).toBe(false);
  });

  it('advances count, enforces hard stop at target limit, and tracks daily total across days', () => {
    const day1 = new Date(2026, 3, 10, 12, 0, 0);
    const day2 = new Date(2026, 3, 11, 9, 0, 0);

    const first = advanceTasbihCount(
      { count: 32, target: 33, dailyTotal: 10, dailyDate: '2026-04-10' },
      day1
    );
    expect(first).toMatchObject({
      count: 33,
      target: 33,
      dailyTotal: 11,
      dailyDate: '2026-04-10',
      milestoneReached: true,
      limitReached: false,
    });

    // Hard stop at target limit
    const blocked = incrementTasbihState(first, day2);
    expect(blocked.limitReached).toBe(true);
    expect(blocked.milestoneReached).toBe(false);
    expect(blocked.nextState.count).toBe(33);
    expect(blocked.nextState.dailyTotal).toBe(11);

    // Unlimited mode continues incrementing across new day
    const nextDay = advanceTasbihCount({ ...first, target: null }, day2);
    expect(nextDay).toMatchObject({
      count: 34,
      dailyTotal: 1,
      dailyDate: '2026-04-11',
      limitReached: false,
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

  it('decrements count and clamps cleanly at 0', () => {
    const dec = decrementTasbihState({ count: 5, target: 33 });
    expect(dec.changed).toBe(true);
    expect(dec.nextState.count).toBe(4);

    const clamped = decrementTasbihState({ count: 0, target: 33 });
    expect(clamped.changed).toBe(false);
    expect(clamped.nextState.count).toBe(0);
  });

  it('exposes 5 dhikr presets with exact Stitch target counts and safe fallback', () => {
    expect(DHIKR_PRESETS).toHaveLength(5);
    expect(getDhikrPreset('subhanallah').defaultTarget).toBe(33);
    expect(getDhikrPreset('alhamdulillah').defaultTarget).toBe(33);
    expect(getDhikrPreset('allahu-akbar')).toMatchObject({
      transliteration: 'Allahu Akbar',
      defaultTarget: 34,
    });
    expect(getDhikrPreset('astaghfirullah').defaultTarget).toBe(100);
    expect(getDhikrPreset('la-ilaha-illallah').defaultTarget).toBe(99);
    expect(getDhikrPreset('missing').id).toBe('subhanallah');
  });
});
