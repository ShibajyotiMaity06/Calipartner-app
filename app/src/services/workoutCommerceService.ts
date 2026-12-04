import { Platform } from 'react-native';
import {
  WORKOUT_PROGRAMS_SEED,
  REBUILD_PACK_OFFER,
  calculateProgramPriceMinor,
  type ProgramEnrollment,
  type StructuredWorkoutProgram,
  type WorkoutProgramDefinition,
} from '@calipartner/core';
import { getLocale, t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import { generateClientUuid } from './foodService';
import { navigateToCheckout } from './dodoService';
import { loadRazorpay } from './webBillingService';

export interface WorkoutProgramWithUnlock extends WorkoutProgramDefinition {
  unlocked: boolean;
  unlocked_source: string | null;
}

export interface WorkoutCommerceProgramQuote {
  id: string;
  title: string;
  currency: 'INR' | 'USD';
  base_amount: number;
  amount: number;
  pro_free_eligible: boolean;
  pro_discount_pct: number;
  product_id: string;
}

export interface WorkoutCommerceCompanionQuote {
  id: 'marlo' | 'bean';
  title: string;
  currency: 'INR' | 'USD';
  amount: number;
  product_id: string;
}

export interface WorkoutCommerceCatalog {
  provider: 'dodo' | 'razorpay';
  currency: 'INR' | 'USD';
  is_pro: boolean;
  free_program_available: boolean;
  rebuild_pack: {
    id: string;
    count: number;
    currency: 'INR' | 'USD';
    amount: number;
    product_id: string;
  };
  programs: WorkoutCommerceProgramQuote[];
  companions?: WorkoutCommerceCompanionQuote[];
}

function inferDefaultCurrency(): 'INR' | 'USD' {
  const locale = getLocale().toLowerCase();
  if (locale === 'hi' || locale.includes('in')) return 'INR';
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    if (resolved.includes('Kolkata') || resolved.includes('Calcutta')) return 'INR';
  } catch {
    // non-fatal
  }
  return 'USD';
}

export async function fetchWorkoutPrograms(userId?: string): Promise<WorkoutProgramWithUnlock[]> {
  const supabase = getSupabase();
  let rows: WorkoutProgramDefinition[] = [...WORKOUT_PROGRAMS_SEED];
  const unlockedById = new Map<string, string>();

  try {
    const { data: progRows } = await supabase
      .from('workout_programs')
      .select(
        'id, slug, title, subtitle, category, weeks_count, days_per_week, total_workouts, price_inr, price_usd, pro_discount_pct, store_product_id, version, accent_grid, days_payload, program_payload',
      )
      .eq('is_active', true)
      .order('sort_order');

    if (Array.isArray(progRows) && progRows.length > 0) {
      rows = progRows.map((row) => {
        const id = String(row.id);
        const seedFallback = WORKOUT_PROGRAMS_SEED.find((s) => s.id === id);
        const payload =
          row.program_payload && typeof row.program_payload === 'object'
            ? (row.program_payload as Partial<StructuredWorkoutProgram>)
            : null;
        return {
          id,
          version: Number(row.version ?? payload?.version ?? seedFallback?.version ?? 1),
          slug: String(row.slug),
          title: String(row.title),
          subtitle: String(row.subtitle),
          tagline: payload?.tagline ?? seedFallback?.tagline,
          category: String(row.category),
          level: payload?.level ?? seedFallback?.level,
          goal_tags: payload?.goal_tags ?? seedFallback?.goal_tags,
          equipment_options: payload?.equipment_options ?? seedFallback?.equipment_options,
          weeks_count: Number(
            row.weeks_count ?? payload?.duration_weeks ?? seedFallback?.weeks_count ?? 8,
          ),
          days_per_week: Number(
            row.days_per_week ?? payload?.days_per_week ?? seedFallback?.days_per_week ?? 4,
          ),
          total_workouts: Number(row.total_workouts ?? seedFallback?.total_workouts ?? 32),
          price_inr: Number(row.price_inr ?? seedFallback?.price_inr ?? 19900),
          price_usd: Number(row.price_usd ?? seedFallback?.price_usd ?? 400),
          pro_discount_pct: Number(row.pro_discount_pct ?? seedFallback?.pro_discount_pct ?? 30),
          store_product_id: row.store_product_id ? String(row.store_product_id) : null,
          weekly_schedule: payload?.weekly_schedule ?? seedFallback?.weekly_schedule,
          nutrition_note: payload?.nutrition_note ?? seedFallback?.nutrition_note,
          phases: payload?.phases ?? seedFallback?.phases,
          accent_grid: Array.isArray(row.accent_grid)
            ? (row.accent_grid as number[])
            : (seedFallback?.accent_grid ?? [1, 1, 0, 1, 1, 1]),
          days:
            Array.isArray(row.days_payload) && row.days_payload.length > 0
              ? (row.days_payload as WorkoutProgramDefinition['days'])
              : (seedFallback?.days ?? []),
        };
      });
    }

    if (userId) {
      const { data: unlockRows } = await supabase
        .from('user_program_unlocks')
        .select('program_id, source')
        .eq('user_id', userId);
      if (Array.isArray(unlockRows)) {
        for (const u of unlockRows) {
          unlockedById.set(String(u.program_id), String(u.source ?? 'unlocked'));
        }
      }
    }
  } catch {
    // Offline fallback uses WORKOUT_PROGRAMS_SEED cleanly
  }

  return rows.map((prog) => ({
    ...prog,
    unlocked: unlockedById.has(prog.id),
    unlocked_source: unlockedById.get(prog.id) ?? null,
  }));
}

export async function fetchWorkoutCommerceCatalog(options: {
  isPro: boolean;
  freeProgramAvailable: boolean;
}): Promise<WorkoutCommerceCatalog> {
  const supabase = getSupabase();
  if (Platform.OS === 'web') {
    try {
      const { data, error } = await supabase.functions.invoke<WorkoutCommerceCatalog>(
        'workout-commerce-checkout',
        { body: { action: 'catalog' } },
      );
      if (!error && data && Array.isArray(data.programs)) {
        return data;
      }
    } catch {
      // Fallback below
    }
  }

  const currency = inferDefaultCurrency();
  return {
    provider: currency === 'INR' ? 'razorpay' : 'dodo',
    currency,
    is_pro: options.isPro,
    free_program_available: options.isPro && options.freeProgramAvailable,
    rebuild_pack: {
      id: REBUILD_PACK_OFFER.id,
      count: REBUILD_PACK_OFFER.rebuildsCount,
      currency,
      amount:
        currency === 'INR' ? REBUILD_PACK_OFFER.priceInrMinor : REBUILD_PACK_OFFER.priceUsdMinor,
      product_id: REBUILD_PACK_OFFER.storeProductId,
    },
    programs: WORKOUT_PROGRAMS_SEED.map((p) => {
      const base = currency === 'INR' ? p.price_inr : p.price_usd;
      return {
        id: p.id,
        title: p.title,
        currency,
        base_amount: base,
        amount: calculateProgramPriceMinor(
          base,
          options.isPro,
          p.pro_discount_pct,
          options.isPro && options.freeProgramAvailable,
        ),
        pro_free_eligible: options.isPro && options.freeProgramAvailable,
        pro_discount_pct: p.pro_discount_pct,
        product_id: p.store_product_id ?? `program_${p.id}`,
      };
    }),
    companions: [
      {
        id: 'marlo',
        title: 'Marlo',
        currency,
        amount: currency === 'INR' ? 19900 : 400,
        product_id: 'companion_marlo',
      },
      {
        id: 'bean',
        title: 'Bean',
        currency,
        amount: currency === 'INR' ? 19900 : 400,
        product_id: 'companion_bean',
      },
    ],
  };
}

export async function claimProFreeProgram(programId: string): Promise<{ unlocked: boolean }> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('claim_pro_free_program', {
    p_id: generateClientUuid(),
    p_program_id: programId,
  });
  if (error) {
    throw new Error(error.message || t('workoutsV1.unlockError'));
  }
  return { unlocked: Boolean(data?.unlocked ?? true) };
}

export async function getWorkoutCommerceOrderStatus(requestId: string): Promise<string> {
  const { data, error } = await getSupabase().functions.invoke<{ state?: string }>(
    'workout-commerce-checkout',
    { body: { action: 'status', request_id: requestId } },
  );
  if (error || !data?.state) throw new Error(t('workoutsV1.unlockError'));
  return data.state;
}

export async function startWorkoutCommerceCheckout(input: {
  kind: 'rebuild_pack_3' | 'program_unlock' | 'companion_unlock';
  targetId: string;
  amount: number;
  currency: 'INR' | 'USD';
  provider: 'razorpay' | 'dodo';
  requestId: string;
}): Promise<'redirected' | 'pending' | 'cancelled' | 'paid' | 'refunded'> {
  if (Platform.OS !== 'web') {
    throw new Error(t('workoutsV1.nativeStorePurchaseHint'));
  }

  let Checkout: Awaited<ReturnType<typeof loadRazorpay>> | undefined;
  let fallback = false;
  if (input.provider === 'razorpay') {
    try {
      Checkout = await loadRazorpay();
    } catch {
      fallback = true;
    }
  }

  const { data, error } = await getSupabase().functions.invoke('workout-commerce-checkout', {
    body: {
      action: 'checkout',
      request_id: input.requestId,
      kind: input.kind,
      target_id: input.targetId,
      amount: input.amount,
      currency: input.currency,
      dodo_fallback: fallback,
    },
  });

  if (error || data?.error) {
    throw new Error(typeof data?.error === 'string' ? data.error : t('workoutsV1.unlockError'));
  }

  if (data.state === 'paid' || data.state === 'refunded') return data.state;

  if (data.provider === 'dodo') {
    const url = new URL(String(data.checkout_url));
    if (
      url.protocol !== 'https:' ||
      !['checkout.dodopayments.com', 'test.checkout.dodopayments.com'].includes(url.hostname)
    ) {
      throw new Error(t('workoutsV1.unlockError'));
    }
    navigateToCheckout(url.href);
    return 'redirected';
  }

  if (
    !Checkout ||
    data.provider !== 'razorpay' ||
    typeof data.order_id !== 'string' ||
    typeof data.key_id !== 'string'
  ) {
    throw new Error(t('workoutsV1.unlockError'));
  }

  return new Promise((resolve) => {
    let submitted = false;
    const checkout = new Checkout!({
      key: data.key_id,
      order_id: data.order_id,
      amount: data.amount,
      currency: data.currency,
      name: 'CaliPartner',
      prefill: { email: data.email ?? '' },
      handler: () => {
        submitted = true;
        resolve('pending');
      },
      modal: {
        ondismiss: () => {
          if (!submitted) resolve('cancelled');
        },
      },
    });
    checkout.open();
  });
}

const localEnrollments = new Map<string, ProgramEnrollment>();

function toStructuredSnapshot(prog: WorkoutProgramWithUnlock): StructuredWorkoutProgram {
  return {
    id: prog.id,
    version: prog.version ?? 1,
    title: prog.title,
    tagline: prog.tagline ?? prog.subtitle,
    duration_weeks: prog.weeks_count,
    days_per_week: prog.days_per_week,
    level: prog.level ?? 'Intermediate',
    goal_tags: prog.goal_tags ?? [prog.category.toLowerCase()],
    equipment_options: prog.equipment_options ?? ['gym'],
    price_inr: Math.round(prog.price_inr / 100),
    price_usd: Math.round(prog.price_usd / 100),
    weekly_schedule:
      prog.weekly_schedule ?? Array.from({ length: 7 }, (_, i) => prog.days[i]?.name ?? 'Rest'),
    nutrition_note: prog.nutrition_note,
    phases: prog.phases ?? [
      {
        name: 'Program block',
        weeks: `1-${prog.weeks_count}`,
        focus: prog.subtitle,
        progression_rule: 'Add weight or reps gradually each week.',
        day_templates: prog.days
          .filter((d) => !d.is_rest)
          .map((d) => ({
            day_label: d.name,
            duration_min: d.about_minutes || 40,
            exercises: d.exercises.map((e) => ({
              name: e.name,
              sets: e.target_sets,
              reps: e.target_reps,
              rest_sec: e.rest_seconds,
            })),
          })),
      },
    ],
  };
}

export async function fetchProgramEnrollments(userId?: string): Promise<ProgramEnrollment[]> {
  if (!userId) return Array.from(localEnrollments.values());
  try {
    const { data, error } = await getSupabase()
      .from('user_program_enrollments')
      .select(
        'id, user_id, program_id, program_version, program_snapshot, started_at, completed_session_keys, current_week, status, updated_at',
      )
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });
    if (!error && Array.isArray(data)) {
      const parsed = data.map((row) => ({
        id: String(row.id),
        user_id: String(row.user_id),
        program_id: String(row.program_id),
        program_version: Number(row.program_version ?? 1),
        program_snapshot: row.program_snapshot as StructuredWorkoutProgram,
        started_at: String(row.started_at),
        completed_session_keys: Array.isArray(row.completed_session_keys)
          ? (row.completed_session_keys as string[])
          : [],
        current_week: Number(row.current_week ?? 1),
        status: (row.status as ProgramEnrollment['status']) ?? 'active',
        updated_at: String(row.updated_at ?? new Date().toISOString()),
      }));
      for (const e of parsed) localEnrollments.set(e.program_id, e);
      return parsed;
    }
  } catch {
    // Fallback to cached local enrollments
  }
  return Array.from(localEnrollments.values());
}

export async function startProgramEnrollment(
  program: WorkoutProgramWithUnlock,
  startedAt?: string,
  userId?: string,
): Promise<ProgramEnrollment> {
  const existing = localEnrollments.get(program.id);
  const startDate = startedAt ?? new Date().toISOString().slice(0, 10);

  if (userId) {
    try {
      const { data, error } = await getSupabase().rpc('start_program_enrollment', {
        p_id: generateClientUuid(),
        p_program_id: program.id,
        p_started_at: startDate,
      });
      if (!error && data && typeof data === 'object') {
        const row = data as Record<string, unknown>;
        const enrollment: ProgramEnrollment = {
          id: String(row.id ?? generateClientUuid()),
          user_id: String(row.user_id ?? userId),
          program_id: String(row.program_id ?? program.id),
          program_version: Number(row.program_version ?? program.version ?? 1),
          program_snapshot:
            (row.program_snapshot as StructuredWorkoutProgram) ?? toStructuredSnapshot(program),
          started_at: String(row.started_at ?? startDate),
          completed_session_keys: Array.isArray(row.completed_session_keys)
            ? (row.completed_session_keys as string[])
            : [],
          current_week: Number(row.current_week ?? 1),
          status: (row.status as ProgramEnrollment['status']) ?? 'active',
          updated_at: String(row.updated_at ?? new Date().toISOString()),
        };
        localEnrollments.set(program.id, enrollment);
        return enrollment;
      }
    } catch {
      // Fallback below when offline or mock client omits RPC
    }
  }

  if (existing) return existing;
  const fallback: ProgramEnrollment = {
    id: generateClientUuid(),
    user_id: userId ?? 'guest',
    program_id: program.id,
    program_version: program.version ?? 1,
    program_snapshot: toStructuredSnapshot(program),
    started_at: startDate,
    completed_session_keys: [],
    current_week: 1,
    status: 'active',
    updated_at: new Date().toISOString(),
  };
  localEnrollments.set(program.id, fallback);
  return fallback;
}

export async function completeProgramSession(
  programId: string,
  sessionKey: string,
  currentWeek: number,
  completed: boolean = false,
  userId?: string,
): Promise<ProgramEnrollment | null> {
  if (userId) {
    try {
      const { data, error } = await getSupabase().rpc('complete_program_session', {
        p_program_id: programId,
        p_session_key: sessionKey,
        p_current_week: currentWeek,
        p_completed: completed,
      });
      if (!error && data && typeof data === 'object') {
        const row = data as Record<string, unknown>;
        const updated: ProgramEnrollment = {
          id: String(row.id),
          user_id: String(row.user_id ?? userId),
          program_id: String(row.program_id ?? programId),
          program_version: Number(row.program_version ?? 1),
          program_snapshot: row.program_snapshot as StructuredWorkoutProgram,
          started_at: String(row.started_at),
          completed_session_keys: Array.isArray(row.completed_session_keys)
            ? (row.completed_session_keys as string[])
            : [],
          current_week: Number(row.current_week ?? currentWeek),
          status:
            (row.status as ProgramEnrollment['status']) ?? (completed ? 'completed' : 'active'),
          updated_at: String(row.updated_at ?? new Date().toISOString()),
        };
        localEnrollments.set(programId, updated);
        return updated;
      }
    } catch {
      // Fallback to local state
    }
  }

  const prev = localEnrollments.get(programId);
  if (!prev) return null;
  const keys = prev.completed_session_keys.includes(sessionKey)
    ? prev.completed_session_keys
    : [...prev.completed_session_keys, sessionKey];
  const next: ProgramEnrollment = {
    ...prev,
    completed_session_keys: keys,
    current_week: Math.max(prev.current_week, currentWeek),
    status: completed ? 'completed' : 'active',
    updated_at: new Date().toISOString(),
  };
  localEnrollments.set(programId, next);
  return next;
}
