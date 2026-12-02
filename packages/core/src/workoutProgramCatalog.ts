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

export const WORKOUT_PROGRAMS_DOCUMENT: WorkoutProgramsDocument = {
  notes:
    "Each program is defined as phases, where each phase gives one or more reusable day templates rather than writing out every single day of the 8/12/16 weeks verbatim. The app generates the full calendar by repeating each phase's templates across its weeks and applying progression_rule. This keeps the file usable as a real content source instead of an unmanageable wall of near-duplicate days.",
  pricing: {
    currency_options: ['INR', 'USD'],
    standalone_price: { inr: 199, usd: 4 },
    pro_benefit:
      'Pro members get 1 program free of charge; every other program is 30% off (e.g. INR 199 -> INR 139, USD 4 -> USD 2.80)',
    access: 'lifetime, one-time purchase, no expiry',
  },
  programs: [
    {
      id: 'abs-8-week',
      version: 1,
      title: '6-Pack Abs in 8 Weeks',
      tagline: 'Build real core strength and definition with four focused sessions a week.',
      duration_weeks: 8,
      days_per_week: 4,
      level: 'Beginner to intermediate',
      goal_tags: ['fat loss', 'core', 'definition'],
      equipment_options: ['bodyweight', 'home (mat, optional light dumbbells)', 'gym'],
      price_inr: 199,
      price_usd: 4,
      weekly_schedule: ['Day A', 'Day B', 'Rest or light cardio', 'Day A', 'Day B', 'Rest', 'Rest'],
      phases: [
        {
          name: 'Foundation',
          weeks: '1-2',
          focus:
            'Learn the core bracing pattern, build base endurance, keep volume moderate so form stays clean.',
          progression_rule:
            'Week 2 adds 1 set to every exercise and +5 seconds to every hold versus Week 1.',
          progression_spec: {
            kind: 'linear',
            sets_per_week: 1,
            hold_sec_per_week: 5,
          },
          day_templates: [
            {
              day_label: 'Day A - Stability',
              duration_min: 25,
              exercises: [
                { name: 'Dead bug', sets: 3, reps: '10 per side', rest_sec: 30 },
                { name: 'Forearm plank', sets: 3, duration_sec: 30, rest_sec: 30 },
                { name: 'Bird dog', sets: 3, reps: '10 per side', rest_sec: 30 },
                { name: 'Glute bridge', sets: 3, reps: 15, rest_sec: 30 },
                { name: 'Side plank', sets: 2, duration_sec: 20, side: 'per side', rest_sec: 30 },
              ],
            },
            {
              day_label: 'Day B - Flexion and rotation',
              duration_min: 25,
              exercises: [
                { name: 'Crunch', sets: 3, reps: 15, rest_sec: 30 },
                { name: 'Reverse crunch', sets: 3, reps: 12, rest_sec: 30 },
                { name: 'Russian twist (bodyweight)', sets: 3, reps: '20 total', rest_sec: 30 },
                { name: 'Mountain climber', sets: 3, duration_sec: 30, rest_sec: 30 },
                { name: 'Hollow hold', sets: 2, duration_sec: 15, rest_sec: 30 },
              ],
            },
          ],
        },
        {
          name: 'Build',
          weeks: '3-5',
          focus:
            'Increase time under tension and introduce light loading to build visible strength.',
          progression_rule:
            'Each week add 1 rep (or 3 seconds on holds) to every exercise. In week 5 add one optional weighted exercise per day if a dumbbell or plate is available.',
          progression_spec: {
            kind: 'linear',
            reps_per_week: 1,
            hold_sec_per_week: 3,
            optional_weighted_from_week: 5,
          },
          day_templates: [
            {
              day_label: 'Day A - Weighted stability',
              duration_min: 32,
              exercises: [
                {
                  name: 'Weighted dead bug',
                  sets: 3,
                  reps: '12 per side',
                  rest_sec: 40,
                  equipment: 'light dumbbell, optional',
                },
                { name: 'Plank with shoulder tap', sets: 3, duration_sec: 40, rest_sec: 40 },
                {
                  name: 'Pallof press (band or towel)',
                  sets: 3,
                  reps: '12 per side',
                  rest_sec: 40,
                },
                { name: 'Single-leg glute bridge', sets: 3, reps: '12 per side', rest_sec: 40 },
                { name: 'Side plank with hip dip', sets: 3, reps: '10 per side', rest_sec: 40 },
                {
                  name: 'Hanging knee raise (or lying leg raise)',
                  sets: 3,
                  reps: 10,
                  rest_sec: 45,
                },
              ],
            },
            {
              day_label: 'Day B - Loaded flexion and rotation',
              duration_min: 32,
              exercises: [
                { name: 'Cable or band crunch', sets: 3, reps: 15, rest_sec: 40 },
                {
                  name: 'Weighted Russian twist',
                  sets: 3,
                  reps: '20 total',
                  rest_sec: 40,
                  equipment: 'light dumbbell or plate',
                },
                { name: 'V-up', sets: 3, reps: 12, rest_sec: 40 },
                { name: 'Mountain climber', sets: 3, duration_sec: 40, rest_sec: 30 },
                { name: 'Bicycle crunch', sets: 3, reps: '20 total', rest_sec: 30 },
                { name: 'Hollow hold', sets: 3, duration_sec: 25, rest_sec: 40 },
              ],
            },
          ],
        },
        {
          name: 'Define',
          weeks: '6-8',
          focus:
            'Higher intensity finishers and shorter rest to bring out definition, paired with your calorie target.',
          progression_rule:
            'Rest between sets drops by 5 seconds each week. Week 8 ends every session with the AMRAP finisher below for a final test.',
          progression_spec: {
            kind: 'linear',
            rest_sec_delta: -5,
            every_n_weeks: 1,
            rest_min_sec: 15,
            finisher_note_week: 8,
          },
          day_templates: [
            {
              day_label: 'Day A - Stability circuit',
              duration_min: 35,
              exercises: [
                { name: 'Plank to push-up', sets: 4, reps: 10, rest_sec: 30 },
                { name: 'Weighted bird dog', sets: 3, reps: '12 per side', rest_sec: 30 },
                {
                  name: 'Side plank with reach-through',
                  sets: 3,
                  reps: '10 per side',
                  rest_sec: 30,
                },
                { name: 'Hanging knee raise', sets: 4, reps: 12, rest_sec: 35 },
                {
                  name: 'Finisher: plank AMRAP',
                  sets: 1,
                  duration_sec: 60,
                  notes: 'hold as long as possible, log your time',
                },
              ],
            },
            {
              day_label: 'Day B - Rotation and finisher',
              duration_min: 35,
              exercises: [
                { name: 'Weighted V-up', sets: 4, reps: 12, rest_sec: 30 },
                { name: 'Standing cable woodchop', sets: 3, reps: '12 per side', rest_sec: 30 },
                { name: 'Bicycle crunch', sets: 4, reps: '24 total', rest_sec: 25 },
                { name: 'Toes to bar (or lying leg raise)', sets: 3, reps: 10, rest_sec: 35 },
                {
                  name: 'Finisher: crunch AMRAP',
                  sets: 1,
                  duration_sec: 60,
                  notes: 'max reps in 60 seconds, log your score',
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: 'boulder-shoulders-12-week',
      version: 1,
      title: 'Boulder Shoulders & Full-Body Mass',
      tagline:
        'A 12-week hypertrophy block built to add size everywhere, with extra shoulder and back volume for that wide, capped look.',
      duration_weeks: 12,
      days_per_week: 5,
      level: 'Intermediate',
      goal_tags: ['build muscle', 'hypertrophy', 'shoulders', 'strength'],
      equipment_options: ['gym (barbell, dumbbell, cable, machines)'],
      price_inr: 199,
      price_usd: 4,
      weekly_schedule: [
        'Push',
        'Pull',
        'Legs',
        'Rest or light cardio',
        'Upper (shoulder focus)',
        'Lower (posterior chain)',
        'Rest',
      ],
      nutrition_note:
        'Designed to run alongside a calorie surplus of roughly 250 to 350 kcal a day above maintenance. Protein target stays at or above 1.8 g per kg of bodyweight.',
      phases: [
        {
          name: 'Foundation',
          weeks: '1-3',
          focus:
            'Groove the main lifts with moderate volume, 2 reps in reserve on every set, to build the base you will overload later.',
          progression_rule:
            'Add 2.5 kg (or the smallest available plate) to the top set of each compound lift every week, keeping reps the same.',
          progression_spec: {
            kind: 'linear',
            compound_weight_step_kg: 2.5,
            every_n_weeks: 1,
          },
          day_templates: [
            {
              day_label: 'Push',
              duration_min: 55,
              exercises: [
                { name: 'Barbell bench press', sets: 4, reps: '6-8', rest_sec: 120 },
                { name: 'Seated overhead press', sets: 4, reps: '8-10', rest_sec: 90 },
                { name: 'Incline dumbbell press', sets: 3, reps: '10-12', rest_sec: 90 },
                { name: 'Cable lateral raise', sets: 4, reps: 15, rest_sec: 60 },
                { name: 'Triceps rope pushdown', sets: 3, reps: 12, rest_sec: 60 },
              ],
            },
            {
              day_label: 'Pull',
              duration_min: 55,
              exercises: [
                { name: 'Deadlift', sets: 4, reps: '5-6', rest_sec: 150 },
                { name: 'Weighted pull-up or lat pulldown', sets: 4, reps: '8-10', rest_sec: 90 },
                { name: 'Seated cable row', sets: 3, reps: '10-12', rest_sec: 90 },
                { name: 'Rear-delt fly', sets: 3, reps: 15, rest_sec: 60 },
                { name: 'Barbell curl', sets: 3, reps: 12, rest_sec: 60 },
              ],
            },
            {
              day_label: 'Legs',
              duration_min: 55,
              exercises: [
                { name: 'Back squat', sets: 4, reps: '6-8', rest_sec: 150 },
                { name: 'Romanian deadlift', sets: 3, reps: 10, rest_sec: 90 },
                { name: 'Leg press', sets: 3, reps: 12, rest_sec: 90 },
                { name: 'Walking lunge', sets: 3, reps: '12 per leg', rest_sec: 75 },
                { name: 'Standing calf raise', sets: 4, reps: 15, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Upper (shoulder focus)',
              duration_min: 50,
              exercises: [
                { name: 'Dumbbell shoulder press', sets: 4, reps: '8-10', rest_sec: 90 },
                { name: 'Cable lateral raise', sets: 4, reps: 15, rest_sec: 60 },
                { name: 'Reverse pec deck', sets: 4, reps: 15, rest_sec: 60 },
                { name: 'Upright row', sets: 3, reps: 12, rest_sec: 60 },
                { name: 'Face pull', sets: 3, reps: 15, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Lower (posterior chain)',
              duration_min: 50,
              exercises: [
                { name: 'Hip thrust', sets: 4, reps: '8-10', rest_sec: 90 },
                { name: 'Bulgarian split squat', sets: 3, reps: '10 per leg', rest_sec: 75 },
                { name: 'Seated leg curl', sets: 3, reps: 12, rest_sec: 60 },
                { name: 'Hanging leg raise', sets: 3, reps: 12, rest_sec: 45 },
              ],
            },
          ],
        },
        {
          name: 'Build',
          weeks: '4-8',
          focus:
            "Volume climbs. Add a second shoulder day's worth of lateral and rear-delt work across the week for width.",
          progression_rule:
            'Increase working sets on the main lift of each day by 1 in week 6. Add 2.5 to 5 kg to compounds every 2 weeks. Drop rest on isolation moves to 45 seconds by week 8.',
          progression_spec: {
            kind: 'compound_block',
            main_lift_extra_set_from_week: 6,
            compound_weight_step_kg: 2.5,
            every_n_weeks: 2,
            isolation_rest_target_sec: 45,
          },
          day_templates: [
            {
              day_label: 'Push',
              duration_min: 60,
              exercises: [
                { name: 'Barbell bench press', sets: 5, reps: '5-8', rest_sec: 120 },
                { name: 'Seated overhead press', sets: 4, reps: '8-10', rest_sec: 90 },
                { name: 'Incline dumbbell press', sets: 4, reps: '10-12', rest_sec: 90 },
                { name: 'Cable lateral raise', sets: 5, reps: 15, rest_sec: 50 },
                { name: 'Machine chest fly', sets: 3, reps: 12, rest_sec: 60 },
                { name: 'Triceps rope pushdown', sets: 4, reps: 12, rest_sec: 50 },
              ],
            },
            {
              day_label: 'Pull',
              duration_min: 60,
              exercises: [
                { name: 'Deadlift', sets: 4, reps: '4-6', rest_sec: 150 },
                { name: 'Weighted pull-up or lat pulldown', sets: 5, reps: '6-10', rest_sec: 90 },
                { name: 'T-bar row', sets: 4, reps: 10, rest_sec: 90 },
                { name: 'Rear-delt fly', sets: 4, reps: 15, rest_sec: 50 },
                { name: 'Hammer curl', sets: 3, reps: 12, rest_sec: 50 },
              ],
            },
            {
              day_label: 'Legs',
              duration_min: 60,
              exercises: [
                { name: 'Back squat', sets: 5, reps: '5-8', rest_sec: 150 },
                { name: 'Romanian deadlift', sets: 4, reps: 10, rest_sec: 90 },
                { name: 'Leg press', sets: 4, reps: 12, rest_sec: 90 },
                { name: 'Leg extension', sets: 3, reps: 15, rest_sec: 60 },
                { name: 'Standing calf raise', sets: 5, reps: 15, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Upper (shoulder focus)',
              duration_min: 55,
              exercises: [
                { name: 'Standing barbell press', sets: 4, reps: '6-8', rest_sec: 100 },
                { name: 'Cable lateral raise', sets: 5, reps: 15, rest_sec: 45 },
                { name: 'Reverse pec deck', sets: 5, reps: 15, rest_sec: 45 },
                { name: 'Dumbbell shrug', sets: 4, reps: 12, rest_sec: 60 },
                { name: 'Face pull', sets: 4, reps: 15, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Lower (posterior chain)',
              duration_min: 55,
              exercises: [
                { name: 'Hip thrust', sets: 4, reps: '8-10', rest_sec: 90 },
                { name: 'Bulgarian split squat', sets: 4, reps: '10 per leg', rest_sec: 75 },
                { name: 'Seated leg curl', sets: 4, reps: 12, rest_sec: 60 },
                { name: 'Cable pull-through', sets: 3, reps: 12, rest_sec: 60 },
                { name: 'Hanging leg raise', sets: 4, reps: 12, rest_sec: 45 },
              ],
            },
          ],
        },
        {
          name: 'Peak',
          weeks: '9-12',
          focus:
            'Heaviest, most intense block. Introduce drop sets and shorter rest on isolation work to finish the program at your strongest.',
          progression_rule:
            'Compounds aim for a new top-set best by week 11. Add one drop set to the final set of every isolation exercise. Week 12 is a deload: cut all sets by 30 percent and keep weights light.',
          progression_spec: {
            kind: 'peak_deload',
            deload_week: 12,
            deload_volume_factor: 0.7,
            drop_set_isolation: true,
          },
          day_templates: [
            {
              day_label: 'Push',
              duration_min: 60,
              exercises: [
                { name: 'Barbell bench press', sets: 5, reps: '4-6', rest_sec: 150 },
                { name: 'Seated overhead press', sets: 4, reps: '6-8', rest_sec: 100 },
                { name: 'Incline dumbbell press', sets: 4, reps: '8-10', rest_sec: 90 },
                {
                  name: 'Cable lateral raise (with drop set on last set)',
                  sets: 5,
                  reps: 15,
                  rest_sec: 45,
                },
                {
                  name: 'Triceps rope pushdown (with drop set on last set)',
                  sets: 4,
                  reps: 12,
                  rest_sec: 45,
                },
              ],
            },
            {
              day_label: 'Pull',
              duration_min: 60,
              exercises: [
                { name: 'Deadlift', sets: 4, reps: '3-5', rest_sec: 180 },
                { name: 'Weighted pull-up', sets: 5, reps: '5-8', rest_sec: 100 },
                { name: 'T-bar row', sets: 4, reps: '8-10', rest_sec: 90 },
                {
                  name: 'Rear-delt fly (with drop set on last set)',
                  sets: 4,
                  reps: 15,
                  rest_sec: 45,
                },
                { name: 'Barbell curl', sets: 4, reps: 10, rest_sec: 50 },
              ],
            },
            {
              day_label: 'Legs',
              duration_min: 60,
              exercises: [
                { name: 'Back squat', sets: 5, reps: '3-6', rest_sec: 180 },
                { name: 'Romanian deadlift', sets: 4, reps: 8, rest_sec: 100 },
                {
                  name: 'Leg press (with drop set on last set)',
                  sets: 4,
                  reps: 12,
                  rest_sec: 90,
                },
                {
                  name: 'Standing calf raise (with drop set on last set)',
                  sets: 5,
                  reps: 15,
                  rest_sec: 45,
                },
              ],
            },
            {
              day_label: 'Upper (shoulder focus)',
              duration_min: 55,
              exercises: [
                { name: 'Standing barbell press', sets: 5, reps: '5-6', rest_sec: 120 },
                {
                  name: 'Cable lateral raise (with drop set on last set)',
                  sets: 5,
                  reps: 15,
                  rest_sec: 40,
                },
                {
                  name: 'Reverse pec deck (with drop set on last set)',
                  sets: 5,
                  reps: 15,
                  rest_sec: 40,
                },
                { name: 'Dumbbell shrug', sets: 4, reps: 12, rest_sec: 60 },
              ],
            },
            {
              day_label: 'Lower (posterior chain)',
              duration_min: 55,
              exercises: [
                { name: 'Hip thrust', sets: 5, reps: '6-8', rest_sec: 100 },
                { name: 'Bulgarian split squat', sets: 4, reps: '8 per leg', rest_sec: 90 },
                {
                  name: 'Seated leg curl (with drop set on last set)',
                  sets: 4,
                  reps: 12,
                  rest_sec: 60,
                },
                { name: 'Hanging leg raise', sets: 4, reps: 12, rest_sec: 45 },
              ],
            },
          ],
        },
      ],
    },
    {
      id: 'lean-16-week',
      version: 1,
      title: '16 Weeks to Lean',
      tagline:
        'Keep the muscle, lose the fat. A longer cut built to protect strength while conditioning climbs.',
      duration_weeks: 16,
      days_per_week: 4,
      level: 'Intermediate',
      goal_tags: ['lose fat', 'lean out', 'conditioning'],
      equipment_options: ['gym (barbell, dumbbell, cable, machines)', 'home (dumbbells, bands)'],
      price_inr: 199,
      price_usd: 4,
      weekly_schedule: [
        'Upper strength',
        'Lower strength',
        'Conditioning intervals',
        'Rest',
        'Full-body strength',
        'Steady-state cardio',
        'Rest',
      ],
      nutrition_note:
        "Pairs with a gentle calorie deficit (your plan's Gentle or Steady pace). Protein target stays high, at or above 1.8 g per kg of bodyweight, so strength holds while weight drops.",
      phases: [
        {
          name: 'Base',
          weeks: '1-4',
          focus:
            'Keep lifting heavy enough to hold on to muscle, add two easy cardio sessions to build the habit without burning out.',
          progression_rule:
            'Keep strength weights roughly the same each week (small 2.5 kg jumps only if a lift feels easy). Cardio duration adds 5 minutes every 2 weeks.',
          progression_spec: {
            kind: 'conditioning',
            cardio_minutes_step: 5,
            every_n_weeks: 2,
          },
          day_templates: [
            {
              day_label: 'Upper strength',
              duration_min: 45,
              exercises: [
                { name: 'Barbell bench press', sets: 4, reps: '6-8', rest_sec: 100 },
                { name: 'Seated cable row', sets: 4, reps: '8-10', rest_sec: 90 },
                { name: 'Dumbbell shoulder press', sets: 3, reps: 10, rest_sec: 75 },
                { name: 'Lat pulldown', sets: 3, reps: 10, rest_sec: 75 },
                { name: 'Triceps pushdown', sets: 3, reps: 12, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Lower strength',
              duration_min: 45,
              exercises: [
                { name: 'Back squat', sets: 4, reps: '6-8', rest_sec: 120 },
                { name: 'Romanian deadlift', sets: 3, reps: 10, rest_sec: 90 },
                { name: 'Walking lunge', sets: 3, reps: '12 per leg', rest_sec: 75 },
                { name: 'Standing calf raise', sets: 3, reps: 15, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Conditioning intervals',
              duration_min: 20,
              exercises: [
                {
                  name: 'Bike or row intervals',
                  sets: 8,
                  work_sec: 30,
                  rest_sec: 60,
                  notes: 'hard effort on the work interval, easy on the rest',
                },
              ],
            },
            {
              day_label: 'Full-body strength',
              duration_min: 40,
              exercises: [
                { name: 'Deadlift', sets: 3, reps: '6-8', rest_sec: 120 },
                { name: 'Incline dumbbell press', sets: 3, reps: 10, rest_sec: 75 },
                { name: 'Goblet squat', sets: 3, reps: 12, rest_sec: 75 },
                { name: 'Face pull', sets: 3, reps: 15, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Steady-state cardio',
              duration_min: 30,
              exercises: [
                {
                  name: 'Walk, jog or cycle',
                  sets: 1,
                  duration_min: 30,
                  notes: 'conversational pace',
                },
              ],
            },
          ],
        },
        {
          name: 'Intensify',
          weeks: '5-10',
          focus:
            'Conditioning days become circuits. Strength stays steady so the deficit does the fat-loss work, not muscle loss.',
          progression_rule:
            'Add one round to each conditioning circuit every 2 weeks. Keep strength sets and reps the same as Base; only add weight if a set feels easy for 2 sessions in a row.',
          progression_spec: {
            kind: 'conditioning',
            rounds_step: 1,
            every_n_weeks: 2,
          },
          day_templates: [
            {
              day_label: 'Upper strength',
              duration_min: 45,
              exercises: [
                { name: 'Barbell bench press', sets: 4, reps: '6-8', rest_sec: 100 },
                { name: 'Seated cable row', sets: 4, reps: '8-10', rest_sec: 90 },
                { name: 'Dumbbell shoulder press', sets: 3, reps: 10, rest_sec: 75 },
                { name: 'Lat pulldown', sets: 3, reps: 10, rest_sec: 75 },
                { name: 'Triceps pushdown', sets: 3, reps: 12, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Lower strength',
              duration_min: 45,
              exercises: [
                { name: 'Back squat', sets: 4, reps: '6-8', rest_sec: 120 },
                { name: 'Romanian deadlift', sets: 3, reps: 10, rest_sec: 90 },
                { name: 'Walking lunge', sets: 3, reps: '12 per leg', rest_sec: 75 },
                { name: 'Standing calf raise', sets: 3, reps: 15, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Conditioning circuit',
              duration_min: 25,
              exercises: [
                {
                  name: 'Circuit: kettlebell swing, box step-up, battle rope, plank',
                  rounds: 4,
                  work_sec: 40,
                  rest_sec: 20,
                  notes: 'move between the four stations with minimal rest',
                },
              ],
            },
            {
              day_label: 'Full-body strength',
              duration_min: 40,
              exercises: [
                { name: 'Deadlift', sets: 3, reps: '6-8', rest_sec: 120 },
                { name: 'Incline dumbbell press', sets: 3, reps: 10, rest_sec: 75 },
                { name: 'Goblet squat', sets: 3, reps: 12, rest_sec: 75 },
                { name: 'Face pull', sets: 3, reps: 15, rest_sec: 45 },
              ],
            },
            {
              day_label: 'Steady-state cardio',
              duration_min: 35,
              exercises: [
                {
                  name: 'Walk, jog or cycle',
                  sets: 1,
                  duration_min: 35,
                  notes: 'conversational pace',
                },
              ],
            },
          ],
        },
        {
          name: 'Shred',
          weeks: '11-16',
          focus:
            'Final push. Conditioning volume peaks while strength work holds the line, protecting muscle through to the end.',
          progression_rule:
            'Conditioning intervals shorten rest by 5 seconds every 2 weeks. Week 16 is a deload: cut conditioning volume by 40 percent and keep strength light, to finish feeling strong rather than burnt out.',
          progression_spec: {
            kind: 'conditioning',
            rest_sec_delta: -5,
            every_n_weeks: 2,
            rest_min_sec: 15,
            deload_week: 16,
            deload_volume_factor: 0.6,
          },
          day_templates: [
            {
              day_label: 'Upper strength',
              duration_min: 40,
              exercises: [
                { name: 'Barbell bench press', sets: 3, reps: '6-8', rest_sec: 100 },
                { name: 'Seated cable row', sets: 3, reps: '8-10', rest_sec: 90 },
                { name: 'Dumbbell shoulder press', sets: 3, reps: 10, rest_sec: 75 },
                { name: 'Lat pulldown', sets: 3, reps: 10, rest_sec: 75 },
              ],
            },
            {
              day_label: 'Lower strength',
              duration_min: 40,
              exercises: [
                { name: 'Back squat', sets: 3, reps: '6-8', rest_sec: 120 },
                { name: 'Romanian deadlift', sets: 3, reps: 10, rest_sec: 90 },
                { name: 'Walking lunge', sets: 2, reps: '12 per leg', rest_sec: 75 },
              ],
            },
            {
              day_label: 'Conditioning finisher',
              duration_min: 25,
              exercises: [
                {
                  name: 'EMOM: 10 burpees + 15 air squats',
                  duration_min: 15,
                  notes: 'every minute on the minute, scale reps as needed',
                },
                { name: 'Bike or row intervals', sets: 10, work_sec: 30, rest_sec: 25 },
              ],
            },
            {
              day_label: 'Full-body strength',
              duration_min: 35,
              exercises: [
                { name: 'Deadlift', sets: 3, reps: '6-8', rest_sec: 120 },
                { name: 'Goblet squat', sets: 3, reps: 12, rest_sec: 75 },
                { name: 'Incline dumbbell press', sets: 3, reps: 10, rest_sec: 75 },
              ],
            },
            {
              day_label: 'Steady-state cardio',
              duration_min: 40,
              exercises: [
                {
                  name: 'Walk, jog or cycle',
                  sets: 1,
                  duration_min: 40,
                  notes: 'conversational pace, or add light hills',
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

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
    target_reps: ex.duration_sec ?? ex.work_sec ?? parseTargetRepsInt(ex.reps),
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
