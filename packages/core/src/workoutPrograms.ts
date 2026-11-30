import type { CatalogExercise, GeneratedPlanDay } from './workoutRedesign.ts';

export type WorkoutSetType = 'working' | 'warmup' | 'drop' | 'failure';

export interface WorkoutProgramDefinition {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  weeks_count: number;
  days_per_week: number;
  total_workouts: number;
  price_inr: number; // minor paise (19900 => ₹199)
  price_usd: number; // minor cents (299 => $2.99)
  pro_discount_pct: number;
  store_product_id: string | null;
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

export const WORKOUT_PROGRAMS_SEED: readonly WorkoutProgramDefinition[] = [
  {
    id: 'abs-8w',
    slug: '6-pack-abs-8-weeks',
    title: '6-pack abs in 8 weeks',
    subtitle: 'Core · 4 days a week',
    category: 'Core',
    weeks_count: 8,
    days_per_week: 4,
    total_workouts: 32,
    price_inr: 19900,
    price_usd: 299,
    pro_discount_pct: 30,
    store_product_id: 'program_abs_8w',
    accent_grid: [1, 1, 0, 1, 0, 0],
    days: [
      {
        weekday: 1,
        is_rest: false,
        name: 'Upper core & anti-extension',
        about_minutes: 30,
        exercises: [
          {
            id: 'ex-plank',
            name: 'Plank',
            primary_muscle: 'core',
            equipment: 'bodyweight',
            target_sets: 3,
            target_reps: 45,
            target_weight_kg: null,
            rest_seconds: 60,
            is_compound: false,
          },
          {
            id: 'ex-cable-crunch',
            name: 'Cable Crunch',
            primary_muscle: 'core',
            equipment: 'cable',
            target_sets: 3,
            target_reps: 15,
            target_weight_kg: null,
            rest_seconds: 60,
            is_compound: false,
          },
          {
            id: 'ex-hanging-knee-raise',
            name: 'Hanging Knee Raise',
            primary_muscle: 'core',
            equipment: 'bodyweight',
            target_sets: 3,
            target_reps: 12,
            target_weight_kg: null,
            rest_seconds: 60,
            is_compound: false,
          },
        ],
      },
      {
        weekday: 3,
        is_rest: false,
        name: 'Obliques & rotational control',
        about_minutes: 30,
        exercises: [
          {
            id: 'ex-bicycle-crunch',
            name: 'Bicycle Crunch',
            primary_muscle: 'core',
            equipment: 'bodyweight',
            target_sets: 3,
            target_reps: 20,
            target_weight_kg: null,
            rest_seconds: 45,
            is_compound: false,
          },
          {
            id: 'ex-pallof-press',
            name: 'Pallof Press',
            primary_muscle: 'core',
            equipment: 'cable',
            target_sets: 3,
            target_reps: 12,
            target_weight_kg: null,
            rest_seconds: 60,
            is_compound: false,
          },
          {
            id: 'ex-side-plank',
            name: 'Side Plank',
            primary_muscle: 'core',
            equipment: 'bodyweight',
            target_sets: 3,
            target_reps: 30,
            target_weight_kg: null,
            rest_seconds: 45,
            is_compound: false,
          },
        ],
      },
    ],
  },
  {
    id: 'posture-8w',
    slug: 'fix-rounded-shoulders',
    title: 'Fix rounded shoulders',
    subtitle: 'Posture · 3 days a week',
    category: 'Posture',
    weeks_count: 8,
    days_per_week: 3,
    total_workouts: 24,
    price_inr: 19900,
    price_usd: 299,
    pro_discount_pct: 30,
    store_product_id: 'program_posture_8w',
    accent_grid: [1, 0, 1, 1, 0, 1],
    days: [
      {
        weekday: 1,
        is_rest: false,
        name: 'Scapular strength & rear delts',
        about_minutes: 30,
        exercises: [
          {
            id: 'ex-face-pull',
            name: 'Face Pull',
            primary_muscle: 'shoulders',
            equipment: 'cable',
            target_sets: 3,
            target_reps: 15,
            target_weight_kg: null,
            rest_seconds: 60,
            is_compound: false,
          },
          {
            id: 'ex-lat-pulldown',
            name: 'Lat Pulldown',
            primary_muscle: 'back',
            equipment: 'cable',
            target_sets: 3,
            target_reps: 12,
            target_weight_kg: null,
            rest_seconds: 90,
            is_compound: true,
          },
          {
            id: 'ex-dumbbell-row',
            name: 'One-Arm Dumbbell Row',
            primary_muscle: 'back',
            equipment: 'dumbbell',
            target_sets: 3,
            target_reps: 10,
            target_weight_kg: null,
            rest_seconds: 90,
            is_compound: true,
          },
        ],
      },
    ],
  },
  {
    id: 'strength-foundations-8w',
    slug: 'strength-foundations-8w',
    title: 'Strength foundations',
    subtitle: 'Full body · 3 days a week',
    category: 'Strength',
    weeks_count: 8,
    days_per_week: 3,
    total_workouts: 24,
    price_inr: 24900,
    price_usd: 399,
    pro_discount_pct: 30,
    store_product_id: 'program_strength_8w',
    accent_grid: [1, 1, 1, 1, 0, 0],
    days: [
      {
        weekday: 1,
        is_rest: false,
        name: 'Squat, Push & Pull A',
        about_minutes: 45,
        exercises: [
          {
            id: 'ex-bb-squat',
            name: 'Barbell Squat',
            primary_muscle: 'legs',
            equipment: 'barbell',
            target_sets: 3,
            target_reps: 8,
            target_weight_kg: null,
            rest_seconds: 120,
            is_compound: true,
          },
          {
            id: 'ex-bb-bench-press',
            name: 'Barbell Bench Press',
            primary_muscle: 'chest',
            equipment: 'barbell',
            target_sets: 3,
            target_reps: 8,
            target_weight_kg: null,
            rest_seconds: 90,
            is_compound: true,
          },
          {
            id: 'ex-barbell-row',
            name: 'Barbell Row',
            primary_muscle: 'back',
            equipment: 'barbell',
            target_sets: 3,
            target_reps: 8,
            target_weight_kg: null,
            rest_seconds: 90,
            is_compound: true,
          },
        ],
      },
    ],
  },
  {
    id: 'hypertrophy-upper-6w',
    slug: 'upper-body-sculpture-6w',
    title: 'Upper body sculpture',
    subtitle: 'Upper body · 4 days a week',
    category: 'Hypertrophy',
    weeks_count: 6,
    days_per_week: 4,
    total_workouts: 24,
    price_inr: 24900,
    price_usd: 399,
    pro_discount_pct: 30,
    store_product_id: 'program_upper_6w',
    accent_grid: [0, 1, 1, 0, 1, 1],
    days: [
      {
        weekday: 1,
        is_rest: false,
        name: 'Upper chest & shoulders',
        about_minutes: 45,
        exercises: [
          {
            id: 'ex-db-incline-press',
            name: 'Incline Dumbbell Press',
            primary_muscle: 'chest',
            equipment: 'dumbbell',
            target_sets: 4,
            target_reps: 10,
            target_weight_kg: null,
            rest_seconds: 90,
            is_compound: true,
          },
          {
            id: 'ex-db-lateral-raise',
            name: 'Dumbbell Lateral Raise',
            primary_muscle: 'shoulders',
            equipment: 'dumbbell',
            target_sets: 4,
            target_reps: 12,
            target_weight_kg: null,
            rest_seconds: 60,
            is_compound: false,
          },
          {
            id: 'ex-cable-tricep-pushdown',
            name: 'Triceps Pushdown',
            primary_muscle: 'arms',
            equipment: 'cable',
            target_sets: 3,
            target_reps: 12,
            target_weight_kg: null,
            rest_seconds: 60,
            is_compound: false,
          },
        ],
      },
    ],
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
