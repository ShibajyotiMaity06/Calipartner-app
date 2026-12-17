import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WORKOUT_PROGRAMS_SEED,
  computeWorkoutCompleteStats,
  type AiWorkoutInputs,
  type GeneratedWorkoutPlan,
} from '@calipartner/core';

const mocks = vi.hoisted(() => ({
  claimProFreeProgram: vi.fn().mockResolvedValue({ unlocked: true }),
  startWorkoutCommerceCheckout: vi.fn().mockResolvedValue('paid'),
  getWorkoutCommerceOrderStatus: vi.fn().mockResolvedValue('paid'),
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'web' },
  ActivityIndicator: 'ActivityIndicator',
  Modal: ({ visible, children, ...rest }: Record<string, unknown>) =>
    visible ? React.createElement('Modal', rest, children as React.ReactNode) : null,
  Pressable: ({ children, ...rest }: Record<string, unknown>) =>
    React.createElement(
      'Pressable',
      rest,
      typeof children === 'function' ? children({ pressed: false }) : (children as React.ReactNode),
    ),
  ScrollView: 'ScrollView',
  FlatList: ({
    data,
    renderItem,
    ListHeaderComponent,
    ...rest
  }: {
    data: Array<{ key?: string }>;
    renderItem: (info: { item: unknown; index: number }) => React.ReactNode;
    ListHeaderComponent?: React.ReactNode;
    [k: string]: unknown;
  }) =>
    React.createElement(
      'FlatList',
      rest,
      ListHeaderComponent,
      ...(Array.isArray(data) ? data.map((item, index) => renderItem({ item, index })) : []),
    ),
  StyleSheet: {
    create: <T,>(styles: T) => styles,
    flatten: (s: unknown) => s,
  },
  Switch: 'Switch',
  TextInput: 'TextInput',
  View: 'View',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
}));

vi.mock('@/services/foodService', () => ({
  generateClientUuid: () => '11111111-1111-4111-8111-111111111111',
}));

vi.mock('@/services/workoutCommerceService', () => ({
  claimProFreeProgram: mocks.claimProFreeProgram,
  startWorkoutCommerceCheckout: mocks.startWorkoutCommerceCheckout,
  getWorkoutCommerceOrderStatus: mocks.getWorkoutCommerceOrderStatus,
}));

vi.mock('@calipartner/ui/v1', async () => {
  const theme = await import('../../../../../packages/ui/src/v1/theme');
  return {
    ...theme,
    Badge: ({ label, ...rest }: Record<string, unknown>) =>
      React.createElement('Badge', rest, label as React.ReactNode),
    Card: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Card', rest, children as React.ReactNode),
    CheckIcon: 'CheckIcon',
    ChevronDownIcon: 'ChevronDownIcon',
    ChevronLeftIcon: 'ChevronLeftIcon',
    ChevronRightIcon: 'ChevronRightIcon',
    Chip: ({ label, ...rest }: Record<string, unknown>) =>
      React.createElement('Chip', rest, label as React.ReactNode),
    CloseIcon: 'CloseIcon',
    CubeIcon: 'CubeIcon',
    DumbbellIcon: 'DumbbellIcon',
    HomeIcon: 'HomeIcon',
    Input: ({
      value,
      onChangeText,
      placeholder,
      testID,
    }: {
      value?: string;
      onChangeText?: (s: string) => void;
      placeholder?: string;
      testID?: string;
    }) => React.createElement('TextInput', { value, onChangeText, placeholder, testID }),
    LinkButton: ({
      title,
      onPress,
      testID,
    }: {
      title: string;
      onPress?: () => void;
      testID?: string;
    }) => React.createElement('Pressable', { onPress, testID }, title),
    MinusIcon: 'MinusIcon',
    MoreDotsIcon: 'MoreDotsIcon',
    PlusIcon: 'PlusIcon',
    PrimaryButton: ({
      title,
      onPress,
      testID,
    }: {
      title: string;
      onPress?: () => void;
      testID?: string;
    }) => React.createElement('PrimaryButton', { onPress, testID }, title),
    SearchIcon: 'SearchIcon',
    SecondaryButton: ({
      title,
      onPress,
      testID,
    }: {
      title: string;
      onPress?: () => void;
      testID?: string;
    }) => React.createElement('SecondaryButton', { onPress, testID }, title),
    Segmented: 'Segmented',
    ShareUploadIcon: 'ShareUploadIcon',
    Sheet: ({ visible, children, ...rest }: Record<string, unknown>) =>
      visible ? React.createElement('Sheet', rest, children as React.ReactNode) : null,
    SparkIcon: 'SparkIcon',
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
    TrophyIcon: 'TrophyIcon',
  };
});

import { WorkoutStartV1Screen } from './WorkoutStartV1Screen';
import { ActiveWorkoutV1Screen } from './ActiveWorkoutV1Screen';
import { AddExerciseModalV1 } from './AddExerciseModalV1';
import { WorkoutCompleteV1Screen } from './WorkoutCompleteV1Screen';
import { BuildPlanV1Screen } from './BuildPlanV1Screen';
import { BuildingPlanV1Screen } from './BuildingPlanV1Screen';
import { YourPlanV1Screen } from './YourPlanV1Screen';
import { RebuildSheetV1 } from './RebuildSheetV1';
import { UnlockProgramSheetV1 } from './UnlockProgramSheetV1';
import type { ActiveWorkoutSession } from '@/services/workoutRedesignService';
import type {
  WorkoutCommerceCatalog,
  WorkoutProgramWithUnlock,
} from '@/services/workoutCommerceService';

const samplePlan: GeneratedWorkoutPlan = {
  name: 'Push · Pull · Legs',
  source: 'ai',
  excluded: [],
  unmatched_limitations: [],
  ai_inputs: {
    location: 'advanced_gym',
    days_per_week: 4,
    training_days: [1, 2, 4, 5],
    session_minutes: 60,
    split: 'ppl',
    experience: 'intermediate',
  },
  days: [
    {
      weekday: 1,
      is_rest: false,
      name: 'Push day',
      about_minutes: 45,
      exercises: [
        {
          id: 'ex-barbell-bench-press',
          name: 'Barbell bench press',
          primary_muscle: 'chest',
          equipment: 'barbell',
          target_sets: 3,
          target_reps: 8,
          target_weight_kg: 60,
          rest_seconds: 90,
          is_compound: true,
        },
        {
          id: 'ex-ohp',
          name: 'Overhead press',
          primary_muscle: 'shoulders',
          equipment: 'barbell',
          target_sets: 3,
          target_reps: 8,
          target_weight_kg: 40,
          rest_seconds: 90,
          is_compound: true,
        },
        {
          id: 'ex-incline-db',
          name: 'Incline dumbbell press',
          primary_muscle: 'chest',
          equipment: 'dumbbell',
          target_sets: 3,
          target_reps: 10,
          target_weight_kg: 22,
          rest_seconds: 90,
          is_compound: true,
        },
        {
          id: 'ex-lat-raise',
          name: 'Lateral raise',
          primary_muscle: 'shoulders',
          equipment: 'dumbbell',
          target_sets: 3,
          target_reps: 12,
          target_weight_kg: 10,
          rest_seconds: 60,
          is_compound: false,
        },
      ],
    },
    {
      weekday: 2,
      is_rest: false,
      name: 'Pull',
      about_minutes: 45,
      exercises: [],
    },
  ],
};

const samplePrograms: WorkoutProgramWithUnlock[] = WORKOUT_PROGRAMS_SEED.map((p) => ({
  ...p,
  unlocked: false,
  unlocked_source: null,
}));

const sampleCatalog: WorkoutCommerceCatalog = {
  provider: 'razorpay',
  currency: 'INR',
  is_pro: false,
  free_program_available: false,
  rebuild_pack: {
    id: 'rebuild_pack_3',
    count: 3,
    currency: 'INR',
    amount: 19900,
    product_id: 'workout_rebuild_pack_3',
  },
  programs: samplePrograms.map((p) => ({
    id: p.id,
    title: p.title,
    currency: 'INR',
    base_amount: p.price_inr,
    amount: p.price_inr,
    pro_free_eligible: false,
    pro_discount_pct: p.pro_discount_pct,
    product_id: p.store_product_id ?? p.id,
  })),
};

const sampleSession: ActiveWorkoutSession = {
  id: 'w-1',
  name: 'Push day',
  local_date: '2026-11-30',
  status: 'in_progress',
  started_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
  exercises: [
    {
      id: 'we-1',
      workout_id: 'w-1',
      exercise_id: 'ex-barbell-bench-press',
      exercise_name: 'Barbell bench press',
      position: 1,
      target_sets: 3,
      target_reps: 8,
      target_weight_kg: 60,
      rest_seconds: 90,
      sets: [
        {
          id: 's-1',
          workout_exercise_id: 'we-1',
          set_number: 1,
          reps: 10,
          weight_kg: 60,
          set_type: 'working',
          completed: true,
          previous_weight_kg: 57.5,
          previous_reps: 10,
        },
        {
          id: 's-2',
          workout_exercise_id: 'we-1',
          set_number: 2,
          reps: 10,
          weight_kg: 60,
          set_type: 'working',
          completed: true,
          previous_weight_kg: 60,
          previous_reps: 10,
        },
        {
          id: 's-3',
          workout_exercise_id: 'we-1',
          set_number: 3,
          reps: 8,
          weight_kg: 62.5,
          set_type: 'working',
          completed: false,
          previous_weight_kg: 60,
          previous_reps: 8,
        },
      ],
    },
    {
      id: 'we-2',
      workout_id: 'w-1',
      exercise_id: 'ex-ohp',
      exercise_name: 'Overhead press',
      position: 2,
      target_sets: 3,
      target_reps: 8,
      target_weight_kg: 40,
      rest_seconds: 90,
      sets: [
        {
          id: 's-4',
          workout_exercise_id: 'we-2',
          set_number: 1,
          reps: 8,
          weight_kg: 40,
          set_type: 'working',
          completed: false,
        },
      ],
    },
  ],
};

let tree: ReactTestRenderer | undefined;

describe('Workouts & Programs Design System v1 screens', () => {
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

  it('renders WorkoutStartV1Screen for 43 (with plan), 55 (Pro no plan), and 56 (Free locked)', async () => {
    const onStartPlanWorkout = vi.fn();
    const onBuildPlan = vi.fn();
    const onOpenPaywall = vi.fn();

    await act(async () => {
      tree = create(
        <WorkoutStartV1Screen
          loading={false}
          error={null}
          activePlan={samplePlan}
          todayPlanDay={samplePlan.days[0]!}
          upNextPlanDay={samplePlan.days[1]!}
          inProgressSession={null}
          isPro
          currentWeek={2}
          goalType="cut"
          daysPerWeek={4}
          programs={samplePrograms}
          seeAllProgramsOpen={false}
          onSetSeeAllProgramsOpen={vi.fn()}
          onStartPlanWorkout={onStartPlanWorkout}
          onResumeWorkout={vi.fn()}
          onTrainNextDay={vi.fn()}
          onStartEmptyWorkout={vi.fn()}
          onOpenYourPlan={vi.fn()}
          onBuildPlan={onBuildPlan}
          onOpenPaywall={onOpenPaywall}
          onOpenHistory={vi.fn()}
          onPressProgram={vi.fn()}
          onRetry={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });

    expect(tree!.root.findByProps({ testID: 'workout-start-plan-card' })).toBeDefined();
    expect(JSON.stringify(tree!.toJSON())).toContain('Today · ');
    await act(async () => {
      tree!.root.findByProps({ testID: 'workout-start-begin-btn' }).props.onPress();
    });
    expect(onStartPlanWorkout).toHaveBeenCalledOnce();

    // 55: Pro without plan
    await act(async () => {
      tree!.update(
        <WorkoutStartV1Screen
          loading={false}
          error={null}
          activePlan={null}
          todayPlanDay={null}
          upNextPlanDay={null}
          inProgressSession={null}
          isPro
          currentWeek={1}
          goalType="cut"
          daysPerWeek={4}
          programs={samplePrograms}
          seeAllProgramsOpen={false}
          onSetSeeAllProgramsOpen={vi.fn()}
          onStartPlanWorkout={onStartPlanWorkout}
          onResumeWorkout={vi.fn()}
          onTrainNextDay={vi.fn()}
          onStartEmptyWorkout={vi.fn()}
          onOpenYourPlan={vi.fn()}
          onBuildPlan={onBuildPlan}
          onOpenPaywall={onOpenPaywall}
          onOpenHistory={vi.fn()}
          onPressProgram={vi.fn()}
          onRetry={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });

    expect(tree!.root.findByProps({ testID: 'workout-start-pro-no-plan' })).toBeDefined();
    await act(async () => {
      tree!.root.findByProps({ testID: 'workout-start-build-plan-btn' }).props.onPress();
    });
    expect(onBuildPlan).toHaveBeenCalledOnce();

    // 56: Free locked
    await act(async () => {
      tree!.update(
        <WorkoutStartV1Screen
          loading={false}
          error={null}
          activePlan={null}
          todayPlanDay={null}
          upNextPlanDay={null}
          inProgressSession={sampleSession}
          isPro={false}
          currentWeek={1}
          goalType="cut"
          daysPerWeek={4}
          programs={samplePrograms}
          seeAllProgramsOpen={false}
          onSetSeeAllProgramsOpen={vi.fn()}
          onStartPlanWorkout={onStartPlanWorkout}
          onResumeWorkout={vi.fn()}
          onTrainNextDay={vi.fn()}
          onStartEmptyWorkout={vi.fn()}
          onOpenYourPlan={vi.fn()}
          onBuildPlan={onBuildPlan}
          onOpenPaywall={onOpenPaywall}
          onOpenHistory={vi.fn()}
          onPressProgram={vi.fn()}
          onRetry={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });

    expect(tree!.root.findByProps({ testID: 'workout-start-resume-btn' })).toBeDefined();
    expect(tree!.root.findAllByProps({ testID: 'workout-start-empty-btn' })).toHaveLength(0);
    expect(tree!.root.findByProps({ testID: 'workout-start-free-locked' })).toBeDefined();
    await act(async () => {
      tree!.root.findByProps({ testID: 'workout-start-unlock-pro-btn' }).props.onPress();
    });
    expect(onOpenPaywall).toHaveBeenCalledOnce();
  });

  it('only starts rest on request and allows reviewing duration before finishing', async () => {
    const finish = vi.fn();
    await act(async () => {
      tree = create(
        <ActiveWorkoutV1Screen
          session={sampleSession}
          weightUnit="kg"
          autoRestTimer={false}
          onMinimize={vi.fn()}
          onFinish={finish}
          onInspectExercise={vi.fn()}
          onOpenAddExercise={vi.fn()}
          onTickSet={vi.fn()}
          onAddSet={vi.fn()}
          onDeleteSet={vi.fn()}
        />,
      );
    });
    const press = async (testID: string) => {
      await act(async () => {
        tree!.root.findAllByProps({ testID })[0]!.props.onPress();
      });
    };
    await press('set-check-btn-3');
    expect(tree!.root.findAllByProps({ testID: 'active-workout-rest-banner' })).toHaveLength(0);
    expect(tree!.root.findAllByProps({ testID: 'active-workout-elapsed' })).toHaveLength(0);
    await press('workout-start-rest');
    await press('rest-skip-btn');
    await press('active-workout-finish-btn');
    expect(finish).not.toHaveBeenCalled();
    await act(async () =>
      tree!.root.findByProps({ testID: 'workout-duration' }).props.onChangeText('32'),
    );
    await press('finish-early-confirm-btn');
    expect(finish).toHaveBeenCalledWith(32);
  });
  it('renders ActiveWorkoutV1Screen (44) with Set stepper sheet & Set type sheet (72/73)', async () => {
    const onTickSet = vi.fn();
    const onAddSet = vi.fn();

    await act(async () => {
      tree = create(
        <ActiveWorkoutV1Screen
          session={sampleSession}
          weightUnit="kg"
          autoRestTimer
          onMinimize={vi.fn()}
          onFinish={vi.fn()}
          onInspectExercise={vi.fn()}
          onOpenAddExercise={vi.fn()}
          onTickSet={onTickSet}
          onAddSet={onAddSet}
          onDeleteSet={vi.fn()}
        />,
      );
    });

    // Open Set 3 stepper
    await act(async () => {
      tree!.root.findByProps({ testID: 'set-weight-btn-3' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'sheet-set-stepper-v1' })).toBeDefined();

    await act(async () => {
      tree!.root.findByProps({ testID: 'stepper-weight-plus' }).props.onPress();
      tree!.root.findByProps({ testID: 'stepper-reps-plus' }).props.onPress();
    });

    await act(async () => {
      tree!.root.findByProps({ testID: 'stepper-complete-set-btn' }).props.onPress();
    });

    expect(onTickSet).toHaveBeenCalledWith('s-3', true, 9, 65, 'working');
    expect(tree!.root.findByProps({ testID: 'active-workout-rest-banner' })).toBeDefined();

    // Open Set type sheet (72 Drop set / 73 Set type)
    await act(async () => {
      tree!.root.findByProps({ testID: 'set-type-trigger-1' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'sheet-set-type-v1' })).toBeDefined();

    await act(async () => {
      tree!.root.findByProps({ testID: 'set-type-option-drop' }).props.onPress();
    });
    expect(onTickSet).toHaveBeenLastCalledWith('s-1', true, 10, 60, 'drop');

    await act(async () => {
      tree!.root.findByProps({ testID: 'active-exercise-add-set-btn' }).props.onPress();
    });
    expect(onAddSet).toHaveBeenCalledWith('we-1');
  });

  it('renders AddExerciseModalV1 (45), suggests exercises for Push day, selects & adds', async () => {
    const onAddExercises = vi.fn();
    const onCreateExercise = vi.fn().mockResolvedValue({
      id: 'custom-1',
      name: 'Landmine press',
      primary_muscle: 'chest',
      equipment: 'barbell',
      level_min: 'beginner',
      is_compound: true,
    });

    await act(async () => {
      tree = create(
        <AddExerciseModalV1
          visible
          dayName="Push day"
          existingExerciseNames={['Barbell bench press']}
          customExercises={[]}
          onInspectExercise={vi.fn()}
          onAddExercises={onAddExercises}
          onCreateExercise={onCreateExercise}
          onClose={vi.fn()}
        />,
      );
    });

    const dump = JSON.stringify(tree!.toJSON());
    expect(dump).toContain('SUGGESTED FOR PUSH DAY');

    // Toggle two distinct exercises (filter host nodes to avoid matching wrapper + host)
    const toggles = tree!.root.findAll(
      (n) =>
        typeof n.type === 'string' &&
        typeof n.props.testID === 'string' &&
        n.props.testID.startsWith('add-exercise-toggle-'),
    );
    expect(toggles.length).toBeGreaterThan(2);

    await act(async () => {
      toggles[0]!.props.onPress();
      toggles[1]!.props.onPress();
    });

    expect(JSON.stringify(tree!.toJSON())).toContain('2 selected');
    await act(async () => {
      tree!.root.findAllByProps({ testID: 'add-exercise-confirm-btn' })[0]!.props.onPress();
    });
    expect(onAddExercises).toHaveBeenCalledTimes(1);
    expect(onAddExercises.mock.calls[0]![0]).toHaveLength(2);
  });

  it('lets users tap + for custom muscle group and equipment in AddExerciseModalV1 create sheet', async () => {
    const onCreateExercise = vi.fn().mockResolvedValue({
      id: 'custom-glutes-1',
      name: 'Trap bar RDL',
      primary_muscle: 'glutes',
      equipment: 'trap bar',
      level_min: 'beginner',
      is_compound: true,
    });

    await act(async () => {
      tree = create(
        <AddExerciseModalV1
          visible
          dayName="Pull day"
          existingExerciseNames={[]}
          customExercises={[
            {
              id: 'existing-custom',
              name: 'Wrist curl',
              primary_muscle: 'forearms',
              equipment: 'ez bar',
              level_min: 'beginner',
              is_compound: false,
            },
          ]}
          onInspectExercise={vi.fn()}
          onAddExercises={vi.fn()}
          onCreateExercise={onCreateExercise}
          onClose={vi.fn()}
        />,
      );
    });

    await act(async () => {
      tree!.root.findByProps({ testID: 'add-exercise-create-btn' }).props.onPress();
    });

    expect(tree!.root.findByProps({ testID: 'create-exercise-muscle-forearms' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'create-exercise-equip-ez bar' })).toBeDefined();

    await act(async () => {
      tree!.root.findByProps({ testID: 'create-exercise-muscle-custom-btn' }).props.onPress();
      tree!.root.findByProps({ testID: 'create-exercise-equip-custom-btn' }).props.onPress();
      tree!.root
        .findByProps({ testID: 'create-exercise-name-input' })
        .props.onChangeText('Trap bar RDL');
    });

    await act(async () => {
      tree!.root.findByProps({ testID: 'create-exercise-submit-btn' }).props.onPress();
    });
    expect(onCreateExercise).not.toHaveBeenCalled();

    await act(async () => {
      tree!.root
        .findByProps({ testID: 'create-exercise-muscle-custom-input' })
        .props.onChangeText('Glutes');
      tree!.root
        .findByProps({ testID: 'create-exercise-equip-custom-input' })
        .props.onChangeText('Trap bar');
    });

    await act(async () => {
      tree!.root.findByProps({ testID: 'create-exercise-submit-btn' }).props.onPress();
    });

    expect(onCreateExercise).toHaveBeenCalledWith({
      name: 'Trap bar RDL',
      muscle_group: 'Glutes',
      equipment: 'Trap bar',
    });
  });

  it('renders WorkoutCompleteV1Screen (46) with PR card and finishes without offering Feed', async () => {
    const onDone = vi.fn();
    const stats = computeWorkoutCompleteStats(sampleSession, {
      'barbell bench press': { weight_kg: 57.5, reps: 10 },
    });

    await act(async () => {
      tree = create(
        <WorkoutCompleteV1Screen
          workoutName="Push day"
          userFirstName="Priya"
          weightUnit="kg"
          stats={stats}
          onDone={onDone}
        />,
      );
    });

    expect(tree!.root.findByProps({ testID: 'screen-workout-complete' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'complete-pr-card' })).toBeDefined();
    expect(tree!.root.findAllByProps({ testID: 'complete-share-feed-btn' })).toHaveLength(0);
    await act(async () => {
      tree!.root.findByProps({ testID: 'complete-done-btn' }).props.onPress();
    });
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('renders BuildPlanV1Screen (57), BuildingPlanV1Screen (58 with zero SparkIcon), and YourPlanV1Screen (59)', async () => {
    const inputs: AiWorkoutInputs = {
      location: 'advanced_gym',
      days_per_week: 4,
      training_days: [1, 2, 4, 5],
      session_minutes: 60,
      split: 'ppl',
      experience: 'intermediate',
    };
    const onBuild = vi.fn();

    await act(async () => {
      tree = create(
        <BuildPlanV1Screen
          inputs={inputs}
          goalType="cut"
          onChangeInputs={vi.fn()}
          onChangeGoalType={vi.fn()}
          onBuild={onBuild}
          onBack={vi.fn()}
        />,
      );
    });
    await act(async () => {
      tree!.root.findByProps({ testID: 'build-plan-submit-btn' }).props.onPress();
    });
    expect(onBuild).toHaveBeenCalledOnce();

    // 58: BuildingPlanV1Screen without any star icon
    await act(async () => {
      tree!.update(
        <BuildingPlanV1Screen inputs={inputs} error={null} onRetry={vi.fn()} onCancel={vi.fn()} />,
      );
    });
    const buildingJson = JSON.stringify(tree!.toJSON());
    expect(buildingJson).not.toContain('SparkIcon');
    expect(buildingJson).not.toContain('✦');

    // 59: YourPlanV1Screen
    const onRetryOrRebuild = vi.fn();
    await act(async () => {
      tree!.update(
        <YourPlanV1Screen
          plan={samplePlan}
          goalType="cut"
          totalWeeks={12}
          retriesRemaining={1}
          rebuildCredits={0}
          cooldownActive={false}
          onStartPlan={vi.fn()}
          onOpenDay={vi.fn()}
          onRetryOrRebuild={onRetryOrRebuild}
          onEditDays={vi.fn()}
          onOpenSettings={vi.fn()}
          onBack={vi.fn()}
        />,
      );
    });
    await act(async () => {
      tree!.root.findByProps({ testID: 'your-plan-menu-btn' }).props.onPress();
    });
    await act(async () => {
      tree!.root.findByProps({ testID: 'your-plan-retry-btn' }).props.onPress();
    });
    expect(onRetryOrRebuild).toHaveBeenCalledOnce();
  });

  it('handles UnlockProgramSheetV1 (61) Pro free claim and RebuildSheetV1 (60) checkout', async () => {
    const onUnlocked = vi.fn();

    await act(async () => {
      tree = create(
        <UnlockProgramSheetV1
          visible
          program={samplePrograms[0]!}
          catalog={{ ...sampleCatalog, is_pro: true, free_program_available: true }}
          isPro
          freeProgramAvailable
          onClose={vi.fn()}
          onUnlocked={onUnlocked}
          onOpenPaywall={vi.fn()}
        />,
      );
    });

    await act(async () => {
      await tree!.root.findAllByProps({ testID: 'unlock-program-cta' })[0]!.props.onPress();
    });
    expect(mocks.claimProFreeProgram).toHaveBeenCalledWith('abs-8-week');
    expect(onUnlocked).toHaveBeenCalledWith('abs-8-week');

    const onRebuildUnlocked = vi.fn();
    await act(async () => {
      tree!.update(
        <RebuildSheetV1
          visible
          catalog={sampleCatalog}
          onClose={vi.fn()}
          onUnlocked={onRebuildUnlocked}
        />,
      );
    });

    await act(async () => {
      await tree!.root.findByProps({ testID: 'rebuild-sheet-cta' }).props.onPress();
    });
    expect(mocks.startWorkoutCommerceCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'rebuild_pack_3', amount: 19900 }),
    );
    expect(onRebuildUnlocked).toHaveBeenCalledOnce();
  });
});
