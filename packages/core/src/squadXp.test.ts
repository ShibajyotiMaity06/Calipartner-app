import { describe, it, expect } from 'vitest';
import {
  SQUAD_XP_RULES,
  calculateSquadLevelProgress,
  checkMemberMacroGoalHit,
  getNewMilestoneForLevel,
  getSquadMilestonesForLevel,
} from './squadXp.ts';

describe('squad XP domain rules', () => {
  it('uses exact XP awards and 100 XP per level progression', () => {
    expect(SQUAD_XP_RULES).toEqual({
      WORKOUT: 5,
      MEAL: 3,
      MACRO_GOAL: 10,
      STREAK_7D: 7,
      STREAK_30D: 30,
      XP_PER_LEVEL: 100,
    });
    expect(calculateSquadLevelProgress(0)).toEqual({
      xpTotal: 0,
      level: 1,
      xpInLevel: 0,
      xpToNextLevel: 100,
      progressRatio: 0,
    });
    expect(calculateSquadLevelProgress(256)).toEqual({
      xpTotal: 256,
      level: 3,
      xpInLevel: 56,
      xpToNextLevel: 44,
      progressRatio: 0.56,
    });
  });

  it('tracks level milestones and daily macro goal hits', () => {
    expect(getNewMilestoneForLevel(4)?.name).toBe('Medal');
    expect(getNewMilestoneForLevel(5)).toBeNull();
    expect(getSquadMilestonesForLevel(2).filter((m) => m.unlocked)).toHaveLength(2);
    expect(
      checkMemberMacroGoalHit(
        { protein: 135, carbs: 200, fat: 60 },
        { proteinGrams: 150, carbGrams: 200, fatGrams: 60 },
      ),
    ).toBe(true);
    expect(
      checkMemberMacroGoalHit(
        { protein: 90, carbs: 200, fat: 60 },
        { proteinGrams: 150, carbGrams: 200, fatGrams: 60 },
      ),
    ).toBe(false);
  });
});
