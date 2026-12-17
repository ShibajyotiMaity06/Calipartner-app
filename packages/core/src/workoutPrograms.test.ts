import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  EXERCISE_CATALOG,
  REBUILD_PACK_OFFER,
  type WorkoutProgramsDocument,
  toWorkoutProgramDefinition,
  WORKOUT_PROGRAMS_SEED,
  calculateProgramPriceMinor,
  computeWorkoutCompleteStats,
  customWorkoutDay,
  suggestedWorkoutMinutes,
  workoutTimeRange,
  expandProgramCalendar,
  expandedSessionToPlanDay,
  formatMinorCurrency,
  inferMusclesForDayName,
  parseProgressionRule,
  suggestExercisesForFocus,
} from './index';

const WORKOUT_PROGRAMS_DOCUMENT = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'workout_programs.json'), 'utf8'),
) as WorkoutProgramsDocument;
describe('workoutPrograms pure helpers & calendar expansion', () => {
  it('ships only matching storefront metadata, excluding all workout content', () => {
    const catalog = WORKOUT_PROGRAMS_DOCUMENT.programs.map(toWorkoutProgramDefinition);
    for (const item of WORKOUT_PROGRAMS_SEED) {
      const full = catalog.find((p) => p.id === item.id)!;
      expect(full).toMatchObject({
        title: item.title,
        version: item.version,
        total_workouts: item.total_workouts,
        price_usd: item.price_usd,
        price_inr: item.price_inr,
      });
      expect(item.days).toEqual([]);
      for (const key of [
        'phases',
        'weekly_schedule',
        'nutrition_note',
        'day_templates',
        'progression_rule',
      ])
        expect(item).not.toHaveProperty(key);
    }
    expect(WORKOUT_PROGRAMS_SEED).toHaveLength(3);
    expect(WORKOUT_PROGRAMS_SEED.map((p) => p.id)).toEqual([
      'abs-8-week',
      'boulder-shoulders-12-week',
      'lean-16-week',
    ]);
    expect(WORKOUT_PROGRAMS_SEED[0]!.price_inr).toBe(19900);
    expect(WORKOUT_PROGRAMS_SEED[0]!.price_usd).toBe(400);
  });

  it('computes free, Pro discounted, and Pro free-slot program prices accurately', () => {
    expect(calculateProgramPriceMinor(19900, false, 30, false)).toBe(19900);
    expect(calculateProgramPriceMinor(19900, true, 30, true)).toBe(0);
    expect(calculateProgramPriceMinor(19900, true, 30, false)).toBe(13930);
    expect(calculateProgramPriceMinor(400, false, 30, false)).toBe(400);
    expect(calculateProgramPriceMinor(400, true, 30, true)).toBe(0);
    expect(calculateProgramPriceMinor(400, true, 30, false)).toBe(280);
    expect(REBUILD_PACK_OFFER.rebuildsCount).toBe(3);
  });

  it('expands abs-8-week across 8 weeks with set/hold, rep/hold, and rest-drop progressions', () => {
    const abs = WORKOUT_PROGRAMS_DOCUMENT.programs[0]!;
    const cal = expandProgramCalendar(abs, '2026-12-07');
    expect(cal.totalWeeks).toBe(8);
    expect(cal.totalDays).toBe(56);
    expect(cal.totalWorkouts).toBe(32);

    const w1d1 = cal.sessions.find((s) => s.sessionKey === 'w1-d1')!;
    const w2d1 = cal.sessions.find((s) => s.sessionKey === 'w2-d1')!;
    expect(w1d1.date).toBe('2026-12-07');
    expect(w2d1.date).toBe('2026-12-14');
    // Foundation Week 2 adds 1 set and +5s to every hold
    expect(w1d1.exercises[1]!.sets).toBe(3);
    expect(w1d1.exercises[1]!.duration_sec).toBe(30);
    expect(w2d1.exercises[1]!.sets).toBe(4);
    expect(w2d1.exercises[1]!.duration_sec).toBe(35);

    // Build phase Week 4 (+1 week in Build phase) adds 1 rep / +3s hold
    const w3d1 = cal.sessions.find((s) => s.sessionKey === 'w3-d1')!;
    const w4d1 = cal.sessions.find((s) => s.sessionKey === 'w4-d1')!;
    expect(w3d1.exercises[0]!.reps).toBe('12 per side');
    expect(w4d1.exercises[0]!.reps).toBe('13 per side');
    expect(w4d1.exercises[1]!.duration_sec).toBe(43);

    // Define phase Week 8 (-10s rest from Week 6, AMRAP finisher test note)
    const w8d1 = cal.sessions.find((s) => s.sessionKey === 'w8-d1')!;
    expect(w8d1.exercises[0]!.rest_sec).toBe(20);
    expect(w8d1.progressionSummary).toContain('AMRAP finisher');
  });

  it('expands boulder-shoulders-12-week and lean-16-week including compound jumps and deload weeks', () => {
    const boulder = WORKOUT_PROGRAMS_DOCUMENT.programs[1]!;
    const boulderCal = expandProgramCalendar(boulder, '2026-12-07');
    expect(boulderCal.totalWeeks).toBe(12);
    expect(boulderCal.totalWorkouts).toBe(60);

    const w3Push = boulderCal.sessions.find((s) => s.sessionKey === 'w3-d1')!;
    expect(w3Push.exercises[0]!.weight_delta_kg).toBe(5); // +2.5 kg * 2 weeks in Foundation
    const w6Push = boulderCal.sessions.find((s) => s.sessionKey === 'w6-d1')!;
    expect(w6Push.exercises[0]!.sets).toBe(6); // 5 base + 1 main-lift set in week 6
    const w12Push = boulderCal.sessions.find((s) => s.sessionKey === 'w12-d1')!;
    expect(w12Push.isDeload).toBe(true);
    expect(w12Push.exercises[0]!.sets).toBe(4); // round(5 * 0.7) = 4

    const lean = WORKOUT_PROGRAMS_DOCUMENT.programs[2]!;
    const leanCal = expandProgramCalendar(lean, '2026-12-07');
    expect(leanCal.totalWeeks).toBe(16);
    expect(leanCal.totalWorkouts).toBe(80);
    const w3Cardio = leanCal.sessions.find((s) => s.sessionKey === 'w3-d6')!;
    expect(w3Cardio.durationMin).toBe(35); // Base cardio 30 + 5 in week 3
    const w7Circuit = leanCal.sessions.find((s) => s.sessionKey === 'w7-d3')!;
    expect(w7Circuit.exercises[0]!.rounds).toBe(5); // 4 base + 1 round every 2 weeks (week 7 = +1)
    const w16Cardio = leanCal.sessions.find((s) => s.sessionKey === 'w16-d6')!;
    expect(w16Cardio.isDeload).toBe(true);
    expect(w16Cardio.exercises[0]!.duration_min).toBe(24); // round(40 * 0.6) = 24

    // Converts expanded session to active workout plan day
    expect(expandedSessionToPlanDay(w16Cardio).exercises[0]?.target_reps).toBe(24);
    const planDay = expandedSessionToPlanDay(w3Push);
    expect(planDay.is_rest).toBe(false);
    expect(planDay.exercises.length).toBe(5);
  });

  it('preserves user enrollment calendar stability via pinned program_snapshot when catalog updates to v2', () => {
    const absV1 = WORKOUT_PROGRAMS_DOCUMENT.programs[0]!;
    const pinnedCalV1 = expandProgramCalendar(absV1, '2026-12-07');
    const simulatedV2 = {
      ...absV1,
      version: 2,
      duration_weeks: 10,
      weekly_schedule: ['Day B', 'Day A', 'Rest', 'Day B', 'Day A', 'Rest', 'Rest'],
    };
    const liveCalV2 = expandProgramCalendar(simulatedV2, '2026-12-07');
    expect(pinnedCalV1.programVersion).toBe(1);
    expect(pinnedCalV1.totalWeeks).toBe(8);
    expect(liveCalV2.programVersion).toBe(2);
    expect(liveCalV2.totalWeeks).toBe(10);
    // Expanding from user's pinned snapshot continues using v1 layout cleanly
    expect(expandProgramCalendar(absV1, '2026-12-07').sessions[0]!.scheduleSlot).toBe('Day A');
    expect(liveCalV2.sessions[0]!.scheduleSlot).toBe('Day B');
  });

  it('parses progression_rule strings and falls back safely on unknown rules', () => {
    expect(
      parseProgressionRule('Add 2.5 kg to the top set of each compound lift every week.'),
    ).toMatchObject({ kind: 'linear', compound_weight_step_kg: 2.5, every_n_weeks: 1 });
    expect(parseProgressionRule('Week 12 is a deload: cut all sets by 30 percent.')).toMatchObject({
      kind: 'peak_deload',
      deload_week: 12,
    });
    expect(parseProgressionRule('Train by feel and stop two reps shy of failure.')).toEqual({
      kind: 'none',
    });
  });

  it('formats INR and USD minor units cleanly', () => {
    expect(formatMinorCurrency(19900, 'INR')).toBe('₹199');
    expect(formatMinorCurrency(400, 'USD')).toBe('$4');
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
  });
});

it('starts a custom log with only the requested exercises and a single set each', () => {
  const selected = EXERCISE_CATALOG.slice(0, 2);
  const day = customWorkoutDay(selected, 3, 'Custom');
  expect(day.exercises.map((x) => x.id)).toEqual(selected.map((x) => x.id));
  expect(day.exercises.map((x) => x.target_sets)).toEqual([1, 1]);
});
it('keeps a manual duration on a resumed workout and never suggests an overnight timer', () => {
  const start = '2026-12-02T01:00:00.000Z';
  const now = Date.parse('2026-12-02T01:10:00.000Z');
  expect(suggestedWorkoutMinutes(start, now)).toBe(10);
  expect(suggestedWorkoutMinutes(start, now + 86400000)).toBeNull();
  expect(workoutTimeRange(start, 30, now + 86400000)).toEqual({
    started_at: start,
    ended_at: '2026-12-02T01:30:00.000Z',
  });
  expect(workoutTimeRange(start, 30, now).ended_at).toBe(new Date(now).toISOString());
  for (const invalid of [0, 1.5, 1441, NaN])
    expect(() => workoutTimeRange(start, invalid, now)).toThrow();
});
