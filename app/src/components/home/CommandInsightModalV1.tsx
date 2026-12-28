import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  enumerateIsoDates,
  formatCommandDateLabel,
  type DiaryDaySummary,
  type InsightFocus,
  type MealSection,
  type WorkoutWithDetails,
} from '@calipartner/core';
import {
  CloseIcon,
  IconButton,
  LinkButton,
  PrimaryButton,
  Sheet,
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
import { t } from '@/i18n';
import { getActivityDay } from '@/services/activityService';
import { getDiaryDaySummary } from '@/services/foodService';
import { getWaterTotalForDate } from '@/services/waterService';
import { getWeightLogs } from '@/services/weightService';
import { getWorkoutsForDate } from '@/services/workoutService';

const MEAL_SECTIONS: readonly MealSection[] = ['breakfast', 'lunch', 'dinner', 'snacks'];

interface DayRecord {
  date: string;
  diary: DiaryDaySummary;
  waterMl: number;
  steps: number;
  workouts: WorkoutWithDetails[];
  hasAnyData: boolean;
}

interface InsightData {
  dates: string[];
  days: DayRecord[];
  loggedDaysCount: number;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  totalWaterMl: number;
  totalSteps: number;
  stepsDaysCount: number;
  waterDaysCount: number;
  foodDaysCount: number;
  totalWorkouts: number;
  weightDeltaKg: number | null;
  latestWeightKg: number | null;
}

export interface CommandInsightTargets {
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  waterMl: number | null;
  steps: number | null;
}

export interface CommandInsightModalV1Props {
  visible: boolean;
  startDate: string;
  endDate: string;
  todayDate: string;
  focus: InsightFocus;
  targets: CommandInsightTargets;
  onClose: () => void;
  onJumpToHomeDate?: (isoDate: string) => void;
  onOpenWorkoutsDate?: (isoDate: string) => void;
  onAskCoach?: (prompt: string) => void;
}

function shiftDate(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T12:00:00Z`);
  return new Date(ms + deltaDays * 86_400_000).toISOString().slice(0, 10);
}

function formatDayHeading(isoDate: string, todayDate: string): string {
  const short = formatCommandDateLabel(isoDate);
  if (isoDate === todayDate) return `${t('insightV1.todayPrefix')} · ${short}`;
  if (isoDate === shiftDate(todayDate, -1)) return `${t('insightV1.yesterdayPrefix')} · ${short}`;
  return short;
}

function formatWater(ml: number): string {
  if (ml >= 1000) return `${Math.round((ml / 1000) * 10) / 10} L`;
  return `${Math.round(ml)} ml`;
}

function formatWorkoutExercises(workout: WorkoutWithDetails): string {
  if (!workout.exercises || workout.exercises.length === 0) {
    return t('insightV1.durationMin', { minutes: Math.max(1, workout.duration_minutes || 0) });
  }
  const parts = workout.exercises.slice(0, 4).map((ex) => {
    const sets = ex.sets ?? [];
    if (sets.length === 0) return ex.exercise_name;
    const first = sets[0]!;
    const uniform = sets.every(
      (s) => s.reps === first.reps && (s.weight_kg ?? 0) === (first.weight_kg ?? 0),
    );
    if (uniform && first.reps != null) {
      const weight = first.weight_kg ?? 0;
      const detail =
        weight > 0
          ? t('insightV1.setsSummary', { sets: sets.length, reps: first.reps, weight })
          : t('insightV1.setsBodyweight', { sets: sets.length, reps: first.reps });
      return `${ex.exercise_name} (${detail})`;
    }
    return `${ex.exercise_name} (${sets.length} sets)`;
  });
  return parts.join(' · ');
}

export function CommandInsightModalV1({
  visible,
  startDate,
  endDate,
  todayDate,
  focus,
  targets,
  onClose,
  onJumpToHomeDate,
  onOpenWorkoutsDate,
  onAskCoach,
}: CommandInsightModalV1Props): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const userId = user?.id ?? 'guest-user';

  const [data, setData] = useState<InsightData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const isSingleDay = startDate === endDate;

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const dates = enumerateIsoDates(startDate, endDate);
      const db = await getDb();
      const days: DayRecord[] = await Promise.all(
        dates.map(async (date) => {
          const [diary, waterMl, workouts, activity] = await Promise.all([
            getDiaryDaySummary(db, userId, date),
            getWaterTotalForDate(db, userId, date).catch(() => 0),
            getWorkoutsForDate(db, userId, date).catch(() => [] as WorkoutWithDetails[]),
            getActivityDay(db, userId, date).catch(() => null),
          ]);
          const steps = activity?.steps ?? 0;
          const entriesCount = MEAL_SECTIONS.reduce(
            (sum, sec) => sum + diary.sections[sec].entries.length,
            0,
          );
          const hasAnyData = entriesCount > 0 || waterMl > 0 || steps > 0 || workouts.length > 0;
          return { date, diary, waterMl, steps, workouts, hasAnyData };
        }),
      );

      let weightDeltaKg: number | null = null;
      let latestWeightKg: number | null = null;
      try {
        const allWeights = await getWeightLogs(db, userId, 180);
        const inRange = allWeights
          .filter((w) => w.local_date >= dates[0]! && w.local_date <= dates[dates.length - 1]!)
          .sort((a, b) => a.local_date.localeCompare(b.local_date));
        if (inRange.length > 0) {
          latestWeightKg = inRange[inRange.length - 1]!.weight_kg;
        }
        if (inRange.length >= 2) {
          weightDeltaKg =
            Math.round((inRange[inRange.length - 1]!.weight_kg - inRange[0]!.weight_kg) * 10) / 10;
        }
      } catch {
        // Weight lookup is optional; never block meals/workouts summary
      }

      let totalCalories = 0;
      let totalProtein = 0;
      let totalCarbs = 0;
      let totalFat = 0;
      let totalWaterMl = 0;
      let totalSteps = 0;
      let foodDaysCount = 0;
      let waterDaysCount = 0;
      let stepsDaysCount = 0;
      let totalWorkouts = 0;
      let loggedDaysCount = 0;

      for (const day of days) {
        if (day.hasAnyData) loggedDaysCount += 1;
        const cals = day.diary.totals.calories;
        if (cals > 0 || day.diary.totals.protein > 0) {
          foodDaysCount += 1;
          totalCalories += cals;
          totalProtein += day.diary.totals.protein;
          totalCarbs += day.diary.totals.carbs;
          totalFat += day.diary.totals.fat;
        }
        if (day.waterMl > 0) {
          waterDaysCount += 1;
          totalWaterMl += day.waterMl;
        }
        if (day.steps > 0) {
          stepsDaysCount += 1;
          totalSteps += day.steps;
        }
        totalWorkouts += day.workouts.length;
      }

      setData({
        dates,
        days,
        loggedDaysCount,
        totalCalories,
        totalProtein,
        totalCarbs,
        totalFat,
        totalWaterMl,
        totalSteps,
        stepsDaysCount,
        waterDaysCount,
        foodDaysCount,
        totalWorkouts,
        weightDeltaKg,
        latestWeightKg,
      });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [endDate, startDate, userId]);

  useEffect(() => {
    if (visible) {
      void load();
    }
  }, [load, visible]);

  const title = useMemo(() => {
    if (isSingleDay) return formatDayHeading(startDate, todayDate);
    const count = enumerateIsoDates(startDate, endDate).length;
    if (endDate === todayDate) {
      return t('insightV1.lastDaysTitle', { count });
    }
    return `${formatCommandDateLabel(startDate)} – ${formatCommandDateLabel(endDate)}`;
  }, [endDate, isSingleDay, startDate, todayDate]);

  const totalDays = data?.dates.length ?? 1;

  const subtitle = useMemo(() => {
    if (!data) return '';
    if (isSingleDay) {
      return t('insightV1.summarySingleKcal', {
        kcal: Math.round(data.totalCalories),
        protein: Math.round(data.totalProtein),
      });
    }
    const avgCal = totalDays > 0 ? Math.round(data.totalCalories / totalDays) : 0;
    const avgPro = totalDays > 0 ? Math.round(data.totalProtein / totalDays) : 0;
    return t('insightV1.summaryMultiAvg', {
      kcal: avgCal,
      protein: avgPro,
      logged: data.foodDaysCount,
      total: totalDays,
    });
  }, [data, isSingleDay, totalDays]);

  const singleDay = isSingleDay ? data?.days[0] : undefined;
  const showMeals =
    focus === 'meals' ||
    focus === 'nutrition' ||
    focus === 'all' ||
    focus === 'progress' ||
    Boolean(singleDay && singleDay.diary.totals.calories > 0);
  const showWorkouts =
    focus === 'workouts' ||
    focus === 'all' ||
    focus === 'progress' ||
    Boolean(data && data.totalWorkouts > 0);

  const avgCalories = data && totalDays > 0 ? Math.round(data.totalCalories / totalDays) : 0;
  const avgProtein = data && totalDays > 0 ? Math.round(data.totalProtein / totalDays) : 0;
  const avgCarbs = data && totalDays > 0 ? Math.round(data.totalCarbs / totalDays) : 0;
  const avgFat = data && totalDays > 0 ? Math.round(data.totalFat / totalDays) : 0;
  const avgWater = data && totalDays > 0 ? Math.round(data.totalWaterMl / totalDays) : 0;
  const avgSteps = data && totalDays > 0 ? Math.round(data.totalSteps / totalDays) : 0;

  const calDisplay = isSingleDay ? Math.round(data?.totalCalories ?? 0) : avgCalories;
  const proDisplay = isSingleDay ? Math.round(data?.totalProtein ?? 0) : avgProtein;
  const calDelta =
    targets.calories != null && targets.calories > 0 && calDisplay > 0
      ? Math.round(targets.calories - calDisplay)
      : null;

  const buildCoachPrompt = () => {
    if (!data) return `Analyze my progress from ${startDate} to ${endDate}.`;
    if (isSingleDay) {
      return `Analyze my day on ${startDate}: ${Math.round(data.totalCalories)} kcal, ${Math.round(data.totalProtein)} g protein, ${Math.round(data.totalCarbs)} g carbs, ${Math.round(data.totalFat)} g fat, ${formatWater(data.totalWaterMl)} water, ${data.totalSteps} steps, ${data.totalWorkouts} workouts.`;
    }
    return `Analyze my last ${data.dates.length} days (${startDate} to ${endDate}): avg ${avgCalories} kcal/day, avg ${avgProtein} g protein/day, ${data.totalWorkouts} workouts completed, ${data.loggedDaysCount}/${data.dates.length} days logged.`;
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={title}
      style={{ maxHeight: '86%', paddingBottom: Math.max(insets.bottom + space.md, space.xl) }}
      testID="command-insight-modal"
    >
      <View style={styles.container}>
        <View style={styles.headerRow}>
          <View style={styles.flexOne}>
            <Text variant="titleM" color="textHi" testID="command-insight-title">
              {title}
            </Text>
            {subtitle && !loading && !error ? (
              <Text variant="meta" color="textMid" tabular style={styles.subtitle}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          <IconButton
            icon={<CloseIcon size={16} color={colors.textHi} />}
            size={layout.minTouchTarget}
            inSheet
            onPress={onClose}
            accessibilityLabel={t('insightV1.close')}
            testID="command-insight-close"
          />
        </View>

        {loading ? (
          <View style={styles.centerState} testID="command-insight-loading">
            <ActivityIndicator size="small" color={colors.apricot} />
            <Text variant="meta" color="textLo">
              {t('insightV1.loading')}
            </Text>
          </View>
        ) : error || !data ? (
          <View style={styles.centerState} testID="command-insight-error">
            <Text variant="body" color="textMid">
              {t('insightV1.error')}
            </Text>
            <LinkButton title={t('insightV1.retry')} variant="accent" onPress={() => void load()} />
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* KPI Grid */}
            <View style={styles.kpiGrid}>
              <View style={styles.kpiTile}>
                <Text variant="micro" color="textLo">
                  {t(isSingleDay ? 'insightV1.caloriesLabel' : 'insightV1.avgCaloriesLabel')}
                </Text>
                <Text variant="titleM" color="textHi" tabular style={styles.kpiValue}>
                  {`${calDisplay}`}
                  <Text variant="meta" color="textLo">
                    {' kcal'}
                  </Text>
                </Text>
                {!isSingleDay && data ? (
                  <Text variant="micro" color="textLo" tabular>
                    {t('insightV1.totalOfDays', {
                      total: `${Math.round(data.totalCalories)} kcal`,
                      logged: data.foodDaysCount,
                      days: totalDays,
                    })}
                  </Text>
                ) : calDelta != null ? (
                  <Text variant="micro" color={calDelta >= 0 ? 'apricot' : 'textMid'} tabular>
                    {calDelta >= 0
                      ? t('insightV1.underTarget', { diff: `${calDelta} kcal` })
                      : t('insightV1.overTarget', { diff: `${Math.abs(calDelta)} kcal` })}
                  </Text>
                ) : targets.calories != null ? (
                  <Text variant="micro" color="textLo" tabular>
                    {t('insightV1.targetOf', { target: `${Math.round(targets.calories)} kcal` })}
                  </Text>
                ) : null}
              </View>

              <View style={styles.kpiTile}>
                <Text variant="micro" color="textLo">
                  {t(isSingleDay ? 'insightV1.proteinLabel' : 'insightV1.avgProteinLabel')}
                </Text>
                <Text variant="titleM" color="textHi" tabular style={styles.kpiValue}>
                  {`${proDisplay}`}
                  <Text variant="meta" color="textLo">
                    {' g'}
                  </Text>
                </Text>
                {!isSingleDay && data ? (
                  <Text variant="micro" color="textLo" tabular>
                    {t('insightV1.totalOfShort', {
                      total: `${Math.round(data.totalProtein)} g`,
                    })}
                  </Text>
                ) : targets.protein != null ? (
                  <Text variant="micro" color="textLo" tabular>
                    {t('insightV1.targetOf', { target: `${Math.round(targets.protein)} g` })}
                  </Text>
                ) : null}
              </View>

              <View style={styles.kpiTile}>
                <Text variant="micro" color="textLo">
                  {t(isSingleDay ? 'insightV1.waterLabel' : 'insightV1.avgWaterLabel')}
                </Text>
                <Text variant="rowTitle" color="textHi" tabular>
                  {formatWater(isSingleDay ? data.totalWaterMl : avgWater)}
                </Text>
                {targets.waterMl != null ? (
                  <Text variant="micro" color="textLo" tabular>
                    {t('insightV1.targetOf', { target: formatWater(targets.waterMl) })}
                  </Text>
                ) : null}
              </View>

              <View style={styles.kpiTile}>
                <Text variant="micro" color="textLo">
                  {t(isSingleDay ? 'insightV1.stepsLabel' : 'insightV1.avgStepsLabel')}
                </Text>
                <Text variant="rowTitle" color="textHi" tabular>
                  {String(isSingleDay ? data.totalSteps : avgSteps)}
                </Text>
                {targets.steps != null ? (
                  <Text variant="micro" color="textLo" tabular>
                    {t('insightV1.targetOf', { target: String(Math.round(targets.steps)) })}
                  </Text>
                ) : null}
              </View>

              <View style={styles.kpiTile}>
                <Text variant="micro" color="textLo">
                  {t('insightV1.carbsFatLabel')}
                </Text>
                <Text variant="label" color="textHi" tabular>
                  {`${Math.round(isSingleDay ? data.totalCarbs : avgCarbs)}g · ${Math.round(isSingleDay ? data.totalFat : avgFat)}g`}
                </Text>
              </View>

              <View style={styles.kpiTile}>
                <Text variant="micro" color="textLo">
                  {data.weightDeltaKg != null
                    ? t('insightV1.weightChangeLabel')
                    : t('insightV1.workoutsLabel')}
                </Text>
                <Text variant="label" color="textHi" tabular>
                  {data.weightDeltaKg != null
                    ? `${data.weightDeltaKg > 0 ? '+' : ''}${data.weightDeltaKg.toFixed(1)} kg`
                    : data.totalWorkouts === 0
                      ? t('insightV1.noWorkouts')
                      : data.totalWorkouts === 1
                        ? t('insightV1.workoutCountOne')
                        : t('insightV1.workoutCountMany', { count: data.totalWorkouts })}
                </Text>
              </View>
            </View>

            {data.loggedDaysCount === 0 ? (
              <View style={styles.emptyBox}>
                <Text variant="body" color="textLo">
                  {t(isSingleDay ? 'insightV1.emptyDay' : 'insightV1.emptyRange')}
                </Text>
              </View>
            ) : null}

            {/* Single-day workouts */}
            {isSingleDay && singleDay && showWorkouts && singleDay.workouts.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo">
                  {t('insightV1.workoutsEyebrow')}
                </Text>
                <View style={styles.listCard}>
                  {singleDay.workouts.map((w, idx) => (
                    <View
                      key={w.id}
                      style={[
                        styles.listRow,
                        idx < singleDay.workouts.length - 1 ? styles.rowDivider : null,
                      ]}
                    >
                      <Text variant="rowTitle" color="textHi">
                        {w.name || w.type}
                      </Text>
                      <Text variant="meta" color="textMid" tabular>
                        {formatWorkoutExercises(w)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Single-day meals */}
            {isSingleDay && singleDay && showMeals ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo">
                  {t('insightV1.mealsEyebrow')}
                </Text>
                <View style={styles.listCard}>
                  {MEAL_SECTIONS.map((sec) => {
                    const secData = singleDay.diary.sections[sec];
                    if (secData.entries.length === 0) return null;
                    return (
                      <View key={sec} style={styles.mealGroup}>
                        <View style={styles.mealGroupHeader}>
                          <Text variant="label" color="apricot">
                            {t(`diary.sections.${sec}` as Parameters<typeof t>[0])}
                          </Text>
                          <Text variant="meta" color="textLo" tabular>
                            {`${Math.round(secData.calories)} kcal · ${Math.round(secData.protein)} g`}
                          </Text>
                        </View>
                        {secData.entries.map((entry) => (
                          <View key={entry.id} style={styles.entryRow}>
                            <Text variant="body" color="textHi" style={styles.flexOne}>
                              {entry.food_name}
                            </Text>
                            <Text variant="meta" color="textMid" tabular>
                              {`${Math.round(entry.calories)} kcal`}
                            </Text>
                          </View>
                        ))}
                      </View>
                    );
                  })}
                  {singleDay.diary.totals.calories === 0 ? (
                    <View style={styles.listRow}>
                      <Text variant="meta" color="textLo">
                        {t('insightV1.emptyDay')}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ) : null}

            {/* Multi-day breakdown */}
            {!isSingleDay ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo">
                  {t('insightV1.daysEyebrow')}
                </Text>
                <View style={styles.listCard}>
                  {[...data.days]
                    .reverse()
                    .slice(0, 14)
                    .map((day, idx, arr) => (
                      <Pressable
                        key={day.date}
                        onPress={
                          onJumpToHomeDate
                            ? () => {
                                onClose();
                                onJumpToHomeDate(day.date);
                              }
                            : undefined
                        }
                        style={[styles.dayRow, idx < arr.length - 1 ? styles.rowDivider : null]}
                      >
                        <View style={styles.flexOne}>
                          <Text variant="label" color="textHi">
                            {formatDayHeading(day.date, todayDate)}
                          </Text>
                          <Text variant="micro" color="textLo" tabular>
                            {`${formatWater(day.waterMl)} · ${day.steps} steps${
                              day.workouts.length > 0
                                ? ` · ${day.workouts.length === 1 ? t('insightV1.workoutCountOne') : t('insightV1.workoutCountMany', { count: day.workouts.length })}`
                                : ''
                            }`}
                          </Text>
                        </View>
                        <View style={styles.dayRowRight}>
                          <Text variant="label" color="textHi" tabular>
                            {`${Math.round(day.diary.totals.calories)} kcal`}
                          </Text>
                          <Text variant="micro" color="textLo" tabular>
                            {`${Math.round(day.diary.totals.protein)} g P`}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                </View>
              </View>
            ) : null}
          </ScrollView>
        )}

        <View style={styles.footer}>
          <View style={styles.footerLinks}>
            {onAskCoach && data ? (
              <LinkButton
                title={t('insightV1.askCoach')}
                variant="accent"
                onPress={() => {
                  const prompt = buildCoachPrompt();
                  onClose();
                  onAskCoach(prompt);
                }}
                testID="command-insight-ask-coach"
              />
            ) : null}
            {isSingleDay && focus === 'workouts' && onOpenWorkoutsDate ? (
              <LinkButton
                title={t('insightV1.openHistory')}
                variant="default"
                onPress={() => {
                  onClose();
                  onOpenWorkoutsDate(startDate);
                }}
                testID="command-insight-open-history"
              />
            ) : isSingleDay && onJumpToHomeDate ? (
              <LinkButton
                title={t('insightV1.openOnHome')}
                variant="default"
                onPress={() => {
                  onClose();
                  onJumpToHomeDate(startDate);
                }}
                testID="command-insight-jump-home"
              />
            ) : null}
          </View>
          <PrimaryButton
            title={t('insightV1.close')}
            onPress={onClose}
            testID="command-insight-done"
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  container: {
    gap: space.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  subtitle: {
    marginTop: 2,
  },
  centerState: {
    paddingVertical: space.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  scrollContent: {
    gap: space.md,
    paddingBottom: space.xs,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  kpiTile: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.chip,
    paddingHorizontal: space.md,
    paddingVertical: space.optical10,
    gap: 2,
  },
  kpiValue: {
    fontFamily: fonts.display,
  },
  emptyBox: {
    paddingVertical: space.md,
    alignItems: 'center',
  },
  sectionBlock: {
    gap: space.xs + 2,
  },
  listCard: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.chip,
    overflow: 'hidden',
  },
  listRow: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    gap: 2,
  },
  rowDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  mealGroup: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    gap: space.xs,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  mealGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    minHeight: layout.minTouchTarget,
    gap: space.sm,
  },
  dayRowRight: {
    alignItems: 'flex-end',
  },
  footer: {
    gap: space.sm,
    paddingTop: space.xs,
  },
  footerLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: space.sm,
  },
});
