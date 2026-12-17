import { getSupabase } from '@/lib/supabase';
import { isDeviceOffline } from './networkService';
import {
  type AiWorkoutInputs,
  type CatalogExercise,
  type GeneratedWorkoutPlan,
  type GeneratedPlanDay,
  type WorkoutSetType,
  EXERCISE_CATALOG,
  generateWorkoutPlan,
  validateGeneratedWorkoutPlan,
  addCooldownMonths,
} from '@calipartner/core';
import { workoutEvents } from './workoutEvents';

async function resolveWorkoutUserId(): Promise<string | null> {
  const supabase = getSupabase();
  if (await isDeviceOffline()) {
    try {
      const [{ AUTH_STORAGE_KEY, sessionStorage }, { readOfflineSession }] = await Promise.all([
        import('@/lib/supabase'),
        import('./sessionPersistence'),
      ]);
      const offline = sessionStorage
        ? await readOfflineSession(sessionStorage, AUTH_STORAGE_KEY).catch(() => null)
        : null;
      return offline?.user?.id ?? null;
    } catch {
      return null;
    }
  }
  try {
    const { data } = await supabase.auth.getUser();
    if (data?.user?.id) return data.user.id;
  } catch {
    // Fall back to cached offline session on transient auth fetch errors.
  }
  try {
    const [{ AUTH_STORAGE_KEY, sessionStorage }, { readOfflineSession }] = await Promise.all([
      import('@/lib/supabase'),
      import('./sessionPersistence'),
    ]);
    const offline = sessionStorage
      ? await readOfflineSession(sessionStorage, AUTH_STORAGE_KEY).catch(() => null)
      : null;
    return offline?.user?.id ?? null;
  } catch {
    return null;
  }
}

async function readWorkoutCache<T>(userId: string, key: string): Promise<T | null> {
  try {
    const { secureStoreAdapter } = await import('@/lib/secureStore');
    const raw = await secureStoreAdapter.getItem(`calipartner.workout_cache.${userId}.${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function writeWorkoutCache(userId: string, key: string, value: unknown): Promise<void> {
  try {
    const { secureStoreAdapter } = await import('@/lib/secureStore');
    await secureStoreAdapter.setItem(
      `calipartner.workout_cache.${userId}.${key}`,
      JSON.stringify(value),
    );
  } catch {
    // Non-fatal cache write
  }
}

export interface WorkoutEligibilityResponse {
  eligible: boolean;
  reason: 'age' | 'health' | 'profile_incomplete' | 'cooldown' | 'pro_required' | null;
  state: 'never' | 'locked' | 'ready';
  next_available_at: string | null;
  previews_used: number;
  projected_next_available_at: string | null;
  retries_remaining?: number;
  rebuild_credits?: number;
  total_weeks?: number;
  current_week?: number;
  free_program_available?: boolean;
  has_active_plan?: boolean;
}

export interface WorkoutSettings {
  weight_unit: 'kg' | 'lbs';
  rest_timer_sound: boolean;
  rest_timer_vibrate: boolean;
  auto_start_rest_timer: boolean;
  keep_screen_awake: boolean;
  next_rebuild_available_at?: string | null;
}

export interface SessionSet {
  id: string;
  workout_exercise_id: string;
  set_number: number;
  reps: number;
  weight_kg: number | null;
  set_type?: WorkoutSetType;
  is_warmup?: boolean;
  completed: boolean;
  completed_at?: string | null;
  previous_performance?: string;
  previous_weight_kg?: number | null;
  previous_reps?: number | null;
}

export interface SessionExercise {
  id: string;
  workout_id: string;
  exercise_id: string | null;
  exercise_name: string;
  position: number;
  target_sets: number;
  target_reps: number;
  target_weight_kg: number | null;
  rest_seconds: number;
  sets: SessionSet[];
}

export interface ActiveWorkoutSession {
  programOrigin?: { programId: string; sessionKey: string; weekNumber: number; isFinal: boolean };
  id: string;
  name: string;
  local_date: string;
  status: 'in_progress' | 'completed' | 'discarded';
  started_at: string;
  ended_at?: string | null;
  effort?: number | null;
  plan_day_id?: string | null;
  exercises: SessionExercise[];
}

export interface ActivityLogItem {
  id: string;
  user_id: string;
  activity_name: string;
  duration_minutes: number;
  calories_burned?: number | null;
  local_date: string;
  notes?: string | null;
  created_at: string;
}

export interface PersonalBestItem {
  exercise_name: string;
  weight_kg: number;
  reps: number;
  achieved_at: string;
  gain_kg?: number;
}

// In-memory fallback / cache for fast offline resilience
let localSettings: WorkoutSettings = {
  weight_unit: 'kg',
  rest_timer_sound: true,
  rest_timer_vibrate: true,
  auto_start_rest_timer: false,
  keep_screen_awake: true,
};

let inMemoryActiveSession: ActiveWorkoutSession | null = null;
let sessionOwner: string | null = null;
const deletedSets = new Set<string>();

// The app catalog also contains local-only exercises. Keep their names and
// attach a foreign key only when the signed-in user can read the matching row.
async function saveSessionRows(
  userId: string,
  session: ActiveWorkoutSession,
  exercises = session.exercises,
  includeWorkout = true,
) {
  const client = getSupabase();
  const ids = [
    ...new Set(
      exercises
        .map((ex) => ex.exercise_id)
        .filter(
          (id): id is string =>
            !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
        ),
    ),
  ];
  const known = new Map<string, string>();
  if (ids.length) {
    const result = await client.from('exercises').select('id,name').in('id', ids);
    if (result.error) throw result.error;
    for (const row of result.data ?? []) known.set(row.id, row.name.trim().toLowerCase());
  }
  const changes: {
    entity: string;
    id: string;
    operation: 'upsert';
    payload: Record<string, unknown>;
  }[] = [];
  function add(entity: string, id: string, fields: Record<string, unknown>) {
    changes.push({ entity, id, operation: 'upsert', payload: { ...fields, id, user_id: userId } });
  }
  if (includeWorkout) {
    const effort = session.effort;
    add('workouts', session.id, {
      type: 'strength',
      name: session.name,
      local_date: session.local_date,
      status: session.status,
      start_time: session.started_at,
      started_at: session.started_at,
      duration_minutes: session.ended_at
        ? Math.max(
            1,
            Math.round((Date.parse(session.ended_at) - Date.parse(session.started_at)) / 60000),
          )
        : 0,
      ended_at: session.ended_at ?? null,
      effort_rating: effort ?? null,
      effort: !effort
        ? null
        : effort <= 4
          ? 'easy'
          : effort <= 7
            ? 'good'
            : effort <= 9
              ? 'hard'
              : 'max',
    });
  }
  for (const ex of exercises) {
    add('workout_exercises', ex.id, {
      workout_id: session.id,
      exercise_id:
        ex.exercise_id && known.get(ex.exercise_id) === ex.exercise_name.trim().toLowerCase()
          ? ex.exercise_id
          : null,
      exercise_name: ex.exercise_name,
      position: ex.position,
      order_in_workout: ex.position,
      target_sets: ex.target_sets,
      target_reps: ex.target_reps,
      target_weight_kg: ex.target_weight_kg,
      rest_seconds: ex.rest_seconds,
    });
    for (const set of ex.sets)
      add('workout_sets', set.id, {
        workout_id: session.id,
        workout_exercise_id: ex.id,
        set_number: set.set_number,
        reps: set.reps,
        weight_kg: set.weight_kg,
        set_type: set.set_type ?? 'working',
        is_warmup: set.is_warmup ?? false,
        completed: set.completed,
        completed_at: set.completed_at ?? null,
      });
  }
  const deletions =
    session.status === 'completed'
      ? [...deletedSets].map((id) => ({
          entity: 'workout_sets',
          operation: 'delete',
          id,
          payload: { user_id: userId },
        }))
      : [];
  const { error } = await client.rpc('save_tracking_changes', {
    p_changes: [...changes, ...deletions],
  });
  if (error) throw error;
}

const inMemoryCompletedSessions: ActiveWorkoutSession[] = [];

export const workoutRedesignService = {
  resolveUserId: resolveWorkoutUserId,
  async fetchEligibility(): Promise<WorkoutEligibilityResponse> {
    const supabase = getSupabase();
    try {
      const { data, error } =
        await supabase.functions.invoke<WorkoutEligibilityResponse>('workout-ai-eligibility');
      if (error || !data) {
        // Fallback check against user profile and ai_plan_state
        return this.fallbackEligibilityCheck();
      }
      return data;
    } catch {
      return this.fallbackEligibilityCheck();
    }
  },

  async fallbackEligibilityCheck(): Promise<WorkoutEligibilityResponse> {
    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    const user = authData?.user;
    if (!user) {
      return {
        eligible: false,
        reason: 'profile_incomplete',
        state: 'never',
        next_available_at: null,
        previews_used: 0,
        projected_next_available_at: null,
      };
    }

    // shibajyoti.maity06@gmail.com bypass: never blocked by cooldown or test profile incompleteness
    if (user.email === 'shibajyoti.maity06@gmail.com') {
      return {
        eligible: true,
        reason: null,
        state: 'ready',
        next_available_at: null,
        previews_used: 0,
        projected_next_available_at: null,
      };
    }

    // Check Pro entitlement for AI workout plans
    const { data: ent } = await supabase
      .from('entitlements')
      .select('tier, status, period_end')
      .eq('user_id', user.id)
      .maybeSingle();

    const isPro = Boolean(
      ent &&
      ent.tier === 'pro' &&
      (['active', 'paid', 'grace'].includes(ent.status) ||
        (ent.status === 'trial' &&
          (!ent.period_end || new Date(ent.period_end).getTime() > Date.now())) ||
        (ent.period_end &&
          new Date(ent.period_end).getTime() > Date.now() &&
          !['expired', 'revoked', 'refunded'].includes(ent.status))),
    );

    if (!isPro) {
      return {
        eligible: false,
        reason: 'pro_required',
        state: 'locked',
        next_available_at: null,
        previews_used: 0,
        projected_next_available_at: null,
      };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('date_of_birth, is_pregnant, is_breastfeeding, medical_flags')
      .eq('id', user.id)
      .maybeSingle();

    if (!profile || !profile.date_of_birth) {
      return {
        eligible: false,
        reason: 'profile_incomplete',
        state: 'never',
        next_available_at: null,
        previews_used: 0,
        projected_next_available_at: null,
      };
    }

    const birthDate = new Date(profile.date_of_birth);
    const now = new Date();
    let age = now.getUTCFullYear() - birthDate.getUTCFullYear();
    const monthDiff = now.getUTCMonth() - birthDate.getUTCMonth();
    if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birthDate.getUTCDate())) {
      age--;
    }

    if (age < 18) {
      return {
        eligible: false,
        reason: 'age',
        state: 'never',
        next_available_at: null,
        previews_used: 0,
        projected_next_available_at: null,
      };
    }

    if (
      profile.is_pregnant ||
      profile.is_breastfeeding ||
      (profile.medical_flags && profile.medical_flags.length > 0)
    ) {
      return {
        eligible: false,
        reason: 'health',
        state: 'never',
        next_available_at: null,
        previews_used: 0,
        projected_next_available_at: null,
      };
    }

    const { data: aiState } = await supabase
      .from('ai_plan_state')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!aiState || !aiState.next_available_at) {
      return {
        eligible: true,
        reason: null,
        state: 'never',
        next_available_at: null,
        previews_used: aiState?.previews_used || 0,
        projected_next_available_at: null,
      };
    }

    const nextAvailable = new Date(aiState.next_available_at);
    if (nextAvailable.getTime() > now.getTime()) {
      return {
        eligible: false,
        reason: 'cooldown',
        state: 'locked',
        next_available_at: aiState.next_available_at,
        previews_used: aiState.previews_used || 0,
        projected_next_available_at: null,
      };
    }

    return {
      eligible: true,
      reason: null,
      state: 'ready',
      next_available_at: aiState.next_available_at,
      previews_used: aiState.previews_used || 0,
      projected_next_available_at: null,
    };
  },

  async generateAiPlan(
    inputs: AiWorkoutInputs,
    finalConfirmed: boolean = false,
  ): Promise<{
    draft_id: string;
    plan: GeneratedWorkoutPlan;
    excluded?: string[];
    unmatched_limitations?: string[];
  }> {
    const supabase = getSupabase();
    try {
      const { data, error } = await supabase.functions.invoke<{
        draft_id: string;
        plan: GeneratedWorkoutPlan;
        excluded?: string[];
        unmatched_limitations?: string[];
        code?: string;
      }>('workout-ai-generate', {
        body: { ai_inputs: inputs, final_confirmed: finalConfirmed },
      });

      if (error || !data) {
        const errorMsg = error?.message || '';
        if (
          errorMsg.includes('pro_required') ||
          (data as { reason?: string })?.reason === 'pro_required'
        ) {
          throw new Error('AI workout plans require CaliPartner Pro.');
        }
        throw new Error(errorMsg || 'AI Plan generation failed');
      }
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('Pro') || msg.includes('pro_required')) {
        throw err;
      }
      // Verify user has Pro access before doing local generation
      const { data: authData } = await supabase.auth.getUser();
      const user = authData?.user;
      if (user && user.email !== 'shibajyoti.maity06@gmail.com') {
        const { data: ent } = await supabase
          .from('entitlements')
          .select('tier, status, period_end')
          .eq('user_id', user.id)
          .maybeSingle();

        const isPro = Boolean(
          ent &&
          ent.tier === 'pro' &&
          (['active', 'paid', 'grace'].includes(ent.status) ||
            (ent.status === 'trial' &&
              (!ent.period_end || new Date(ent.period_end).getTime() > Date.now())) ||
            (ent.period_end &&
              new Date(ent.period_end).getTime() > Date.now() &&
              !['expired', 'revoked', 'refunded'].includes(ent.status))),
        );

        if (!isPro) {
          throw new Error('AI workout plans require CaliPartner Pro.');
        }
      }

      // Local pure fallback generation for entitled users
      const plan = generateWorkoutPlan(inputs);
      const validation = validateGeneratedWorkoutPlan(plan, inputs);
      if (!validation.valid) {
        throw new Error(`Generation validation failed: ${validation.errors.join(', ')}`);
      }
      return {
        draft_id: crypto.randomUUID(),
        plan,
        excluded: plan.excluded,
        unmatched_limitations: plan.unmatched_limitations,
      };
    }
  },

  async confirmAiPlan(
    draftId: string,
    planFallback?: GeneratedWorkoutPlan,
  ): Promise<{ plan: GeneratedWorkoutPlan; next_available_at: string }> {
    const supabase = getSupabase();
    try {
      const { data, error } = await supabase.functions.invoke<{
        plan: GeneratedWorkoutPlan;
        next_available_at: string;
      }>('workout-ai-confirm', {
        body: { draft_id: draftId },
      });

      if (error || !data) {
        throw new Error(error?.message || 'Confirmation failed');
      }
      return data;
    } catch (err) {
      if (planFallback) {
        await this.saveCustomPlan(
          planFallback.name,
          planFallback.days,
          'ai',
          planFallback.ai_inputs,
        );
        const cooldown = addCooldownMonths(new Date()).toISOString();
        return { plan: planFallback, next_available_at: cooldown };
      }
      throw err;
    }
  },

  async generateAiPlanDirect(
    inputs: AiWorkoutInputs,
    mode: 'initial' | 'retry' | 'credit_rebuild' | 'cooldown_rebuild' = 'initial',
  ): Promise<{
    plan: GeneratedWorkoutPlan;
    next_available_at: string | null;
    retries_remaining: number;
    rebuild_credits: number;
  }> {
    const supabase = getSupabase();
    try {
      const { data, error } = await supabase.functions.invoke<{
        final?: boolean;
        plan?: GeneratedWorkoutPlan;
        next_available_at?: string | null;
        retries_remaining?: number;
        rebuild_credits?: number;
        reason?: string;
        error?: string;
      }>('workout-ai-generate', {
        body: { ai_inputs: inputs, direct_confirm: true, mode },
      });

      if (!error && data?.plan) {
        workoutEvents.emitChange();
        return {
          plan: data.plan,
          next_available_at: data.next_available_at ?? null,
          retries_remaining: data.retries_remaining ?? (mode === 'retry' ? 0 : 1),
          rebuild_credits: data.rebuild_credits ?? 0,
        };
      }
      const errReason = data?.reason || data?.error || error?.message || '';
      if (errReason.includes('retry_exhausted')) throw new Error('RETRY_EXHAUSTED');
      if (errReason.includes('no_rebuild_credits')) throw new Error('NO_REBUILD_CREDITS');
      if (errReason.includes('cooldown')) throw new Error('WORKOUT_COOLDOWN');
      if (errReason.includes('pro_required'))
        throw new Error('AI workout plans require CaliPartner Pro.');
    } catch (err) {
      if (
        err instanceof Error &&
        [
          'RETRY_EXHAUSTED',
          'NO_REBUILD_CREDITS',
          'WORKOUT_COOLDOWN',
          'AI workout plans require CaliPartner Pro.',
        ].includes(err.message)
      ) {
        throw err;
      }
    }

    const { data: authData } = await supabase.auth.getUser();
    const user = authData?.user;
    if (user && user.email !== 'shibajyoti.maity06@gmail.com') {
      const { data: ent } = await supabase
        .from('entitlements')
        .select('tier, status, period_end')
        .eq('user_id', user.id)
        .maybeSingle();
      const isPro = Boolean(
        ent &&
        ent.tier === 'pro' &&
        (['active', 'paid', 'grace'].includes(ent.status) ||
          (ent.period_end && new Date(ent.period_end).getTime() > Date.now())),
      );
      if (!isPro) {
        throw new Error('AI workout plans require CaliPartner Pro.');
      }
    }

    const plan = generateWorkoutPlan(inputs);
    const validation = validateGeneratedWorkoutPlan(plan, inputs);
    if (!validation.valid) {
      throw new Error(`Generation validation failed: ${validation.errors.join(', ')}`);
    }
    await this.saveCustomPlan(plan.name, plan.days, 'ai', inputs);
    const nextAvailable = addCooldownMonths(new Date()).toISOString();
    workoutEvents.emitChange();
    return {
      plan,
      next_available_at: nextAvailable,
      retries_remaining: mode === 'retry' ? 0 : 1,
      rebuild_credits: 0,
    };
  },

  async fetchWorkoutSettings(): Promise<WorkoutSettings> {
    const userId = await resolveWorkoutUserId();
    if (!userId) return localSettings;

    if (await isDeviceOffline()) {
      const cached = await readWorkoutCache<WorkoutSettings>(userId, 'settings');
      return cached ?? localSettings;
    }

    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('workout_settings')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw error;
      if (data) {
        localSettings = {
          weight_unit: data.weight_unit === 'lb' || data.weight_unit === 'lbs' ? 'lbs' : 'kg',
          rest_timer_sound: (data.rest_sound ?? data.rest_timer_sound) !== false,
          rest_timer_vibrate: (data.rest_haptics ?? data.rest_timer_vibrate) !== false,
          auto_start_rest_timer: (data.auto_start_rest ?? data.auto_start_rest_timer) !== false,
          keep_screen_awake: data.keep_screen_awake !== false,
        };
        await writeWorkoutCache(userId, 'settings', localSettings);
      }
      return localSettings;
    } catch {
      const cached = await readWorkoutCache<WorkoutSettings>(userId, 'settings');
      return cached ?? localSettings;
    }
  },

  async updateWorkoutSettings(updates: Partial<WorkoutSettings>): Promise<WorkoutSettings> {
    localSettings = { ...localSettings, ...updates };
    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) return localSettings;

    await supabase.from('workout_settings').upsert({
      user_id: authData.user.id,
      weight_unit: localSettings.weight_unit === 'lbs' ? 'lb' : 'kg',
      rest_sound: localSettings.rest_timer_sound,
      rest_haptics: localSettings.rest_timer_vibrate,
      auto_start_rest: localSettings.auto_start_rest_timer,
      keep_screen_awake: localSettings.keep_screen_awake,
      updated_at: new Date().toISOString(),
    });

    return localSettings;
  },

  async fetchActivePlan(): Promise<GeneratedWorkoutPlan | null> {
    const userId = await resolveWorkoutUserId();
    if (!userId) return null;

    if (await isDeviceOffline()) {
      return readWorkoutCache<GeneratedWorkoutPlan | null>(userId, 'active_plan');
    }

    try {
      const supabase = getSupabase();
      const { data: planData, error: planErr } = await supabase
        .from('user_workout_plans')
        .select('id, name, source, ai_inputs, status')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (planErr) throw planErr;
      if (!planData) {
        await writeWorkoutCache(userId, 'active_plan', null);
        return null;
      }

      const { data: daysData } = await supabase
        .from('plan_days')
        .select('id, weekday, is_rest, name')
        .eq('plan_id', planData.id)
        .order('weekday');

      if (!daysData || daysData.length === 0) return null;

      const dayIds = daysData.map((d) => d.id);
      const { data: exercisesData } = await supabase
        .from('plan_exercises')
        .select(
          'id, plan_day_id, exercise_id, exercise_name, position, target_sets, target_reps, target_weight_kg, rest_seconds',
        )
        .in('plan_day_id', dayIds)
        .order('position');

      const days: GeneratedPlanDay[] = daysData.map((day) => {
        const exList = (exercisesData || [])
          .filter((e) => e.plan_day_id === day.id)
          .map((e) => ({
            id: e.exercise_id || e.id,
            name: e.exercise_name,
            primary_muscle: 'general',
            equipment: 'bodyweight',
            target_sets: e.target_sets || 3,
            target_reps: e.target_reps || 10,
            target_weight_kg: e.target_weight_kg,
            rest_seconds: e.rest_seconds || 60,
            is_compound: false,
          }));

        return {
          weekday: day.weekday,
          is_rest: day.is_rest,
          name: day.name,
          exercises: exList,
          about_minutes: planData.ai_inputs?.session_minutes ?? 0,
        };
      });

      const resolved: GeneratedWorkoutPlan = {
        name: planData.name,
        source: planData.source as 'ai' | 'custom',
        ai_inputs: planData.ai_inputs,
        days,
        excluded: [],
        unmatched_limitations: [],
      };
      await writeWorkoutCache(userId, 'active_plan', resolved);
      return resolved;
    } catch {
      return readWorkoutCache<GeneratedWorkoutPlan | null>(userId, 'active_plan');
    }
  },

  async saveCustomPlan(
    name: string,
    days: GeneratedPlanDay[],
    source: 'custom' | 'ai' = 'custom',
    ai_inputs?: AiWorkoutInputs,
  ): Promise<GeneratedWorkoutPlan> {
    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) throw new Error('Not authenticated');
    const userId = authData.user.id;

    // Archive existing active plans
    await supabase
      .from('user_workout_plans')
      .update({ status: 'archived', updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('status', 'active');

    const planId = crypto.randomUUID();
    const { data: planRow, error: planError } = await supabase
      .from('user_workout_plans')
      .insert({
        id: planId,
        user_id: userId,
        name,
        source,
        ai_inputs: ai_inputs || null,
        status: 'active',
      })
      .select()
      .single();

    if (planError || !planRow) {
      throw new Error(planError?.message || 'Could not save plan');
    }

    for (const d of days) {
      const dayId = crypto.randomUUID();
      const { data: dayRow, error: dayError } = await supabase
        .from('plan_days')
        .insert({
          id: dayId,
          plan_id: planRow.id,
          user_id: userId,
          weekday: d.weekday,
          is_rest: d.is_rest,
          name: d.name,
        })
        .select()
        .single();

      if (dayError || !dayRow) continue;

      if (!d.is_rest && d.exercises.length > 0) {
        const exercisesToInsert = d.exercises.map((ex, idx) => ({
          id: crypto.randomUUID(),
          plan_day_id: dayRow.id,
          exercise_id:
            typeof ex.id === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ex.id)
              ? ex.id
              : null,
          exercise_name: ex.name,
          position: idx + 1,
          target_sets: ex.target_sets || 3,
          target_reps: ex.target_reps || 10,
          target_weight_kg: ex.target_weight_kg || null,
          rest_seconds: ex.rest_seconds || 60,
        }));

        await supabase.from('plan_exercises').insert(exercisesToInsert);
      }
    }

    return {
      name,
      source,
      ai_inputs,
      days,
      excluded: [],
      unmatched_limitations: [],
    };
  },

  async fetchActiveSession(): Promise<ActiveWorkoutSession | null> {
    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) return null;
    if (sessionOwner !== authData.user.id) inMemoryActiveSession = null;
    sessionOwner = authData.user.id;
    if (inMemoryActiveSession?.status === 'in_progress') return inMemoryActiveSession;

    deletedSets.clear();
    const { data: workout, error: workoutError } = await supabase
      .from('workouts')
      .select('id, name, local_date, status, started_at, effort, plan_day_id')
      .eq('user_id', authData.user.id)
      .eq('status', 'in_progress')
      .is('deleted_at', null)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (workoutError) throw workoutError;
    if (!workout || workout.status !== 'in_progress') return null;

    const { data: wExercises, error: exError } = await supabase
      .from('workout_exercises')
      .select(
        'id, exercise_id, exercise_name, position, target_sets, target_reps, target_weight_kg, rest_seconds',
      )
      .eq('workout_id', workout.id)
      .is('deleted_at', null)
      .order('position');

    if (exError) throw exError;
    const exerciseIds = (wExercises || []).map((e) => e.id);
    const { data: wSets, error: setsError } =
      exerciseIds.length === 0
        ? { data: [], error: null }
        : await supabase
            .from('workout_sets')
            .select(
              'id, workout_exercise_id, set_number, reps, weight_kg, completed, completed_at,set_type,is_warmup',
            )
            .in('workout_exercise_id', exerciseIds)
            .is('deleted_at', null)
            .order('set_number');

    if (setsError) throw setsError;
    const exercises: SessionExercise[] = (wExercises || []).map((we) => {
      const sets: SessionSet[] = (wSets || [])
        .filter((s) => s.workout_exercise_id === we.id)
        .map((s) => ({
          id: s.id,
          workout_exercise_id: s.workout_exercise_id,
          set_number: s.set_number,
          reps: s.reps ?? we.target_reps ?? 10,
          weight_kg: s.weight_kg ?? we.target_weight_kg ?? null,
          completed: !!s.completed,
          completed_at: s.completed_at,
          set_type: s.set_type,
          is_warmup: s.is_warmup,
        }));

      return {
        id: we.id,
        workout_id: workout.id,
        exercise_id: we.exercise_id,
        exercise_name: we.exercise_name,
        position: we.position,
        target_sets: we.target_sets || 3,
        target_reps: we.target_reps || 10,
        target_weight_kg: we.target_weight_kg,
        rest_seconds: we.rest_seconds || 60,
        sets,
      };
    });

    const savedOrigin = await readWorkoutCache<{
      workoutId: string;
      origin: ActiveWorkoutSession['programOrigin'];
    }>(authData.user.id, 'program_origin');
    inMemoryActiveSession = {
      id: workout.id,
      programOrigin: savedOrigin?.workoutId === workout.id ? savedOrigin?.origin : undefined,
      name: workout.name || 'Workout',
      local_date: workout.local_date,
      status: 'in_progress',
      started_at: workout.started_at,
      plan_day_id: workout.plan_day_id,
      exercises,
    };

    return inMemoryActiveSession;
  },

  async fetchPreviousPerformanceMap(
    exerciseNames: string[],
  ): Promise<
    Record<string, Array<{ set_number: number; weight_kg: number | null; reps: number }>>
  > {
    const result: Record<
      string,
      Array<{ set_number: number; weight_kg: number | null; reps: number }>
    > = {};
    if (exerciseNames.length === 0) return result;
    const supabase = getSupabase();
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData?.user) return result;
      const { data: prevExercises } = await supabase
        .from('workout_exercises')
        .select('id, exercise_name, workout_id, created_at')
        .eq('user_id', authData.user.id)
        .in('exercise_name', exerciseNames)
        .order('created_at', { ascending: false });

      if (!Array.isArray(prevExercises) || prevExercises.length === 0) return result;
      const latestByName = new Map<string, string>();
      for (const row of prevExercises) {
        const key = String(row.exercise_name).toLowerCase().trim();
        if (!latestByName.has(key)) latestByName.set(key, String(row.id));
      }
      const ids = Array.from(latestByName.values());
      if (ids.length === 0) return result;

      const { data: prevSets } = await supabase
        .from('workout_sets')
        .select('workout_exercise_id, set_number, reps, weight_kg, completed')
        .in('workout_exercise_id', ids)
        .order('set_number');

      if (!Array.isArray(prevSets)) return result;
      for (const [nameKey, weId] of latestByName.entries()) {
        const sets = prevSets
          .filter((s) => String(s.workout_exercise_id) === weId && s.completed !== false)
          .map((s) => ({
            set_number: Number(s.set_number ?? 1),
            weight_kg:
              s.weight_kg !== null && s.weight_kg !== undefined ? Number(s.weight_kg) : null,
            reps: Number(s.reps ?? 10),
          }));
        if (sets.length > 0) result[nameKey] = sets;
      }
    } catch {
      // non-fatal
    }
    return result;
  },

  async startEmptyWorkout(
    localDate: string,
    title = 'Empty workout',
  ): Promise<ActiveWorkoutSession> {
    return this.startSession(
      {
        weekday: 1,
        is_rest: false,
        name: title,
        exercises: [],
        about_minutes: 30,
      },
      localDate,
    );
  },

  async startSession(
    day: GeneratedPlanDay,
    localDate: string,
    programOrigin?: ActiveWorkoutSession['programOrigin'],
  ): Promise<ActiveWorkoutSession> {
    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData?.user?.id || '00000000-0000-0000-0000-000000000001';

    const prevMap = await this.fetchPreviousPerformanceMap(day.exercises.map((e) => e.name));
    const workoutId = crypto.randomUUID();
    const startedAt = new Date().toISOString();

    const sessionExercises: SessionExercise[] = day.exercises.map((ex, idx) => {
      const weId = crypto.randomUUID();
      const prevSets = prevMap[ex.name.toLowerCase().trim()] ?? [];
      const sets: SessionSet[] = [];
      for (let s = 1; s <= ex.target_sets; s++) {
        const prev = prevSets.find((p) => p.set_number === s) ?? prevSets[prevSets.length - 1];
        const prevLabel = prev ? `${prev.weight_kg ?? 0} × ${prev.reps}` : undefined;
        sets.push({
          id: crypto.randomUUID(),
          workout_exercise_id: weId,
          set_number: s,
          reps: ex.target_reps,
          weight_kg: ex.target_weight_kg ?? prev?.weight_kg ?? null,
          set_type: 'working',
          is_warmup: false,
          completed: false,
          previous_performance: prevLabel,
          previous_weight_kg: prev?.weight_kg ?? null,
          previous_reps: prev?.reps ?? null,
        });
      }
      return {
        id: weId,
        workout_id: workoutId,
        exercise_id: ex.id,
        exercise_name: ex.name,
        position: idx + 1,
        target_sets: ex.target_sets,
        target_reps: ex.target_reps,
        target_weight_kg: ex.target_weight_kg,
        rest_seconds: ex.rest_seconds,
        sets,
      };
    });

    const activeSession: ActiveWorkoutSession = {
      id: workoutId,
      name: day.name,
      local_date: localDate,
      status: 'in_progress',
      started_at: startedAt,
      programOrigin,
      exercises: sessionExercises,
    };

    if (!authData.user) throw new Error('UNAUTHENTICATED');
    await saveSessionRows(userId, activeSession);
    if (programOrigin)
      await writeWorkoutCache(userId, 'program_origin', { workoutId, origin: programOrigin });
    deletedSets.clear();
    sessionOwner = userId;
    inMemoryActiveSession = activeSession;
    return activeSession;
  },

  async addExercisesToSession(
    workoutId: string,
    catalogExercises: CatalogExercise[],
  ): Promise<SessionExercise[]> {
    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData?.user?.id || '00000000-0000-0000-0000-000000000001';
    const currentCount = inMemoryActiveSession?.exercises.length ?? 0;
    const prevMap = await this.fetchPreviousPerformanceMap(catalogExercises.map((e) => e.name));

    const added: SessionExercise[] = catalogExercises.map((catEx, i) => {
      const weId = crypto.randomUUID();
      const prevSets = prevMap[catEx.name.toLowerCase().trim()] ?? [];
      const sets: SessionSet[] = [1].map((setNum) => {
        const prev = prevSets.find((p) => p.set_number === setNum) ?? prevSets[prevSets.length - 1];
        return {
          id: crypto.randomUUID(),
          workout_exercise_id: weId,
          set_number: setNum,
          reps: 10,
          weight_kg: prev?.weight_kg ?? null,
          set_type: 'working',
          is_warmup: false,
          completed: false,
          previous_performance: prev ? `${prev.weight_kg ?? 0} × ${prev.reps}` : undefined,
          previous_weight_kg: prev?.weight_kg ?? null,
          previous_reps: prev?.reps ?? null,
        };
      });
      return {
        id: weId,
        workout_id: workoutId,
        exercise_id: catEx.id,
        exercise_name: catEx.name,
        position: currentCount + i + 1,
        target_sets: 1,
        target_reps: 10,
        target_weight_kg: null,
        rest_seconds: catEx.is_compound ? 90 : 60,
        sets,
      };
    });

    if (!authData.user || sessionOwner !== userId || inMemoryActiveSession?.id !== workoutId)
      throw new Error('INVALID_WORKOUT');
    await saveSessionRows(userId, inMemoryActiveSession, added, false);
    inMemoryActiveSession = {
      ...inMemoryActiveSession,
      exercises: [...inMemoryActiveSession.exercises, ...added],
    };
    return added;
  },

  async addSetToSessionExercise(
    workoutId: string,
    workoutExerciseId: string,
  ): Promise<SessionSet | null> {
    const ex = inMemoryActiveSession?.exercises.find((item) => item.id === workoutExerciseId);
    const lastSet = ex?.sets[ex.sets.length - 1];
    const newSet: SessionSet = {
      id: crypto.randomUUID(),
      workout_exercise_id: workoutExerciseId,
      set_number: (ex?.sets.length ?? 0) + 1,
      reps: lastSet?.reps ?? ex?.target_reps ?? 10,
      weight_kg: lastSet?.weight_kg ?? ex?.target_weight_kg ?? null,
      set_type: 'working',
      is_warmup: false,
      completed: false,
      previous_performance: lastSet?.previous_performance,
      previous_weight_kg: lastSet?.previous_weight_kg ?? null,
      previous_reps: lastSet?.previous_reps ?? null,
    };

    const session = inMemoryActiveSession;
    if (!ex || session?.id !== workoutId || !sessionOwner) return null;
    await saveSessionRows(sessionOwner, session, [{ ...ex, sets: [newSet] }], false);
    inMemoryActiveSession = {
      ...session,
      exercises: session.exercises.map((item) =>
        item.id === ex.id ? { ...item, sets: [...item.sets, newSet] } : item,
      ),
    };
    return newSet;
  },

  async deleteSessionSet(setId: string): Promise<void> {
    if (inMemoryActiveSession) {
      for (const ex of inMemoryActiveSession.exercises) {
        const before = ex.sets.length;
        ex.sets = ex.sets
          .filter((s) => s.id !== setId)
          .map((s, idx) => ({ ...s, set_number: idx + 1 }));
        if (ex.sets.length !== before) {
          deletedSets.add(setId);
          // Keep failed draft deletions for the atomic completion request.
          try {
            const { error } = await getSupabase()
              .from('workout_sets')
              .update({ deleted_at: new Date().toISOString() })
              .eq('id', setId);
            if (!error) deletedSets.delete(setId);
          } catch {
            /* retried on finish */
          }
          break;
        }
      }
    }
  },

  async tickSet(
    setId: string,
    completed: boolean,
    actualReps?: number,
    actualWeightKg?: number | null,
    setType?: WorkoutSetType,
  ): Promise<void> {
    if (inMemoryActiveSession) {
      for (const ex of inMemoryActiveSession.exercises) {
        const s = ex.sets.find((set) => set.id === setId);
        if (s) {
          s.completed = completed;
          s.completed_at = completed ? new Date().toISOString() : null;
          if (actualReps !== undefined) s.reps = actualReps;
          if (actualWeightKg !== undefined) s.weight_kg = actualWeightKg;
          if (setType !== undefined) {
            s.set_type = setType;
            s.is_warmup = setType === 'warmup';
          }
          break;
        }
      }
    }

    const supabase = getSupabase();
    try {
      const updatePayload: Record<string, unknown> = {
        completed,
        completed_at: completed ? new Date().toISOString() : null,
      };
      if (actualReps !== undefined) updatePayload.reps = actualReps;
      if (actualWeightKg !== undefined) updatePayload.weight_kg = actualWeightKg;
      if (setType !== undefined) {
        updatePayload.set_type = setType;
        updatePayload.is_warmup = setType === 'warmup';
      }
      await supabase.from('workout_sets').update(updatePayload).eq('id', setId);
    } catch {
      // offline resilience
    }
  },

  async finishSession(
    workoutId: string,
    effort: number,
    _useWeightsNextTime: boolean,
    timeRange?: { started_at: string; ended_at: string },
  ): Promise<void> {
    const active = inMemoryActiveSession;
    if (!active || active.id !== workoutId || !sessionOwner) throw new Error('INVALID_WORKOUT');
    const completed: ActiveWorkoutSession = {
      ...active,
      ...(timeRange ?? { ended_at: new Date().toISOString() }),
      status: 'completed',
      effort,
    };
    // Retry uses the same client UUIDs. A failure keeps the draft open.
    await saveSessionRows(sessionOwner, completed);
    inMemoryActiveSession = null;
    workoutEvents.emitChange();
    for (const ex of completed.exercises) {
      for (const set of ex.sets) {
        if (set.completed && set.weight_kg && set.weight_kg > 0) {
          await this.recordPersonalBest(
            ex.exercise_name,
            set.weight_kg,
            set.reps,
            ex.exercise_id,
          ).catch(() => undefined);
        }
      }
    }
  },

  async logCompletedStrengthExercise(
    exerciseName: string,
    setsCount: number,
    reps: number,
    weightKg: number | null,
    localDate: string,
  ): Promise<void> {
    const resolvedUserId = await resolveWorkoutUserId();
    const userId = resolvedUserId || 'guest-user';
    if (await isDeviceOffline()) {
      const [{ getDb }, { logWorkoutExercise }] = await Promise.all([
        import('@/db'),
        import('./workoutLogService'),
      ]);
      const db = await getDb();
      const setList = Array.from({ length: Math.max(1, setsCount) }, () => ({
        reps: Math.max(1, reps),
        weightKg: Math.max(0, weightKg ?? 0),
      }));
      await logWorkoutExercise(db, {
        userId,
        localDate,
        exerciseName,
        durationMinutes: Math.max(5, setsCount * 2),
        sets: setList,
      });
      const offlineSession: ActiveWorkoutSession = {
        id: crypto.randomUUID(),
        name: exerciseName,
        local_date: localDate,
        status: 'completed',
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        effort: 3,
        exercises: [],
      };
      inMemoryCompletedSessions.unshift(offlineSession);
      if (resolvedUserId) {
        const cached = await readWorkoutCache<{
          workouts: ActiveWorkoutSession[];
          activities: ActivityLogItem[];
        }>(resolvedUserId, 'history');
        await writeWorkoutCache(resolvedUserId, 'history', {
          workouts: [offlineSession, ...(cached?.workouts ?? [])],
          activities: cached?.activities ?? [],
        });
      }
      workoutEvents.emitChange();
      return;
    }

    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    const activeUserId = authData?.user?.id || '00000000-0000-0000-0000-000000000001';
    const workoutId = crypto.randomUUID();
    const weId = crypto.randomUUID();
    const now = new Date().toISOString();

    const sets: SessionSet[] = [];
    for (let i = 1; i <= setsCount; i++) {
      sets.push({
        id: crypto.randomUUID(),
        workout_exercise_id: weId,
        set_number: i,
        reps,
        weight_kg: weightKg,
        completed: true,
        completed_at: now,
      });
    }

    const completedSession: ActiveWorkoutSession = {
      id: workoutId,
      name: exerciseName,
      local_date: localDate,
      status: 'completed',
      started_at: now,
      ended_at: now,
      effort: 3,
      exercises: [
        {
          id: weId,
          workout_id: workoutId,
          exercise_id: null,
          exercise_name: exerciseName,
          position: 1,
          target_sets: setsCount,
          target_reps: reps,
          target_weight_kg: weightKg,
          rest_seconds: 60,
          sets,
        },
      ],
    };

    inMemoryCompletedSessions.unshift(completedSession);
    inMemoryActiveSession = null;

    try {
      if (authData?.user) {
        await supabase.from('workouts').insert({
          id: workoutId,
          user_id: activeUserId,
          type: 'strength',
          name: exerciseName,
          local_date: localDate,
          status: 'completed',
          start_time: now,
          started_at: now,
          ended_at: now,
          duration_minutes: Math.max(5, setsCount * 2),
          effort: 'good',
        });

        await supabase.from('workout_exercises').insert({
          id: weId,
          workout_id: workoutId,
          user_id: activeUserId,
          exercise_name: exerciseName,
          position: 1,
          order_in_workout: 1,
          target_sets: setsCount,
          target_reps: reps,
          target_weight_kg: weightKg,
          rest_seconds: 60,
        });

        const setsToInsert = sets.map((s) => ({
          id: s.id,
          workout_exercise_id: weId,
          workout_id: workoutId,
          user_id: activeUserId,
          set_number: s.set_number,
          reps: s.reps,
          weight_kg: s.weight_kg,
          completed: true,
          completed_at: now,
        }));
        await supabase.from('workout_sets').insert(setsToInsert);

        if (weightKg && weightKg > 0) {
          await this.recordPersonalBest(exerciseName, weightKg, reps);
        }
      }
    } catch {
      // offline fallback - already safely retained in inMemoryCompletedSessions
    }
  },

  async discardSession(workoutId: string): Promise<void> {
    const { data, error } = await getSupabase()
      .from('workouts')
      .update({ status: 'discarded', deleted_at: new Date().toISOString() })
      .eq('id', workoutId)
      .select('id')
      .single();
    if (error || !data) throw error ?? new Error('INVALID_WORKOUT');
    if (inMemoryActiveSession?.id === workoutId) inMemoryActiveSession = null;
  },

  async recordPersonalBest(
    exerciseName: string,
    weightKg: number,
    reps: number,
    exerciseId?: string | null,
  ): Promise<void> {
    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) return;

    let resolvedId =
      exerciseId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(exerciseId)
        ? exerciseId
        : null;
    if (!resolvedId) {
      const cat = EXERCISE_CATALOG.find(
        (c) => c.name.toLowerCase().trim() === exerciseName.toLowerCase().trim(),
      );
      if (cat && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cat.id)) {
        resolvedId = cat.id;
      } else {
        try {
          const { data: exRows } = await supabase
            .from('exercises')
            .select('id, name')
            .eq('name', exerciseName);
          if (Array.isArray(exRows) && exRows[0]?.id) {
            resolvedId = String(exRows[0].id);
          }
        } catch {
          // non-fatal
        }
      }
    }
    if (!resolvedId) return;

    const { data: existing } = await supabase
      .from('personal_bests')
      .select('exercise_id, best_weight_kg, best_reps')
      .eq('user_id', authData.user.id)
      .eq('exercise_id', resolvedId)
      .maybeSingle();

    const currentBest = Number(existing?.best_weight_kg ?? 0);
    if (!existing || weightKg > currentBest) {
      await supabase.from('personal_bests').upsert({
        user_id: authData.user.id,
        exercise_id: resolvedId,
        best_weight_kg: weightKg,
        best_reps: reps,
        achieved_at: new Date().toISOString(),
      });
    }
  },

  async fetchPersonalBests(): Promise<PersonalBestItem[]> {
    const userId = await resolveWorkoutUserId();
    if (!userId) return [];

    if (await isDeviceOffline()) {
      return (await readWorkoutCache<PersonalBestItem[]>(userId, 'pbs')) ?? [];
    }

    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('personal_bests')
        .select('exercise_id, best_weight_kg, best_reps, achieved_at')
        .eq('user_id', userId)
        .order('achieved_at', { ascending: false });

      if (error) throw error;
      const rows = Array.isArray(data) ? data : [];
      const byId = new Map<string, string>();
      for (const c of EXERCISE_CATALOG) {
        byId.set(c.id, c.name);
      }

      const missingIds = rows.map((r) => String(r.exercise_id)).filter((id) => !byId.has(id));
      if (missingIds.length > 0) {
        try {
          const { data: exRows } = await supabase
            .from('exercises')
            .select('id, name')
            .in('id', missingIds);
          if (Array.isArray(exRows)) {
            for (const ex of exRows) {
              byId.set(String(ex.id), String(ex.name));
            }
          }
        } catch {
          // non-fatal
        }
      }

      const mapped = rows.map((r) => ({
        exercise_name: byId.get(String(r.exercise_id)) ?? 'Exercise',
        weight_kg: Number(r.best_weight_kg ?? 0),
        reps: Number(r.best_reps ?? 0),
        achieved_at: String(r.achieved_at ?? new Date().toISOString()),
      }));
      await writeWorkoutCache(userId, 'pbs', mapped);
      return mapped;
    } catch {
      return (await readWorkoutCache<PersonalBestItem[]>(userId, 'pbs')) ?? [];
    }
  },

  async fetchUserCustomExercises(): Promise<CatalogExercise[]> {
    const supabase = getSupabase();
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData?.user) return [];
      const { data } = await supabase
        .from('exercises')
        .select('id, name, muscle_group, equipment')
        .eq('owner_id', authData.user.id)
        .order('name');
      if (!Array.isArray(data)) return [];
      return data.map((row) => ({
        id: String(row.id),
        name: String(row.name),
        primary_muscle: String(row.muscle_group || 'other'),
        equipment: String(row.equipment || 'bodyweight'),
        level_min: 'beginner' as const,
        is_compound: true,
      }));
    } catch {
      return [];
    }
  },

  async createCustomExercise(input: {
    name: string;
    muscle_group: string;
    equipment: string;
  }): Promise<CatalogExercise> {
    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    const cleanName = input.name.trim();
    if (!cleanName) throw new Error('Exercise name is required.');
    const allowedMuscles = [
      'chest',
      'back',
      'legs',
      'shoulders',
      'arms',
      'core',
      'full_body',
      'cardio',
      'other',
    ];
    const allowedEquip = [
      'barbell',
      'dumbbell',
      'cable',
      'machine',
      'bodyweight',
      'kettlebell',
      'band',
      'other',
      'none',
    ];
    const muscleGroup = allowedMuscles.includes(input.muscle_group) ? input.muscle_group : 'other';
    const equipment = allowedEquip.includes(input.equipment) ? input.equipment : 'other';
    const id = crypto.randomUUID();
    if (authData?.user) {
      const { error } = await supabase.from('exercises').insert({
        id,
        name: cleanName,
        muscle_group: muscleGroup,
        equipment,
        type: 'strength',
        owner_id: authData.user.id,
      });
      if (error) throw new Error(error.message || 'Could not save exercise.');
    }
    return {
      id,
      name: cleanName,
      primary_muscle: muscleGroup,
      equipment,
      level_min: 'beginner',
      is_compound: true,
    };
  },

  async logActivity(
    activityName: string,
    durationMinutes: number,
    localDate: string,
    caloriesBurned?: number,
    notes?: string,
  ): Promise<ActivityLogItem> {
    const supabase = getSupabase();
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData?.user?.id || '00000000-0000-0000-0000-000000000001';
    const actId = crypto.randomUUID();

    const item: ActivityLogItem = {
      id: actId,
      user_id: userId,
      activity_name: activityName,
      duration_minutes: durationMinutes,
      calories_burned: caloriesBurned || null,
      local_date: localDate,
      notes: notes || null,
      created_at: new Date().toISOString(),
    };

    try {
      if (authData?.user) {
        await supabase.from('activity_logs').insert({
          id: actId,
          user_id: userId,
          name: activityName,
          local_date: localDate,
          sets: [],
        });
      }
    } catch {
      // resilience
    }
    return item;
  },

  async deleteActivity(id: string): Promise<void> {
    const supabase = getSupabase();
    try {
      await supabase.from('activity_logs').delete().eq('id', id);
    } catch {
      // resilience
    }
  },

  async fetchHistory(
    filter: 'all' | 'workouts' | 'activities',
    date?: string,
  ): Promise<{
    workouts: ActiveWorkoutSession[];
    activities: ActivityLogItem[];
  }> {
    const userId = await resolveWorkoutUserId();
    let remoteWorkouts: ActiveWorkoutSession[] = [];
    let remoteActivities: ActivityLogItem[] = [];

    if (userId) {
      if (await isDeviceOffline()) {
        const cached = await readWorkoutCache<{
          workouts: ActiveWorkoutSession[];
          activities: ActivityLogItem[];
        }>(userId, 'history');
        if (cached) {
          remoteWorkouts = cached.workouts;
          remoteActivities = date
            ? cached.activities.filter((a) => a.local_date === date)
            : cached.activities;
        }
      } else {
        try {
          const supabase = getSupabase();
          let wQuery = supabase
            .from('workouts')
            .select('id, name, local_date, status, started_at, ended_at, effort')
            .eq('user_id', userId)
            .eq('status', 'completed')
            .order('local_date', { ascending: false });

          let aQuery = supabase
            .from('activity_logs')
            .select('id, user_id, name, local_date, created_at')
            .eq('user_id', userId)
            .order('local_date', { ascending: false });

          if (date) {
            wQuery = wQuery.eq('local_date', date);
            aQuery = aQuery.eq('local_date', date);
          }

          const [{ data: workouts, error: wErr }, { data: activities, error: aErr }] =
            await Promise.all([
              filter === 'activities' ? Promise.resolve({ data: [], error: null }) : wQuery,
              filter === 'workouts' ? Promise.resolve({ data: [], error: null }) : aQuery,
            ]);

          if (wErr && aErr) throw wErr;

          remoteWorkouts = (workouts || []).map((w) => ({
            id: w.id,
            name: w.name || 'Workout',
            local_date: w.local_date,
            status: w.status,
            started_at: w.started_at,
            ended_at: w.ended_at,
            effort: w.effort,
            exercises: [],
          }));

          remoteActivities = (activities || []).map((a) => ({
            id: a.id,
            user_id: a.user_id,
            activity_name: a.name || 'Activity',
            duration_minutes: 30,
            calories_burned: null,
            local_date: a.local_date,
            notes: null,
            created_at: a.created_at,
          }));

          if (!date && filter === 'all') {
            await writeWorkoutCache(userId, 'history', {
              workouts: remoteWorkouts,
              activities: remoteActivities,
            });
          }
        } catch {
          const cached = await readWorkoutCache<{
            workouts: ActiveWorkoutSession[];
            activities: ActivityLogItem[];
          }>(userId, 'history');
          if (cached) {
            remoteWorkouts = cached.workouts;
            remoteActivities = date
              ? cached.activities.filter((a) => a.local_date === date)
              : cached.activities;
          }
        }
      }
    }

    const seenIds = new Set<string>();
    const combinedWorkouts: ActiveWorkoutSession[] = [];

    for (const w of [...inMemoryCompletedSessions, ...remoteWorkouts]) {
      if (!seenIds.has(w.id)) {
        if (!date || w.local_date === date) {
          seenIds.add(w.id);
          combinedWorkouts.push(w);
        }
      }
    }

    return {
      workouts: filter === 'activities' ? [] : combinedWorkouts,
      activities: filter === 'workouts' ? [] : remoteActivities,
    };
  },
};
