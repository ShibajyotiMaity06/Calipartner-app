import type { GeneratedPlanDay, GeneratedPlanExercise } from './workoutRedesign.ts';

export interface ProgramPricingSpec {
  readonly currency_options: readonly ('INR' | 'USD')[];
  readonly standalone_price: { readonly inr: number; readonly usd: number };
  readonly pro_benefit: string;
  readonly access: string;
}

export interface ProgramExercise {
  readonly name: string;
  readonly sets?: number;
  readonly reps?: number | string;
  readonly duration_sec?: number;
  readonly duration_min?: number;
  readonly work_sec?: number;
  readonly rest_sec?: number;
  readonly rounds?: number;
  readonly side?: string;
  readonly equipment?: string;
  readonly notes?: string;
}

export interface ProgramDayTemplate {
  readonly day_label: string;
  readonly duration_min: number;
  readonly exercises: readonly ProgramExercise[];
}

export type ProgressionSpecKind =
  'linear' | 'compound_block' | 'peak_deload' | 'conditioning' | 'none';

export interface ProgressionSpec {
  readonly kind: ProgressionSpecKind;
  readonly every_n_weeks?: number;
  readonly sets_per_week?: number;
  readonly reps_per_week?: number;
  readonly hold_sec_per_week?: number;
  readonly optional_weighted_from_week?: number;
  readonly main_lift_extra_set_from_week?: number;
  readonly compound_weight_step_kg?: number;
  readonly rest_sec_delta?: number;
  readonly rest_min_sec?: number;
  readonly isolation_rest_target_sec?: number;
  readonly cardio_minutes_step?: number;
  readonly rounds_step?: number;
  readonly finisher_note_week?: number;
  readonly drop_set_isolation?: boolean;
  readonly deload_week?: number;
  readonly deload_volume_factor?: number;
}

export interface ProgramPhase {
  readonly name: string;
  readonly weeks: string;
  readonly focus: string;
  readonly progression_rule: string;
  readonly progression_spec?: ProgressionSpec;
  readonly day_templates: readonly ProgramDayTemplate[];
}

export interface StructuredWorkoutProgram {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly tagline: string;
  readonly duration_weeks: number;
  readonly days_per_week: number;
  readonly level: string;
  readonly goal_tags: readonly string[];
  readonly equipment_options: readonly string[];
  readonly price_inr: number;
  readonly price_usd: number;
  readonly weekly_schedule: readonly string[];
  readonly nutrition_note?: string;
  readonly phases: readonly ProgramPhase[];
}

export interface WorkoutProgramsDocument {
  readonly notes: string;
  readonly pricing: ProgramPricingSpec;
  readonly programs: readonly StructuredWorkoutProgram[];
}

export interface ExpandedProgramExercise extends ProgramExercise {
  readonly weight_delta_kg: number;
  readonly progression_note: string | null;
}

export interface ExpandedProgramSession {
  readonly sessionKey: string;
  readonly weekNumber: number;
  readonly dayOfWeek: number; // 1..7 within schedule week
  readonly date: string; // YYYY-MM-DD (UTC date)
  readonly phaseName: string;
  readonly phaseFocus: string;
  readonly progressionRule: string;
  readonly progressionSummary: string;
  readonly isRest: boolean;
  readonly isDeload: boolean;
  readonly scheduleSlot: string;
  readonly dayLabel: string;
  readonly durationMin: number;
  readonly exercises: readonly ExpandedProgramExercise[];
}

export interface ExpandedProgramCalendar {
  readonly programId: string;
  readonly programVersion: number;
  readonly title: string;
  readonly startDate: string;
  readonly totalWeeks: number;
  readonly totalDays: number;
  readonly totalWorkouts: number;
  readonly sessions: readonly ExpandedProgramSession[];
}

export interface ProgramEnrollment {
  readonly id: string;
  readonly user_id: string;
  readonly program_id: string;
  readonly program_version: number;
  readonly program_snapshot: StructuredWorkoutProgram;
  readonly started_at: string; // YYYY-MM-DD
  readonly completed_session_keys: readonly string[];
  readonly current_week: number;
  readonly status: 'active' | 'completed' | 'paused';
  readonly completed_at?: string | null;
  readonly updated_at: string;
}

function parseDateOnlyUtc(startDate: Date | string): string {
  if (typeof startDate === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate.trim());
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    const parsed = new Date(startDate);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
    throw new Error(`Invalid startDate: ${startDate}`);
  }
  if (Number.isNaN(startDate.getTime())) {
    throw new Error('Invalid startDate Date');
  }
  return startDate.toISOString().slice(0, 10);
}

function addUtcDays(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const ms = Date.UTC(y!, m! - 1, d! + offsetDays);
  return new Date(ms).toISOString().slice(0, 10);
}

export function parsePhaseWeeksRange(weeksText: string): { startWeek: number; endWeek: number } {
  const rangeMatch = /^(\d+)\s*[-–]\s*(\d+)$/.exec(weeksText.trim());
  if (rangeMatch) {
    const startWeek = Number(rangeMatch[1]);
    const endWeek = Number(rangeMatch[2]);
    return { startWeek, endWeek: Math.max(startWeek, endWeek) };
  }
  const singleMatch = /^(\d+)$/.exec(weeksText.trim());
  if (singleMatch) {
    const w = Number(singleMatch[1]);
    return { startWeek: w, endWeek: w };
  }
  return { startWeek: 1, endWeek: 1 };
}

/**
 * Parses human-readable `progression_rule` free text into a structured `ProgressionSpec`.
 * Falls back safely to `{ kind: 'none' }` when a sentence doesn't match a known pattern.
 */
export function parseProgressionRule(rule: string): ProgressionSpec {
  const clean = rule.trim();
  if (!clean) return { kind: 'none' };

  const week2SetsHold = /week\s+2\s+adds?\s+(\d+)\s+sets?.*?\+(\d+)\s+seconds?/i.exec(clean);
  if (week2SetsHold) {
    return {
      kind: 'linear',
      sets_per_week: Number(week2SetsHold[1]),
      hold_sec_per_week: Number(week2SetsHold[2]),
    };
  }

  const repsAndHold = /add\s+(\d+)\s+reps?\s*\(or\s+(\d+)\s+seconds?/i.exec(clean);
  if (repsAndHold) {
    const optWeight = /in\s+week\s+(\d+)\s+add\s+one\s+optional\s+weighted/i.exec(clean);
    return {
      kind: 'linear',
      reps_per_week: Number(repsAndHold[1]),
      hold_sec_per_week: Number(repsAndHold[2]),
      optional_weighted_from_week: optWeight ? Number(optWeight[1]) : undefined,
    };
  }

  const deloadMatch = /week\s+(\d+)\s+is\s+a\s+deload[^.]*?(?:cut.*?by\s+(\d+)\s*%?|light)?/i.exec(
    clean,
  );
  if (deloadMatch) {
    const cutPct = deloadMatch[2] ? Number(deloadMatch[2]) : 30;
    const dropSet = /drop\s+set/i.test(clean);
    const intervalRest =
      /(?:shorten|drops?)\s+(?:rest\s+)?by\s+(\d+)\s+seconds?\s+every\s+(\d+)\s+weeks?/i.exec(
        clean,
      );
    return {
      kind: intervalRest ? 'conditioning' : 'peak_deload',
      deload_week: Number(deloadMatch[1]),
      deload_volume_factor: Math.max(0.2, Math.min(1, 1 - cutPct / 100)),
      ...(dropSet ? { drop_set_isolation: true } : {}),
      ...(intervalRest
        ? {
            rest_sec_delta: -Number(intervalRest[1]),
            every_n_weeks: Number(intervalRest[2]),
            rest_min_sec: 15,
          }
        : {}),
    };
  }

  const restDropEachWeek = /rest.*?(?:drops?|shorten)\s+by\s+(\d+)\s+seconds?\s+each\s+week/i.exec(
    clean,
  );
  if (restDropEachWeek) {
    const finisherWeek = /week\s+(\d+)\s+ends/i.exec(clean);
    return {
      kind: 'linear',
      rest_sec_delta: -Number(restDropEachWeek[1]),
      every_n_weeks: 1,
      rest_min_sec: 15,
      finisher_note_week: finisherWeek ? Number(finisherWeek[1]) : undefined,
    };
  }

  const compoundEveryN =
    /add\s+(\d+(?:\.\d+)?)\s*(?:to\s+\d+(?:\.\d+)?\s*)?kg.*?(?:every\s+(\d+)\s+weeks?|every\s+week)/i.exec(
      clean,
    );
  const extraSetWeek = /increase\s+(?:working\s+)?sets.*?by\s+\d+\s+in\s+week\s+(\d+)/i.exec(clean);
  const isolationRest = /drop\s+rest\s+on\s+isolation\s+moves\s+to\s+(\d+)\s+seconds?/i.exec(clean);
  if (compoundEveryN) {
    return {
      kind: extraSetWeek || isolationRest ? 'compound_block' : 'linear',
      compound_weight_step_kg: Number(compoundEveryN[1]),
      every_n_weeks: compoundEveryN[2] ? Number(compoundEveryN[2]) : 1,
      ...(extraSetWeek ? { main_lift_extra_set_from_week: Number(extraSetWeek[1]) } : {}),
      ...(isolationRest ? { isolation_rest_target_sec: Number(isolationRest[1]) } : {}),
    };
  }

  const cardioMinutes = /adds?\s+(\d+)\s+minutes?\s+every\s+(\d+)\s+weeks?/i.exec(clean);
  if (cardioMinutes) {
    return {
      kind: 'conditioning',
      cardio_minutes_step: Number(cardioMinutes[1]),
      every_n_weeks: Number(cardioMinutes[2]),
    };
  }

  const addRounds = /add\s+(?:one|(\d+))\s+rounds?\s+.*?every\s+(\d+)\s+weeks?/i.exec(clean);
  if (addRounds) {
    return {
      kind: 'conditioning',
      rounds_step: addRounds[1] ? Number(addRounds[1]) : 1,
      every_n_weeks: Number(addRounds[2]),
    };
  }

  const addRepsSimple = /add\s+(\d+)\s+reps?\s+every\s+(\d+|)?\s*weeks?/i.exec(clean);
  if (addRepsSimple) {
    return {
      kind: 'linear',
      reps_per_week: Number(addRepsSimple[1]),
      every_n_weeks: addRepsSimple[2] ? Number(addRepsSimple[2]) : 1,
    };
  }

  return { kind: 'none' };
}

function isCompoundExerciseName(name: string): boolean {
  return /\b(?:bench press|overhead press|barbell press|shoulder press|deadlift|squat|pull-up|lat pulldown|row|hip thrust|lunge|leg press)\b/i.test(
    name,
  );
}

function scaleRepsValue(
  reps: number | string | undefined,
  repDelta: number,
): number | string | undefined {
  if (reps === undefined || repDelta === 0) return reps;
  if (typeof reps === 'number') return Math.max(1, reps + repDelta);
  const perSideOrTotal = /^(\d+)(\s+(?:per\s+(?:side|leg)|total))$/i.exec(reps.trim());
  if (perSideOrTotal) {
    const next = Math.max(1, Number(perSideOrTotal[1]) + repDelta);
    return `${next}${perSideOrTotal[2]}`;
  }
  return reps;
}

function matchDayTemplate(
  slot: string,
  templates: readonly ProgramDayTemplate[],
): ProgramDayTemplate | undefined {
  if (templates.length === 0) return undefined;
  const s = slot.trim().toLowerCase();
  const exact = templates.find((tpl) => tpl.day_label.trim().toLowerCase() === s);
  if (exact) return exact;

  const prefix = templates.find((tpl) => {
    const l = tpl.day_label.trim().toLowerCase();
    return l.startsWith(`${s} -`) || l.startsWith(`${s} (`) || l.startsWith(s);
  });
  if (prefix) return prefix;

  const firstWord = s.split(/[\s(]/)[0] ?? s;
  if (firstWord.length >= 3) {
    const byFirstWord = templates.find((tpl) =>
      tpl.day_label.trim().toLowerCase().startsWith(firstWord),
    );
    if (byFirstWord) return byFirstWord;
  }

  return templates[0];
}

function applyProgressionToExercise(
  ex: ProgramExercise,
  exerciseIndex: number,
  weekNumber: number,
  weekInPhase: number,
  phaseTotalWeeks: number,
  spec: ProgressionSpec,
): ExpandedProgramExercise {
  const isDeload = spec.deload_week !== undefined && weekNumber === spec.deload_week;
  const everyN = Math.max(1, spec.every_n_weeks ?? 1);
  const stepCount = Math.floor(weekInPhase / everyN);
  const isCompound = isCompoundExerciseName(ex.name);
  const isCardioOrIntervals = Boolean(
    ex.work_sec !== undefined ||
    (ex.duration_min !== undefined && ex.duration_min > 0) ||
    /cardio|circuit|interval|emom|walk/i.test(ex.name),
  );

  let sets = ex.sets;
  let reps = ex.reps;
  let durationSec = ex.duration_sec;
  let durationMin = ex.duration_min;
  let rounds = ex.rounds;
  let restSec = ex.rest_sec;
  let weightDeltaKg = 0;
  const notes: string[] = [];

  if (spec.sets_per_week && weekInPhase > 0 && sets !== undefined) {
    sets += spec.sets_per_week * weekInPhase;
  }
  if (
    spec.main_lift_extra_set_from_week &&
    weekNumber >= spec.main_lift_extra_set_from_week &&
    exerciseIndex === 0 &&
    sets !== undefined
  ) {
    sets += 1;
    notes.push('+1 working set');
  }
  if (
    spec.reps_per_week &&
    weekInPhase > 0 &&
    reps !== undefined &&
    ex.duration_sec === undefined
  ) {
    reps = scaleRepsValue(reps, spec.reps_per_week * weekInPhase);
  }
  if (spec.hold_sec_per_week && weekInPhase > 0 && durationSec !== undefined) {
    durationSec += spec.hold_sec_per_week * weekInPhase;
  }
  if (spec.compound_weight_step_kg && stepCount > 0 && isCompound && !isDeload) {
    weightDeltaKg = spec.compound_weight_step_kg * stepCount;
    notes.push(`+${weightDeltaKg} kg`);
  }
  if (spec.rest_sec_delta && stepCount > 0 && restSec !== undefined) {
    if (ex.work_sec !== undefined || spec.kind === 'linear') {
      const floor = spec.rest_min_sec ?? 15;
      restSec = Math.max(floor, restSec + spec.rest_sec_delta * stepCount);
    }
  }
  if (
    spec.isolation_rest_target_sec &&
    !isCompound &&
    restSec !== undefined &&
    phaseTotalWeeks > 1
  ) {
    const progress = weekInPhase / (phaseTotalWeeks - 1);
    const target = spec.isolation_rest_target_sec;
    if (restSec > target) {
      restSec = Math.max(target, Math.round(restSec - (restSec - target) * progress));
    }
  }
  if (
    spec.cardio_minutes_step &&
    stepCount > 0 &&
    durationMin !== undefined &&
    isCardioOrIntervals
  ) {
    durationMin += spec.cardio_minutes_step * stepCount;
  }
  if (spec.rounds_step && stepCount > 0 && rounds !== undefined) {
    rounds += spec.rounds_step * stepCount;
  }

  if (isDeload && !isDeloadSkipped(spec)) {
    const factor = spec.deload_volume_factor ?? 0.7;
    if (spec.kind === 'peak_deload') {
      if (sets !== undefined) sets = Math.max(1, Math.round(sets * factor));
      notes.push('Deload (-30% sets, keep weight light)');
    } else if (spec.kind === 'conditioning' && isCardioOrIntervals) {
      if (sets !== undefined) sets = Math.max(1, Math.round(sets * factor));
      if (durationMin !== undefined) durationMin = Math.max(10, Math.round(durationMin * factor));
      notes.push('Deload (-40% conditioning volume)');
    } else if (spec.kind === 'conditioning') {
      notes.push('Deload (keep strength light)');
    }
  }

  if (spec.drop_set_isolation && !isDeload && /drop set/i.test(ex.name)) {
    notes.push('Final set drop set');
  }

  return {
    ...ex,
    ...(sets !== undefined ? { sets } : {}),
    ...(reps !== undefined ? { reps } : {}),
    ...(durationSec !== undefined ? { duration_sec: durationSec } : {}),
    ...(durationMin !== undefined ? { duration_min: durationMin } : {}),
    ...(rounds !== undefined ? { rounds } : {}),
    ...(restSec !== undefined ? { rest_sec: restSec } : {}),
    weight_delta_kg: weightDeltaKg,
    progression_note: notes.length > 0 ? notes.join(' · ') : null,
  };
}

function isDeloadSkipped(spec: ProgressionSpec): boolean {
  return spec.deload_week === undefined;
}

/**
 * Expands a phased `StructuredWorkoutProgram` into a full dated workout calendar,
 * resolving each week against its phase's `day_templates` and `progression_spec` (or
 * parsed `progression_rule` free text, with safe fallback to no automatic change).
 */
export function expandProgramCalendar(
  program: StructuredWorkoutProgram,
  startDate: Date | string,
): ExpandedProgramCalendar {
  const startStr = parseDateOnlyUtc(startDate);
  const parsedPhases = program.phases.map((p) => ({
    phase: p,
    ...parsePhaseWeeksRange(p.weeks),
    spec: p.progression_spec ?? parseProgressionRule(p.progression_rule),
  }));

  const sessions: ExpandedProgramSession[] = [];
  let workoutCount = 0;

  for (let weekIdx = 0; weekIdx < program.duration_weeks; weekIdx += 1) {
    const weekNumber = weekIdx + 1;
    const matchedPhase =
      parsedPhases.find((p) => weekNumber >= p.startWeek && weekNumber <= p.endWeek) ??
      parsedPhases[parsedPhases.length - 1];

    if (!matchedPhase) break;
    const weekInPhase = Math.max(0, weekNumber - matchedPhase.startWeek);
    const phaseTotalWeeks = Math.max(1, matchedPhase.endWeek - matchedPhase.startWeek + 1);
    const spec = matchedPhase.spec;
    const isDeload = spec.deload_week !== undefined && weekNumber === spec.deload_week;

    for (let dayIdx = 0; dayIdx < 7; dayIdx += 1) {
      const slot = program.weekly_schedule[dayIdx] ?? 'Rest';
      const dateStr = addUtcDays(startStr, weekIdx * 7 + dayIdx);
      const sessionKey = `w${weekNumber}-d${dayIdx + 1}`;
      const isRest = /^rest\b/i.test(slot.trim());

      if (isRest) {
        sessions.push({
          sessionKey,
          weekNumber,
          dayOfWeek: dayIdx + 1,
          date: dateStr,
          phaseName: matchedPhase.phase.name,
          phaseFocus: matchedPhase.phase.focus,
          progressionRule: matchedPhase.phase.progression_rule,
          progressionSummary: matchedPhase.phase.focus,
          isRest: true,
          isDeload,
          scheduleSlot: slot,
          dayLabel: slot,
          durationMin: 0,
          exercises: [],
        });
        continue;
      }

      const template = matchDayTemplate(slot, matchedPhase.phase.day_templates);
      if (!template) continue;

      workoutCount += 1;
      const expandedExercises = template.exercises.map((ex, idx) =>
        applyProgressionToExercise(ex, idx, weekNumber, weekInPhase, phaseTotalWeeks, spec),
      );

      let durationMin = template.duration_min;
      const everyN = Math.max(1, spec.every_n_weeks ?? 1);
      const stepCount = Math.floor(weekInPhase / everyN);
      if (spec.cardio_minutes_step && stepCount > 0 && /cardio/i.test(template.day_label)) {
        durationMin += spec.cardio_minutes_step * stepCount;
      }

      const progressionSummary = isDeload
        ? `Week ${weekNumber} · ${matchedPhase.phase.name} (Deload)`
        : spec.optional_weighted_from_week === weekNumber
          ? `Week ${weekNumber} · Optional weighted core exercise this week`
          : spec.finisher_note_week === weekNumber
            ? `Week ${weekNumber} · AMRAP finisher test`
            : `Week ${weekNumber} · ${matchedPhase.phase.name}`;

      sessions.push({
        sessionKey,
        weekNumber,
        dayOfWeek: dayIdx + 1,
        date: dateStr,
        phaseName: matchedPhase.phase.name,
        phaseFocus: matchedPhase.phase.focus,
        progressionRule: matchedPhase.phase.progression_rule,
        progressionSummary,
        isRest: false,
        isDeload,
        scheduleSlot: slot,
        dayLabel: template.day_label,
        durationMin,
        exercises: expandedExercises,
      });
    }
  }

  return {
    programId: program.id,
    programVersion: program.version ?? 1,
    title: program.title,
    startDate: startStr,
    totalWeeks: program.duration_weeks,
    totalDays: sessions.length,
    totalWorkouts: workoutCount,
    sessions,
  };
}

function parseTargetRepsInt(reps: number | string | undefined): number {
  if (typeof reps === 'number') return reps;
  if (typeof reps === 'string') {
    const m = /^(\d+)/.exec(reps.trim());
    if (m) return Number(m[1]);
  }
  return 10;
}

function inferEquipmentForExercise(ex: ProgramExercise): string {
  const hay = `${ex.equipment ?? ''} ${ex.name}`.toLowerCase();
  if (hay.includes('barbell')) return 'barbell';
  if (hay.includes('dumbbell')) return 'dumbbell';
  if (hay.includes('cable') || hay.includes('pulldown') || hay.includes('pushdown')) return 'cable';
  if (hay.includes('machine') || hay.includes('leg press') || hay.includes('pec deck'))
    return 'machine';
  return 'bodyweight';
}

function inferMuscleForExercise(name: string): string {
  const n = name.toLowerCase();
  if (/bench|chest fly/.test(n)) return 'chest';
  if (
    /shoulder|overhead|barbell press|lateral raise|rear-delt|pec deck|face pull|upright|shrug/.test(
      n,
    )
  )
    return 'shoulders';
  if (/pull-up|pulldown|row|deadlift(?!.*romanian)/.test(n)) return 'back';
  if (/squat|lunge|leg press|leg extension|leg curl|calf|hip thrust|romanian|glute/.test(n))
    return 'legs';
  if (/curl|tricep|pushdown/.test(n)) return 'arms';
  return 'core';
}

export function expandedSessionToPlanDay(session: ExpandedProgramSession): GeneratedPlanDay {
  const exercises: GeneratedPlanExercise[] = session.exercises.map((ex, idx) => ({
    id: `prog-${ex.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
    name: ex.name,
    primary_muscle: inferMuscleForExercise(ex.name),
    equipment: inferEquipmentForExercise(ex),
    target_sets: ex.sets ?? ex.rounds ?? 3,
    target_reps: ex.duration_min ?? ex.duration_sec ?? ex.work_sec ?? parseTargetRepsInt(ex.reps),
    target_weight_kg: ex.weight_delta_kg > 0 ? ex.weight_delta_kg : null,
    rest_seconds: ex.rest_sec ?? 60,
    is_compound: isCompoundExerciseName(ex.name),
  }));

  return {
    weekday: session.dayOfWeek,
    is_rest: session.isRest,
    name: session.dayLabel,
    about_minutes: session.durationMin || 35,
    exercises,
  };
}

export const LEGACY_WORKOUT_PROGRAM_TITLES: Readonly<Record<string, string>> = Object.freeze({
  'abs-8w': '6-pack abs in 8 weeks',
  'posture-8w': 'Fix rounded shoulders',
  'strength-foundations-8w': 'Strength foundations',
  'hypertrophy-upper-6w': 'Upper body sculpture',
});

export function accentGridForProgram(id: string): number[] {
  if (id === 'boulder-shoulders-12-week') return [1, 1, 1, 0, 1, 1];
  if (id === 'lean-16-week') return [1, 0, 1, 1, 0, 1];
  return [1, 1, 0, 1, 1, 1];
}

export function categoryForProgram(program: StructuredWorkoutProgram): string {
  if (program.id === 'abs-8-week') return 'Core';
  if (program.id === 'boulder-shoulders-12-week') return 'Hypertrophy';
  if (program.id === 'lean-16-week') return 'Fat loss';
  return program.goal_tags[0] ?? 'Training';
}
