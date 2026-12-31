import type { Entitlement } from './types';

export type SoftPromptVariant = 'home_tip' | 'first_meal' | 'streak_3';

export type SquadHostAccountState = 'free' | 'trial_host' | 'pro_host' | 'lapsed_host';

export interface SoftPromptState {
  activeVariant: SoftPromptVariant | null;
  lastShownAt: string | null;
  lastDismissedAt: string | null;
  dismissCount: number;
  cooldownUntil: string | null;
  firstMealPromptShown: boolean;
  streak3PromptShown: boolean;
}

export const DEFAULT_SOFT_PROMPT_STATE: SoftPromptState = Object.freeze({
  activeVariant: null,
  lastShownAt: null,
  lastDismissedAt: null,
  dismissCount: 0,
  cooldownUntil: null,
  firstMealPromptShown: false,
  streak3PromptShown: false,
});

const DAY_MS = 24 * 60 * 60 * 1000;

export function createInitialSoftPromptState(): SoftPromptState {
  return { ...DEFAULT_SOFT_PROMPT_STATE };
}

export function resolveSoftPromptCard(input: {
  state: SoftPromptState;
  isOnTrial: boolean;
  isPaidProOrPlus: boolean;
  hasActiveSquad: boolean;
  totalMealsLogged: number;
  currentStreak: number;
  now?: Date;
}): SoftPromptVariant | null {
  const {
    state,
    isOnTrial,
    isPaidProOrPlus,
    hasActiveSquad,
    totalMealsLogged,
    currentStreak,
    now = new Date(),
  } = input;

  // Never show prompts to anyone in a trial or already on a paid plan (or already in a squad).
  if (isOnTrial || isPaidProOrPlus || hasActiveSquad) {
    return null;
  }

  // Cooldown always blocks new prompts, including consecutive dismissals (7d, then 15d).
  if (state.cooldownUntil && new Date(state.cooldownUntil) > now) {
    return null;
  }

  // Keep showing the currently active soft prompt until dismissed or acted upon.
  if (state.activeVariant) {
    return state.activeVariant;
  }

  // Even without a dismissal, enforce at-most-once-every-7-days pacing across prompt cycles.
  if (state.lastShownAt && now.getTime() - new Date(state.lastShownAt).getTime() < 7 * DAY_MS) {
    return null;
  }

  if (currentStreak >= 3 && !state.streak3PromptShown) {
    return 'streak_3';
  }
  if (totalMealsLogged >= 1 && !state.firstMealPromptShown) {
    return 'first_meal';
  }
  return 'home_tip';
}

export function markSoftPromptShown(
  state: SoftPromptState,
  variant: SoftPromptVariant,
  now: Date = new Date(),
): SoftPromptState {
  return {
    ...state,
    activeVariant: variant,
    lastShownAt:
      state.activeVariant === variant && state.lastShownAt ? state.lastShownAt : now.toISOString(),
    firstMealPromptShown: state.firstMealPromptShown || variant === 'first_meal',
    streak3PromptShown: state.streak3PromptShown || variant === 'streak_3',
  };
}

export function dismissSoftPrompt(
  state: SoftPromptState,
  dismissedVariant: SoftPromptVariant,
  now: Date = new Date(),
): SoftPromptState {
  const nextDismissCount = state.dismissCount + 1;
  const cooldownDays = nextDismissCount >= 2 ? 15 : 7;
  const cooldownUntil = new Date(now.getTime() + cooldownDays * DAY_MS).toISOString();

  return {
    ...state,
    activeVariant: null,
    lastDismissedAt: now.toISOString(),
    dismissCount: nextDismissCount,
    cooldownUntil,
    firstMealPromptShown: state.firstMealPromptShown || dismissedVariant === 'first_meal',
    streak3PromptShown: state.streak3PromptShown || dismissedVariant === 'streak_3',
  };
}

export interface TrialProgressSummary {
  dayNumber: number; // 1..7
  totalDays: number; // 7
  daysRemaining: number; // 0..7
  progressRatio: number; // 0..1
  shouldPromptEndingSoon: boolean; // Day 6 or 7 while still active
  endsAtIso: string;
}

export function evaluateTrialDayProgress(
  startedAtIso?: string | null,
  endsAtIso?: string | null,
  now: Date = new Date(),
  totalDays = 7,
): TrialProgressSummary | null {
  if (
    !endsAtIso ||
    !Number.isFinite(now.getTime()) ||
    !Number.isFinite(totalDays) ||
    totalDays <= 0
  ) {
    return null;
  }
  const safeTotalDays = Math.max(1, Math.floor(totalDays));
  const endMs = new Date(endsAtIso).getTime();
  if (!Number.isFinite(endMs) || endMs <= now.getTime()) return null;

  const parsedStart = startedAtIso ? new Date(startedAtIso).getTime() : NaN;
  const startMs = Number.isFinite(parsedStart) ? parsedStart : endMs - safeTotalDays * DAY_MS;
  const remainingMs = Math.max(0, endMs - now.getTime());
  const daysRemaining = Math.max(1, Math.min(safeTotalDays, Math.ceil(remainingMs / DAY_MS)));
  const elapsedMs = Math.max(0, now.getTime() - startMs);
  const rawDay = Math.floor(elapsedMs / DAY_MS) + 1;
  const dayNumber = Math.max(1, Math.min(safeTotalDays, rawDay));
  const progressRatio = Math.max(0, Math.min(1, dayNumber / safeTotalDays));

  return {
    dayNumber,
    totalDays: safeTotalDays,
    daysRemaining,
    progressRatio,
    shouldPromptEndingSoon: dayNumber >= safeTotalDays - 1 || daysRemaining <= 2,
    endsAtIso,
  };
}

export function resolveSquadHostAccountState(input: {
  entitlement?: Entitlement | null;
  hasPausedHostedRoom: boolean;
  hasActiveHostedRoom: boolean;
  now?: Date;
}): SquadHostAccountState {
  const { entitlement, hasPausedHostedRoom, hasActiveHostedRoom, now = new Date() } = input;
  const isPaidActive =
    Boolean(entitlement) &&
    (entitlement?.status === 'paid' || entitlement?.status === 'grace') &&
    (!entitlement?.period_end || new Date(entitlement.period_end) > now);
  if (isPaidActive && (entitlement?.tier === 'pro' || entitlement?.tier === 'plus')) {
    return 'pro_host';
  }
  const isTrialActive =
    entitlement?.status === 'trial' &&
    entitlement.tier === 'plus' &&
    Boolean(entitlement.period_end && new Date(entitlement.period_end) > now);
  if (isTrialActive && hasActiveHostedRoom) {
    return 'trial_host';
  }
  if (hasPausedHostedRoom) {
    return 'lapsed_host';
  }
  return 'free';
}
