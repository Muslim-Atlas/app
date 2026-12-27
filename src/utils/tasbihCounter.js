export const TASBIH_MATERIALS = Object.freeze([
  'olive',
  'amber',
  'obsidian',
  'pearl',
  'lapis',
]);

const LEGACY_MATERIAL_MAP = Object.freeze({
  'olive-wood': 'olive',
  'mother-of-pearl': 'pearl',
  'matte-obsidian': 'obsidian',
  'emerald-jade': 'olive',
});

export const TASBIH_ORIENTATIONS = Object.freeze(['horizontal', 'vertical']);

export const TASBIH_TARGET_OPTIONS = Object.freeze([33, 34, 99, 100, null]);

export const DHIKR_PRESETS = Object.freeze([
  {
    id: 'subhanallah',
    transliteration: 'SubhanAllah',
    arabic: 'سُبْحَانَ اللَّهِ',
    meaning: 'Glory be to Allah',
    defaultTarget: 33,
  },
  {
    id: 'alhamdulillah',
    transliteration: 'Alhamdulillah',
    arabic: 'الْحَمْدُ لِلَّهِ',
    meaning: 'All praise is due to Allah',
    defaultTarget: 33,
  },
  {
    id: 'allahu-akbar',
    transliteration: 'Allahu Akbar',
    arabic: 'اللَّهُ أَكْبَرُ',
    meaning: 'Allah is the Greatest',
    defaultTarget: 34,
  },
  {
    id: 'astaghfirullah',
    transliteration: 'Astaghfirullah',
    arabic: 'أَسْتَغْفِرُ اللَّهَ',
    meaning: 'I seek forgiveness from Allah',
    defaultTarget: 100,
  },
  {
    id: 'la-ilaha-illallah',
    transliteration: 'La ilaha illallah',
    arabic: 'لَا إِلَٰهَ إِلَّا اللَّهُ',
    meaning: 'There is no god but Allah',
    defaultTarget: 99,
  },
]);

export const DEFAULT_DHIKR_ID = DHIKR_PRESETS[0].id;
export const DEFAULT_TASBIH_TARGET = 33;

export function getTodayDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const DEFAULT_TASBIH_STATE = Object.freeze({
  count: 0,
  target: DEFAULT_TASBIH_TARGET,
  material: 'olive',
  orientation: 'horizontal',
  dhikrId: DEFAULT_DHIKR_ID,
  dailyTotal: 0,
  dailyDate: null,
  voiceMode: true,
  soundEnabled: false,
  hapticsEnabled: true,
});

const STANDARD_MILESTONES = new Set([33, 66, 99, 100]);
const VALID_DHIKR_IDS = new Set(DHIKR_PRESETS.map((preset) => preset.id));

const toNonNegativeInteger = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback;
};

const toValidTarget = (value, fallback) => {
  if (value === null) return null;
  const number = Number(value);
  const integer = Math.floor(number);
  return Number.isFinite(number) && integer > 0 ? integer : fallback;
};

export function normalizeMaterialId(material) {
  if (TASBIH_MATERIALS.includes(material)) return material;
  if (typeof material === 'string' && LEGACY_MATERIAL_MAP[material]) {
    return LEGACY_MATERIAL_MAP[material];
  }
  return DEFAULT_TASBIH_STATE.material;
}

export function getDhikrPreset(dhikrId) {
  return DHIKR_PRESETS.find((preset) => preset.id === dhikrId) || DHIKR_PRESETS[0];
}

export function normalizeTasbihState(value) {
  const candidate = value && typeof value === 'object' ? value : {};
  return {
    count: toNonNegativeInteger(candidate.count, DEFAULT_TASBIH_STATE.count),
    target: toValidTarget(candidate.target, DEFAULT_TASBIH_STATE.target),
    material: normalizeMaterialId(candidate.material),
    orientation: TASBIH_ORIENTATIONS.includes(candidate.orientation)
      ? candidate.orientation
      : DEFAULT_TASBIH_STATE.orientation,
    dhikrId: VALID_DHIKR_IDS.has(candidate.dhikrId)
      ? candidate.dhikrId
      : DEFAULT_TASBIH_STATE.dhikrId,
    dailyTotal: toNonNegativeInteger(candidate.dailyTotal, DEFAULT_TASBIH_STATE.dailyTotal),
    dailyDate: typeof candidate.dailyDate === 'string' ? candidate.dailyDate : null,
    voiceMode: candidate.voiceMode !== false,
    soundEnabled: candidate.soundEnabled === true,
    hapticsEnabled: candidate.hapticsEnabled !== false,
  };
}

export function isTasbihMilestone(count, target = DEFAULT_TASBIH_TARGET) {
  const safeCount = toNonNegativeInteger(count, 0);
  if (safeCount === 0) return false;
  if (target === null) {
    return STANDARD_MILESTONES.has(safeCount);
  }
  const safeTarget = toValidTarget(target, DEFAULT_TASBIH_TARGET);
  return STANDARD_MILESTONES.has(safeCount) || safeCount === safeTarget;
}

export function incrementTasbihState(state, now = new Date()) {
  const current = normalizeTasbihState(state);
  if (current.target !== null && current.count >= current.target) {
    return {
      nextState: current,
      milestoneReached: false,
      limitReached: true,
    };
  }
  const count = current.count + 1;
  const today = getTodayDateKey(now);
  const dailyTotal = current.dailyDate === today ? current.dailyTotal + 1 : 1;
  const nextState = {
    ...current,
    count,
    dailyTotal,
    dailyDate: today,
  };
  return {
    nextState,
    milestoneReached: isTasbihMilestone(count, current.target),
    limitReached: false,
  };
}

export function decrementTasbihState(state) {
  const current = normalizeTasbihState(state);
  if (current.count <= 0) {
    return {
      nextState: current,
      changed: false,
    };
  }
  return {
    nextState: {
      ...current,
      count: Math.max(0, current.count - 1),
    },
    changed: true,
  };
}

export function advanceTasbihCount(state, now = new Date()) {
  const { nextState, milestoneReached, limitReached } = incrementTasbihState(state, now);
  return {
    ...nextState,
    milestoneReached,
    limitReached,
  };
}

export function getTasbihProgress(state) {
  const current = normalizeTasbihState(state);
  if (current.target === null) {
    return {
      count: current.count,
      target: null,
      remaining: null,
      progress: (current.count % 33) / 33,
      complete: false,
    };
  }
  return {
    count: current.count,
    target: current.target,
    remaining: Math.max(current.target - current.count, 0),
    progress: Math.min(current.count / current.target, 1),
    complete: current.count >= current.target,
  };
}
