export const SQUAD_XP_RULES = {
  WORKOUT: 5,
  MEAL: 3,
  MACRO_GOAL: 10,
  STREAK_7D: 7,
  STREAK_30D: 30,
  XP_PER_LEVEL: 100,
} as const;

export interface SquadMilestone {
  level: number;
  id: 'bandana' | 'bottle' | 'headphones' | 'medal';
  name: string;
}

export const SQUAD_MILESTONES: readonly SquadMilestone[] = [
  { level: 1, id: 'bandana', name: 'Starter badge' },
  { level: 2, id: 'bottle', name: 'Hydration milestone' },
  { level: 3, id: 'headphones', name: 'Consistency milestone' },
  { level: 4, id: 'medal', name: 'Medal' },
] as const;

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

export function getSquadMilestonesForLevel(
  level: number,
): Array<SquadMilestone & { unlocked: boolean }> {
  const safeLevel = Math.max(1, Math.floor(level));
  return SQUAD_MILESTONES.map((item) => ({
    ...item,
    unlocked: safeLevel >= item.level,
  }));
}

export function getNewMilestoneForLevel(level: number): SquadMilestone | null {
  return SQUAD_MILESTONES.find((item) => item.level === Math.floor(level)) ?? null;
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
