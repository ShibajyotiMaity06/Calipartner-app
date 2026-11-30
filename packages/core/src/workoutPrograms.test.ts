import { describe, expect, it } from 'vitest';
import {
  EXERCISE_CATALOG,
  REBUILD_PACK_OFFER,
  WORKOUT_PROGRAMS_SEED,
  calculateProgramPriceMinor,
  computeWorkoutCompleteStats,
  formatMinorCurrency,
  inferMusclesForDayName,
  suggestExercisesForFocus,
} from './index';

describe('workoutPrograms pure helpers', () => {
  it('computes free, Pro discounted, and Pro free-slot program prices accurately', () => {
    expect(calculateProgramPriceMinor(19900, false, 30, false)).toBe(19900);
    expect(calculateProgramPriceMinor(19900, true, 30, true)).toBe(0);
    expect(calculateProgramPriceMinor(19900, true, 30, false)).toBe(13930);
    expect(REBUILD_PACK_OFFER.rebuildsCount).toBe(3);
  });

  it('formats INR and USD minor units cleanly', () => {
    expect(formatMinorCurrency(19900, 'INR')).toBe('₹199');
    expect(formatMinorCurrency(299, 'USD')).toBe('$2.99');
    expect(formatMinorCurrency(0, 'INR')).toBe('₹0');
  });

  it('infers muscles and ranks matching non-duplicate suggestions for a push day', () => {
    expect(inferMusclesForDayName('Push day')).toEqual(['chest', 'shoulders', 'arms']);
    const suggestions = suggestExercisesForFocus(
      'Push day',
      ['Barbell Bench Press'],
      EXERCISE_CATALOG,
      6,
    );
    expect(suggestions).toHaveLength(6);
    expect(suggestions.every((e) => e.name !== 'Barbell Bench Press')).toBe(true);
    expect(
      suggestions.every((e) => ['chest', 'shoulders', 'arms'].includes(e.primary_muscle)),
    ).toBe(true);
  });

  it('computes session completion stats excluding warmups from volume and detecting new PRs', () => {
    const stats = computeWorkoutCompleteStats(
      {
        started_at: '2026-11-30T08:00:00Z',
        ended_at: '2026-11-30T08:45:12Z',
        exercises: [
          {
            exercise_name: 'Barbell bench press',
            sets: [
              { weight_kg: 40, reps: 10, completed: true, is_warmup: true, set_type: 'warmup' },
              { weight_kg: 60, reps: 10, completed: true, is_warmup: false, set_type: 'working' },
              { weight_kg: 62.5, reps: 8, completed: true, is_warmup: false, set_type: 'working' },
              { weight_kg: 70, reps: 5, completed: false, is_warmup: false, set_type: 'working' },
            ],
          },
        ],
      },
      { 'barbell bench press': { weight_kg: 60, reps: 8 } },
    );

    expect(stats.formattedDuration).toBe('45:12');
    expect(stats.durationMinutes).toBe(45);
    expect(stats.completedSets).toBe(3);
    expect(stats.exercisesCount).toBe(1);
    expect(stats.totalVolumeKg).toBe(1100); // 60*10 + 62.5*8
    expect(stats.achievedPrs).toEqual([
      {
        exerciseName: 'Barbell bench press',
        weightKg: 62.5,
        reps: 8,
        previousWeightKg: 60,
      },
    ]);
    expect(WORKOUT_PROGRAMS_SEED.length).toBeGreaterThanOrEqual(4);
  });
});
