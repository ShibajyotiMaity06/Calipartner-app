import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { WORKOUT_MASTER_LIBRARY } from '@calipartner/core';
import {
  Badge,
  BookmarkIcon,
  Card,
  ChevronLeftIcon,
  PlusIcon,
  PrimaryButton,
  Segmented,
  Text,
  TrashIcon,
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
import { getLocale, t } from '@/i18n';
import { workoutRedesignService } from '@/services/workoutRedesignService';
import { getExerciseHistorySessions, type ExerciseHistorySession } from '@/services/workoutService';

export interface PlannedSet {
  setNumber: number;
  weightKg: number;
  reps: number;
}

export interface PlannedExercise {
  id: string;
  name: string;
  muscleGroup?: string;
  equipment?: string;
  sets?: PlannedSet[];
  notes?: string;
}

export interface ExerciseDetailModalProps {
  visible: boolean;
  exercise: PlannedExercise | null;
  dateStr?: string;
  initialTab?: 'about' | 'history';
  onAddToWorkout?: (exercise: PlannedExercise) => void;
  onClose: () => void;
  onSaved?: (updated: PlannedExercise) => void;
  testID?: string;
}

function capitalizeWord(raw: string): string {
  if (!raw) return '';
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function buildExerciseMetadata(exercise: PlannedExercise): {
  tags: string[];
  steps: string[];
} {
  const lowerName = exercise.name.toLowerCase();
  const catalogMatch = WORKOUT_MASTER_LIBRARY.find(
    (m) => m.id === exercise.id || m.name.toLowerCase() === lowerName,
  );
  const primary = capitalizeWord(
    exercise.muscleGroup || catalogMatch?.primary_muscle || 'Strength',
  );
  const equip = capitalizeWord(exercise.equipment || catalogMatch?.equipment || '');

  const tagsSet = new Set<string>([primary]);
  if (
    lowerName.includes('bench') ||
    lowerName.includes('chest press') ||
    lowerName.includes('push-up') ||
    lowerName.includes('dip')
  ) {
    tagsSet.add('Triceps');
    tagsSet.add('Front delts');
  } else if (lowerName.includes('shoulder press') || lowerName.includes('overhead')) {
    tagsSet.add('Triceps');
    tagsSet.add('Upper chest');
  } else if (
    lowerName.includes('row') ||
    lowerName.includes('pulldown') ||
    lowerName.includes('pull-up') ||
    lowerName.includes('chin')
  ) {
    tagsSet.add('Biceps');
    tagsSet.add('Rear delts');
  } else if (
    lowerName.includes('squat') ||
    lowerName.includes('lunge') ||
    lowerName.includes('leg press')
  ) {
    tagsSet.add('Glutes');
    tagsSet.add('Hamstrings');
  } else if (
    lowerName.includes('deadlift') ||
    lowerName.includes('rdl') ||
    lowerName.includes('hip thrust')
  ) {
    tagsSet.add('Glutes');
    tagsSet.add('Lower back');
  }
  if (equip && equip !== 'General') tagsSet.add(equip);

  let steps: string[];
  if (lowerName.includes('bench press') && lowerName.includes('barbell')) {
    steps = [
      'Lie back with your eyes under the bar. Plant your feet and squeeze your shoulder blades.',
      'Lower the bar to mid chest with control, elbows about 45 degrees from your body.',
      'Press up until your arms are straight. Breathe out at the top.',
    ];
  } else if (lowerName.includes('push-up') || lowerName.includes('pushup')) {
    steps = [
      'Start in a high plank with hands slightly wider than shoulders and core braced.',
      'Lower your chest toward the floor in one straight line, elbows angled back cleanly.',
      'Push firmly through your palms to return to lockout while keeping hips steady.',
    ];
  } else if (lowerName.includes('squat')) {
    steps = [
      'Stand shoulder-width apart with feet turned out slightly and brace your core.',
      'Sit your hips back and down until thighs are at least parallel, keeping knees tracking toes.',
      'Drive through mid-foot to stand tall without locking out forcefully.',
    ];
  } else if (lowerName.includes('deadlift') || lowerName.includes('rdl')) {
    steps = [
      'Stand with the bar or weights close to your shins, lats engaged and spine neutral.',
      'Push the floor away cleanly while keeping the weight tracking close to your legs.',
      'Hinge hips smoothly to return with control rather than rounding your lower back.',
    ];
  } else if (lowerName.includes('row')) {
    steps = [
      'Set a stable torso brace so your upper back stays flat through every rep.',
      'Pull elbows smoothly back toward your hips, pausing briefly at peak contraction.',
      'Lower cleanly to a full stretch before starting the next repetition.',
    ];
  } else if (lowerName.includes('overhead') || lowerName.includes('shoulder press')) {
    steps = [
      'Grip just outside shoulder width, tuck ribs down, and squeeze glutes to stay stacked.',
      'Press smoothly overhead until biceps line up alongside your ears.',
      'Lower under steady control back to collarbone level.',
    ];
  } else {
    steps = [
      `Set up with steady posture and keep target tension across your ${primary.toLowerCase()}.`,
      'Move smoothly through your comfortable full range of motion on every rep.',
      'Control the lowering phase before driving cleanly back up without momentum.',
    ];
  }

  return { tags: Array.from(tagsSet).slice(0, 4), steps };
}

function formatSessionDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(getLocale() === 'hi' ? 'en-IN' : 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function formatShortChartDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function estimateOneRm(weightKg: number, reps: number): number {
  if (weightKg <= 0) return 0;
  if (reps <= 1) return Math.round(weightKg);
  return Math.round(weightKg * (1 + reps / 30));
}

export function ExerciseDetailModal({
  visible,
  exercise,
  initialTab = 'about',
  onAddToWorkout,
  onClose,
  onSaved,
  testID = 'exercise-detail-modal',
}: ExerciseDetailModalProps) {
  useBrowserModalBack(visible, onClose);
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'about' | 'history'>(initialTab);
  const [savedBookmark, setSavedBookmark] = useState(false);

  // History data state
  const [historySessions, setHistorySessions] = useState<ExerciseHistorySession[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Editable planned sets mode (only used when onSaved is provided)
  const [sets, setSets] = useState<PlannedSet[]>([]);
  const [notes, setNotes] = useState('');

  const bookmarkKey = `calipartner_ex_fav_${user?.id ?? 'guest'}`;

  useEffect(() => {
    if (!visible || !exercise) return;
    setActiveTab(initialTab);
    setSets(
      exercise.sets && exercise.sets.length > 0
        ? exercise.sets.map((s) => ({ ...s }))
        : [{ setNumber: 1, weightKg: 20, reps: 10 }],
    );
    setNotes(exercise.notes ?? '');

    void SecureStore.getItemAsync(bookmarkKey)
      .then((raw) => {
        if (!raw) {
          setSavedBookmark(false);
          return;
        }
        const ids = JSON.parse(raw) as string[];
        setSavedBookmark(Array.isArray(ids) && ids.includes(exercise.id || exercise.name));
      })
      .catch(() => setSavedBookmark(false));
  }, [visible, exercise, initialTab, bookmarkKey]);

  const loadHistory = useCallback(async () => {
    if (!visible || !exercise) return;
    setHistoryLoading(true);
    try {
      const [db, redesignHist] = await Promise.all([
        getDb().catch(() => null),
        workoutRedesignService
          .fetchHistory('workouts')
          .catch(() => ({ workouts: [], activities: [] })),
      ]);

      const localRows = db
        ? await getExerciseHistorySessions(
            db,
            user?.id ?? 'guest-user',
            exercise.id || exercise.name,
          )
        : [];

      const existingIds = new Set(localRows.map((r) => r.workoutId));
      const targetNameLower = exercise.name.toLowerCase();
      const extraRows: ExerciseHistorySession[] = [];
      for (const w of redesignHist.workouts) {
        if (existingIds.has(w.id)) continue;
        const exMatch = w.exercises.find(
          (e) =>
            (e.exercise_id && e.exercise_id === exercise.id) ||
            e.exercise_name.toLowerCase() === targetNameLower,
        );
        if (!exMatch) continue;
        const completed = exMatch.sets.filter((s) => s.completed);
        const picked = completed.length > 0 ? completed : exMatch.sets;
        if (picked.length === 0) continue;
        extraRows.push({
          workoutId: w.id,
          localDate: w.local_date,
          sets: picked.map((s) => ({
            setNumber: s.set_number,
            reps: s.reps,
            weightKg: s.weight_kg,
            isWarmup: false,
          })),
        });
      }

      const merged = [...localRows, ...extraRows].sort((a, b) =>
        b.localDate.localeCompare(a.localDate),
      );
      setHistorySessions(merged);
    } finally {
      setHistoryLoading(false);
    }
  }, [visible, exercise, user?.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const toggleBookmark = async () => {
    if (!exercise) return;
    const keyId = exercise.id || exercise.name;
    const next = !savedBookmark;
    setSavedBookmark(next);
    try {
      const raw = await SecureStore.getItemAsync(bookmarkKey).catch(() => null);
      const curr = raw ? (JSON.parse(raw) as string[]) : [];
      const arr = Array.isArray(curr) ? curr : [];
      const updated = next ? Array.from(new Set([...arr, keyId])) : arr.filter((x) => x !== keyId);
      await SecureStore.setItemAsync(bookmarkKey, JSON.stringify(updated));
    } catch {
      // non-fatal
    }
  };

  const metadata = useMemo(
    () => (exercise ? buildExerciseMetadata(exercise) : { tags: [], steps: [] }),
    [exercise],
  );

  const historyStats = useMemo(() => {
    let bestWeight = 0;
    let bestReps = 0;
    let bestDate = '';
    let bestSessionId = '';
    let best1Rm = 0;

    for (const session of historySessions) {
      for (const s of session.sets) {
        if (s.isWarmup) continue;
        const w = s.weightKg ?? 0;
        const r = s.reps ?? 0;
        if (w > bestWeight || (w === bestWeight && r > bestReps)) {
          bestWeight = w;
          bestReps = r;
          bestDate = session.localDate;
          bestSessionId = session.workoutId;
        }
        const rm = estimateOneRm(w, r);
        if (rm > best1Rm) best1Rm = rm;
      }
    }

    const chartPoints = [...historySessions]
      .reverse()
      .slice(-6)
      .map((s) => {
        const top = Math.max(...s.sets.map((x) => x.weightKg ?? 0), 0);
        return {
          date: s.localDate,
          label: formatShortChartDate(s.localDate),
          topWeight: top,
          isPr: s.workoutId === bestSessionId && bestWeight > 0,
        };
      })
      .filter((p) => p.topWeight > 0);

    return {
      bestWeight,
      bestReps,
      bestDate,
      bestSessionId,
      best1Rm,
      chartPoints,
    };
  }, [historySessions]);

  if (!exercise) return null;

  const isEditMode = Boolean(onSaved);

  const handleSaveSets = () => {
    if (!onSaved) return;
    onSaved({
      ...exercise,
      sets: sets.map((s, idx) => ({ ...s, setNumber: idx + 1 })),
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  // Render SVG chart geometry cleanly
  const chartW = 280;
  const chartH = 110;
  const padL = 32;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const pts = historyStats.chartPoints;
  const rawMin = pts.length > 0 ? Math.min(...pts.map((p) => p.topWeight)) : 0;
  const rawMax = pts.length > 0 ? Math.max(...pts.map((p) => p.topWeight)) : 100;
  const yMin = Math.max(0, Math.floor((rawMin - 5) / 5) * 5);
  const yMax = Math.max(yMin + 10, Math.ceil((rawMax + 5) / 5) * 5);
  const yMid = Math.round((yMin + yMax) / 2);

  const coordPoints = pts.map((p, idx) => {
    const x =
      pts.length <= 1
        ? padL + (chartW - padL - padR) / 2
        : padL + (idx / (pts.length - 1)) * (chartW - padL - padR);
    const ratio = (p.topWeight - yMin) / Math.max(1, yMax - yMin);
    const y = padT + (1 - ratio) * (chartH - padT - padB);
    return { ...p, x, y };
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} testID={testID}>
      <SafeAreaView style={styles.root} edges={['top', 'left', 'right', 'bottom']}>
        {/* Top Nav (NO illustration, NO image, NO video on Exercise About!) */}
        <View style={styles.topRow}>
          <Pressable
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('squadDesign.back')}
            style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
            testID="btn-close-exercise"
          >
            <ChevronLeftIcon size={20} color={colors.textHi} />
          </Pressable>

          <Pressable
            onPress={() => void toggleBookmark()}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('recipesV1.saveLabel')}
            style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
            testID="btn-exercise-bookmark"
          >
            <BookmarkIcon
              size={18}
              color={savedBookmark ? colors.apricot : colors.textHi}
              filled={savedBookmark}
            />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerWrap}>
            {/* Title */}
            <Text variant="title" color="textHi" accessibilityRole="header">
              {exercise.name}
            </Text>

            {/* Muscle & Equipment Chips */}
            <View style={styles.tagsRow}>
              {metadata.tags.map((tag) => (
                <View key={tag} style={styles.tagPill}>
                  <Text variant="micro" color="textMid">
                    {tag}
                  </Text>
                </View>
              ))}
            </View>

            {/* Segmented Tab: About | History */}
            <Segmented
              compact
              options={[
                { value: 'about' as const, label: t('workoutDetailV1.tabAbout') },
                { value: 'history' as const, label: t('workoutDetailV1.tabHistory') },
              ]}
              value={activeTab}
              onChange={setActiveTab}
              testID="seg-exercise-detail"
            />

            {activeTab === 'about' ? (
              <View style={styles.aboutContainer} testID="exercise-about-panel">
                <Text variant="eyebrow" color="textLo">
                  {t('workoutDetailV1.howToEyebrow')}
                </Text>

                <View style={styles.howToList}>
                  {metadata.steps.map((stepText, idx) => (
                    <View
                      key={`howto-${idx}`}
                      style={[
                        styles.howToRow,
                        idx < metadata.steps.length - 1 ? styles.howToDivider : null,
                      ]}
                    >
                      <View style={styles.stepCircle}>
                        <Text variant="micro" color="apricot" tabular style={styles.semiText}>
                          {idx + 1}
                        </Text>
                      </View>
                      <Text variant="body" color="textMid" style={styles.howToText}>
                        {stepText}
                      </Text>
                    </View>
                  ))}
                </View>

                {isEditMode ? (
                  <Card style={styles.editSetsCard}>
                    <Text variant="eyebrow" color="textLo">
                      {t('workouts.sets.headerSet')}
                    </Text>

                    {sets.map((s, idx) => (
                      <View key={`set-${idx}`} style={styles.editSetRow} testID={`set-row-${idx}`}>
                        <Text variant="label" color="textLo" tabular style={styles.editSetNum}>
                          {idx + 1}
                        </Text>
                        <TextInput
                          value={s.weightKg > 0 ? String(s.weightKg) : ''}
                          onChangeText={(txt) => {
                            const val = parseFloat(txt) || 0;
                            setSets((curr) =>
                              curr.map((item, i) =>
                                i === idx ? { ...item, weightKg: val } : item,
                              ),
                            );
                          }}
                          keyboardType="decimal-pad"
                          placeholder="0 kg"
                          placeholderTextColor={colors.textLo}
                          style={styles.setInput}
                          testID={`input-set-weight-${idx}`}
                        />
                        <TextInput
                          value={s.reps > 0 ? String(s.reps) : ''}
                          onChangeText={(txt) => {
                            const val = parseInt(txt, 10) || 0;
                            setSets((curr) =>
                              curr.map((item, i) => (i === idx ? { ...item, reps: val } : item)),
                            );
                          }}
                          keyboardType="number-pad"
                          placeholder="0 reps"
                          placeholderTextColor={colors.textLo}
                          style={styles.setInput}
                          testID={`input-set-reps-${idx}`}
                        />
                        <Pressable
                          onPress={() =>
                            setSets((curr) =>
                              curr.length > 1
                                ? curr
                                    .filter((_, i) => i !== idx)
                                    .map((x, j) => ({ ...x, setNumber: j + 1 }))
                                : curr,
                            )
                          }
                          accessibilityRole="button"
                          accessibilityLabel={`Delete set ${idx + 1}`}
                          style={styles.trashIconBtn}
                        >
                          <TrashIcon size={16} color={colors.textLo} />
                        </Pressable>
                      </View>
                    ))}

                    <Pressable
                      onPress={() =>
                        setSets((curr) => [
                          ...curr,
                          {
                            setNumber: curr.length + 1,
                            weightKg: curr.at(-1)?.weightKg ?? 20,
                            reps: curr.at(-1)?.reps ?? 10,
                          },
                        ])
                      }
                      accessibilityRole="button"
                      style={styles.addSetLink}
                      testID="btn-add-set"
                    >
                      <PlusIcon size={16} color={colors.apricot} />
                      <Text variant="label" color="apricot" style={styles.semiText}>
                        {t('workouts.sets.addSet')}
                      </Text>
                    </Pressable>

                    <TextInput
                      value={notes}
                      onChangeText={setNotes}
                      placeholder={t('workouts.fields.notesPlaceholder')}
                      placeholderTextColor={colors.textLo}
                      multiline
                      style={styles.notesInput}
                      testID="input-exercise-notes"
                    />
                  </Card>
                ) : null}
              </View>
            ) : (
              <View style={styles.historyContainer} testID="exercise-history-panel">
                {historyLoading ? (
                  <ActivityIndicator color={colors.apricot} style={styles.loader} />
                ) : historySessions.length === 0 ? (
                  <Card style={styles.emptyCard}>
                    <Text variant="body" color="textLo">
                      {t('workoutDetailV1.noHistory')}
                    </Text>
                  </Card>
                ) : (
                  <>
                    {/* PR + Est 1RM Card */}
                    <Card style={styles.prSummaryCard} testID="exercise-pr-card">
                      <View style={styles.prLeftCol}>
                        <View style={styles.prLabelRow}>
                          <Text variant="meta" color="textLo">
                            {t('workoutDetailV1.heaviestSet')}
                          </Text>
                          {historyStats.bestWeight > 0 ? (
                            <Badge variant="pro" label={t('workoutDetailV1.prBadge')} />
                          ) : null}
                        </View>
                        <View style={styles.prBigLine}>
                          <Text variant="title" color="textHi" tabular style={styles.prNumBig}>
                            {historyStats.bestWeight > 0
                              ? `${historyStats.bestWeight}`
                              : t('workoutDetailV1.bodyweight')}
                          </Text>
                          {historyStats.bestWeight > 0 ? (
                            <Text variant="label" color="textLo">
                              {` kg × ${historyStats.bestReps}`}
                            </Text>
                          ) : null}
                        </View>
                        <Text variant="micro" color="textLo">
                          {formatSessionDate(historyStats.bestDate)}
                        </Text>
                      </View>

                      <View style={styles.prRightCol}>
                        <Text variant="meta" color="textLo">
                          {t('workoutDetailV1.est1Rm')}
                        </Text>
                        <Text variant="titleM" color="textHi" tabular>
                          {historyStats.best1Rm > 0 ? `${historyStats.best1Rm} kg` : '—'}
                        </Text>
                      </View>
                    </Card>

                    {/* Top set by session Chart */}
                    {coordPoints.length > 0 ? (
                      <Card
                        style={styles.chartCard}
                        accessibilityLabel={`${t('workoutDetailV1.topSetChartTitle')}: ${coordPoints
                          .map((p) => `${p.label} ${p.topWeight} kg`)
                          .join(', ')}`}
                        testID="exercise-top-set-chart"
                      >
                        <Text variant="label" color="textHi" style={styles.semiText}>
                          {t('workoutDetailV1.topSetChartTitle')}
                        </Text>

                        <View style={styles.svgChartWrap}>
                          <View style={styles.yLabelsCol}>
                            <Text variant="micro" color="textLo" tabular>
                              {yMax}
                            </Text>
                            <Text variant="micro" color="textLo" tabular>
                              {yMid}
                            </Text>
                            <Text variant="micro" color="textLo" tabular>
                              {yMin}
                            </Text>
                          </View>

                          <Svg width={chartW} height={chartH}>
                            {[padT, padT + (chartH - padT - padB) / 2, chartH - padB].map(
                              (yPos) => (
                                <Line
                                  key={`grid-${yPos}`}
                                  x1={padL}
                                  y1={yPos}
                                  x2={chartW - padR}
                                  y2={yPos}
                                  stroke={colors.hairline}
                                  strokeDasharray="3,4"
                                  strokeWidth={1}
                                />
                              ),
                            )}

                            {coordPoints.length > 1 ? (
                              <Polyline
                                points={coordPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                                fill="none"
                                stroke={colors.apricot}
                                strokeWidth={2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            ) : null}

                            {coordPoints.map((pt, i) => {
                              const isLatestOrPr = pt.isPr || i === coordPoints.length - 1;
                              return (
                                <React.Fragment key={`pt-${pt.date}-${i}`}>
                                  {isLatestOrPr ? (
                                    <Circle cx={pt.x} cy={pt.y} r={8} fill={colors.apricotHalo} />
                                  ) : null}
                                  <Circle cx={pt.x} cy={pt.y} r={3.5} fill={colors.apricot} />
                                </React.Fragment>
                              );
                            })}
                          </Svg>
                        </View>

                        <View style={styles.xLabelsRow}>
                          {coordPoints.map((p, idx) => (
                            <Text key={`xl-${idx}`} variant="micro" color="textLo" tabular>
                              {p.label}
                            </Text>
                          ))}
                        </View>
                      </Card>
                    ) : null}

                    {/* RECENT SETS */}
                    <View style={styles.recentBlock}>
                      <Text variant="eyebrow" color="textLo">
                        {t('workoutDetailV1.recentSetsEyebrow')}
                      </Text>

                      <View style={styles.recentList}>
                        {historySessions.slice(0, 8).map((sess, idx) => {
                          const summaryText = sess.sets
                            .filter((s) => !s.isWarmup)
                            .map((s) =>
                              s.weightKg && s.weightKg > 0
                                ? `${s.weightKg} × ${s.reps ?? 0}`
                                : `${s.reps ?? 0}`,
                            )
                            .join(' · ');
                          const isPrSession =
                            historyStats.bestWeight > 0 &&
                            sess.workoutId === historyStats.bestSessionId;

                          return (
                            <View
                              key={sess.workoutId}
                              style={[
                                styles.recentRow,
                                idx < historySessions.length - 1 ? styles.howToDivider : null,
                              ]}
                            >
                              <View style={styles.recentLeft}>
                                <Text variant="label" color="textHi" style={styles.semiText}>
                                  {formatSessionDate(sess.localDate)}
                                </Text>
                                <Text variant="meta" color="textLo" tabular>
                                  {summaryText || '—'}
                                </Text>
                              </View>
                              {isPrSession ? (
                                <Badge variant="pro" label={t('workoutDetailV1.prBadge')} />
                              ) : null}
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  </>
                )}
              </View>
            )}
          </View>
        </ScrollView>

        {/* Bottom Primary CTA (Add to workout -> or Save sets) */}
        {onAddToWorkout || isEditMode ? (
          <View style={styles.bottomBar}>
            <PrimaryButton
              title={isEditMode ? t('workoutDetailV1.saveSets') : t('workoutDetailV1.addToWorkout')}
              showArrow={!isEditMode}
              onPress={() => {
                if (isEditMode) handleSaveSets();
                else if (onAddToWorkout) {
                  onAddToWorkout(exercise);
                  onClose();
                }
              }}
              testID={isEditMode ? 'btn-save-exercise' : 'btn-add-to-workout'}
            />
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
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
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.xs,
    paddingBottom: space.xxl,
  },
  innerWrap: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: space.md + 2,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs + 2,
  },
  tagPill: {
    minHeight: 32,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    justifyContent: 'center',
  },
  aboutContainer: {
    gap: space.md,
    paddingTop: space.xs,
  },
  howToList: {
    gap: 0,
  },
  howToRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: space.md,
    gap: space.md,
  },
  howToDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  stepCircle: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  semiText: {
    fontFamily: fonts.semibold,
  },
  howToText: {
    flex: 1,
    lineHeight: 21,
  },
  editSetsCard: {
    gap: space.sm + 2,
  },
  editSetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  editSetNum: {
    width: 22,
  },
  setInput: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    color: colors.textHi,
    fontFamily: fonts.semibold,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  trashIconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addSetLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: 40,
  },
  notesInput: {
    minHeight: 68,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    color: colors.textHi,
    fontFamily: fonts.regular,
    padding: space.sm + 2,
    textAlignVertical: 'top',
  },
  historyContainer: {
    gap: space.md + 2,
    paddingTop: space.xs,
  },
  loader: {
    marginVertical: space.lg,
  },
  emptyCard: {
    paddingVertical: space.xl,
    alignItems: 'center',
  },
  prSummaryCard: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: space.md,
  },
  prLeftCol: {
    gap: 4,
  },
  prLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
  },
  prBigLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  prNumBig: {
    fontSize: 30,
    lineHeight: 34,
  },
  prRightCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  chartCard: {
    gap: space.sm,
  },
  svgChartWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  yLabelsCol: {
    height: 90,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  xLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingLeft: 28,
  },
  recentBlock: {
    gap: space.xs,
  },
  recentList: {
    gap: 0,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.md,
    gap: space.md,
  },
  recentLeft: {
    flex: 1,
    gap: 2,
  },
  bottomBar: {
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.md,
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
    backgroundColor: colors.bg0,
  },
});
