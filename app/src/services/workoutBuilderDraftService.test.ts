import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => new Map<string, string>());

vi.mock('@/lib/secureStore', () => ({
  secureStoreAdapter: {
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: async (key: string) => {
      store.delete(key);
    },
  },
}));

import {
  clearWorkoutBuilderDraft,
  loadWorkoutBuilderDraft,
  saveWorkoutBuilderDraft,
} from './workoutBuilderDraftService';

describe('workoutBuilderDraftService', () => {
  beforeEach(() => {
    store.clear();
  });

  it('persists and restores mid-form AI workout builder step and entered inputs across restarts', async () => {
    await saveWorkoutBuilderDraft('user-42', {
      navStack: ['main', 's13_schedule', 's14_split', 's15_experience'],
      aiInputs: {
        days_per_week: 4,
        training_days: [1, 2, 4, 5],
        session_minutes: 60,
        split: 'upper_lower',
        experience: 'intermediate',
        location: 'home',
        limitations: 'Mild left shoulder sensitivity',
        workout_notes: 'Focus on compound lifts',
      },
      customPlanName: 'My Upper Lower',
      customPlanDays: [],
    });

    const loaded = await loadWorkoutBuilderDraft('user-42');
    expect(loaded).not.toBeNull();
    expect(loaded?.navStack).toEqual(['main', 's13_schedule', 's14_split', 's15_experience']);
    expect(loaded?.aiInputs.days_per_week).toBe(4);
    expect(loaded?.aiInputs.split).toBe('upper_lower');
    expect(loaded?.aiInputs.limitations).toBe('Mild left shoulder sensitivity');
    expect(loaded?.customPlanName).toBe('My Upper Lower');

    await clearWorkoutBuilderDraft('user-42');
    expect(await loadWorkoutBuilderDraft('user-42')).toBeNull();
  });

  it('ignores non-resumable screens so completed flows do not hijack the builder', async () => {
    await saveWorkoutBuilderDraft('user-42', {
      navStack: ['main'],
      aiInputs: {
        days_per_week: 3,
        training_days: [1, 3, 5],
        session_minutes: 60,
        split: 'auto',
        experience: 'beginner',
        location: 'advanced_gym',
        limitations: '',
        workout_notes: '',
      },
      customPlanName: 'My Custom Plan',
      customPlanDays: [],
    });
    expect(await loadWorkoutBuilderDraft('user-42')).toBeNull();
  });
});
