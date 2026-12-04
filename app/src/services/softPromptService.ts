import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createInitialSoftPromptState,
  dismissSoftPrompt,
  markSoftPromptShown,
  resolveSoftPromptCard,
  type SoftPromptState,
  type SoftPromptVariant,
} from '@calipartner/core';

const MEMORY_STORE = new Map<string, string>();
const PROMPT_STATE_PREFIX = 'calipartner_soft_prompt_v1_';
const TRIAL_ENDING_PREFIX = 'calipartner_trial_ending_ack_v1_';

async function readStorageValue(key: string): Promise<string | null> {
  if (typeof globalThis.localStorage !== 'undefined') {
    try {
      return globalThis.localStorage.getItem(key);
    } catch {
      /* fallback below */
    }
  }
  try {
    if (
      typeof (globalThis as Record<string, unknown>).__DEV__ === 'undefined' &&
      typeof process !== 'undefined'
    ) {
      return MEMORY_STORE.get(key) ?? null;
    }
    const { secureStoreAdapter } = await import('@/lib/secureStore');
    return await secureStoreAdapter.getItem(key);
  } catch {
    return MEMORY_STORE.get(key) ?? null;
  }
}

async function writeStorageValue(key: string, value: string): Promise<void> {
  MEMORY_STORE.set(key, value);
  if (typeof globalThis.localStorage !== 'undefined') {
    try {
      globalThis.localStorage.setItem(key, value);
      return;
    } catch {
      /* fallback below */
    }
  }
  try {
    if (
      typeof (globalThis as Record<string, unknown>).__DEV__ === 'undefined' &&
      typeof process !== 'undefined'
    ) {
      return;
    }
    const { secureStoreAdapter } = await import('@/lib/secureStore');
    await secureStoreAdapter.setItem(key, value);
  } catch {
    /* already stored in MEMORY_STORE */
  }
}

export async function loadSoftPromptState(userId: string): Promise<SoftPromptState> {
  const raw = await readStorageValue(`${PROMPT_STATE_PREFIX}${userId}`);
  if (!raw) return createInitialSoftPromptState();
  try {
    const parsed = JSON.parse(raw) as Partial<SoftPromptState>;
    return {
      ...createInitialSoftPromptState(),
      ...parsed,
    };
  } catch {
    return createInitialSoftPromptState();
  }
}

export async function saveSoftPromptState(
  userId: string,
  state: SoftPromptState,
): Promise<SoftPromptState> {
  await writeStorageValue(`${PROMPT_STATE_PREFIX}${userId}`, JSON.stringify(state));
  return state;
}

export async function recordSoftPromptShown(
  userId: string,
  variant: SoftPromptVariant,
  now: Date = new Date(),
): Promise<SoftPromptState> {
  const current = await loadSoftPromptState(userId);
  const next = markSoftPromptShown(current, variant, now);
  return saveSoftPromptState(userId, next);
}

export async function recordSoftPromptDismissed(
  userId: string,
  variant: SoftPromptVariant,
  now: Date = new Date(),
): Promise<SoftPromptState> {
  const current = await loadSoftPromptState(userId);
  const next = dismissSoftPrompt(current, variant, now);
  return saveSoftPromptState(userId, next);
}

export async function fetchSoftPromptActivity(
  client: SupabaseClient,
  userId: string,
): Promise<{ totalMealsLogged: number; currentStreak: number }> {
  try {
    const [mealsRes, streakRes] = await Promise.all([
      client
        .from('food_entries')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('deleted_at', null),
      client.from('user_streaks').select('current_streak').eq('user_id', userId).maybeSingle(),
    ]);
    return {
      totalMealsLogged: mealsRes.count ?? 0,
      currentStreak: Number(streakRes.data?.current_streak ?? 0),
    };
  } catch {
    return { totalMealsLogged: 0, currentStreak: 0 };
  }
}

export async function evaluateUserSoftPrompt(input: {
  client: SupabaseClient;
  userId: string;
  isOnTrial: boolean;
  isPaidProOrPlus: boolean;
  hasActiveSquad: boolean;
  localMealsCount?: number;
  now?: Date;
}): Promise<{ variant: SoftPromptVariant | null; state: SoftPromptState }> {
  const {
    client,
    userId,
    isOnTrial,
    isPaidProOrPlus,
    hasActiveSquad,
    localMealsCount = 0,
    now = new Date(),
  } = input;

  const current = await loadSoftPromptState(userId);
  if (isOnTrial || isPaidProOrPlus || hasActiveSquad) {
    return { variant: null, state: current };
  }

  const activity = await fetchSoftPromptActivity(client, userId);
  const variant = resolveSoftPromptCard({
    state: current,
    isOnTrial,
    isPaidProOrPlus,
    hasActiveSquad,
    totalMealsLogged: Math.max(activity.totalMealsLogged, localMealsCount),
    currentStreak: activity.currentStreak,
    now,
  });

  if (variant && current.activeVariant !== variant) {
    const next = await saveSoftPromptState(userId, markSoftPromptShown(current, variant, now));
    return { variant, state: next };
  }

  return { variant, state: current };
}

function utcDateKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export async function hasDismissedTrialEndingToday(
  userId: string,
  roomId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const savedDate = await readStorageValue(`${TRIAL_ENDING_PREFIX}${userId}_${roomId}`);
  return savedDate === utcDateKey(now);
}

export async function dismissTrialEndingUntilTomorrow(
  userId: string,
  roomId: string,
  now: Date = new Date(),
): Promise<void> {
  await writeStorageValue(`${TRIAL_ENDING_PREFIX}${userId}_${roomId}`, utcDateKey(now));
}
