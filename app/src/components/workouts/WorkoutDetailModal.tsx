import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Share,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { WorkoutWithDetails } from '@calipartner/core';
import {
  Badge,
  Card,
  ChevronLeftIcon,
  ChevronRightIcon,
  PrimaryButton,
  ShareUploadIcon,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { useTargets } from '@/hooks/useTargets';
import { getLocale, t } from '@/i18n';
import {
  copyPreviousWorkoutToToday,
  getPreviousPerformanceForExercise,
  getWorkoutSummary,
} from '@/services/workoutService';
import { ExerciseDetailModal, type PlannedExercise } from './ExerciseDetailModal';
import { WorkoutLoggerModal } from './WorkoutLoggerModal';

export interface WorkoutDetailModalProps {
  visible: boolean;
  workout: WorkoutWithDetails | null;
  onClose: () => void;
  onDeleted?: () => void;
  onUpdated?: (workout: WorkoutWithDetails) => void;
  onRepeatedToday?: (newWorkout: WorkoutWithDetails) => void;
  testID?: string;
}

function formatPastDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(getLocale() === 'hi' ? 'en-IN' : 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function formatDurationLabel(minutes: number): string {
  if (!minutes || minutes <= 0) return '—';
  const mins = Math.floor(minutes);
  const secs = Math.round((minutes - mins) * 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function WorkoutDetailModal({
  visible,
  workout,
  onClose,
  onUpdated,
  onRepeatedToday,
  testID = 'workout-detail-modal',
}: WorkoutDetailModalProps) {
  useBrowserModalBack(visible, onClose);
  const { user } = useAuth();
  const { currentGoalProfile } = useTargets();
  const { localDate: todayDate } = useCurrentLocalDate();

  const userId = user?.id ?? 'guest-user';
  const userWeightKg = currentGoalProfile?.current_weight_kg ?? 70;

  const [isEditing, setIsEditing] = useState(false);
  const [repeating, setRepeating] = useState(false);
  const [repeatSuccessMessage, setRepeatSuccessMessage] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  useEffect(() => setShareStatus(null), [visible, workout?.id]);
  const [repeatError, setRepeatError] = useState<string | null>(null);
  const [prMap, setPrMap] = useState<Record<string, number>>({});
  const [selectedExercise, setSelectedExercise] = useState<PlannedExercise | null>(null);

  useEffect(() => {
    if (!visible || !workout) return;
    setRepeatSuccessMessage(null);
    setRepeatError(null);

    let active = true;
    const detectPrs = async () => {
      try {
        const db = await getDb();
        const result: Record<string, number> = {};
        for (const ex of workout.exercises) {
          const prev = await getPreviousPerformanceForExercise(
            db,
            userId,
            ex.exercise_id || ex.exercise_name,
            workout.local_date,
          );
          const prevMax = prev ? Math.max(...prev.sets.map((s) => s.weight_kg ?? 0), 0) : 0;
          const currMax = Math.max(...(ex.sets ?? []).map((s) => s.weight_kg ?? 0), 0);
          if (currMax > 0 && currMax > prevMax) {
            result[ex.id || ex.exercise_name] = currMax;
          }
        }
        if (active) setPrMap(result);
      } catch {
        // non-fatal
      }
    };
    void detectPrs();
    return () => {
      active = false;
    };
  }, [visible, workout, userId]);

  const summary = useMemo(
    () => (workout ? getWorkoutSummary(workout, userWeightKg) : null),
    [workout, userWeightKg],
  );

  if (!workout || !summary) return null;

  const totalSets = workout.exercises.reduce((acc, ex) => acc + (ex.sets?.length ?? 0), 0);
  const prCount = Object.keys(prMap).length;
  const workoutTitle = workout.name || t(`workouts.types.${workout.type}` as const);
  const typeLabel = t(`workouts.types.${workout.type}` as const);

  const handleRepeatToday = async () => {
    if (repeating) return;
    setRepeating(true);
    setRepeatError(null);
    try {
      const db = await getDb();
      const copied = await copyPreviousWorkoutToToday(db, workout.id, todayDate, userId);
      setRepeatSuccessMessage(t('workouts.repeatSuccess'));
      if (onRepeatedToday) onRepeatedToday(copied);
    } catch {
      setRepeatError(t('common.errorBody'));
    } finally {
      setRepeating(false);
    }
  };

  const handleShare = async () => {
    const line = `${workoutTitle} · ${summary.total_volume_kg.toLocaleString()} kg · ${totalSets} sets`;
    try {
      if (Platform.OS === 'web') {
        const clipboard = await import('expo-clipboard');
        const copied = await clipboard.setStringAsync(line);
        setShareStatus(t(copied ? 'workoutDetailV1.copied' : 'workoutDetailV1.copyError'));
      } else await Share.share({ message: line });
    } catch {
      setShareStatus(t('workoutDetailV1.copyError'));
    }
  };

  return (
    <>
      <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
        <SafeAreaView
          style={styles.root}
          edges={['top', 'left', 'right', 'bottom']}
          testID={testID}
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <Pressable
              testID={`${testID}-btn-close`}
              onPress={onClose}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('squadDesign.back')}
              style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
            >
              <ChevronLeftIcon size={20} color={colors.textHi} />
            </Pressable>

            <View style={styles.headerCenterCol}>
              <Text variant="titleM" color="textHi" testID={`${testID}-workout-name`}>
                {workoutTitle}
              </Text>
              <Text variant="micro" color="textLo">
                {`${formatPastDate(workout.local_date)} · ${typeLabel}`}
              </Text>
            </View>

            <Pressable
              testID={`${testID}-btn-edit`}
              onPress={() => setIsEditing(true)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('workoutDetailV1.editAction')}
              style={styles.editHeaderBtn}
            >
              <Text variant="label" color="apricot" style={styles.semiText}>
                {t('workoutDetailV1.editAction')}
              </Text>
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.innerWrap}>
              {repeatSuccessMessage ? (
                <Card style={styles.successBanner} testID={`${testID}-banner-repeat-success`}>
                  <Text variant="label" color="apricot" style={styles.semiText}>
                    {repeatSuccessMessage}
                  </Text>
                </Card>
              ) : null}

              {repeatError ? (
                <Text variant="meta" color="danger" accessibilityRole="alert">
                  {repeatError}
                </Text>
              ) : null}

              {/* 4-Column Stats Summary Card */}
              <Card style={styles.statsCard}>
                <View style={styles.statCell}>
                  <Text variant="numM" color="textHi" tabular testID={`${testID}-stat-duration`}>
                    {formatDurationLabel(workout.duration_minutes)}
                  </Text>
                  <Text variant="micro" color="textLo">
                    {t('workoutDetailV1.timeLabel')}
                  </Text>
                </View>

                <View style={styles.statCell}>
                  <Text variant="numM" color="textHi" tabular testID={`${testID}-stat-volume`}>
                    {summary.total_volume_kg > 0
                      ? `${summary.total_volume_kg.toLocaleString()} kg`
                      : '—'}
                  </Text>
                  <Text variant="micro" color="textLo">
                    {t('workoutDetailV1.volumeLabel')}
                  </Text>
                </View>

                <View style={styles.statCell}>
                  <Text variant="numM" color="textHi" tabular testID={`${testID}-stat-sets`}>
                    {totalSets}
                  </Text>
                  <Text variant="micro" color="textLo">
                    {t('workoutDetailV1.setsLabel')}
                  </Text>
                </View>

                <View style={styles.statCell}>
                  <Text
                    variant="titleM"
                    color={prCount > 0 ? 'apricot' : 'textHi'}
                    tabular
                    testID={`${testID}-stat-prs`}
                  >
                    {prCount}
                  </Text>
                  <Text variant="micro" color="textLo">
                    {t('workoutDetailV1.prBadge')}
                  </Text>
                </View>
              </Card>

              {/* Exercises Breakdown */}
              <View style={styles.exercisesList}>
                {workout.exercises.map((ex, exIdx) => {
                  const key = ex.id || ex.exercise_name;
                  const exPrWeight = prMap[key];
                  const isExpanded = exIdx === 0 || Boolean(exPrWeight);
                  const setsList = ex.sets ?? [];

                  const collapsedSummary = setsList
                    .map((s) =>
                      s.weight_kg && s.weight_kg > 0
                        ? `${s.weight_kg} × ${s.reps ?? 0}`
                        : `${t('workoutDetailV1.bodyweight')} · ${s.reps ?? 0}`,
                    )
                    .join(' · ');

                  const openExercise = () =>
                    setSelectedExercise({
                      id: ex.exercise_id || ex.exercise_name,
                      name: ex.exercise_name,
                      sets: setsList.map((s) => ({
                        setNumber: s.set_number,
                        weightKg: s.weight_kg ?? 0,
                        reps: s.reps ?? 0,
                      })),
                    });

                  if (!isExpanded) {
                    return (
                      <Pressable
                        key={ex.id || exIdx}
                        onPress={openExercise}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.collapsedCard,
                          pressed ? styles.pressedBg : null,
                        ]}
                        testID={`detail-exercise-card-${exIdx}`}
                      >
                        <View style={styles.collapsedLeft}>
                          <Text variant="rowTitle" color="textHi">
                            {ex.exercise_name}
                          </Text>
                          <Text variant="micro" color="textLo" tabular>
                            {collapsedSummary || '—'}
                          </Text>
                        </View>
                        <ChevronRightIcon size={16} color={colors.textLo} />
                      </Pressable>
                    );
                  }

                  return (
                    <Card
                      key={ex.id || exIdx}
                      style={styles.expandedCard}
                      testID={`detail-exercise-card-${exIdx}`}
                    >
                      <Pressable
                        onPress={openExercise}
                        accessibilityRole="button"
                        style={styles.expandedTitleRow}
                        testID={`detail-exercise-header-${exIdx}`}
                      >
                        <Text variant="rowTitle" color="textHi" style={styles.expandedExTitle}>
                          {ex.exercise_name}
                        </Text>
                        <View style={styles.expandedRightMeta}>
                          {exPrWeight ? (
                            <Badge variant="pro" label={t('workoutDetailV1.prBadge')} />
                          ) : null}
                          <ChevronRightIcon size={16} color={colors.textLo} />
                        </View>
                      </Pressable>

                      <View style={styles.setsRows}>
                        {setsList.map((s, sIdx) => {
                          const isBestSet = Boolean(
                            exPrWeight && s.weight_kg && s.weight_kg >= exPrWeight,
                          );
                          return (
                            <View key={s.id || sIdx} style={styles.setLineRow}>
                              <Text variant="meta" color="textLo" tabular style={styles.setNumText}>
                                {s.set_number}
                              </Text>
                              <Text
                                variant="label"
                                color="textHi"
                                tabular
                                style={styles.setValText}
                              >
                                {s.weight_kg && s.weight_kg > 0
                                  ? `${s.weight_kg} kg × ${s.reps ?? 0}`
                                  : `${s.reps ?? 0} reps`}
                              </Text>
                              {isBestSet ? (
                                <Text variant="micro" color="apricot" style={styles.semiText}>
                                  {t('workoutDetailV1.newBest')}
                                </Text>
                              ) : null}
                            </View>
                          );
                        })}
                      </View>
                    </Card>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          {shareStatus ? (
            <Text
              variant="meta"
              color="textMid"
              accessibilityLiveRegion="polite"
              testID="workout-share-status"
            >
              {shareStatus}
            </Text>
          ) : null}
          {/* Bottom Bar: Repeat workout + Share */}
          <View style={styles.bottomBar}>
            <View style={styles.repeatWrap}>
              <PrimaryButton
                title={repeating ? t('common.saving') : t('workoutDetailV1.repeatWorkout')}
                loading={repeating}
                disabled={repeating}
                onPress={() => void handleRepeatToday()}
                testID={`${testID}-btn-repeat-today`}
              />
            </View>

            <Pressable
              onPress={handleShare}
              accessibilityRole="button"
              accessibilityLabel={t('progressV1.shareLabel')}
              style={({ pressed }) => [styles.shareBtn, pressed ? styles.pressedBg : null]}
              testID={`${testID}-btn-share`}
            >
              {repeating ? (
                <ActivityIndicator color={colors.apricot} />
              ) : (
                <ShareUploadIcon size={18} color={colors.textHi} />
              )}
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>

      {isEditing ? (
        <WorkoutLoggerModal
          visible={isEditing}
          initialWorkout={workout}
          defaultDate={workout.local_date}
          onClose={() => setIsEditing(false)}
          onSaved={(updated) => {
            setIsEditing(false);
            if (onUpdated) onUpdated(updated);
          }}
        />
      ) : null}

      <ExerciseDetailModal
        visible={Boolean(selectedExercise)}
        exercise={selectedExercise}
        initialTab="history"
        onClose={() => setSelectedExercise(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
    gap: space.sm,
  },
  circleBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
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
  headerCenterCol: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  editHeaderBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  semiText: {
    fontFamily: fonts.semibold,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.xs,
    paddingBottom: space.xxl,
  },
  innerWrap: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: space.md,
  },
  successBanner: {
    borderColor: colors.hairlineLit,
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  exercisesList: {
    gap: space.sm + 2,
  },
  expandedCard: {
    gap: space.sm + 2,
  },
  expandedTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  expandedExTitle: {
    flex: 1,
  },
  expandedRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
  },
  setsRows: {
    gap: space.xs + 2,
  },
  setLineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 4,
  },
  setNumText: {
    width: 18,
  },
  setValText: {
    flex: 1,
    fontFamily: fonts.semibold,
  },
  collapsedCard: {
    borderRadius: radius.card,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  collapsedLeft: {
    flex: 1,
    gap: 3,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.md,
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
    backgroundColor: colors.bg0,
  },
  repeatWrap: {
    flex: 1,
  },
  shareBtn: {
    width: 50,
    height: 50,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
