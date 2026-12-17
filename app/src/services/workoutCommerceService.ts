import { Platform } from 'react-native';
import {
  WORKOUT_PROGRAMS_SEED,
  REBUILD_PACK_OFFER,
  calculateProgramPriceMinor,
  type ProgramEnrollment,
  type WorkoutProgramDefinition,
} from '@calipartner/core';
import { getLocale, t } from '@/i18n';
import { isDirectApk } from '@/lib/directApk';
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
        'id, slug, title, subtitle, category, weeks_count, days_per_week, total_workouts, price_inr, price_usd, pro_discount_pct, store_product_id, version, accent_grid',
      )
      .eq('is_active', true)
      .order('sort_order');
    if (Array.isArray(progRows) && progRows.length) {
      rows = progRows.map((r) => ({
        id: r.id,
        slug: r.slug,
        title: r.title,
        subtitle: r.subtitle,
        category: r.category,
        weeks_count: r.weeks_count,
        days_per_week: r.days_per_week,
        total_workouts: r.total_workouts,
        price_inr: r.price_inr,
        price_usd: r.price_usd,
        pro_discount_pct: r.pro_discount_pct,
        store_product_id: r.store_product_id,
        version: r.version,
        accent_grid: Array.isArray(r.accent_grid) ? r.accent_grid : [],
        days: [],
      }));
    }
    if (userId) {
      const { data: unlockRows } = await supabase
        .from('user_program_unlocks')
        .select('program_id, source')
        .eq('user_id', userId)
        .is('revoked_at', null);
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
  if (Platform.OS === 'web' || isDirectApk()) {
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
  if (data?.unlocked !== true) throw new Error(t('workoutsV1.unlockError'));
  return { unlocked: true };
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

function readEnrollment(value: unknown, userId: string, programId?: string): ProgramEnrollment {
  const row = value as ProgramEnrollment | null;
  if (
    !row?.id ||
    row.user_id !== userId ||
    (programId && programId !== row.program_id) ||
    !row.program_snapshot?.phases?.length ||
    row.program_snapshot.id !== row.program_id ||
    !Array.isArray(row.completed_session_keys)
  )
    throw new Error(t('workoutsV1.programLoadFailed'));
  return row;
}

export async function fetchProgramEnrollments(userId?: string): Promise<ProgramEnrollment[]> {
  if (!userId) return [];
  const { data, error } = await getSupabase()
    .from('user_program_enrollments')
    .select(
      'id, user_id, program_id, program_version, program_snapshot, started_at, completed_session_keys, current_week, status, updated_at',
    )
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error || !Array.isArray(data)) throw new Error(t('workoutsV1.programLoadFailed'));
  return data.map((row) => readEnrollment(row, userId));
}

export async function startProgramEnrollment(
  program: WorkoutProgramWithUnlock,
  startedAt?: string,
  userId?: string,
): Promise<ProgramEnrollment> {
  if (!userId || !program.unlocked) throw new Error(t('workoutsV1.unlockError'));
  const { data, error } = await getSupabase().rpc('start_program_enrollment', {
    p_id: generateClientUuid(),
    p_program_id: program.id,
    p_started_at: startedAt ?? null,
  });
  if (error) throw new Error(t('workoutsV1.programLoadFailed'));
  return readEnrollment(data, userId, program.id);
}

export async function completeProgramSession(
  programId: string,
  sessionKey: string,
  currentWeek: number,
  completed = false,
  userId?: string,
): Promise<ProgramEnrollment> {
  if (!userId) throw new Error(t('workoutsV1.programLoadFailed'));
  const { data, error } = await getSupabase().rpc('complete_program_session', {
    p_program_id: programId,
    p_session_key: sessionKey,
    p_current_week: currentWeek,
    p_completed: completed,
  });
  if (error) throw new Error(t('workoutsV1.programUpdateFailed'));
  const saved = readEnrollment(data, userId, programId);
  if (!saved.completed_session_keys.includes(sessionKey))
    throw new Error(t('workoutsV1.programUpdateFailed'));
  return saved;
}
