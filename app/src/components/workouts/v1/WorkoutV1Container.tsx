import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import {
  EXERCISE_CATALOG,
  computeWorkoutCompleteStats,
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
  Card,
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
import { ProgramUnlockedV1Screen } from './ProgramUnlockedV1Screen';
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
  initialScreen?: WorkoutV1InitialScreen;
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
  | 'program_unlocked'
  | 'my_program';

type BuildMode = 'initial' | 'retry' | 'credit_rebuild' | 'cooldown_rebuild';

const DEFAULT_AI_INPUTS: AiWorkoutInputs = {
  location: 'advanced_gym',
  days_per_week: 4,
  training_days: [1, 2, 4, 5],
  session_minutes: 60,
  split: 'ppl',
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

export function WorkoutV1Container({
  visible,
  onClose,
  defaultDate,
  initialScreen = 'start',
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activePlan, setActivePlan] = useState<GeneratedWorkoutPlan | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveWorkoutSession | null>(null);
  const [eligibility, setEligibility] = useState<WorkoutEligibilityResponse | null>(null);
  const [settings, setSettings] = useState<WorkoutSettings>({
    weight_unit: profile?.units === 'imperial' ? 'lbs' : 'kg',
    rest_timer_sound: true,
    rest_timer_vibrate: true,
    auto_start_rest_timer: true,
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
  const [unlockedCelebrationProgram, setUnlockedCelebrationProgram] =
    useState<WorkoutProgramWithUnlock | null>(null);
  const [myProgramInitialSchedule, setMyProgramInitialSchedule] = useState(false);
  const [activeProgramId, setActiveProgramId] = useState<string | null>(null);
  const [programActionBusy, setProgramActionBusy] = useState(false);
  const [activeProgramSession, setActiveProgramSession] = useState<{
    programId: string;
    sessionKey: string;
    weekNumber: number;
    isFinal: boolean;
  } | null>(null);
  const [rebuildSheetOpen, setRebuildSheetOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [completionSummary, setCompletionSummary] = useState<{
    workoutName: string;
    stats: SessionCompletionStats;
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

      const freeAvail = eligRes.free_program_available ?? isPro;
      const [catalog, enrollmentList] = await Promise.all([
        fetchWorkoutCommerceCatalog({
          isPro,
          freeProgramAvailable: freeAvail,
        }),
        fetchProgramEnrollments(user?.id),
      ]);
      setCommerceCatalog(catalog);

      const enrollmentMap: Record<string, ProgramEnrollment> = {};
      for (const enr of enrollmentList) {
        enrollmentMap[enr.program_id] = enr;
      }
      setProgramEnrollments(enrollmentMap);

      return { planRes, eligRes };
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
    setUnlockedCelebrationProgram(null);
    setMyProgramInitialSchedule(false);
    setActiveProgramSession(null);
    setProgramActionBusy(false);
    setRebuildSheetOpen(false);
    setAddExerciseOpen(false);
    setHistoryModalOpen(initialScreen === 'history');
    setSeeAllProgramsOpen(initialScreen === 'programs');
    setScreen(initialScreen === 'your_plan' ? 'your_plan' : 'start');

    void loadAll().then((res) => {
      if (initialScreen === 'your_plan' && !res?.planRes) {
        setScreen(isPro ? 'build_plan' : 'start');
      }
    });
  }, [visible, initialScreen, currentGoalProfile?.goal, isPro, loadAll]);

  const todayWeekday = useMemo(() => getWeekdayNumber(effectiveDate), [effectiveDate]);

  const todayPlanDay = useMemo(() => {
    if (!activePlan) return null;
    return activePlan.days.find((d) => d.weekday === todayWeekday) ?? null;
  }, [activePlan, todayWeekday]);

  const upNextPlanDay = useMemo(() => {
    if (!activePlan) return null;
    return getNextTrainingDay(activePlan.days, todayWeekday);
  }, [activePlan, todayWeekday]);

  const handleStartDaySession = async (day: GeneratedPlanDay) => {
    setErrorMsg(null);
    try {
      const started = await workoutRedesignService.startSession(day, effectiveDate);
      setActiveSession(started);
      setScreen('active');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('common.errorTitle'));
    }
  };

  const handleStartEmpty = async () => {
    setErrorMsg(null);
    try {
      const started = await workoutRedesignService.startEmptyWorkout(effectiveDate);
      setActiveSession(started);
      setScreen('active');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('common.errorTitle'));
    }
  };

  const handlePressProgram = (program: WorkoutProgramWithUnlock) => {
    setSeeAllProgramsOpen(false);
    setDetailProgram(program);
  };

  const handleOpenOrEnrollProgram = async (
    program: WorkoutProgramWithUnlock,
    openSchedule = false,
  ) => {
    setMyProgramInitialSchedule(openSchedule);
    const existing = programEnrollments[program.id];
    if (existing) {
      setActiveProgramId(program.id);
      setDetailProgram(null);
      setScreen('my_program');
      return;
    }

    setProgramActionBusy(true);
    try {
      const enrolled = await startProgramEnrollment(program, effectiveDate, user?.id);
      setProgramEnrollments((prev) => ({ ...prev, [program.id]: enrolled }));
      setActiveProgramId(program.id);
      setDetailProgram(null);
      setScreen('my_program');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('common.errorTitle'));
    } finally {
      setProgramActionBusy(false);
    }
  };

  const handleMarkProgramSessionComplete = async (
    programId: string,
    session: ExpandedProgramSession,
    allFinished: boolean,
  ) => {
    setProgramActionBusy(true);
    try {
      const updated = await completeProgramSession(
        programId,
        session.sessionKey,
        session.weekNumber,
        allFinished,
        user?.id,
      );
      if (updated) {
        setProgramEnrollments((prev) => ({ ...prev, [programId]: updated }));
      } else {
        setProgramEnrollments((prev) => {
          const cur = prev[programId];
          if (!cur) return prev;
          const nextKeys = cur.completed_session_keys.includes(session.sessionKey)
            ? cur.completed_session_keys
            : [...cur.completed_session_keys, session.sessionKey];
          return {
            ...prev,
            [programId]: {
              ...cur,
              completed_session_keys: nextKeys,
              current_week: Math.max(cur.current_week, session.weekNumber),
              status: allFinished ? 'completed' : cur.status,
              completed_at: allFinished ? new Date().toISOString() : cur.completed_at,
            },
          };
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('common.errorTitle'));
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
    if (!activeSession || selected.length === 0) return;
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

  const handleFinishSession = async () => {
    if (!activeSession) return;
    const snapshot = {
      ...activeSession,
      ended_at: new Date().toISOString(),
    };
    const stats = computeWorkoutCompleteStats(snapshot, priorBestsMap, Date.now());
    await workoutRedesignService.finishSession(activeSession.id, 7, true);
    if (activeProgramSession) {
      const { programId, sessionKey, weekNumber, isFinal } = activeProgramSession;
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
        // Session log itself is complete; manual mark complete remains available in My Program.
      } finally {
        setActiveProgramSession(null);
      }
    }

    const workoutName = activeSession.name || 'Workout';
    setActiveSession(null);
    setCompletionSummary({ workoutName, stats });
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

  const handleShareToFeed = () => {
    if (!completionSummary) return;
    const { workoutName, stats } = completionSummary;
    const factor = settings.weight_unit === 'lbs' ? 2.20462 : 1;
    const volumeText = `${Math.round(stats.totalVolumeKg * factor).toLocaleString('en-US')} ${settings.weight_unit}`;
    const draft = t('workoutsV1.sharePostDraft', {
      name: workoutName,
      sets: stats.completedSets,
      volume: volumeText,
      time: stats.formattedDuration,
    });
    onClose();
    router.push({
      pathname: '/feed/create',
      params: { prefill: draft },
    } as unknown as Href);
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
    eligibility?.free_program_available ?? commerceCatalog?.free_program_available ?? isPro;

  const userFirstName = profile?.nickname?.trim().split(/\s+/)[0] || profile?.username || 'friend';

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root} testID={testID}>
        {screen === 'program_unlocked' && unlockedCelebrationProgram ? (
          <ProgramUnlockedV1Screen
            program={unlockedCelebrationProgram}
            userFirstName={userFirstName}
            busy={programActionBusy}
            onStartWeekOne={() => {
              const target = unlockedCelebrationProgram;
              setUnlockedCelebrationProgram(null);
              void handleOpenOrEnrollProgram(target, false);
            }}
            onSeeSchedule={() => {
              const target = unlockedCelebrationProgram;
              setUnlockedCelebrationProgram(null);
              void handleOpenOrEnrollProgram(target, true);
            }}
          />
        ) : screen === 'my_program' && activeProgramId && programEnrollments[activeProgramId] ? (
          <MyProgramV1Screen
            key={`${activeProgramId}-${String(myProgramInitialSchedule)}`}
            enrollment={programEnrollments[activeProgramId]!}
            completing={programActionBusy}
            initialScheduleOpen={myProgramInitialSchedule}
            onStartSession={(planDay, session) => {
              const currentEnr = programEnrollments[activeProgramId];
              const isFinal =
                currentEnr != null &&
                session.weekNumber >= currentEnr.program_snapshot.duration_weeks &&
                currentEnr.completed_session_keys.length + 1 >=
                  currentEnr.program_snapshot.duration_weeks *
                    currentEnr.program_snapshot.days_per_week;
              setActiveProgramSession({
                programId: activeProgramId,
                sessionKey: session.sessionKey,
                weekNumber: session.weekNumber,
                isFinal,
              });
              void handleStartDaySession(planDay);
            }}
            onMarkComplete={async (session, allFinished) => {
              await handleMarkProgramSessionComplete(activeProgramId, session, allFinished);
            }}
            onBack={() => setScreen('start')}
          />
        ) : screen === 'active' && activeSession ? (
          <ActiveWorkoutV1Screen
            session={activeSession}
            weightUnit={settings.weight_unit}
            autoRestTimer={settings.auto_start_rest_timer}
            onMinimize={() => setScreen('start')}
            onFinish={() => {
              void handleFinishSession();
            }}
            onInspectExercise={inspectCatalogExercise}
            onOpenAddExercise={() => setAddExerciseOpen(true)}
            onTickSet={handleTickSet}
            onAddSet={(weId) => {
              void handleAddSet(weId);
            }}
            onDeleteSet={handleDeleteSet}
            onDiscardSession={() => {
              void handleDiscardSession();
            }}
          />
        ) : screen === 'complete' && completionSummary ? (
          <WorkoutCompleteV1Screen
            workoutName={completionSummary.workoutName}
            userFirstName={userFirstName}
            weightUnit={settings.weight_unit}
            stats={completionSummary.stats}
            onShareToFeed={handleShareToFeed}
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
            plan={activePlan}
            goalType={goalType}
            totalWeeks={eligibility?.total_weeks ?? 12}
            retriesRemaining={eligibility?.retries_remaining ?? 0}
            rebuildCredits={eligibility?.rebuild_credits ?? 0}
            cooldownActive={eligibility?.reason === 'cooldown'}
            onStartPlan={() => {
              const targetDay =
                todayPlanDay && !todayPlanDay.is_rest ? todayPlanDay : upNextPlanDay;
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
                WEIGHT UNIT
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

              <Card style={styles.settingsCard}>
                <View style={styles.settingRow}>
                  <Text variant="rowTitle" color="textHi" style={styles.flexOne}>
                    Auto-start rest timer
                  </Text>
                  <Switch
                    value={settings.auto_start_rest_timer}
                    onValueChange={(v) => {
                      void handleUpdateSettings({ auto_start_rest_timer: v });
                    }}
                    trackColor={{ false: colors.s3, true: colors.apricot }}
                    thumbColor={colors.textHi}
                  />
                </View>

                <View style={styles.settingRow}>
                  <Text variant="rowTitle" color="textHi" style={styles.flexOne}>
                    Rest timer sound
                  </Text>
                  <Switch
                    value={settings.rest_timer_sound}
                    onValueChange={(v) => {
                      void handleUpdateSettings({ rest_timer_sound: v });
                    }}
                    trackColor={{ false: colors.s3, true: colors.apricot }}
                    thumbColor={colors.textHi}
                  />
                </View>

                <View style={styles.settingRow}>
                  <Text variant="rowTitle" color="textHi" style={styles.flexOne}>
                    Rest timer haptics
                  </Text>
                  <Switch
                    value={settings.rest_timer_vibrate}
                    onValueChange={(v) => {
                      void handleUpdateSettings({ rest_timer_vibrate: v });
                    }}
                    trackColor={{ false: colors.s3, true: colors.apricot }}
                    thumbColor={colors.textHi}
                  />
                </View>
              </Card>
            </ScrollView>
          </SafeAreaView>
        ) : (
          <WorkoutStartV1Screen
            loading={loading}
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
                    {t('workoutsV1.exercisesMinutesMeta', {
                      exercises: selectedDayPreview.exercises.length,
                      minutes: selectedDayPreview.about_minutes || 45,
                    })}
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
            void handleAddExercisesToSession(selected);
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
          onUnlocked={() => {
            const justUnlocked = unlockProgramTarget;
            setUnlockProgramTarget(null);
            if (justUnlocked) {
              const unlockedCopy: WorkoutProgramWithUnlock = { ...justUnlocked, unlocked: true };
              setPrograms((prev) => prev.map((p) => (p.id === unlockedCopy.id ? unlockedCopy : p)));
              setUnlockedCelebrationProgram(unlockedCopy);
              setScreen('program_unlocked');
              void (async () => {
                try {
                  const enrolled = await startProgramEnrollment(
                    unlockedCopy,
                    effectiveDate,
                    user?.id,
                  );
                  setProgramEnrollments((prev) => ({ ...prev, [unlockedCopy.id]: enrolled }));
                  setActiveProgramId(unlockedCopy.id);
                } catch {
                  // Retry handled gracefully when tapping Start week 1
                }
                await loadAll();
              })();
              return;
            }
            void loadAll();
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
