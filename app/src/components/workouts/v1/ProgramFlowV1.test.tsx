import React from 'react';
import type * as DirectApk from '@/lib/directApk';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type WorkoutProgramsDocument,
  WORKOUT_PROGRAMS_SEED,
  type ProgramEnrollment,
} from '@calipartner/core';

const enrollmentStore: Record<string, ProgramEnrollment> = {};

const mocks = vi.hoisted(() => ({
  direct: vi.fn(() => false),
  openURL: vi.fn().mockResolvedValue(undefined),
  claimProFreeProgram: vi.fn().mockResolvedValue({ unlocked: true, reason: 'pro_free' }),
  startWorkoutCommerceCheckout: vi.fn().mockResolvedValue('paid'),
  getWorkoutCommerceOrderStatus: vi.fn().mockResolvedValue('paid'),
  fetchWorkoutPrograms: vi.fn(),
  fetchWorkoutCommerceCatalog: vi.fn(),
  fetchProgramEnrollments: vi.fn(),
  startProgramEnrollment: vi.fn(),
  completeProgramSession: vi.fn(),
}));

vi.mock('@/lib/directApk', async (importOriginal) => ({
  ...(await importOriginal<typeof DirectApk>()),
  isDirectApk: mocks.direct,
}));
vi.mock('react-native', () => ({
  Linking: { openURL: mocks.openURL },
  ActivityIndicator: 'ActivityIndicator',
  Modal: ({ visible, children, ...rest }: Record<string, unknown>) =>
    visible ? React.createElement('Modal', rest, children as React.ReactNode) : null,
  Platform: {
    OS: 'web',
    select: (opts: Record<string, unknown>) => opts?.default ?? opts?.web,
  },
  Pressable: ({ children, ...rest }: Record<string, unknown>) =>
    React.createElement(
      'Pressable',
      rest,
      typeof children === 'function' ? children({ pressed: false }) : (children as React.ReactNode),
    ),
  ScrollView: 'ScrollView',
  Share: { share: vi.fn().mockResolvedValue(undefined) },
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

vi.mock('expo-clipboard', () => ({
  setStringAsync: vi.fn().mockResolvedValue(undefined),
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

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), canGoBack: () => true }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, profile: { full_name: 'Priya' } }),
}));

vi.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => ({
    entitlement: { tier: 'pro', status: 'paid', period_end: '2027-01-01T00:00:00Z' },
  }),
}));

vi.mock('@/hooks/useTargets', () => ({
  useTargets: () => ({ currentGoalProfile: { goal: 'cut' } }),
}));

vi.mock('@/hooks/useCurrentLocalDate', () => ({
  useCurrentLocalDate: () => ({ localDate: '2026-12-07' }),
}));

vi.mock('@/services/foodService', () => ({
  generateClientUuid: () => '33333333-3333-4333-8333-333333333333',
}));

vi.mock('@/services/workoutRedesignService', () => ({
  workoutRedesignService: {
    fetchActivePlan: vi.fn().mockResolvedValue(null),
    fetchActiveSession: vi.fn().mockResolvedValue(null),
    fetchEligibility: vi.fn().mockResolvedValue({
      free_program_available: true,
      has_pro: true,
    }),
    fetchWorkoutSettings: vi.fn().mockResolvedValue({
      weight_unit: 'kg',
      auto_rest_timer: true,
      default_rest_seconds: 90,
      goal_type: 'cut',
    }),
    fetchUserCustomExercises: vi.fn().mockResolvedValue([]),
    fetchPersonalBests: vi.fn().mockResolvedValue([]),
    startSession: vi.fn(),
    startEmptyWorkout: vi.fn(),
    generateAiPlanDirect: vi.fn(),
    tickSet: vi.fn(),
    addSetToSessionExercise: vi.fn(),
    deleteSessionSet: vi.fn(),
    addExercisesToSession: vi.fn(),
    createCustomExercise: vi.fn(),
    finishSession: vi.fn(),
    discardSession: vi.fn(),
    updateWorkoutSettings: vi.fn(),
  },
}));

vi.mock('../ExerciseDetailModal', () => ({
  ExerciseDetailModal: () => null,
}));

vi.mock('../WorkoutDetailModal', () => ({
  WorkoutDetailModal: () => null,
}));

vi.mock('../WorkoutHistoryCalendarModal', () => ({
  WorkoutHistoryCalendarModal: () => null,
}));

vi.mock('@/services/workoutCommerceService', () => ({
  claimProFreeProgram: mocks.claimProFreeProgram,
  startWorkoutCommerceCheckout: mocks.startWorkoutCommerceCheckout,
  getWorkoutCommerceOrderStatus: mocks.getWorkoutCommerceOrderStatus,
  fetchWorkoutPrograms: mocks.fetchWorkoutPrograms,
  fetchWorkoutCommerceCatalog: mocks.fetchWorkoutCommerceCatalog,
  fetchProgramEnrollments: mocks.fetchProgramEnrollments,
  startProgramEnrollment: mocks.startProgramEnrollment,
  completeProgramSession: mocks.completeProgramSession,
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
    FlameIcon: 'FlameIcon',
    HomeIcon: 'HomeIcon',
    Input: 'Input',
    LinkButton: ({ title, onPress, ...rest }: Record<string, unknown>) =>
      React.createElement(
        'Pressable',
        { onPress, ...rest },
        React.createElement('Text', {}, title as React.ReactNode),
      ),
    LockIcon: 'LockIcon',
    MinusIcon: 'MinusIcon',
    MoreDotsIcon: 'MoreDotsIcon',
    PlusIcon: 'PlusIcon',
    PrimaryButton: ({ title, onPress, disabled, ...rest }: Record<string, unknown>) =>
      React.createElement(
        'Pressable',
        { onPress: disabled ? undefined : onPress, disabled, ...rest },
        React.createElement('Text', {}, title as React.ReactNode),
      ),
    ScreenWrapper: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('ScreenWrapper', rest, children as React.ReactNode),
    SearchIcon: 'SearchIcon',
    SecondaryButton: ({ title, onPress, disabled, ...rest }: Record<string, unknown>) =>
      React.createElement(
        'Pressable',
        { onPress: disabled ? undefined : onPress, disabled, ...rest },
        React.createElement('Text', {}, title as React.ReactNode),
      ),
    Segmented: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Segmented', rest, children as React.ReactNode),
    SettingsIcon: 'SettingsIcon',
    ShareUploadIcon: 'ShareUploadIcon',
    Sheet: ({ visible, children, ...rest }: Record<string, unknown>) =>
      visible ? React.createElement('Sheet', rest, children as React.ReactNode) : null,
    SlidersIcon: 'SlidersIcon',
    SparkIcon: 'SparkIcon',
    Switch: 'Switch',
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
    TrophyIcon: 'TrophyIcon',
  };
});

import { workoutRedesignService } from '@/services/workoutRedesignService';
import { AddExerciseModalV1 } from './AddExerciseModalV1';
import { EXERCISE_CATALOG } from '@calipartner/core';
import type { WorkoutProgramWithUnlock } from '@/services/workoutCommerceService';
import { MyProgramV1Screen } from './MyProgramV1Screen';
import { ProgramDetailV1Modal } from './ProgramDetailV1Modal';
import { WorkoutV1Container } from './WorkoutV1Container';

const seedPrograms: WorkoutProgramWithUnlock[] = WORKOUT_PROGRAMS_SEED.map((p) => ({
  ...p,
  unlocked: false,
  unlocked_source: null,
}));

import testPrograms from '../../../../../packages/core/src/workout_programs.json';
const absStructured = (testPrograms as unknown as WorkoutProgramsDocument).programs[0]!;

let tree: ReactTestRenderer | undefined;

describe('Workout Programs browse -> detail -> unlock -> My Program flow (v1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.direct.mockReturnValue(false);
    for (const k of Object.keys(enrollmentStore)) {
      delete enrollmentStore[k];
    }

    mocks.fetchWorkoutPrograms.mockResolvedValue(seedPrograms);
    mocks.fetchWorkoutCommerceCatalog.mockResolvedValue({
      provider: 'razorpay',
      currency: 'INR',
      is_pro: true,
      free_program_available: true,
      rebuild_pack: {
        id: 'rebuild-pack-3',
        count: 3,
        currency: 'INR',
        amount: 4900,
        product_id: 'rebuild_pack_3',
      },
      programs: seedPrograms.map((p) => ({
        id: p.id,
        title: p.title,
        currency: 'INR',
        base_amount: 19900,
        amount: 0,
        pro_free_eligible: true,
        pro_discount_pct: 30,
        product_id: `prog_${p.id}`,
      })),
    });
    mocks.fetchProgramEnrollments.mockImplementation(async () => Object.values(enrollmentStore));
    mocks.startProgramEnrollment.mockImplementation(
      async (program: WorkoutProgramWithUnlock, startedAt?: string) => {
        const created: ProgramEnrollment = {
          id: 'enr-1',
          user_id: 'user-1',
          program_id: program.id,
          program_version: program.version ?? 1,
          program_snapshot: absStructured,
          started_at: startedAt ?? '2026-12-07',
          current_week: 1,
          completed_session_keys: [],
          status: 'active',
          completed_at: null,
          updated_at: new Date().toISOString(),
        };
        enrollmentStore[program.id] = created;
        return created;
      },
    );
    mocks.completeProgramSession.mockImplementation(
      async (programId: string, sessionKey: string, currentWeek: number, completed = false) => {
        const cur = enrollmentStore[programId];
        if (!cur) return null;
        const updated: ProgramEnrollment = {
          ...cur,
          completed_session_keys: cur.completed_session_keys.includes(sessionKey)
            ? cur.completed_session_keys
            : [...cur.completed_session_keys, sessionKey],
          current_week: Math.max(cur.current_week, currentWeek),
          status: completed ? 'completed' : 'active',
          updated_at: new Date().toISOString(),
        };
        enrollmentStore[programId] = updated;
        return updated;
      },
    );
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => {
        tree?.unmount();
      });
      tree = undefined;
    }
  });

  it('renders ProgramDetailV1Modal with price and no phase or schedule preview', async () => {
    const onUnlock = vi.fn();

    await act(async () => {
      tree = create(
        <ProgramDetailV1Modal
          visible
          program={seedPrograms[0]!}
          hasEnrollment={false}
          catalog={{
            provider: 'dodo',
            currency: 'USD',
            is_pro: false,
            free_program_available: false,
            rebuild_pack: {
              id: 'rebuild-pack-3',
              count: 3,
              currency: 'USD',
              amount: 200,
              product_id: 'rebuild_pack_3',
            },
            programs: [
              {
                id: absStructured.id,
                title: absStructured.title,
                currency: 'USD',
                base_amount: 400,
                amount: 400,
                pro_free_eligible: false,
                pro_discount_pct: 30,
                product_id: `prog_${absStructured.id}`,
              },
            ],
          }}
          isPro={false}
          freeProgramAvailable={false}
          onUnlock={onUnlock}
          onStartOrContinue={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });

    expect(tree!.root.findByProps({ testID: 'screen-program-detail-v1' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'program-detail-price' })).toBeDefined();
    const dump = JSON.stringify(tree!.toJSON());
    expect(dump).toContain('6-Pack Abs in 8');
    expect(dump).toContain('Weeks');
    expect(dump).toContain('$4');
    expect(tree!.root.findByProps({ testID: 'program-detail-locked' })).toBeDefined();
    expect(dump).not.toContain(absStructured.phases[0]!.name);
    expect(dump).not.toContain(`Weeks ${absStructured.phases[0]!.weeks}`);

    await act(async () => {
      tree!.root.findByProps({ testID: 'program-detail-primary-cta' }).props.onPress();
    });
    expect(onUnlock).toHaveBeenCalledOnce();
  });

  it('renders MyProgramV1Screen expanded calendar and advances progress on mark complete', async () => {
    const onMarkComplete = vi.fn().mockResolvedValue(undefined);
    const initialEnrollment: ProgramEnrollment = {
      id: 'enr-1',
      user_id: 'user-1',
      program_id: absStructured.id,
      program_version: 1,
      program_snapshot: absStructured,
      started_at: '2026-12-07',
      current_week: 1,
      completed_session_keys: [],
      status: 'active',
      completed_at: null,
      updated_at: '2026-12-07T00:00:00Z',
    };

    await act(async () => {
      tree = create(
        <MyProgramV1Screen
          enrollment={initialEnrollment}
          onStartSession={vi.fn()}
          onMarkComplete={onMarkComplete}
          onBack={vi.fn()}
        />,
      );
    });

    expect(tree!.root.findByProps({ testID: 'screen-my-program-v1' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'my-program-pct' }).props.children).toBe('0%');

    await act(async () => {
      await tree!.root.findByProps({ testID: 'my-program-mark-complete-btn' }).props.onPress();
    });

    expect(onMarkComplete).toHaveBeenCalledTimes(1);
    const completedSession = onMarkComplete.mock.calls[0]![0];
    expect(completedSession.sessionKey).toBe('w1-d1');

    // Re-render with updated enrollment to verify progress advancement
    await act(async () => {
      tree!.update(
        <MyProgramV1Screen
          enrollment={{
            ...initialEnrollment,
            completed_session_keys: ['w1-d1'],
          }}
          onStartSession={vi.fn()}
          onMarkComplete={onMarkComplete}
          onBack={vi.fn()}
        />,
      );
    });

    // Auto-advances to next pending session and updates completion percent
    expect(tree!.root.findByProps({ testID: 'my-program-pct' }).props.children).toBe('3%');

    // Selecting completed day shows Completed badge
    await act(async () => {
      tree!.root.findByProps({ testID: 'my-program-day-w1-d1' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'my-program-session-done-badge' })).toBeDefined();
  });

  const openHub = async () => {
    await act(async () => {
      tree = create(<WorkoutV1Container visible onClose={vi.fn()} defaultDate="2026-12-07" />);
    });
  };
  const tap = async (testID: string) =>
    act(async () => {
      await tree!.root.findAllByProps({ testID })[0]!.props.onPress();
    });
  it('does not create an empty draft on cancellation and starts with the selected exercise', async () => {
    await openHub();
    await tap('workout-start-empty-btn');
    await tap('add-exercise-close-btn');
    expect(workoutRedesignService.startSession).not.toHaveBeenCalled();
    expect(workoutRedesignService.startEmptyWorkout).not.toHaveBeenCalled();
    await tap('workout-start-empty-btn');
    vi.mocked(workoutRedesignService.startSession).mockRejectedValueOnce(new Error('offline'));
    await act(async () =>
      tree!.root.findByType(AddExerciseModalV1).props.onAddExercises([EXERCISE_CATALOG[0]]),
    );
    expect(workoutRedesignService.startSession).toHaveBeenCalledWith(
      expect.objectContaining({
        exercises: [expect.objectContaining({ id: EXERCISE_CATALOG[0]!.id, target_sets: 1 })],
      }),
      '2026-12-07',
    );
    expect(tree!.root.findAllByProps({ testID: 'workout-draft' })).toHaveLength(0);
  });
  it('keeps a draft after failed deletion and restores the log button only on confirmation', async () => {
    vi.mocked(workoutRedesignService.fetchActiveSession).mockResolvedValueOnce({
      id: 'draft',
      name: 'Custom workout',
      status: 'in_progress',
      exercises: [],
      started_at: new Date().toISOString(),
      local_date: '2026-12-06',
    });
    vi.mocked(workoutRedesignService.discardSession)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined);
    await openHub();
    await tap('workout-discard-btn');
    await tap('workout-cancel-discard');
    expect(workoutRedesignService.discardSession).not.toHaveBeenCalled();
    await tap('workout-discard-btn');
    await tap('workout-confirm-discard');
    expect(tree!.root.findByProps({ testID: 'workout-draft' })).toBeDefined();
    await tap('workout-discard-btn');
    await tap('workout-confirm-discard');
    expect(tree!.root.findByProps({ testID: 'workout-start-empty-btn' })).toBeDefined();
  });
  it('opens a purchase directly and keeps progress unchanged when completion fails', async () => {
    mocks.fetchWorkoutPrograms.mockResolvedValueOnce([{ ...seedPrograms[0], unlocked: true }]);
    mocks.completeProgramSession.mockRejectedValueOnce(new Error('offline'));
    await openHub();
    await tap('workout-owned-abs-8-week');
    await tap('my-program-mark-complete-btn');
    expect(tree!.root.findByProps({ testID: 'my-program-pct' }).props.children).toBe('0%');
    expect(tree!.root.findAllByProps({ testID: 'screen-program-detail-v1' })).toHaveLength(0);
  });

  it('opens only locked metadata from a website link and checks a direct APK purchase on return', async () => {
    mocks.direct.mockReturnValue(true);
    mocks.fetchWorkoutCommerceCatalog.mockResolvedValueOnce({
      currency: 'USD',
      programs: [],
      rebuild_pack: { amount: 200 },
      free_program_available: false,
    });
    await act(async () => {
      tree = create(
        <WorkoutV1Container visible initialProgramId={absStructured.id} onClose={vi.fn()} />,
      );
    });
    expect(tree!.root.findByProps({ testID: 'program-detail-locked' })).toBeDefined();
    await tap('program-detail-primary-cta');
    await tap('unlock-program-cta');
    expect(mocks.openURL).toHaveBeenCalledWith(
      'https://app.calipartner.site/today?workoutProgram=abs-8-week',
    );
    expect(mocks.startWorkoutCommerceCheckout).not.toHaveBeenCalled();
    await tap('workout-check-purchase');
    expect(mocks.startProgramEnrollment).not.toHaveBeenCalled();
    mocks.fetchWorkoutPrograms.mockResolvedValueOnce([{ ...seedPrograms[0], unlocked: true }]);
    await tap('workout-check-purchase');
    expect(mocks.startProgramEnrollment).toHaveBeenCalledOnce();
    expect(tree!.root.findByProps({ testID: 'screen-my-program-v1' })).toBeDefined();
  });

  it('connects browse -> detail -> unlock -> My Program -> mark complete inside WorkoutV1Container', async () => {
    const flushAsync = async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };

    await act(async () => {
      tree = create(<WorkoutV1Container visible onClose={vi.fn()} defaultDate="2026-12-07" />);
    });
    await flushAsync();

    await act(async () => {
      tree!.root.findByProps({ testID: 'workout-programs-see-all' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'screen-programs-browse-v1' })).toBeDefined();

    await act(async () => {
      tree!.root.findByProps({ testID: 'sheet-program-item-abs-8-week' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'screen-program-detail-v1' })).toBeDefined();

    await act(async () => {
      tree!.root.findByProps({ testID: 'program-detail-primary-cta' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'unlock-program-cta' })).toBeDefined();

    await act(async () => {
      await tree!.root.findAllByProps({ testID: 'unlock-program-cta' })[0]!.props.onPress();
    });
    await flushAsync();

    expect(mocks.claimProFreeProgram).toHaveBeenCalledWith('abs-8-week');
    expect(mocks.startProgramEnrollment).toHaveBeenCalledTimes(1);

    expect(tree!.root.findByProps({ testID: 'screen-my-program-v1' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'my-program-pct' }).props.children).toBe('0%');

    await act(async () => {
      await tree!.root.findByProps({ testID: 'my-program-mark-complete-btn' }).props.onPress();
    });
    await flushAsync();

    expect(mocks.completeProgramSession).toHaveBeenCalledWith(
      'abs-8-week',
      'w1-d1',
      1,
      false,
      'user-1',
    );
    expect(tree!.root.findByProps({ testID: 'my-program-pct' }).props.children).toBe('3%');

    await act(async () => {
      tree!.root.findByProps({ testID: 'my-program-day-w1-d1' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'my-program-session-done-badge' })).toBeDefined();
  });
});
