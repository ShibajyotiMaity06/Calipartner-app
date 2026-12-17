import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  EXERCISE_CATALOG,
  suggestedWorkoutMinutes,
  type ExpandedProgramExercise,
  type WorkoutSetType,
} from '@calipartner/core';
import {
  Card,
  Input,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  DumbbellIcon,
  LinkButton,
  MinusIcon,
  PlusIcon,
  PrimaryButton,
  SecondaryButton,
  Sheet,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';
import type {
  ActiveWorkoutSession,
  SessionExercise,
  SessionSet,
} from '@/services/workoutRedesignService';

export interface ActiveWorkoutV1ScreenProps {
  session: ActiveWorkoutSession;
  programExercises?: readonly ExpandedProgramExercise[];
  weightUnit: 'kg' | 'lbs';
  autoRestTimer: boolean;
  saving?: boolean;
  saveError?: string | null;
  onMinimize: () => void;
  onFinish: (minutes: number) => void;
  onInspectExercise: (ex: { id: string; name: string }) => void;
  onOpenAddExercise: () => void;
  onTickSet: (
    setId: string,
    completed: boolean,
    reps?: number,
    weightKg?: number | null,
    setType?: WorkoutSetType,
  ) => void;
  onAddSet: (workoutExerciseId: string) => void;
  onDeleteSet: (setId: string) => void;
}

const LB_PER_KG = 2.20462;

function toDisplayWeight(kg: number | null | undefined, unit: 'kg' | 'lbs'): number {
  if (kg == null || !Number.isFinite(kg)) return 0;
  if (unit === 'lbs') {
    return Math.round(kg * LB_PER_KG * 2) / 2;
  }
  return Math.round(kg * 100) / 100;
}

function toKgFromDisplay(displayVal: number, unit: 'kg' | 'lbs'): number {
  const safe = Math.max(0, displayVal);
  if (unit === 'lbs') {
    return Math.round((safe / LB_PER_KG) * 100) / 100;
  }
  return Math.round(safe * 100) / 100;
}

function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function formatMuscleSubtitle(name: string): string {
  const match = EXERCISE_CATALOG.find(
    (c) => c.name.toLowerCase().trim() === name.toLowerCase().trim(),
  );
  if (!match) return 'Strength';
  const muscle = match.primary_muscle.replace(/_/g, ' ');
  const equip = match.equipment.replace(/_/g, ' ');
  const cap = (s: string) => s.replace(/\b\w/g, (ch) => ch.toUpperCase());
  return `${cap(muscle)} · ${cap(equip)}`;
}

function setBadgeText(set: SessionSet): string {
  if (set.set_type === 'warmup' || set.is_warmup) return 'W';
  if (set.set_type === 'drop') return 'D';
  if (set.set_type === 'failure') return 'F';
  return String(set.set_number);
}

function previousText(set: SessionSet, unit: 'kg' | 'lbs'): string {
  if (set.previous_weight_kg != null && set.previous_reps != null) {
    return `${toDisplayWeight(set.previous_weight_kg, unit)} × ${set.previous_reps}`;
  }
  if (set.previous_performance) return set.previous_performance;
  return '—';
}

export function ActiveWorkoutV1Screen({
  session,
  programExercises,
  weightUnit,
  autoRestTimer,
  saving = false,
  saveError,
  onMinimize,
  onFinish,
  onInspectExercise,
  onOpenAddExercise,
  onTickSet,
  onAddSet,
  onDeleteSet,
}: ActiveWorkoutV1ScreenProps): React.JSX.Element {
  const [activeExerciseId, setActiveExerciseId] = useState<string>(
    () => session.exercises[0]?.id ?? '',
  );
  const [duration, setDuration] = useState('');
  const minutes = Number(duration);
  const validDuration = Number.isInteger(minutes) && minutes > 0 && minutes <= 1440;
  const [restSecondsLeft, setRestSecondsLeft] = useState<number>(0);

  // Set stepper sheet state (44 bottom sheet)
  const [stepperTarget, setStepperTarget] = useState<{
    exercise: SessionExercise;
    set: SessionSet;
  } | null>(null);
  const [editWeightDisplay, setEditWeightDisplay] = useState<number>(0);
  const [editReps, setEditReps] = useState<number>(10);

  // Set type sheet state (72 / 73)
  const [setTypeTarget, setSetTypeTarget] = useState<{
    exercise: SessionExercise;
    set: SessionSet;
  } | null>(null);

  const [reviewOpen, setReviewOpen] = useState(false);

  useBrowserModalBack(Boolean(stepperTarget), () => setStepperTarget(null));
  useBrowserModalBack(Boolean(setTypeTarget), () => setSetTypeTarget(null));
  useBrowserModalBack(reviewOpen, () => setReviewOpen(false));

  // Keep activeExerciseId synced if exercises list changes
  useEffect(() => {
    if (!session.exercises.some((ex) => ex.id === activeExerciseId)) {
      setActiveExerciseId(session.exercises[0]?.id ?? '');
    }
  }, [session.exercises, activeExerciseId]);

  // Live rest timer countdown
  useEffect(() => {
    if (restSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setRestSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [restSecondsLeft]);

  const { totalSets, doneSets } = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const ex of session.exercises) {
      total += ex.sets.length;
      done += ex.sets.filter((s) => s.completed).length;
    }
    return { totalSets: total, doneSets: done };
  }, [session.exercises]);

  const activeIdx = Math.max(
    0,
    session.exercises.findIndex((ex) => ex.id === activeExerciseId),
  );
  const activeExercise = session.exercises[activeIdx] ?? null;
  const planned = programExercises?.[activeIdx];
  const target = planned?.name === activeExercise?.exercise_name ? planned : undefined;
  const timedUnit =
    target?.duration_min != null
      ? t('workoutsV1.minutesUnit')
      : target?.duration_sec != null || target?.work_sec != null
        ? t('workoutsV1.secondsUnit')
        : null;
  const upNextExercises = useMemo(
    () => session.exercises.filter((ex) => ex.id !== activeExercise?.id),
    [session.exercises, activeExercise?.id],
  );

  const openStepper = (exercise: SessionExercise, set: SessionSet) => {
    const initialKg = set.weight_kg ?? set.previous_weight_kg ?? exercise.target_weight_kg ?? 0;
    setEditWeightDisplay(toDisplayWeight(initialKg, weightUnit));
    setEditReps(set.reps || set.previous_reps || exercise.target_reps || 10);
    setStepperTarget({ exercise, set });
  };

  const handleToggleSetCheck = (exercise: SessionExercise, set: SessionSet) => {
    const nextDone = !set.completed;
    const weightKg = timedUnit
      ? null
      : (set.weight_kg ?? set.previous_weight_kg ?? exercise.target_weight_kg ?? null);
    onTickSet(set.id, nextDone, set.reps, weightKg, set.set_type);
    if (nextDone && autoRestTimer && exercise.rest_seconds > 0) {
      setRestSecondsLeft(exercise.rest_seconds);
    }
  };

  const handleSaveStepper = () => {
    if (!stepperTarget) return;
    const { exercise, set } = stepperTarget;
    const weightKg =
      !timedUnit && editWeightDisplay > 0 ? toKgFromDisplay(editWeightDisplay, weightUnit) : null;
    onTickSet(set.id, true, editReps, weightKg, set.set_type);
    setStepperTarget(null);
    if (autoRestTimer && exercise.rest_seconds > 0) {
      setRestSecondsLeft(exercise.rest_seconds);
    }
  };

  const handleFinishPress = () => {
    if (!doneSets || saving) return;
    setDuration(String(suggestedWorkoutMinutes(session.started_at) ?? ''));
    setReviewOpen(true);
  };

  const weightStep = weightUnit === 'lbs' ? 5 : 2.5;
  const weightHeaderUnit = weightUnit.toUpperCase();

  return (
    <SafeAreaView
      pointerEvents={saving ? 'none' : 'auto'}
      style={styles.safeArea}
      testID="screen-active-workout-v1"
    >
      {/* Top header */}
      <View style={styles.headerRow}>
        <Pressable
          onPress={onMinimize}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
          testID="active-workout-minimize-btn"
        >
          <ChevronDownIcon size={20} color={colors.textHi} />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text variant="rowTitle" color="textHi">
            {session.name}
          </Text>
          <Text variant="meta" color="textMid">
            {session.local_date}
          </Text>
        </View>

        <PrimaryButton
          title={t('workoutsV1.finishAction')}
          compact
          fullWidth={false}
          onPress={handleFinishPress}
          disabled={saving || !doneSets}
          loading={saving}
          testID="active-workout-finish-btn"
        />
      </View>

      {saveError ? (
        <Text variant="meta" color="danger" accessibilityRole="alert" testID="workout-save-error">
          {saveError}
        </Text>
      ) : null}
      {/* Segmented progress bar */}
      <View style={styles.progressWrap}>
        <View style={styles.segmentsRow}>
          {session.exercises.map((ex) => {
            const exDone = ex.sets.length > 0 && ex.sets.every((s) => s.completed);
            const isCurr = ex.id === activeExercise?.id;
            return (
              <View
                key={ex.id}
                style={[
                  styles.segmentBar,
                  exDone ? styles.segmentDone : isCurr ? styles.segmentActive : styles.segmentIdle,
                ]}
              />
            );
          })}
        </View>
        <Text variant="meta" color="textLo" tabular>
          {t('workoutsV1.exerciseProgressMeta', {
            current: session.exercises.length > 0 ? activeIdx + 1 : 0,
            total: session.exercises.length,
            done: doneSets,
            sets: totalSets,
          })}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Rest timer banner */}
        {!doneSets ? (
          <Text variant="body" color="textMid">
            {t('workoutsV1.workoutGuide')}
          </Text>
        ) : null}
        {restSecondsLeft > 0 ? (
          <Card style={styles.restBanner} testID="active-workout-rest-banner">
            <View style={styles.restLeft}>
              <View style={styles.restRing} />
              <Text variant="label" color="textHi" tabular>
                {t('workoutsV1.restTimeLeft', { time: formatMmSs(restSecondsLeft) })}
              </Text>
            </View>
            <View style={styles.restActions}>
              <Pressable
                onPress={() => setRestSecondsLeft((s) => s + 15)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('workoutsV1.add15s')}
                style={styles.restPillBtn}
                testID="rest-add-15s-btn"
              >
                <Text variant="meta" color="textHi" tabular>
                  {t('workoutsV1.add15s')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setRestSecondsLeft(0)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('workoutsV1.skipAction')}
                style={styles.restPillBtn}
                testID="rest-skip-btn"
              >
                <Text variant="meta" color="textHi">
                  {t('workoutsV1.skipAction')}
                </Text>
              </Pressable>
            </View>
          </Card>
        ) : null}

        {/* Active exercise logging card */}
        {activeExercise ? (
          <Card variant="highlight" style={styles.exerciseCard} testID="active-exercise-card">
            <View style={styles.exTopRow}>
              <Pressable
                onPress={() =>
                  onInspectExercise({
                    id: activeExercise.exercise_id || activeExercise.id,
                    name: activeExercise.exercise_name,
                  })
                }
                style={styles.flexOne}
                accessibilityRole="button"
                accessibilityLabel={activeExercise.exercise_name}
                testID="active-exercise-inspect-btn"
              >
                <Text variant="titleS" color="textHi">
                  {activeExercise.exercise_name}
                </Text>
                <Text variant="meta" color="textLo">
                  {typeof target?.reps === 'string'
                    ? target.reps
                    : formatMuscleSubtitle(activeExercise.exercise_name)}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                testID="workout-start-rest"
                onPress={() => setRestSecondsLeft(activeExercise.rest_seconds)}
                style={styles.restTargetPill}
              >
                <Text variant="meta" color="textMid" tabular>
                  {t('workoutsV1.manualRest', {
                    time: formatMmSs(activeExercise.rest_seconds),
                  })}
                </Text>
              </Pressable>
            </View>

            {/* Columns header */}
            <View style={styles.tableHeader}>
              <Text variant="eyebrow" color="textLo" style={styles.colSet}>
                {t('workoutsV1.setHeader')}
              </Text>
              <Text variant="eyebrow" color="textLo" style={styles.colPrev}>
                {t('workoutsV1.prevHeader')}
              </Text>
              {timedUnit ? null : (
                <Text variant="eyebrow" color="textLo" style={styles.colInput}>
                  {weightHeaderUnit}
                </Text>
              )}
              <Text variant="eyebrow" color="textLo" style={styles.colInput}>
                {timedUnit ?? t('workoutsV1.repsHeader')}
              </Text>
              <View style={styles.colCheck} />
            </View>

            {activeExercise.sets.map((set, sIdx) => {
              const firstPendingIdx = activeExercise.sets.findIndex((s) => !s.completed);
              const isHighlighted = !set.completed && sIdx === firstPendingIdx;
              const badge = setBadgeText(set);
              const isSpecialType = badge !== String(set.set_number);

              return (
                <View key={set.id} style={styles.setRow} testID={`set-row-${set.set_number}`}>
                  <Pressable
                    onPress={() => setSetTypeTarget({ exercise: activeExercise, set })}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`Set ${set.set_number} type`}
                    style={[styles.colSet, styles.setNumBtn]}
                    testID={`set-type-trigger-${set.set_number}`}
                  >
                    <Text variant="label" color={isSpecialType ? 'apricot' : 'textMid'} tabular>
                      {badge}
                    </Text>
                  </Pressable>

                  <View style={styles.colPrev}>
                    <Text variant="meta" color="textLo" tabular>
                      {previousText(set, weightUnit)}
                    </Text>
                  </View>

                  {timedUnit ? null : (
                    <Pressable
                      onPress={() => openStepper(activeExercise, set)}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit weight for set ${set.set_number}`}
                      style={[
                        styles.colInput,
                        styles.valuePill,
                        isHighlighted ? styles.valuePillHighlighted : null,
                      ]}
                      testID={`set-weight-btn-${set.set_number}`}
                    >
                      <Text variant="rowTitle" color="textHi" tabular>
                        {set.weight_kg != null
                          ? String(toDisplayWeight(set.weight_kg, weightUnit))
                          : '0'}
                      </Text>
                    </Pressable>
                  )}

                  <Pressable
                    onPress={() => openStepper(activeExercise, set)}
                    accessibilityRole="button"
                    accessibilityLabel={t('workoutsV1.editAmount', {
                      unit: timedUnit ?? t('workoutsV1.repsTitle'),
                      set: set.set_number,
                    })}
                    style={[
                      styles.colInput,
                      styles.valuePill,
                      isHighlighted ? styles.valuePillHighlighted : null,
                    ]}
                    testID={`set-reps-btn-${set.set_number}`}
                  >
                    <Text variant="rowTitle" color="textHi" tabular>
                      {String(set.reps)}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => handleToggleSetCheck(activeExercise, set)}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`Complete set ${set.set_number}`}
                    accessibilityState={{ checked: set.completed }}
                    style={[
                      styles.colCheck,
                      styles.checkCircle,
                      set.completed ? styles.checkCircleDone : styles.checkCircleIdle,
                    ]}
                    testID={`set-check-btn-${set.set_number}`}
                  >
                    {set.completed ? (
                      <CheckIcon size={16} color={colors.onBrand} strokeWidth={2.5} />
                    ) : null}
                  </Pressable>
                </View>
              );
            })}

            <View style={styles.addSetWrap}>
              <LinkButton
                title={t('workoutsV1.addSetAction')}
                variant="accent"
                onPress={() => onAddSet(activeExercise.id)}
                testID="active-exercise-add-set-btn"
              />
            </View>
          </Card>
        ) : null}

        {/* Up next / other exercises */}
        {upNextExercises.length > 0 ? (
          <View style={styles.upNextSection}>
            <Text variant="eyebrow" color="textLo">
              {t('workoutsV1.otherExercises')}
            </Text>

            {upNextExercises.map((ex) => {
              const exDoneSets = ex.sets.filter((s) => s.completed).length;
              return (
                <Pressable
                  key={ex.id}
                  onPress={() => setActiveExerciseId(ex.id)}
                  accessibilityRole="button"
                  accessibilityLabel={ex.exercise_name}
                  style={({ pressed }) => [styles.upNextCard, pressed ? styles.pressedBg : null]}
                  testID={`up-next-ex-${ex.id}`}
                >
                  <View style={styles.upNextTile}>
                    <DumbbellIcon size={18} color={colors.textMid} />
                  </View>
                  <View style={styles.flexOne}>
                    <Text variant="rowTitle" color="textHi">
                      {ex.exercise_name}
                    </Text>
                    <Text variant="meta" color="textLo" tabular>
                      {`${exDoneSets}/${ex.sets.length} sets · ${formatMuscleSubtitle(ex.exercise_name)}`}
                    </Text>
                  </View>
                  <ChevronRightIcon size={18} color={colors.textLo} />
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <SecondaryButton
          title={t('workoutsV1.addExerciseButton')}
          size="compact52"
          onPress={onOpenAddExercise}
          testID="active-workout-add-exercise-btn"
        />
      </ScrollView>

      {/* Set weight & reps stepper sheet (44 bottom sheet) */}
      <Sheet
        visible={Boolean(stepperTarget)}
        onClose={() => setStepperTarget(null)}
        accessibilityLabel={
          stepperTarget
            ? t('workoutsV1.setSheetTitle', {
                num: stepperTarget.set.set_number,
                exercise: stepperTarget.exercise.exercise_name,
              })
            : t('workoutsV1.setTypeTitle')
        }
        testID="sheet-set-stepper-v1"
      >
        {stepperTarget ? (
          <View style={styles.sheetRoot}>
            <View style={styles.sheetTopRow}>
              <Text variant="titleS" color="textHi" style={styles.flexOne}>
                {t('workoutsV1.setSheetTitle', {
                  num: stepperTarget.set.set_number,
                  exercise: stepperTarget.exercise.exercise_name,
                })}
              </Text>
              {stepperTarget.set.previous_weight_kg != null ||
              stepperTarget.set.previous_reps != null ? (
                <Pressable
                  onPress={() => {
                    if (stepperTarget.set.previous_weight_kg != null) {
                      setEditWeightDisplay(
                        toDisplayWeight(stepperTarget.set.previous_weight_kg, weightUnit),
                      );
                    }
                    if (stepperTarget.set.previous_reps != null) {
                      setEditReps(stepperTarget.set.previous_reps);
                    }
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={t('workoutsV1.sameAsLast')}
                  style={styles.sameAsLastPill}
                  testID="stepper-same-as-last-btn"
                >
                  <Text variant="meta" color="textHi">
                    {t('workoutsV1.sameAsLast')}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.stepperGrid}>
              {timedUnit ? null : (
                <View style={styles.stepperBox}>
                  <Text variant="meta" color="textLo">
                    {t('workoutsV1.weightUnitTitle', { unit: weightUnit })}
                  </Text>
                  <View style={styles.stepperControls}>
                    <Pressable
                      onPress={() =>
                        setEditWeightDisplay((w) =>
                          Math.max(0, Math.round((w - weightStep) * 10) / 10),
                        )
                      }
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="Decrease weight"
                      style={styles.stepCircleBtn}
                      testID="stepper-weight-minus"
                    >
                      <MinusIcon size={18} color={colors.textHi} />
                    </Pressable>
                    <Text variant="numM" color="textHi" tabular testID="stepper-weight-value">
                      {String(editWeightDisplay)}
                    </Text>
                    <Pressable
                      onPress={() =>
                        setEditWeightDisplay((w) => Math.round((w + weightStep) * 10) / 10)
                      }
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="Increase weight"
                      style={styles.stepCircleBtn}
                      testID="stepper-weight-plus"
                    >
                      <PlusIcon size={18} color={colors.textHi} />
                    </Pressable>
                  </View>
                  <Text variant="micro" color="textLo">
                    {t('workoutsV1.stepsOf25', { unit: weightUnit })}
                  </Text>
                </View>
              )}

              <View style={styles.stepperBox}>
                <Text variant="meta" color="textLo">
                  {timedUnit ?? t('workoutsV1.repsTitle')}
                </Text>
                <View style={styles.stepperControls}>
                  <Pressable
                    onPress={() => setEditReps((r) => Math.max(1, r - 1))}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={t('workoutsV1.decreaseAmount', {
                      unit: timedUnit ?? t('workoutsV1.repsTitle'),
                    })}
                    style={styles.stepCircleBtn}
                    testID="stepper-reps-minus"
                  >
                    <MinusIcon size={18} color={colors.textHi} />
                  </Pressable>
                  <Text variant="numM" color="textHi" tabular testID="stepper-reps-value">
                    {String(editReps)}
                  </Text>
                  <Pressable
                    onPress={() => setEditReps((r) => r + 1)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={t('workoutsV1.increaseAmount', {
                      unit: timedUnit ?? t('workoutsV1.repsTitle'),
                    })}
                    style={styles.stepCircleBtn}
                    testID="stepper-reps-plus"
                  >
                    <PlusIcon size={18} color={colors.textHi} />
                  </Pressable>
                </View>
                {stepperTarget.set.previous_reps != null ? (
                  <Text variant="micro" color="textLo" tabular>
                    {t('workoutsV1.lastTimeValue', {
                      value: stepperTarget.set.previous_reps,
                    })}
                  </Text>
                ) : (
                  <View style={styles.microSpacer} />
                )}
              </View>
            </View>

            <PrimaryButton
              title={t('workoutsV1.completeSetBtn', {
                num: stepperTarget.set.set_number,
              })}
              showArrow
              onPress={handleSaveStepper}
              testID="stepper-complete-set-btn"
            />
          </View>
        ) : null}
      </Sheet>

      {/* Set type sheet (72 Drop set & 73 Set type) */}
      <Sheet
        visible={Boolean(setTypeTarget)}
        onClose={() => setSetTypeTarget(null)}
        accessibilityLabel={t('workoutsV1.setTypeTitle')}
        testID="sheet-set-type-v1"
      >
        {setTypeTarget ? (
          <View style={styles.sheetRoot}>
            <View style={styles.sheetTopRow}>
              <Text variant="titleS" color="textHi">
                {t('workoutsV1.setTypeTitle')}
              </Text>
              <Pressable
                onPress={() => setSetTypeTarget(null)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('common.cancel')}
                style={styles.circleBtn}
              >
                <CloseIcon size={18} color={colors.textHi} />
              </Pressable>
            </View>

            {(
              [
                {
                  id: 'working',
                  badge: String(setTypeTarget.set.set_number),
                  label: t('workoutsV1.setTypeWorking'),
                },
                { id: 'warmup', badge: 'W', label: t('workoutsV1.setTypeWarmup') },
                { id: 'drop', badge: 'D', label: t('workoutsV1.setTypeDrop') },
                { id: 'failure', badge: 'F', label: t('workoutsV1.setTypeFailure') },
              ] as const
            ).map((opt) => {
              const current =
                setTypeTarget.set.set_type ?? (setTypeTarget.set.is_warmup ? 'warmup' : 'working');
              const isSelected = current === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    onTickSet(
                      setTypeTarget.set.id,
                      setTypeTarget.set.completed,
                      setTypeTarget.set.reps,
                      setTypeTarget.set.weight_kg,
                      opt.id,
                    );
                    setSetTypeTarget(null);
                  }}
                  style={[styles.setTypeRow, isSelected ? styles.setTypeRowSelected : null]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  testID={`set-type-option-${opt.id}`}
                >
                  <View style={styles.setTypeBadgeBox}>
                    <Text variant="label" color={opt.id === 'drop' ? 'apricot' : 'textHi'}>
                      {opt.badge}
                    </Text>
                  </View>
                  <Text variant="rowTitle" color="textHi" style={styles.flexOne}>
                    {opt.label}
                  </Text>
                  {isSelected ? <CheckIcon size={18} color={colors.apricot} /> : null}
                </Pressable>
              );
            })}

            {setTypeTarget.exercise.sets.length > 1 ? (
              <LinkButton
                title={t('workoutsV1.deleteSet')}
                variant="danger"
                onPress={() => {
                  onDeleteSet(setTypeTarget.set.id);
                  setSetTypeTarget(null);
                }}
                testID="set-type-delete-btn"
              />
            ) : null}
          </View>
        ) : null}
      </Sheet>

      <Sheet
        visible={reviewOpen}
        onClose={() => setReviewOpen(false)}
        accessibilityLabel={t('workoutsV1.finishAction')}
        testID="sheet-finish-early-v1"
      >
        <View style={styles.sheetRoot}>
          <Text variant="titleS" color="textHi">
            {t('workoutsV1.saveLog')}
          </Text>
          <Text variant="body" color="textMid">
            {t('workoutsV1.logReview', { done: doneSets, total: totalSets })}
          </Text>
          <Input
            label={t('workoutsV1.workoutDuration')}
            accessibilityLabel={t('workoutsV1.workoutDuration')}
            testID="workout-duration"
            keyboardType="number-pad"
            selectTextOnFocus
            maxLength={4}
            value={duration}
            onChangeText={(value) => setDuration(value.replace(/\D/g, ''))}
          />
          <PrimaryButton
            title={t('workoutsV1.saveLog')}
            disabled={saving || !validDuration}
            onPress={() => {
              setReviewOpen(false);
              if (validDuration) onFinish(minutes);
            }}
            testID="finish-early-confirm-btn"
          />

          <LinkButton title={t('common.cancel')} onPress={() => setReviewOpen(false)} />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  headerRow: {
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
  pressedBg: {
    backgroundColor: colors.s2,
  },
  headerCenter: {
    alignItems: 'center',
    gap: space.xs,
  },
  progressWrap: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.md,
    gap: space.xs,
  },
  segmentsRow: {
    flexDirection: 'row',
    gap: space.xs,
  },
  segmentBar: {
    flex: 1,
    height: 3,
    borderRadius: radius.full,
  },
  segmentDone: {
    backgroundColor: colors.apricot,
  },
  segmentActive: {
    backgroundColor: colors.apricotPressed,
  },
  segmentIdle: {
    backgroundColor: colors.s3,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xxl,
    gap: space.lg,
  },
  restBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.md,
    borderRadius: radius.card,
  },
  restLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  restRing: {
    width: 18,
    height: 18,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.apricot,
  },
  restActions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  restPillBtn: {
    minHeight: 34,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseCard: {
    padding: space.xl,
    gap: space.md,
  },
  exTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
  },
  flexOne: {
    flex: 1,
  },
  restTargetPill: {
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: space.xs,
    gap: space.sm,
  },
  colSet: {
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colPrev: {
    flex: 1.2,
  },
  colInput: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colCheck: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
  },
  setNumBtn: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  valuePill: {
    minHeight: 40,
    borderRadius: radius.control,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingHorizontal: space.sm,
  },
  valuePillHighlighted: {
    borderColor: colors.apricot,
    backgroundColor: colors.s1,
  },
  checkCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
  },
  checkCircleIdle: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
  },
  checkCircleDone: {
    backgroundColor: colors.apricot,
    borderWidth: borders.width,
    borderColor: colors.apricot,
  },
  addSetWrap: {
    alignItems: 'flex-start',
    paddingTop: space.xs,
  },
  upNextSection: {
    gap: space.sm,
  },
  upNextCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    padding: space.md,
    minHeight: 64,
  },
  upNextTile: {
    width: 40,
    height: 40,
    borderRadius: radius.control,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetRoot: {
    paddingHorizontal: layout.sheetPaddingX,
    paddingBottom: space.xl,
    gap: space.lg,
  },
  sheetTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  sameAsLastPill: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    minHeight: 36,
    justifyContent: 'center',
  },
  stepperGrid: {
    flexDirection: 'row',
    gap: space.md,
  },
  stepperBox: {
    flex: 1,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    padding: space.md,
    alignItems: 'center',
    gap: space.md,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  stepCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  microSpacer: {
    height: 16,
  },
  setTypeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    padding: space.md,
    minHeight: 56,
  },
  setTypeRowSelected: {
    borderColor: colors.apricot,
  },
  setTypeBadgeBox: {
    width: 32,
    height: 32,
    borderRadius: radius.control,
    backgroundColor: colors.s1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
