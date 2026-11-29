import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutWithDetails } from '@calipartner/core';

const mocks = vi.hoisted(() => ({
  historySessions: [
    {
      workoutId: 'w-latest',
      localDate: '2026-11-23',
      sets: [
        { setNumber: 1, reps: 10, weightKg: 60, isWarmup: false },
        { setNumber: 2, reps: 10, weightKg: 60, isWarmup: false },
        { setNumber: 3, reps: 8, weightKg: 62.5, isWarmup: false },
      ],
    },
    {
      workoutId: 'w-prev',
      localDate: '2026-11-16',
      sets: [
        { setNumber: 1, reps: 10, weightKg: 57.5, isWarmup: false },
        { setNumber: 2, reps: 10, weightKg: 60, isWarmup: false },
      ],
    },
  ],
  copyWorkout: vi.fn().mockResolvedValue({ id: 'copied-1' }),
}));

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Modal: 'Modal',
  NativeModules: {},
  Platform: { OS: 'ios' },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Share: { share: vi.fn().mockResolvedValue({}) },
  StyleSheet: { create: <T,>(styles: T) => styles },
  TextInput: 'TextInput',
  View: 'View',
}));

vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({}),
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock('react-native-svg', () => ({
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Line: 'Line',
  Polyline: 'Polyline',
}));

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@calipartner/ui/v1', async () => {
  const theme = await import('../../../../packages/ui/src/v1/theme');
  return {
    ...theme,
    Badge: ({ label, ...rest }: Record<string, unknown>) =>
      React.createElement('Badge', rest, label as React.ReactNode),
    BookmarkIcon: 'BookmarkIcon',
    Card: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Card', rest, children as React.ReactNode),
    ChevronLeftIcon: 'ChevronLeftIcon',
    ChevronRightIcon: 'ChevronRightIcon',
    PlusIcon: 'PlusIcon',
    PrimaryButton: 'PrimaryButton',
    Segmented: ({
      value,
      onChange,
      testID,
    }: {
      value: string;
      onChange: (v: 'about' | 'history') => void;
      testID?: string;
    }) => React.createElement('Segmented', { value, onChange, testID }),
    ShareUploadIcon: 'ShareUploadIcon',
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
    TrashIcon: 'TrashIcon',
  };
});

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' } }),
}));

vi.mock('@/hooks/useTargets', () => ({
  useTargets: () => ({ currentGoalProfile: { current_weight_kg: 72 } }),
}));

vi.mock('@/hooks/useCurrentLocalDate', () => ({
  useCurrentLocalDate: () => ({ localDate: '2026-11-29' }),
}));

vi.mock('@/db', () => ({
  getDb: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/services/workoutRedesignService', () => ({
  workoutRedesignService: {
    fetchHistory: vi.fn().mockResolvedValue({ workouts: [], activities: [] }),
  },
}));

vi.mock('@/services/workoutService', () => ({
  getWorkoutSummary: vi.fn(() => ({ total_volume_kg: 1100 })),
  copyPreviousWorkoutToToday: mocks.copyWorkout,
  getPreviousPerformanceForExercise: vi.fn().mockResolvedValue({
    sets: [{ weight_kg: 60, reps: 10 }],
  }),
  getExerciseHistorySessions: vi.fn().mockResolvedValue(mocks.historySessions),
}));

vi.mock('./WorkoutLoggerModal', () => ({
  WorkoutLoggerModal: 'WorkoutLoggerModal',
}));

import { WorkoutDetailModal } from '@/components/workouts/WorkoutDetailModal';
import { ExerciseDetailModal } from '@/components/workouts/ExerciseDetailModal';

const sampleWorkout: WorkoutWithDetails = {
  id: 'w1',
  user_id: 'u1',
  type: 'strength',
  name: 'Push day',
  duration_minutes: 45,
  local_date: '2026-11-23',
  exercises: [
    {
      id: 'ex1',
      workout_id: 'w1',
      user_id: 'u1',
      exercise_id: 'ex-bb-bench-press',
      exercise_name: 'Barbell bench press',
      order_in_workout: 1,
      sets: [
        {
          id: 's1',
          workout_exercise_id: 'ex1',
          workout_id: 'w1',
          user_id: 'u1',
          set_number: 1,
          reps: 10,
          weight_kg: 60,
          completed: true,
        },
        {
          id: 's2',
          workout_exercise_id: 'ex1',
          workout_id: 'w1',
          user_id: 'u1',
          set_number: 2,
          reps: 8,
          weight_kg: 62.5,
          completed: true,
        },
      ],
    },
  ],
};

let tree: ReactTestRenderer | undefined;

describe('Past Workout (88) & Exercise Detail About/History (89/90)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => {
        tree?.unmount();
      });
      tree = undefined;
    }
  });

  it('renders Past Workout stats, PR highlight, repeats today, and opens Exercise detail', async () => {
    await act(async () => {
      tree = create(<WorkoutDetailModal visible workout={sampleWorkout} onClose={vi.fn()} />);
    });
    expect(
      tree!.root.findByProps({ testID: 'workout-detail-modal-stat-sets' }).props.children,
    ).toBe(2);
    await act(async () => {
      await tree!.root
        .findByProps({ testID: 'workout-detail-modal-btn-repeat-today' })
        .props.onPress();
    });
    expect(mocks.copyWorkout).toHaveBeenCalledOnce();
    expect(
      tree!.root.findByProps({ testID: 'workout-detail-modal-banner-repeat-success' }),
    ).toBeDefined();

    await act(async () => {
      tree!.root.findByProps({ testID: 'detail-exercise-header-0' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'exercise-detail-modal' }).props.visible).toBe(true);
  });

  it('renders Exercise About without images/videos and switches to History PR chart & sets', async () => {
    await act(async () => {
      tree = create(
        <ExerciseDetailModal
          visible
          exercise={{
            id: 'ex-bb-bench-press',
            name: 'Barbell bench press',
            muscleGroup: 'chest',
            equipment: 'barbell',
          }}
          initialTab="about"
          onClose={vi.fn()}
          onAddToWorkout={vi.fn()}
        />,
      );
    });
    expect(tree!.root.findByProps({ testID: 'exercise-about-panel' })).toBeDefined();
    expect(tree!.root.findAllByType('Image' as React.ElementType)).toHaveLength(0);
    expect(JSON.stringify(tree!.toJSON())).not.toContain('Watch demo');

    await act(async () => {
      tree!.root.findByProps({ testID: 'seg-exercise-detail' }).props.onChange('history');
    });
    expect(tree!.root.findByProps({ testID: 'exercise-history-panel' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'exercise-pr-card' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'exercise-top-set-chart' })).toBeDefined();
    // Highest Epley 1RM across sets: max(60*(1+10/30)=80, 62.5*(1+8/30)=79) = 80 kg
    expect(JSON.stringify(tree!.toJSON())).toContain('80 kg');
  });
});
