import { describe, expect, it } from 'vitest';
import {
  createInitialSoftPromptState,
  dismissSoftPrompt,
  evaluateTrialDayProgress,
  markSoftPromptShown,
  resolveSoftPromptCard,
  resolveSquadHostAccountState,
} from './softPrompts';
import type { Entitlement } from './types';

describe('Soft prompts, trial day progress, and host account state', () => {
  const baseNow = new Date('2026-11-23T12:00:00Z');

  it('never shows prompts to users on a trial, on paid Pro/Plus, or already in a squad', () => {
    const state = createInitialSoftPromptState();
    expect(
      resolveSoftPromptCard({
        state,
        isOnTrial: true,
        isPaidProOrPlus: false,
        hasActiveSquad: false,
        totalMealsLogged: 5,
        currentStreak: 5,
        now: baseNow,
      }),
    ).toBeNull();

    expect(
      resolveSoftPromptCard({
        state,
        isOnTrial: false,
        isPaidProOrPlus: true,
        hasActiveSquad: false,
        totalMealsLogged: 5,
        currentStreak: 5,
        now: baseNow,
      }),
    ).toBeNull();

    expect(
      resolveSoftPromptCard({
        state,
        isOnTrial: false,
        isPaidProOrPlus: false,
        hasActiveSquad: true,
        totalMealsLogged: 5,
        currentStreak: 5,
        now: baseNow,
      }),
    ).toBeNull();
  });

  it('shows moment prompts (first_meal, streak_3) once and keeps active card until dismissed', () => {
    let state = createInitialSoftPromptState();

    // First logged meal triggers first_meal card
    const firstVariant = resolveSoftPromptCard({
      state,
      isOnTrial: false,
      isPaidProOrPlus: false,
      hasActiveSquad: false,
      totalMealsLogged: 1,
      currentStreak: 1,
      now: baseNow,
    });
    expect(firstVariant).toBe('first_meal');

    state = markSoftPromptShown(state, 'first_meal', baseNow);
    // Card sits there without disappearing before dismiss
    expect(
      resolveSoftPromptCard({
        state,
        isOnTrial: false,
        isPaidProOrPlus: false,
        hasActiveSquad: false,
        totalMealsLogged: 1,
        currentStreak: 1,
        now: new Date(baseNow.getTime() + 60 * 60 * 1000),
      }),
    ).toBe('first_meal');

    // Dismissing once enforces 7-day cooldown
    state = dismissSoftPrompt(state, 'first_meal', baseNow);
    expect(
      resolveSoftPromptCard({
        state,
        isOnTrial: false,
        isPaidProOrPlus: false,
        hasActiveSquad: false,
        totalMealsLogged: 4,
        currentStreak: 3,
        now: new Date(baseNow.getTime() + 6 * 24 * 60 * 60 * 1000),
      }),
    ).toBeNull();

    // After 7 days, streak_3 can appear (one-time)
    const day8 = new Date(baseNow.getTime() + 8 * 24 * 60 * 60 * 1000);
    expect(
      resolveSoftPromptCard({
        state,
        isOnTrial: false,
        isPaidProOrPlus: false,
        hasActiveSquad: false,
        totalMealsLogged: 10,
        currentStreak: 3,
        now: day8,
      }),
    ).toBe('streak_3');

    // Dismissing a second time enforces a 15-day cooldown
    state = markSoftPromptShown(state, 'streak_3', day8);
    state = dismissSoftPrompt(state, 'streak_3', day8);

    const plus14d = new Date(day8.getTime() + 14 * 24 * 60 * 60 * 1000);
    expect(
      resolveSoftPromptCard({
        state,
        isOnTrial: false,
        isPaidProOrPlus: false,
        hasActiveSquad: false,
        totalMealsLogged: 25,
        currentStreak: 17,
        now: plus14d,
      }),
    ).toBeNull();

    const plus16d = new Date(day8.getTime() + 16 * 24 * 60 * 60 * 1000);
    // Neither one-time moment card repeats; generic home_tip appears
    expect(
      resolveSoftPromptCard({
        state,
        isOnTrial: false,
        isPaidProOrPlus: false,
        hasActiveSquad: false,
        totalMealsLogged: 25,
        currentStreak: 19,
        now: plus16d,
      }),
    ).toBe('home_tip');
  });

  it('computes 7-day trial progress and Day 6–7 ending sheet threshold accurately', () => {
    const started = '2026-11-21T00:00:00Z';
    const ends = '2026-11-28T00:00:00Z';

    const day3 = evaluateTrialDayProgress(started, ends, new Date('2026-11-23T12:00:00Z'), 7);
    expect(day3).not.toBeNull();
    expect(day3?.dayNumber).toBe(3);
    expect(day3?.daysRemaining).toBe(5);
    expect(day3?.shouldPromptEndingSoon).toBe(false);

    const day6 = evaluateTrialDayProgress(started, ends, new Date('2026-11-26T12:00:00Z'), 7);
    expect(day6?.dayNumber).toBe(6);
    expect(day6?.daysRemaining).toBe(2);
    expect(day6?.shouldPromptEndingSoon).toBe(true);

    const expired = evaluateTrialDayProgress(started, ends, new Date('2026-11-28T01:00:00Z'), 7);
    expect(expired).toBeNull();
  });

  it('resolves free, trial_host, pro_host, and lapsed_host user states', () => {
    const pro: Entitlement = {
      user_id: 'u1',
      tier: 'pro',
      status: 'paid',
      period: 'annual',
      source: 'dodo',
      trial_started_at: null,
      period_end: '2027-11-23T00:00:00Z',
    };
    const trial: Entitlement = {
      user_id: 'u1',
      tier: 'plus',
      status: 'trial',
      period: 'monthly',
      source: 'none',
      trial_started_at: '2026-11-21T00:00:00Z',
      period_end: '2026-11-28T00:00:00Z',
    };

    expect(
      resolveSquadHostAccountState({
        entitlement: null,
        hasPausedHostedRoom: false,
        hasActiveHostedRoom: false,
        now: baseNow,
      }),
    ).toBe('free');

    expect(
      resolveSquadHostAccountState({
        entitlement: trial,
        hasPausedHostedRoom: false,
        hasActiveHostedRoom: true,
        now: baseNow,
      }),
    ).toBe('trial_host');

    expect(
      resolveSquadHostAccountState({
        entitlement: pro,
        hasPausedHostedRoom: false,
        hasActiveHostedRoom: true,
        now: baseNow,
      }),
    ).toBe('pro_host');

    expect(
      resolveSquadHostAccountState({
        entitlement: { ...trial, status: 'lapsed', period_end: '2026-11-22T00:00:00Z' },
        hasPausedHostedRoom: true,
        hasActiveHostedRoom: false,
        now: baseNow,
      }),
    ).toBe('lapsed_host');
  });
});
