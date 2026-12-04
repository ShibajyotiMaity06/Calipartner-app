import { describe, it, expect } from 'vitest';
import {
  COMPANION_CATALOG,
  SQUAD_XP_RULES,
  calculateSquadLevelProgress,
  checkMemberMacroGoalHit,
  formatCompanionPrice,
  getCompanionDefinition,
  getNewGearForLevel,
  getSquadGearForLevel,
  isCompanionUnlocked,
} from './companions.ts';

describe('companions & squad XP domain rules', () => {
  it('enforces Ember free and Marlo/Bean INR 199 / USD 4 pricing', () => {
    expect(COMPANION_CATALOG.ember.free).toBe(true);
    expect(COMPANION_CATALOG.marlo.priceInrMinor).toBe(19900);
    expect(COMPANION_CATALOG.marlo.priceUsdMinor).toBe(400);
    expect(COMPANION_CATALOG.bean.priceInrMinor).toBe(19900);
    expect(COMPANION_CATALOG.bean.priceUsdMinor).toBe(400);
    expect(formatCompanionPrice('ember', 'INR')).toBe('Free');
    expect(formatCompanionPrice('marlo', 'INR')).toBe('₹199');
    expect(formatCompanionPrice('bean', 'USD')).toBe('$4');
    expect(getCompanionDefinition('unknown').id).toBe('ember');
    expect(isCompanionUnlocked('ember', [])).toBe(true);
    expect(isCompanionUnlocked('marlo', ['ember'])).toBe(false);
    expect(isCompanionUnlocked('marlo', ['ember', 'marlo'])).toBe(true);
  });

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
    expect(calculateSquadLevelProgress(99)).toEqual({
      xpTotal: 99,
      level: 1,
      xpInLevel: 99,
      xpToNextLevel: 1,
      progressRatio: 0.99,
    });
    expect(calculateSquadLevelProgress(256)).toEqual({
      xpTotal: 256,
      level: 3,
      xpInLevel: 56,
      xpToNextLevel: 44,
      progressRatio: 0.56,
    });
  });

  it('tracks gear milestones and daily macro goal hits', () => {
    expect(getNewGearForLevel(4)?.name).toBe('Medal');
    expect(getNewGearForLevel(5)).toBeNull();
    expect(
      getSquadGearForLevel(2)
        .filter((g) => g.unlocked)
        .map((g) => g.name),
    ).toEqual(['Bandana', 'Bottle']);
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
