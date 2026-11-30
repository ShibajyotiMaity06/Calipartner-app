import { Platform } from 'react-native';
import {
  WORKOUT_PROGRAMS_SEED,
  REBUILD_PACK_OFFER,
  calculateProgramPriceMinor,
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
        'id, slug, title, subtitle, category, weeks_count, days_per_week, total_workouts, price_inr, price_usd, pro_discount_pct, store_product_id, accent_grid, days_payload',
      )
      .eq('is_active', true)
      .order('sort_order');

    if (Array.isArray(progRows) && progRows.length > 0) {
      rows = progRows.map((row) => ({
        id: String(row.id),
        slug: String(row.slug),
        title: String(row.title),
        subtitle: String(row.subtitle),
        category: String(row.category),
        weeks_count: Number(row.weeks_count ?? 8),
        days_per_week: Number(row.days_per_week ?? 3),
        total_workouts: Number(row.total_workouts ?? 24),
        price_inr: Number(row.price_inr ?? 19900),
        price_usd: Number(row.price_usd ?? 299),
        pro_discount_pct: Number(row.pro_discount_pct ?? 30),
        store_product_id: row.store_product_id ? String(row.store_product_id) : null,
        accent_grid: Array.isArray(row.accent_grid)
          ? (row.accent_grid as number[])
          : [1, 1, 0, 1, 0, 0],
        days: Array.isArray(row.days_payload)
          ? (row.days_payload as WorkoutProgramDefinition['days'])
          : [],
      }));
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
  kind: 'rebuild_pack_3' | 'program_unlock';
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
