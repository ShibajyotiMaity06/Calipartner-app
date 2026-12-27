import { exerciseSummary } from './workoutLabels';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import {
  EXERCISE_CATALOG,
  expandProgramCalendar,
  computeWorkoutCompleteStats,
  customWorkoutDay,
  workoutTimeRange,
  hasSubscriptionAccess,
  type AiWorkoutInputs,
  type CatalogExercise,
  type GeneratedPlanDay,
  type GeneratedWorkoutPlan,
  type SessionCompletionStats,
  type WorkoutSetType,
  type WorkoutWithDetails,
} from '@calipartner/core';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  DumbbellIcon,
  PrimaryButton,
  Segmented,
  Sheet,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { useSubscription } from '@/hooks/useSubscription';
import { useTargets } from '@/hooks/useTargets';
import { t } from '@/i18n';
import type { ExpandedProgramSession, ProgramEnrollment } from '@calipartner/core';
import {
  completeProgramSession,
  fetchProgramEnrollments,
  fetchWorkoutCommerceCatalog,
  fetchWorkoutPrograms,
  startProgramEnrollment,
  type WorkoutCommerceCatalog,
  type WorkoutProgramWithUnlock,
} from '@/services/workoutCommerceService';
import {
  workoutRedesignService,
  type ActiveWorkoutSession,
  type WorkoutEligibilityResponse,
  type WorkoutSettings,
} from '@/services/workoutRedesignService';
import { ExerciseDetailModal, type PlannedExercise } from '../ExerciseDetailModal';
import { WorkoutHistoryCalendarModal } from '../WorkoutHistoryCalendarModal';
import { ActiveWorkoutV1Screen } from './ActiveWorkoutV1Screen';
import { AddExerciseModalV1 } from './AddExerciseModalV1';
import { BuildingPlanV1Screen } from './BuildingPlanV1Screen';
import { BuildPlanV1Screen, type GoalLabelKey } from './BuildPlanV1Screen';
import { MyProgramV1Screen } from './MyProgramV1Screen';
import { ProgramDetailV1Modal } from './ProgramDetailV1Modal';
import { RebuildSheetV1 } from './RebuildSheetV1';
import { UnlockProgramSheetV1 } from './UnlockProgramSheetV1';
import { WorkoutCompleteV1Screen } from './WorkoutCompleteV1Screen';
import { WorkoutStartV1Screen } from './WorkoutStartV1Screen';
import { YourPlanV1Screen } from './YourPlanV1Screen';

export type WorkoutV1InitialScreen = 'start' | 'your_plan' | 'programs' | 'history';

export interface WorkoutV1ContainerProps {
  visible: boolean;
  onClose: () => void;
  defaultDate?: string;
  initialProgramId?: string;
  initialScreen?: WorkoutV1InitialScreen;
  initialHistoryDate?: string;
  testID?: string;
  onSaved?: (workout: WorkoutWithDetails) => void;
}

type V1ScreenName =
  | 'start'
  | 'active'
  | 'complete'
  | 'build_plan'
  | 'building_plan'
  | 'your_plan'
  | 'settings'
  | 'my_program';

type BuildMode = 'initial' | 'retry' | 'credit_rebuild' | 'cooldown_rebuild';

const DEFAULT_AI_INPUTS: AiWorkoutInputs = {
  location: 'advanced_gym',
  days_per_week: 4,
  training_days: [1, 2, 4, 5],
  session_minutes: 60,
  split: 'auto',
  experience: 'intermediate',
};

function getWeekdayNumber(localDateStr: string): number {
  const parts = localDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    const js = new Date().getDay();
    return js === 0 ? 7 : js;
  }
  const d = new Date(parts[0]!, parts[1]! - 1, parts[2]!);
  const js = d.getDay();
  return js === 0 ? 7 : js;
}

function getNextTrainingDay(
  days: GeneratedPlanDay[],
  todayWeekday: number,
): GeneratedPlanDay | null {
  const active = days
    .filter((d) => !d.is_rest && d.exercises.length > 0)
    .sort((a, b) => a.weekday - b.weekday);
  if (active.length === 0) return null;
  const upcoming = active.find((d) => d.weekday > todayWeekday);
  return upcoming ?? active[0] ?? null;
}

export function WorkoutV1Container(props: WorkoutV1ContainerProps) {
  const { user } = useAuth();
  return props.visible ? <WorkoutFlow key={user?.id} {...props} /> : null;
}

function WorkoutFlow({
  visible,
  onClose,
  defaultDate,
  initialScreen = 'start',
  initialHistoryDate,
  initialProgramId,
  testID = 'workout-v1-container',
  onSaved,
}: WorkoutV1ContainerProps): React.JSX.Element | null {
  const router = useRouter();
  const { user, profile } = useAuth();
  const { entitlement } = useSubscription();
  const { currentGoalProfile } = useTargets();
  const { localDate } = useCurrentLocalDate();

  const effectiveDate = defaultDate || localDate;
  const isPro = hasSubscriptionAccess(entitlement);

  const [screen, setScreen] = useState<V1ScreenName>('start');
  const [loading, setLoading] = useState(true);
  const savingWorkout = useRef(false);
  const [savingSession, setSavingSession] = useState(false);
  const runWorkoutSave = async (action: () => Promise<void>) => {
    if (savingWorkout.current) return;
    savingWorkout.current = true;
    setSavingSession(true);
    setErrorMsg(null);
    try {
      await action();
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      if (__DEV__) console.warn('[workoutV1] save failed:', code);
      setAddExerciseOpen(false);
      setErrorMsg(
        code === 'UNAUTHENTICATED' || code === 'ACCOUNT_CHANGED'
          ? 'Please sign in again to save your workout.'
          : code === 'NETWORK_UNAVAILABLE'
            ? 'No internet connection. Check your connection and try saving your workout again.'
            : 'Your workout could not be saved. Please try again.',
      );
    } finally {
      savingWorkout.current = false;
      setSavingSession(false);
    }
  };
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activePlan, setActivePlan] = useState<GeneratedWorkoutPlan | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveWorkoutSession | null>(null);
  const [eligibility, setEligibility] = useState<WorkoutEligibilityResponse | null>(null);
  const [settings, setSettings] = useState<WorkoutSettings>({
    weight_unit: profile?.units === 'imperial' ? 'lbs' : 'kg',
    rest_timer_sound: true,
    rest_timer_vibrate: true,
    auto_start_rest_timer: false,
    keep_screen_awake: false,
  });

  const [programs, setPrograms] = useState<WorkoutProgramWithUnlock[]>([]);
  const [commerceCatalog, setCommerceCatalog] = useState<WorkoutCommerceCatalog | null>(null);
  const [programEnrollments, setProgramEnrollments] = useState<Record<string, ProgramEnrollment>>(
    {},
  );
  const [seeAllProgramsOpen, setSeeAllProgramsOpen] = useState(false);

  const [customExercises, setCustomExercises] = useState<CatalogExercise[]>([]);
  const [priorBestsMap, setPriorBestsMap] = useState<
    Record<string, { weight_kg: number; reps: number }>
  >({});

  // Plan builder state
  const [builderInputs, setBuilderInputs] = useState<AiWorkoutInputs>(DEFAULT_AI_INPUTS);
  const [goalType, setGoalType] = useState<GoalLabelKey>(
    () => (currentGoalProfile?.goal as GoalLabelKey) ?? 'cut',
  );
  const [buildMode, setBuildMode] = useState<BuildMode>('initial');
  const [buildError, setBuildError] = useState<string | null>(null);

  // Nested sheets & modals
  const [addExerciseOpen, setAddExerciseOpen] = useState(false);
  const [inspectedExercise, setInspectedExercise] = useState<PlannedExercise | null>(null);
  const [selectedDayPreview, setSelectedDayPreview] = useState<GeneratedPlanDay | null>(null);
  const [unlockProgramTarget, setUnlockProgramTarget] = useState<WorkoutProgramWithUnlock | null>(
    null,
  );
  const [detailProgram, setDetailProgram] = useState<WorkoutProgramWithUnlock | null>(null);
  const [activeProgramId, setActiveProgramId] = useState<string | null>(null);
  const [programActionBusy, setProgramActionBusy] = useState(false);
  const [rebuildSheetOpen, setRebuildSheetOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [completionSummary, setCompletionSummary] = useState<{
    workoutName: string;
    stats: SessionCompletionStats;
    programPending: boolean;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [planRes, sessionRes, eligRes, settingsRes, programsRes, customRes, pbsRes] =
        await Promise.all([
          workoutRedesignService.fetchActivePlan(),
          workoutRedesignService.fetchActiveSession(),
          workoutRedesignService.fetchEligibility(),
          workoutRedesignService.fetchWorkoutSettings(),
          fetchWorkoutPrograms(user?.id),
          workoutRedesignService.fetchUserCustomExercises(),
          workoutRedesignService.fetchPersonalBests(),
        ]);

      setActivePlan(planRes);
      setActiveSession(sessionRes);
      setEligibility(eligRes);
      setSettings(settingsRes);
      setPrograms(programsRes);
      setCustomExercises(customRes);

      const pbLookup: Record<string, { weight_kg: number; reps: number }> = {};
      for (const pb of pbsRes) {
        pbLookup[pb.exercise_name.toLowerCase().trim()] = {
          weight_kg: pb.weight_kg,
          reps: pb.reps,
        };
      }
      setPriorBestsMap(pbLookup);

      if (planRes?.ai_inputs) {
        setBuilderInputs(planRes.ai_inputs);
      }

      const freeAvail =
        eligRes.free_program_available ??
        (isPro && !programsRes.some((p) => p.unlocked_source === 'pro_free'));
      const [catalog, enrollmentList] = await Promise.all([
        fetchWorkoutCommerceCatalog({
          isPro,
          freeProgramAvailable: freeAvail,
        }),
        fetchProgramEnrollments(user?.id).catch(() => {
          setErrorMsg(t('workoutsV1.programLoadFailed'));
          return [];
        }),
      ]);
      setCommerceCatalog(catalog);

      const enrollmentMap: Record<string, ProgramEnrollment> = {};
      for (const enr of enrollmentList) {
        enrollmentMap[enr.program_id] = enr;
      }
      setProgramEnrollments(enrollmentMap);

      return { planRes, eligRes, sessionRes, programsRes };
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('common.errorTitle'));
      return null;
    } finally {
      setLoading(false);
    }
  }, [isPro, user?.id]);

  useEffect(() => {
    if (!visible) return;

    if (currentGoalProfile?.goal) {
      setGoalType(currentGoalProfile.goal as GoalLabelKey);
    }
    setCompletionSummary(null);
    setBuildError(null);
    setSelectedDayPreview(null);
    setUnlockProgramTarget(null);
    setDetailProgram(null);
    setActiveProgramId(null);
    setProgramEnrollments({});
    setPrograms([]);
    setActiveSession(null);
    setProgramActionBusy(false);
    setRebuildSheetOpen(false);
    setAddExerciseOpen(false);
    setHistoryModalOpen(initialScreen === 'history');
    setSeeAllProgramsOpen(initialScreen === 'programs');
    setScreen(initialScreen === 'your_plan' ? 'your_plan' : 'start');

    void loadAll().then((res) => {
      const linked = res?.programsRes.find((p) => p.id === initialProgramId);
      if (linked && !linked.unlocked) {
        setDetailProgram(linked);
        return;
      }
      if (res?.sessionRes) {
        setScreen('start');
        return;
      }
      if (initialScreen === 'your_plan' && !res?.planRes) {
        setScreen(isPro ? 'build_plan' : 'start');
      }
    });
  }, [visible, initialScreen, initialProgramId, currentGoalProfile?.goal, isPro, loadAll]);

  const todayWeekday = useMemo(() => getWeekdayNumber(effectiveDate), [effectiveDate]);

  const todayPlanDay = useMemo(() => {
    if (!activePlan) return null;
    return activePlan.days.find((d) => d.weekday === todayWeekday) ?? null;
  }, [activePlan, todayWeekday]);

  const upNextPlanDay = useMemo(() => {
    if (!activePlan) return null;
    return getNextTrainingDay(activePlan.days, todayWeekday);
  }, [activePlan, todayWeekday]);

  const handleStartDaySession = async (
    day: GeneratedPlanDay,
    origin?: ActiveWorkoutSession['programOrigin'],
  ) =>
    runWorkoutSave(async () => {
      if (activeSession) {
        setScreen('start');
        setErrorMsg(t('workoutsV1.finishDraftFirst'));
        return;
      }
      const started = await workoutRedesignService.startSession(day, effectiveDate, origin);
      setActiveSession(started);
      setScreen('active');
    });

  const handleStartEmpty = () => {
    if (activeSession) {
      setScreen('active');
      return;
    }
    setAddExerciseOpen(true);
  };
  const handlePressProgram = (program: WorkoutProgramWithUnlock) => {
    setSeeAllProgramsOpen(false);
    if (program.unlocked) void handleOpenOrEnrollProgram(program);
    else setDetailProgram(program);
  };

  const handleOpenOrEnrollProgram = async (program: WorkoutProgramWithUnlock) => {
    if (!program.unlocked || programActionBusy) return;
    setErrorMsg(null);
    setProgramActionBusy(true);
    try {
      const enrolled = await startProgramEnrollment(program, effectiveDate, user?.id);
      setPrograms((prev) => prev.map((p) => (p.id === program.id ? program : p)));
      setProgramEnrollments((prev) => ({ ...prev, [program.id]: enrolled }));
      setActiveProgramId(program.id);
      setDetailProgram(null);
      setScreen('my_program');
    } catch {
      setErrorMsg(t('workoutsV1.programLoadFailed'));
      setScreen('start');
    } finally {
      setProgramActionBusy(false);
    }
  };

  const handleMarkProgramSessionComplete = async (
    programId: string,
    session: ExpandedProgramSession,
    allFinished: boolean,
  ) => {
    setErrorMsg(null);
    setProgramActionBusy(true);
    try {
      const updated = await completeProgramSession(
        programId,
        session.sessionKey,
        session.weekNumber,
        allFinished,
        user?.id,
      );
      setProgramEnrollments((prev) => ({ ...prev, [programId]: updated }));
    } catch {
      setErrorMsg(t('workoutsV1.programUpdateFailed'));
    } finally {
      setProgramActionBusy(false);
    }
  };

  const runGeneratePlan = async (inputs: AiWorkoutInputs, mode: BuildMode) => {
    setBuildError(null);
    setBuildMode(mode);
    setScreen('building_plan');
    try {
      const res = await workoutRedesignService.generateAiPlanDirect(inputs, mode);
      setActivePlan(res.plan);
      setEligibility((prev) =>
        prev
          ? {
              ...prev,
              has_active_plan: true,
              next_available_at: res.next_available_at,
              retries_remaining: res.retries_remaining,
              rebuild_credits: res.rebuild_credits,
            }
          : prev,
      );
      setScreen('your_plan');
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : t('common.errorTitle'));
    }
  };

  const handleRetryOrRebuild = () => {
    const retries = eligibility?.retries_remaining ?? 0;
    const credits = eligibility?.rebuild_credits ?? 0;
    const inCooldown = eligibility?.reason === 'cooldown';

    if (retries > 0) {
      setBuildMode('retry');
      setScreen('build_plan');
      return;
    }
    if (credits > 0) {
      setBuildMode('credit_rebuild');
      setScreen('build_plan');
      return;
    }
    if (inCooldown || activePlan) {
      setRebuildSheetOpen(true);
      return;
    }
    setBuildMode('initial');
    setScreen('build_plan');
  };

  const handleTickSet = (
    setId: string,
    completed: boolean,
    reps?: number,
    weightKg?: number | null,
    setType?: WorkoutSetType,
  ) => {
    setActiveSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((ex) => ({
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId
              ? {
                  ...s,
                  completed,
                  reps: reps !== undefined ? reps : s.reps,
                  weight_kg: weightKg !== undefined ? weightKg : s.weight_kg,
                  set_type: setType !== undefined ? setType : s.set_type,
                  is_warmup: setType !== undefined ? setType === 'warmup' : s.is_warmup,
                }
              : s,
          ),
        })),
      };
    });
    void workoutRedesignService.tickSet(setId, completed, reps, weightKg, setType);
  };

  const handleAddSet = async (workoutExerciseId: string) => {
    if (!activeSession) return;
    const created = await workoutRedesignService.addSetToSessionExercise(
      activeSession.id,
      workoutExerciseId,
    );
    if (!created) return;
    setActiveSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((ex) =>
          ex.id === workoutExerciseId ? { ...ex, sets: [...ex.sets, created] } : ex,
        ),
      };
    });
  };

  const handleDeleteSet = (setId: string) => {
    setActiveSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((ex) => ({
          ...ex,
          sets: ex.sets
            .filter((s) => s.id !== setId)
            .map((s, idx) => ({ ...s, set_number: idx + 1 })),
        })),
      };
    });
    void workoutRedesignService.deleteSessionSet(setId);
  };

  const handleAddExercisesToSession = async (selected: CatalogExercise[]) => {
    if (!selected.length) return;
    if (!activeSession) {
      const started = await workoutRedesignService.startSession(
        customWorkoutDay(selected, todayWeekday, t('workoutsV1.customName')),
        effectiveDate,
      );
      setActiveSession(started);
      setAddExerciseOpen(false);
      setScreen('active');
      return;
    }
    const added = await workoutRedesignService.addExercisesToSession(activeSession.id, selected);
    setActiveSession((prev) => {
      if (!prev) return prev;
      return { ...prev, exercises: [...prev.exercises, ...added] };
    });
    setAddExerciseOpen(false);
  };

  const handleCreateCustomExercise = async (input: {
    name: string;
    muscle_group: string;
    equipment: string;
  }): Promise<CatalogExercise> => {
    const created = await workoutRedesignService.createCustomExercise(input);
    setCustomExercises((prev) => [created, ...prev]);
    return created;
  };

  const handleFinishSession = async (minutes: number) => {
    if (
      !activeSession ||
      !activeSession.exercises.some((ex) => ex.sets.some((set) => set.completed))
    )
      return;
    const timeRange = workoutTimeRange(activeSession.started_at, minutes);
    const snapshot = { ...activeSession, ...timeRange };
    const stats = computeWorkoutCompleteStats(snapshot, priorBestsMap, Date.now());
    await workoutRedesignService.finishSession(activeSession.id, 7, true, timeRange);
    let programPending = false;
    if (activeSession.programOrigin) {
      const { programId, sessionKey, weekNumber, isFinal } = activeSession.programOrigin;
      try {
        const updated = await completeProgramSession(
          programId,
          sessionKey,
          weekNumber,
          isFinal,
          user?.id,
        );
        if (updated) {
          setProgramEnrollments((prev) => ({ ...prev, [programId]: updated }));
        }
      } catch {
        programPending = true;
      }
    }

    const workoutName = activeSession.name || t('workoutsV1.customName');
    setActiveSession(null);
    setCompletionSummary({ workoutName, stats, programPending });
    setScreen('complete');

    if (onSaved) {
      onSaved({
        id: snapshot.id,
        user_id: user?.id ?? 'guest',
        local_date: snapshot.local_date,
        name: workoutName,
        type: 'strength',
        start_time: snapshot.started_at,
        end_time: snapshot.ended_at,
        duration_minutes: stats.durationMinutes,
        calories_burned: null,
        notes: null,
        effort: 'good',
        exercises: [],
        created_at: snapshot.started_at,
        updated_at: snapshot.ended_at,
      } as unknown as WorkoutWithDetails);
    }

    void workoutRedesignService.fetchPersonalBests().then((pbs) => {
      const next: Record<string, { weight_kg: number; reps: number }> = {};
      for (const pb of pbs) {
        next[pb.exercise_name.toLowerCase().trim()] = {
          weight_kg: pb.weight_kg,
          reps: pb.reps,
        };
      }
      setPriorBestsMap(next);
    });
  };

  const handleDiscardSession = async () => {
    if (activeSession) {
      await workoutRedesignService.discardSession(activeSession.id);
    }
    setActiveSession(null);
    setScreen('start');
  };

  const handleUpdateSettings = async (updates: Partial<WorkoutSettings>) => {
    setSettings((prev) => ({ ...prev, ...updates }));
    const saved = await workoutRedesignService.updateWorkoutSettings(updates);
    setSettings(saved);
  };

  const inspectCatalogExercise = (ex: { id: string; name: string }) => {
    const match = [...customExercises, ...EXERCISE_CATALOG].find(
      (c) => c.id === ex.id || c.name.toLowerCase().trim() === ex.name.toLowerCase().trim(),
    );
    setInspectedExercise({
      id: match?.id ?? ex.id,
      name: ex.name,
      muscleGroup: match?.primary_muscle,
      equipment: match?.equipment,
    });
  };

  const freeProgramAvailable =
    commerceCatalog?.free_program_available ?? eligibility?.free_program_available ?? isPro;

  const userFirstName = profile?.nickname?.trim().split(/\s+/)[0] || profile?.username || 'friend';

  const screenDepth =
    screen === 'start'
      ? 0
      : screen === 'building_plan'
        ? 2
        : ['build_plan', 'settings'].includes(screen) && activePlan
          ? 2
          : 1;
  const containerBackDepth = screenDepth + (selectedDayPreview ? 1 : 0);

  const handleContainerBack = () => {
    if (savingSession || programActionBusy) return;
    if (selectedDayPreview) {
      setSelectedDayPreview(null);
      return;
    }
    if (seeAllProgramsOpen) {
      setSeeAllProgramsOpen(false);
      return;
    }
    if (screen === 'building_plan') {
      setScreen('build_plan');
      return;
    }
    if (screen === 'build_plan' || screen === 'settings') {
      setScreen(activePlan ? 'your_plan' : 'start');
      return;
    }
    if (['active', 'my_program', 'your_plan', 'complete'].includes(screen)) {
      setScreen('start');
      return;
    }
    onClose();
  };

  useBrowserModalBack(visible, handleContainerBack, {
    depth: containerBackDepth,
    onDepthChange: handleContainerBack,
  });

  const programExercises = useMemo(() => {
    const origin = activeSession?.programOrigin;
    const enrolled = origin && programEnrollments[origin.programId];
    if (!enrolled) return undefined;
    return expandProgramCalendar(enrolled.program_snapshot, enrolled.started_at).sessions.find(
      (s) => s.sessionKey === origin.sessionKey,
    )?.exercises;
  }, [activeSession?.programOrigin, programEnrollments]);

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleContainerBack}>
      <View style={styles.root} testID={testID}>
        {screen === 'my_program' && activeProgramId && programEnrollments[activeProgramId] ? (
          <MyProgramV1Screen
            key={activeProgramId}
            enrollment={programEnrollments[activeProgramId]!}
            completing={programActionBusy || savingSession}
            error={errorMsg}
            onStartSession={(planDay, session, isFinal) => {
              void handleStartDaySession(planDay, {
                programId: activeProgramId,
                sessionKey: session.sessionKey,
                weekNumber: session.weekNumber,
                isFinal,
              });
            }}
            onMarkComplete={async (session, allFinished) => {
              await handleMarkProgramSessionComplete(activeProgramId, session, allFinished);
            }}
            onBack={() => setScreen('start')}
          />
        ) : screen === 'active' && activeSession ? (
          <ActiveWorkoutV1Screen
            session={activeSession}
            programExercises={programExercises}
            saving={savingSession}
            saveError={errorMsg}
            weightUnit={settings.weight_unit}
            autoRestTimer={false}
            onMinimize={() => setScreen('start')}
            onFinish={(minutes) => {
              void runWorkoutSave(() => handleFinishSession(minutes));
            }}
            onInspectExercise={inspectCatalogExercise}
            onOpenAddExercise={() => setAddExerciseOpen(true)}
            onTickSet={handleTickSet}
            onAddSet={(weId) => {
              void runWorkoutSave(() => handleAddSet(weId));
            }}
            onDeleteSet={handleDeleteSet}
          />
        ) : screen === 'complete' && completionSummary ? (
          <WorkoutCompleteV1Screen
            workoutName={completionSummary.workoutName}
            userFirstName={userFirstName}
            programPending={completionSummary.programPending}
            weightUnit={settings.weight_unit}
            stats={completionSummary.stats}
            onDone={onClose}
          />
        ) : screen === 'build_plan' ? (
          <BuildPlanV1Screen
            inputs={builderInputs}
            goalType={goalType}
            onChangeInputs={setBuilderInputs}
            onChangeGoalType={setGoalType}
            onBuild={() => {
              void runGeneratePlan(builderInputs, buildMode);
            }}
            onBack={() => setScreen(activePlan ? 'your_plan' : 'start')}
          />
        ) : screen === 'building_plan' ? (
          <BuildingPlanV1Screen
            inputs={builderInputs}
            error={buildError}
            onRetry={() => {
              void runGeneratePlan(builderInputs, buildMode);
            }}
            onCancel={() => setScreen('build_plan')}
          />
        ) : screen === 'your_plan' && activePlan ? (
          <YourPlanV1Screen
            error={errorMsg}
            todayWeekday={todayWeekday}
            saving={savingSession}
            plan={activePlan}
            goalType={goalType}
            totalWeeks={eligibility?.total_weeks ?? 12}
            retriesRemaining={eligibility?.retries_remaining ?? 0}
            rebuildCredits={eligibility?.rebuild_credits ?? 0}
            cooldownActive={eligibility?.reason === 'cooldown'}
            onStartPlan={() => {
              const targetDay =
                todayPlanDay && !todayPlanDay.is_rest && todayPlanDay.exercises.length
                  ? todayPlanDay
                  : upNextPlanDay;
              if (targetDay) {
                void handleStartDaySession(targetDay);
              } else {
                void handleStartEmpty();
              }
            }}
            onOpenDay={(day) => setSelectedDayPreview(day)}
            onRetryOrRebuild={handleRetryOrRebuild}
            onEditDays={() => {
              setBuildMode(
                (eligibility?.retries_remaining ?? 0) > 0
                  ? 'retry'
                  : (eligibility?.rebuild_credits ?? 0) > 0
                    ? 'credit_rebuild'
                    : 'cooldown_rebuild',
              );
              setScreen('build_plan');
            }}
            onOpenSettings={() => setScreen('settings')}
            onBack={() => setScreen('start')}
          />
        ) : screen === 'settings' ? (
          <SafeAreaView style={styles.root} testID="screen-workout-settings-v1">
            <View style={styles.settingsHeader}>
              <Pressable
                onPress={() => setScreen(activePlan ? 'your_plan' : 'start')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('common.back')}
                style={styles.circleBtn}
                testID="workout-settings-v1-back"
              >
                <ChevronLeftIcon size={20} color={colors.textHi} />
              </Pressable>
              <Text variant="rowTitle" color="textHi">
                {t('workoutsV1.planActionMenuSettings')}
              </Text>
              <View style={styles.headerSpacer} />
            </View>
            <ScrollView contentContainerStyle={styles.settingsBody}>
              <Text variant="eyebrow" color="textLo">
                {t('workoutsV1.weightUnits')}
              </Text>
              <Segmented
                options={[
                  { value: 'kg', label: 'kg' },
                  { value: 'lbs', label: 'lbs' },
                ]}
                value={settings.weight_unit}
                onChange={(val) => {
                  void handleUpdateSettings({ weight_unit: val as 'kg' | 'lbs' });
                }}
              />
            </ScrollView>
          </SafeAreaView>
        ) : (
          <WorkoutStartV1Screen
            loading={loading || savingSession || programActionBusy}
            onDiscardDraft={() => void runWorkoutSave(handleDiscardSession)}
            enrollments={programEnrollments}
            error={errorMsg}
            activePlan={activePlan}
            todayPlanDay={todayPlanDay}
            upNextPlanDay={upNextPlanDay}
            inProgressSession={activeSession}
            isPro={isPro}
            currentWeek={eligibility?.current_week ?? 1}
            goalType={goalType}
            daysPerWeek={builderInputs.days_per_week}
            programs={programs}
            seeAllProgramsOpen={seeAllProgramsOpen}
            onSetSeeAllProgramsOpen={setSeeAllProgramsOpen}
            onStartPlanWorkout={() => {
              if (todayPlanDay) {
                void handleStartDaySession(todayPlanDay);
              }
            }}
            onResumeWorkout={() => setScreen('active')}
            onTrainNextDay={() => {
              if (upNextPlanDay) {
                void handleStartDaySession(upNextPlanDay);
              }
            }}
            onStartEmptyWorkout={() => {
              void handleStartEmpty();
            }}
            onOpenYourPlan={() => {
              if (activePlan) {
                setScreen('your_plan');
              } else if (isPro) {
                setBuildMode('initial');
                setScreen('build_plan');
              } else {
                onClose();
                router.push('/paywall' as Href);
              }
            }}
            onBuildPlan={() => {
              setBuildMode('initial');
              setScreen('build_plan');
            }}
            onOpenPaywall={() => {
              onClose();
              router.push('/paywall' as Href);
            }}
            onOpenHistory={() => setHistoryModalOpen(true)}
            onPressProgram={(prog) => {
              void handlePressProgram(prog);
            }}
            onRetry={() => {
              void loadAll();
            }}
            onClose={onClose}
          />
        )}

        {/* Day exercises quick sheet from 59 · Your plan */}
        <Sheet
          visible={Boolean(selectedDayPreview)}
          onClose={() => setSelectedDayPreview(null)}
          accessibilityLabel={selectedDayPreview?.name ?? 'Workout day'}
          testID="sheet-plan-day-preview"
        >
          {selectedDayPreview ? (
            <View style={styles.daySheetRoot}>
              <View style={styles.daySheetHeader}>
                <View style={styles.flexOne}>
                  <Text variant="titleS" color="textHi">
                    {selectedDayPreview.name}
                  </Text>
                  <Text variant="meta" color="textLo" tabular>
                    {exerciseSummary(
                      selectedDayPreview.exercises.length,
                      selectedDayPreview.about_minutes,
                    )}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setSelectedDayPreview(null)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.cancel')}
                  style={styles.circleBtn}
                >
                  <CloseIcon size={18} color={colors.textHi} />
                </Pressable>
              </View>

              <ScrollView
                style={styles.daySheetList}
                contentContainerStyle={styles.daySheetListContent}
              >
                {selectedDayPreview.exercises.map((ex, idx) => (
                  <Pressable
                    key={`${ex.id}-${idx}`}
                    onPress={() => {
                      setSelectedDayPreview(null);
                      inspectCatalogExercise({ id: ex.id, name: ex.name });
                    }}
                    style={styles.daySheetRow}
                    accessibilityRole="button"
                    accessibilityLabel={ex.name}
                  >
                    <View style={styles.daySheetIcon}>
                      <DumbbellIcon size={16} color={colors.textMid} />
                    </View>
                    <View style={styles.flexOne}>
                      <Text variant="rowTitle" color="textHi">
                        {ex.name}
                      </Text>
                      <Text variant="meta" color="textLo" tabular>
                        {`${ex.target_sets} sets × ${ex.target_reps} reps`}
                      </Text>
                    </View>
                    <ChevronRightIcon size={16} color={colors.textLo} />
                  </Pressable>
                ))}
              </ScrollView>

              <PrimaryButton
                title={t('workoutsV1.startWorkout')}
                showArrow
                onPress={() => {
                  const day = selectedDayPreview;
                  setSelectedDayPreview(null);
                  void handleStartDaySession(day);
                }}
                testID="day-preview-start-btn"
              />
            </View>
          ) : null}
        </Sheet>

        {/* 45 · Add exercise */}
        <AddExerciseModalV1
          visible={addExerciseOpen}
          dayName={activeSession?.name}
          existingExerciseNames={
            activeSession ? activeSession.exercises.map((ex) => ex.exercise_name) : []
          }
          customExercises={customExercises}
          onInspectExercise={(ex) => inspectCatalogExercise({ id: ex.id, name: ex.name })}
          onAddExercises={(selected) => {
            void runWorkoutSave(() => handleAddExercisesToSession(selected));
          }}
          onCreateExercise={handleCreateCustomExercise}
          onClose={() => setAddExerciseOpen(false)}
        />

        {/* 60 · Rebuild sheet */}
        <RebuildSheetV1
          visible={rebuildSheetOpen}
          catalog={commerceCatalog}
          onClose={() => setRebuildSheetOpen(false)}
          onUnlocked={() => {
            setRebuildSheetOpen(false);
            void loadAll().then(() => {
              setBuildMode('credit_rebuild');
              setScreen('build_plan');
            });
          }}
        />

        {/* 48 · Program detail */}
        <ProgramDetailV1Modal
          visible={Boolean(detailProgram) && !unlockProgramTarget}
          program={detailProgram}
          hasEnrollment={Boolean(detailProgram && programEnrollments[detailProgram.id])}
          catalog={commerceCatalog}
          isPro={isPro}
          freeProgramAvailable={freeProgramAvailable}
          busy={programActionBusy}
          onUnlock={() => {
            if (!detailProgram) return;
            const target = detailProgram;
            setDetailProgram(null);
            setUnlockProgramTarget(target);
          }}
          onStartOrContinue={() => {
            if (!detailProgram) return;
            void handleOpenOrEnrollProgram(detailProgram);
          }}
          onClose={() => setDetailProgram(null)}
        />

        {/* 61 · Unlock program sheet */}
        <UnlockProgramSheetV1
          visible={Boolean(unlockProgramTarget)}
          program={unlockProgramTarget}
          catalog={commerceCatalog}
          isPro={isPro}
          freeProgramAvailable={freeProgramAvailable}
          onClose={() => setUnlockProgramTarget(null)}
          onCheckAccess={async (id) => {
            const fresh = await fetchWorkoutPrograms(user?.id);
            return fresh.some((p) => p.id === id && p.unlocked);
          }}
          onUnlocked={() => {
            const justUnlocked = unlockProgramTarget;
            setUnlockProgramTarget(null);
            if (justUnlocked) {
              if (isPro && freeProgramAvailable) {
                setEligibility((prev) =>
                  prev ? { ...prev, free_program_available: false } : prev,
                );
                void fetchWorkoutCommerceCatalog({ isPro, freeProgramAvailable: false }).then(
                  setCommerceCatalog,
                );
              }
              void handleOpenOrEnrollProgram({ ...justUnlocked, unlocked: true });
            }
          }}
          onOpenPaywall={() => {
            setUnlockProgramTarget(null);
            onClose();
            router.push('/paywall' as Href);
          }}
        />

        {/* 87/88 Workout history */}
        {historyModalOpen ? (
          <WorkoutHistoryCalendarModal
            visible={historyModalOpen}
            initialDate={initialHistoryDate}
            onClose={() => setHistoryModalOpen(false)}
          />
        ) : null}

        {/* 89/90 Exercise detail */}
        {inspectedExercise ? (
          <ExerciseDetailModal
            visible={Boolean(inspectedExercise)}
            exercise={inspectedExercise}
            onClose={() => setInspectedExercise(null)}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  settingsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.xs,
    paddingBottom: space.md,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: {
    width: 44,
  },
  settingsBody: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xxl,
    gap: space.lg,
  },
  settingsCard: {
    gap: space.lg,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 44,
  },
  flexOne: {
    flex: 1,
  },
  daySheetRoot: {
    paddingHorizontal: layout.sheetPaddingX,
    paddingBottom: space.xl,
    gap: space.lg,
  },
  daySheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  daySheetList: {
    maxHeight: 340,
  },
  daySheetListContent: {
    gap: space.sm,
  },
  daySheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s2,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.md,
    minHeight: 56,
  },
  daySheetIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
