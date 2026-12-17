import type { CatalogExercise, GeneratedPlanDay } from './workoutRedesign.ts';
import {
  accentGridForProgram,
  categoryForProgram,
  expandProgramCalendar,
  expandedSessionToPlanDay,
  type ProgramPhase,
  type StructuredWorkoutProgram,
} from './workoutProgramCatalog.ts';

export * from './workoutProgramCatalog.ts';

export type WorkoutSetType = 'working' | 'warmup' | 'drop' | 'failure';

export interface WorkoutProgramDefinition {
  id: string;
  version: number;
  slug: string;
  title: string;
  subtitle: string;
  tagline?: string;
  category: string;
  level?: string;
  goal_tags?: readonly string[];
  equipment_options?: readonly string[];
  weeks_count: number;
  days_per_week: number;
  total_workouts: number;
  price_inr: number; // minor paise (19900 => ₹199)
  price_usd: number; // minor cents (400 => $4.00)
  pro_discount_pct: number;
  store_product_id: string | null;
  weekly_schedule?: readonly string[];
  nutrition_note?: string;
  phases?: readonly ProgramPhase[];
  accent_grid: number[];
  days: GeneratedPlanDay[];
}

export const REBUILD_PACK_OFFER = Object.freeze({
  id: 'rebuild_pack_3',
  rebuildsCount: 3,
  priceInrMinor: 19900,
  priceUsdMinor: 299,
  storeProductId: 'workout_rebuild_pack_3',
});

export function toWorkoutProgramDefinition(p: StructuredWorkoutProgram): WorkoutProgramDefinition {
  const calendar = expandProgramCalendar(p, '2026-01-05');
  const firstWeekDays = calendar.sessions
    .filter((s) => s.weekNumber === 1)
    .map(expandedSessionToPlanDay);
  const category = categoryForProgram(p);
  return {
    id: p.id,
    version: p.version ?? 1,
    slug: p.id,
    title: p.title,
    subtitle: `${category} · ${p.days_per_week} days a week`,
    tagline: p.tagline,
    category,
    level: p.level,
    goal_tags: p.goal_tags,
    equipment_options: p.equipment_options,
    weeks_count: p.duration_weeks,
    days_per_week: p.days_per_week,
    total_workouts: calendar.totalWorkouts,
    price_inr: Math.round(p.price_inr * 100),
    price_usd: Math.round(p.price_usd * 100),
    pro_discount_pct: 30,
    store_product_id: `program_${p.id.replace(/-/g, '_')}`,
    weekly_schedule: p.weekly_schedule,
    nutrition_note: p.nutrition_note,
    phases: p.phases,
    accent_grid: accentGridForProgram(p.id),
    days: firstWeekDays,
  };
}

// Only public storefront metadata may ship in web or native bundles.
export const WORKOUT_PROGRAMS_SEED: readonly WorkoutProgramDefinition[] = [
  {
    id: 'abs-8-week',
    version: 1,
    slug: 'abs-8-week',
    title: '6-Pack Abs in 8 Weeks',
    subtitle: 'Core · 4 days a week',
    category: 'Core',
    weeks_count: 8,
    days_per_week: 4,
    total_workouts: 32,
    price_inr: 19900,
    price_usd: 400,
    pro_discount_pct: 30,
    store_product_id: 'program_abs_8_week',
    accent_grid: [1, 1, 0, 1, 1, 1],
    days: [],
  },
  {
    id: 'boulder-shoulders-12-week',
    version: 1,
    slug: 'boulder-shoulders-12-week',
    title: 'Boulder Shoulders & Full-Body Mass',
    subtitle: 'Hypertrophy · 5 days a week',
    category: 'Hypertrophy',
    weeks_count: 12,
    days_per_week: 5,
    total_workouts: 60,
    price_inr: 19900,
    price_usd: 400,
    pro_discount_pct: 30,
    store_product_id: 'program_boulder_shoulders_12_week',
    accent_grid: [1, 1, 1, 0, 1, 1],
    days: [],
  },
  {
    id: 'lean-16-week',
    version: 1,
    slug: 'lean-16-week',
    title: '16 Weeks to Lean',
    subtitle: 'Fat loss · 4 days a week',
    category: 'Fat loss',
    weeks_count: 16,
    days_per_week: 4,
    total_workouts: 80,
    price_inr: 19900,
    price_usd: 400,
    pro_discount_pct: 30,
    store_product_id: 'program_lean_16_week',
    accent_grid: [1, 0, 1, 1, 0, 1],
    days: [],
  },
];

/** Compute authoritative minor-unit price for a program given viewer Pro status & free slot. */
export function calculateProgramPriceMinor(
  basePriceMinor: number,
  isPro: boolean,
  discountPct: number = 30,
  freeProgramAvailable: boolean = false,
): number {
  if (basePriceMinor <= 0) return 0;
  if (isPro && freeProgramAvailable) return 0;
  if (!isPro || discountPct <= 0) return basePriceMinor;
  const clamped = Math.min(90, Math.max(0, discountPct));
  return Math.max(100, Math.round((basePriceMinor * (100 - clamped)) / 100));
}

/** Format integer minor units (paise or cents) cleanly without floating point drift. */
export function formatMinorCurrency(minorUnits: number, currency: 'INR' | 'USD'): string {
  if (minorUnits <= 0) return currency === 'INR' ? '₹0' : '$0';
  if (currency === 'INR') {
    const rupees = Math.round(minorUnits / 100);
    return `₹${rupees.toLocaleString('en-IN')}`;
  }
  const dollars = minorUnits / 100;
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
}

/** Infer primary muscle focus list from a workout day's title (for Add Exercise suggestions). */
export function inferMusclesForDayName(dayName?: string | null): string[] {
  const norm = (dayName ?? '').toLowerCase();
  if (norm.includes('push') || norm.includes('chest')) return ['chest', 'shoulders', 'arms'];
  if (norm.includes('pull') || norm.includes('back')) return ['back', 'arms', 'core'];
  if (norm.includes('leg') || norm.includes('lower')) return ['legs', 'core'];
  if (norm.includes('upper')) return ['chest', 'back', 'shoulders', 'arms'];
  if (norm.includes('shoulder')) return ['shoulders', 'arms'];
  if (norm.includes('arm')) return ['arms', 'chest', 'back'];
  if (norm.includes('core') || norm.includes('abs')) return ['core', 'legs'];
  return ['chest', 'back', 'legs', 'shoulders', 'arms'];
}

/** Deterministic suggestion ranker for 45 · Add exercise ("SUGGESTED FOR ..."). */
export function suggestExercisesForFocus(
  dayName: string | null | undefined,
  existingNames: readonly string[],
  catalog: readonly CatalogExercise[],
  limit = 10,
): CatalogExercise[] {
  const muscles = new Set(inferMusclesForDayName(dayName));
  const excluded = new Set(existingNames.map((n) => n.toLowerCase().trim()));
  const pool = catalog.filter(
    (item) =>
      muscles.has(item.primary_muscle.toLowerCase()) &&
      !excluded.has(item.name.toLowerCase().trim()),
  );
  const sorted = [...pool].sort((a, b) => {
    if (a.is_compound !== b.is_compound) return a.is_compound ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return sorted.slice(0, Math.max(0, limit));
}

export interface SessionCompletionStats {
  elapsedSeconds: number;
  formattedDuration: string;
  durationMinutes: number;
  totalVolumeKg: number;
  completedSets: number;
  exercisesCount: number;
  achievedPrs: Array<{
    exerciseName: string;
    weightKg: number;
    reps: number;
    previousWeightKg: number | null;
  }>;
}

/** Pure summary computation for 46 · Workout complete, excluding warmup/incomplete sets from volume. */
export function computeWorkoutCompleteStats(
  session: {
    started_at?: string | null;
    ended_at?: string | null;
    exercises: Array<{
      exercise_name: string;
      sets: Array<{
        reps?: number | null;
        weight_kg?: number | null;
        completed?: boolean;
        is_warmup?: boolean;
        set_type?: WorkoutSetType;
      }>;
    }>;
  },
  priorBestByExercise: Record<string, { weight_kg: number; reps: number }> = {},
  nowMs: number = Date.now(),
): SessionCompletionStats {
  const startMs = session.started_at ? Date.parse(session.started_at) : NaN;
  const endMs = session.ended_at ? Date.parse(session.ended_at) : nowMs;
  const elapsedSeconds = Number.isFinite(startMs)
    ? Math.max(60, Math.round(Math.max(0, endMs - startMs) / 1000))
    : 45 * 60;

  const mins = Math.floor(elapsedSeconds / 60);
  const secs = elapsedSeconds % 60;
  const formattedDuration = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  const durationMinutes = Math.max(1, Math.round(elapsedSeconds / 60));

  let totalVolumeKg = 0;
  let completedSets = 0;
  const achievedPrs: SessionCompletionStats['achievedPrs'] = [];

  for (const ex of session.exercises) {
    let bestInSession: { weightKg: number; reps: number } | null = null;
    for (const s of ex.sets) {
      if (s.completed === false) continue;
      completedSets += 1;
      const isWarmup = s.is_warmup === true || s.set_type === 'warmup';
      const w = typeof s.weight_kg === 'number' && s.weight_kg > 0 ? s.weight_kg : 0;
      const r = typeof s.reps === 'number' && s.reps > 0 ? s.reps : 0;
      if (!isWarmup && w > 0 && r > 0) {
        totalVolumeKg += w * r;
        if (
          !bestInSession ||
          w > bestInSession.weightKg ||
          (w === bestInSession.weightKg && r > bestInSession.reps)
        ) {
          bestInSession = { weightKg: w, reps: r };
        }
      }
    }

    if (bestInSession) {
      const prior = priorBestByExercise[ex.exercise_name.toLowerCase().trim()];
      if (
        !prior ||
        bestInSession.weightKg > prior.weight_kg ||
        (bestInSession.weightKg === prior.weight_kg && bestInSession.reps > prior.reps)
      ) {
        achievedPrs.push({
          exerciseName: ex.exercise_name,
          weightKg: bestInSession.weightKg,
          reps: bestInSession.reps,
          previousWeightKg: prior ? prior.weight_kg : null,
        });
      }
    }
  }

  return {
    elapsedSeconds,
    formattedDuration,
    durationMinutes,
    totalVolumeKg: Math.round(totalVolumeKg * 10) / 10,
    completedSets,
    exercisesCount: session.exercises.length,
    achievedPrs,
  };
}

/** Custom entries start with one editable set per exercise. */
export function customWorkoutDay(
  exercises: CatalogExercise[],
  weekday: number,
  name: string,
): GeneratedPlanDay {
  return {
    weekday,
    name,
    is_rest: false,
    about_minutes: 0,
    exercises: exercises.map(({ id, name, primary_muscle, equipment, is_compound }) => ({
      id,
      name,
      primary_muscle,
      equipment,
      is_compound,
      target_sets: 1,
      target_reps: 10,
      target_weight_kg: null,
      rest_seconds: is_compound ? 90 : 60,
    })),
  };
}

export function suggestedWorkoutMinutes(start: string, now = Date.now()): number | null {
  const minutes = Math.round((now - Date.parse(start)) / 60000);
  return Number.isFinite(minutes) && minutes >= 0 && minutes <= 180 ? Math.max(1, minutes) : null;
}

// Keep a resumed draft on its original day, and avoid future end times for a retrospective log.
export function workoutTimeRange(start: string, minutes: number, now = Date.now()) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
    throw new RangeError('INVALID_DURATION');
  const duration = minutes * 60000;
  const end = Math.min(now, Date.parse(start) + duration);
  return {
    started_at: new Date(end - duration).toISOString(),
    ended_at: new Date(end).toISOString(),
  };
}
