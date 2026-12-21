export const TASBIH_MATERIALS = Object.freeze([
  'emerald-jade',
  'olive-wood',
  'mother-of-pearl',
  'matte-obsidian',
]);

export const DEFAULT_TASBIH_TARGET = 33;
export const DEFAULT_TASBIH_STATE = Object.freeze({
  count: 0,
  target: DEFAULT_TASBIH_TARGET,
  material: 'emerald-jade',
  pocketMode: false,
  soundEnabled: false,
  hapticsEnabled: true,
});

const STANDARD_MILESTONES = new Set([33, 66, 99, 100]);

const toNonNegativeInteger = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback;
};

const toPositiveInteger = (value, fallback) => {
  const number = Number(value);
  const integer = Math.floor(number);
  return Number.isFinite(number) && integer > 0 ? integer : fallback;
};

export function normalizeTasbihState(value) {
  const candidate = value && typeof value === 'object' ? value : {};
  return {
    count: toNonNegativeInteger(candidate.count, DEFAULT_TASBIH_STATE.count),
    target: toPositiveInteger(candidate.target, DEFAULT_TASBIH_STATE.target),
    material: TASBIH_MATERIALS.includes(candidate.material)
      ? candidate.material
      : DEFAULT_TASBIH_STATE.material,
    pocketMode: candidate.pocketMode === true,
    soundEnabled: candidate.soundEnabled === true,
    hapticsEnabled: candidate.hapticsEnabled !== false,
  };
}

export function isTasbihMilestone(count, target = DEFAULT_TASBIH_TARGET) {
  const safeCount = toNonNegativeInteger(count, 0);
  const safeTarget = toPositiveInteger(target, DEFAULT_TASBIH_TARGET);
  return STANDARD_MILESTONES.has(safeCount) || safeCount === safeTarget;
}

export function advanceTasbihCount(state) {
  const current = normalizeTasbihState(state);
  const count = current.count + 1;
  return {
    ...current,
    count,
    milestoneReached: isTasbihMilestone(count, current.target),
  };
}

export function getTasbihProgress(state) {
  const current = normalizeTasbihState(state);
  return {
    count: current.count,
    target: current.target,
    remaining: Math.max(current.target - current.count, 0),
    progress: Math.min(current.count / current.target, 1),
    complete: current.count >= current.target,
  };
}
