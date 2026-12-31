export type CompanionId = 'ember' | 'marlo' | 'bean';
export type CompanionState = 'idle' | 'water' | 'steps' | 'run';

export interface CompanionDefinition {
  id: CompanionId;
  name: string;
  species: string;
  trait: string;
  free: boolean;
  priceInrMinor: number;
  priceUsdMinor: number;
  productId: string | null;
}

export const COMPANION_IDS: readonly CompanionId[] = ['ember', 'marlo', 'bean'] as const;
export const COMPANION_STATES: readonly CompanionState[] = [
  'idle',
  'water',
  'steps',
  'run',
] as const;

export const COMPANION_CATALOG: Record<CompanionId, CompanionDefinition> = {
  ember: {
    id: 'ember',
    name: 'Ember',
    species: 'Red fox',
    trait: 'Quick and curious',
    free: true,
    priceInrMinor: 0,
    priceUsdMinor: 0,
    productId: null,
  },
  marlo: {
    id: 'marlo',
    name: 'Marlo',
    species: 'Sea otter',
    trait: 'Playful and steady',
    free: false,
    priceInrMinor: 19900,
    priceUsdMinor: 400,
    productId: 'companion_marlo',
  },
  bean: {
    id: 'bean',
    name: 'Bean',
    species: 'Capybara',
    trait: 'Calm in the pocket',
    free: false,
    priceInrMinor: 19900,
    priceUsdMinor: 400,
    productId: 'companion_bean',
  },
};

export const SQUAD_XP_RULES = {
  WORKOUT: 5,
  MEAL: 3,
  MACRO_GOAL: 10,
  STREAK_7D: 7,
  STREAK_30D: 30,
  XP_PER_LEVEL: 100,
} as const;

export interface SquadGearMilestone {
  level: number;
  id: 'bandana' | 'bottle' | 'headphones' | 'medal';
  name: string;
}

export const SQUAD_GEAR_MILESTONES: readonly SquadGearMilestone[] = [
  { level: 1, id: 'bandana', name: 'Bandana' },
  { level: 2, id: 'bottle', name: 'Bottle' },
  { level: 3, id: 'headphones', name: 'Headphones' },
  { level: 4, id: 'medal', name: 'Medal' },
] as const;

export function getCompanionDefinition(id: string): CompanionDefinition {
  if (id === 'marlo' || id === 'bean' || id === 'ember') {
    return COMPANION_CATALOG[id];
  }
  return COMPANION_CATALOG.ember;
}

export function isCompanionUnlocked(id: CompanionId, unlockedIds: readonly string[]): boolean {
  if (id === 'ember') return true;
  return unlockedIds.includes(id);
}

export function formatCompanionPrice(id: CompanionId, currency: 'INR' | 'USD'): string {
  const def = COMPANION_CATALOG[id];
  if (def.free) return 'Free';
  if (currency === 'INR') {
    const inr = def.priceInrMinor / 100;
    return `₹${def.priceInrMinor % 100 === 0 ? inr : inr.toFixed(2)}`;
  }
  const usd = def.priceUsdMinor / 100;
  return `$${def.priceUsdMinor % 100 === 0 ? usd : usd.toFixed(2)}`;
}

export function calculateSquadLevelProgress(xpTotal: number): {
  xpTotal: number;
  level: number;
  xpInLevel: number;
  xpToNextLevel: number;
  progressRatio: number;
} {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(xpTotal) ? xpTotal : 0));
  const perLevel = SQUAD_XP_RULES.XP_PER_LEVEL;
  const level = Math.floor(safeXp / perLevel) + 1;
  const xpInLevel = safeXp % perLevel;
  const xpToNextLevel = perLevel - xpInLevel;
  return {
    xpTotal: safeXp,
    level,
    xpInLevel,
    xpToNextLevel,
    progressRatio: xpInLevel / perLevel,
  };
}

export function getSquadGearForLevel(
  level: number,
): Array<SquadGearMilestone & { unlocked: boolean }> {
  const safeLevel = Math.max(1, Math.floor(level));
  return SQUAD_GEAR_MILESTONES.map((item) => ({
    ...item,
    unlocked: safeLevel >= item.level,
  }));
}

export function getNewGearForLevel(level: number): SquadGearMilestone | null {
  return SQUAD_GEAR_MILESTONES.find((item) => item.level === Math.floor(level)) ?? null;
}

export function checkMemberMacroGoalHit(
  intake: { protein: number; carbs: number; fat: number },
  target: { proteinGrams: number; carbGrams: number; fatGrams: number },
): boolean {
  if (target.proteinGrams <= 0 || target.carbGrams <= 0 || target.fatGrams <= 0) {
    return false;
  }
  return (
    intake.protein >= target.proteinGrams * 0.9 &&
    intake.carbs >= target.carbGrams * 0.85 &&
    intake.carbs <= target.carbGrams * 1.15 &&
    intake.fat >= target.fatGrams * 0.85 &&
    intake.fat <= target.fatGrams * 1.15
  );
}
