import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { GeneratedPlanDay, GeneratedWorkoutPlan } from '@calipartner/core';
import {
  Badge,
  Card,
  CheckIcon,
  ChevronLeftIcon,
  Chip,
  CloseIcon,
  LinkButton,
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
import { t } from '@/i18n';
import type { ActiveWorkoutSession } from '@/services/workoutRedesignService';
import type { WorkoutProgramWithUnlock } from '@/services/workoutCommerceService';
import type { GoalLabelKey } from './BuildPlanV1Screen';
import { ProgramGridGraphic } from './ProgramGridGraphic';

export interface WorkoutStartV1ScreenProps {
  loading: boolean;
  error: string | null;
  activePlan: GeneratedWorkoutPlan | null;
  todayPlanDay: GeneratedPlanDay | null;
  upNextPlanDay: GeneratedPlanDay | null;
  inProgressSession: ActiveWorkoutSession | null;
  isPro: boolean;
  currentWeek: number;
  goalType: GoalLabelKey;
  daysPerWeek: number;
  programs: WorkoutProgramWithUnlock[];
  seeAllProgramsOpen: boolean;
  onSetSeeAllProgramsOpen: (open: boolean) => void;
  onStartPlanWorkout: () => void;
  onResumeWorkout: () => void;
  onTrainNextDay: () => void;
  onStartEmptyWorkout: () => void;
  onOpenYourPlan: () => void;
  onBuildPlan: () => void;
  onOpenPaywall: () => void;
  onOpenHistory: () => void;
  onPressProgram: (program: WorkoutProgramWithUnlock) => void;
  onRetry: () => void;
  onClose: () => void;
}

function goalChipText(goalType: GoalLabelKey): string {
  if (goalType === 'bulk') return t('workoutsV1.goalGainMuscle');
  if (goalType === 'maintain') return t('workoutsV1.goalMaintain');
  return t('workoutsV1.goalLoseFat');
}

function summarizeMuscles(day: GeneratedPlanDay): string {
  const unique = Array.from(
    new Set(day.exercises.map((e) => e.primary_muscle.trim()).filter((m) => m && m !== 'general')),
  );
  if (unique.length === 0)
    return t('workoutsV1.exercisesMinutesMeta', {
      exercises: day.exercises.length,
      minutes: day.about_minutes || 45,
    });
  const capitalized = unique.map((m) => m.charAt(0).toUpperCase() + m.slice(1));
  if (capitalized.length === 1) return capitalized[0]!;
  if (capitalized.length === 2) return `${capitalized[0]} and ${capitalized[1]!.toLowerCase()}`;
  return `${capitalized[0]}, ${capitalized.slice(1, -1).join(', ').toLowerCase()} and ${capitalized[capitalized.length - 1]!.toLowerCase()}`;
}

export function WorkoutStartV1Screen({
  loading,
  error,
  activePlan,
  todayPlanDay,
  upNextPlanDay,
  inProgressSession,
  isPro,
  currentWeek,
  goalType,
  daysPerWeek,
  programs,
  seeAllProgramsOpen,
  onSetSeeAllProgramsOpen,
  onStartPlanWorkout,
  onResumeWorkout,
  onTrainNextDay,
  onStartEmptyWorkout,
  onOpenYourPlan,
  onBuildPlan,
  onOpenPaywall,
  onOpenHistory,
  onPressProgram,
  onRetry,
  onClose,
}: WorkoutStartV1ScreenProps): React.JSX.Element {
  const displayDay =
    todayPlanDay && !todayPlanDay.is_rest && todayPlanDay.exercises.length > 0
      ? todayPlanDay
      : null;

  return (
    <SafeAreaView style={styles.safeArea} testID="screen-workout-start-v1">
      <View style={styles.headerRow}>
        <Pressable
          onPress={onClose}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
          testID="workout-start-back-btn"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>

        <Text variant="rowTitle" color="textHi" accessibilityRole="header">
          {t('workoutsV1.screenTitle')}
        </Text>

        <LinkButton
          title={t('workoutsV1.historyAction')}
          onPress={onOpenHistory}
          testID="workout-start-history-btn"
        />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {error ? (
          <Card style={styles.errorCard}>
            <Text variant="body" color="danger" accessibilityRole="alert">
              {error}
            </Text>
            <LinkButton title={t('common.retry')} variant="accent" onPress={onRetry} />
          </Card>
        ) : null}

        {loading && !activePlan && programs.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.apricot} />
          </View>
        ) : activePlan ? (
          /* 43 · Workout start (with plan) */
          <Card variant="highlight" style={styles.planHeroCard} testID="workout-start-plan-card">
            <View style={styles.cardTopRow}>
              <Text variant="eyebrow" color="textLo">
                {t('workoutsV1.todaysPlanEyebrow')}
              </Text>
              <Pressable
                onPress={onOpenYourPlan}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('workoutsV1.yourPlanTitle')}
                testID="workout-start-open-your-plan"
              >
                <Text variant="meta" color="apricot">
                  {activePlan.source === 'ai'
                    ? t('workoutsV1.aiPlanWeekBadge', { week: currentWeek })
                    : t('workoutsV1.customPlanBadge')}
                </Text>
              </Pressable>
            </View>

            {inProgressSession ? (
              <View style={styles.dayBody}>
                <Text variant="titleM" color="textHi">
                  {inProgressSession.name}
                </Text>
                <Text variant="meta" color="textMid" tabular>
                  {t('workoutsV1.exerciseProgressMeta', {
                    current: 1,
                    total: inProgressSession.exercises.length,
                    done: inProgressSession.exercises.reduce(
                      (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
                      0,
                    ),
                    sets: inProgressSession.exercises.reduce((acc, ex) => acc + ex.sets.length, 0),
                  })}
                </Text>
                <View style={styles.ctaWrap}>
                  <PrimaryButton
                    title={t('workoutsV1.resumeWorkout')}
                    showArrow
                    onPress={onResumeWorkout}
                    testID="workout-start-resume-btn"
                  />
                </View>
              </View>
            ) : displayDay ? (
              <View style={styles.dayBody}>
                <View style={styles.dayTitleRow}>
                  <Text variant="titleM" color="textHi" style={styles.flexOne}>
                    {displayDay.name}
                  </Text>
                  <Text variant="meta" color="textLo" tabular>
                    {`${displayDay.about_minutes || 45} min`}
                  </Text>
                </View>
                <Text variant="meta" color="textMid">
                  {summarizeMuscles(displayDay)}
                </Text>

                <View style={styles.previewList}>
                  {displayDay.exercises.slice(0, 3).map((ex, idx) => (
                    <View key={`${ex.id}-${idx}`} style={styles.previewRow}>
                      <Text variant="body" color="textHi" style={styles.flexOne}>
                        {ex.name}
                      </Text>
                      <Text variant="meta" color="textLo" tabular>
                        {`${ex.target_sets} × ${ex.target_reps}`}
                      </Text>
                    </View>
                  ))}
                  {displayDay.exercises.length > 3 ? (
                    <Text variant="micro" color="textLo">
                      {t('workoutsV1.moreExercisesCount', {
                        count: displayDay.exercises.length - 3,
                      })}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.ctaWrap}>
                  <PrimaryButton
                    title={t('workoutsV1.startWorkout')}
                    showArrow
                    onPress={onStartPlanWorkout}
                    testID="workout-start-begin-btn"
                  />
                </View>
              </View>
            ) : (
              <View style={styles.dayBody}>
                <Text variant="titleM" color="textHi">
                  {t('workoutsV1.restDayTitle')}
                </Text>
                <Text variant="body" color="textMid">
                  {t('workoutsV1.restDayBody')}
                </Text>
                {upNextPlanDay ? (
                  <View style={styles.ctaWrap}>
                    <PrimaryButton
                      title={`${t('workoutsV1.trainNextDay')} · ${upNextPlanDay.name}`}
                      showArrow
                      onPress={onTrainNextDay}
                      testID="workout-start-next-day-btn"
                    />
                  </View>
                ) : null}
              </View>
            )}
          </Card>
        ) : (
          /* 55 (Pro no plan) & 56 (Free locked AI plan) */
          <Card
            variant="highlight"
            style={[styles.planHeroCard, styles.aiPromoCard]}
            testID={isPro ? 'workout-start-pro-no-plan' : 'workout-start-free-locked'}
          >
            <View style={styles.cardTopRow}>
              <Text variant="eyebrow" color="textLo">
                {t('workoutsV1.aiWorkoutPlanEyebrow')}
              </Text>
              {!isPro ? <Badge variant="pro" label={t('workoutsV1.proBadge')} /> : null}
            </View>

            <Text variant="title" color="textHi">
              {t('workoutsV1.buildYourHeadlineLead')}{' '}
              <Text variant="title" italic color="apricot">
                {t('workoutsV1.buildYourHeadlineAccent')}
              </Text>
            </Text>

            <Text variant="body" color="textMid">
              {t('workoutsV1.buildPlanCardBody')}
            </Text>

            <View style={styles.chipsRow}>
              <Chip small label={t('workoutsV1.goalChip', { goal: goalChipText(goalType) })} />
              <Chip small label={t('workoutsV1.daysPerWeekChip', { count: daysPerWeek })} />
            </View>

            <View style={styles.ctaWrap}>
              <PrimaryButton
                title={isPro ? t('workoutsV1.buildMyPlan') : t('workoutsV1.unlockWithPro')}
                showArrow
                onPress={isPro ? onBuildPlan : onOpenPaywall}
                testID={isPro ? 'workout-start-build-plan-btn' : 'workout-start-unlock-pro-btn'}
              />
            </View>
          </Card>
        )}

        <SecondaryButton
          title={t('workoutsV1.startEmptyWorkout')}
          onPress={onStartEmptyWorkout}
          testID="workout-start-empty-btn"
        />

        {/* PROGRAMS section */}
        <View style={styles.programsSection}>
          <View style={styles.sectionHeader}>
            <Text variant="eyebrow" color="textLo">
              {t('workoutsV1.programsEyebrow')}
            </Text>
            <LinkButton
              title={t('workoutsV1.seeAll')}
              variant="accent"
              onPress={() => onSetSeeAllProgramsOpen(true)}
              testID="workout-programs-see-all"
            />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.programsScroll}
          >
            {programs.map((prog) => (
              <Pressable
                key={prog.id}
                onPress={() => onPressProgram(prog)}
                accessibilityRole="button"
                accessibilityLabel={prog.title}
                style={({ pressed }) => [styles.programCard, pressed ? styles.pressedBg : null]}
                testID={`workout-program-card-${prog.id}`}
              >
                <View style={styles.programCardTop}>
                  <View style={styles.flexOne}>
                    <Text variant="eyebrow" color="textLo">
                      {t('workoutsV1.weeksBadge', { count: prog.weeks_count })}
                    </Text>
                    <Text variant="titleS" color="textHi" style={styles.programTitle}>
                      {prog.title}
                    </Text>
                  </View>
                  <ProgramGridGraphic cells={prog.accent_grid} size="sm" />
                </View>

                <View style={styles.programFooter}>
                  <Text variant="meta" color="textLo" style={styles.flexOne}>
                    {prog.subtitle}
                  </Text>
                  {prog.unlocked ? (
                    <View style={styles.unlockedPill}>
                      <CheckIcon size={11} color={colors.apricot} strokeWidth={2.4} />
                      <Text variant="micro" color="apricot">
                        {t('workoutsV1.unlockedLabel')}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </ScrollView>

      {/* Programs Drawer (See all) */}
      <Sheet
        visible={seeAllProgramsOpen}
        onClose={() => onSetSeeAllProgramsOpen(false)}
        accessibilityLabel={t('workoutsV1.programsAllTitle')}
        testID="sheet-programs-all"
      >
        <View style={styles.sheetRoot}>
          <View style={styles.sheetHeader}>
            <Text variant="titleM" color="textHi">
              {t('workoutsV1.programsAllTitle')}
            </Text>
            <Pressable
              onPress={() => onSetSeeAllProgramsOpen(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              style={styles.sheetCloseBtn}
            >
              <CloseIcon size={18} color={colors.textHi} />
            </Pressable>
          </View>

          <ScrollView style={styles.sheetList} contentContainerStyle={styles.sheetListContent}>
            {programs.map((prog) => (
              <Pressable
                key={prog.id}
                onPress={() => {
                  onSetSeeAllProgramsOpen(false);
                  onPressProgram(prog);
                }}
                style={({ pressed }) => [styles.sheetProgCard, pressed ? styles.pressedBg : null]}
                testID={`sheet-program-item-${prog.id}`}
              >
                <View style={styles.sheetGridTile}>
                  <ProgramGridGraphic cells={prog.accent_grid} size="sm" />
                </View>
                <View style={styles.flexOne}>
                  <Text variant="rowTitle" color="textHi">
                    {prog.title}
                  </Text>
                  <Text variant="meta" color="textLo">
                    {`${prog.weeks_count} weeks · ${prog.subtitle}`}
                  </Text>
                </View>
                {prog.unlocked ? (
                  <Text variant="meta" color="apricot">
                    {t('workoutsV1.startWorkout')}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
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
    paddingTop: space.sm,
    paddingBottom: space.sm,
    minHeight: layout.navRowHeight,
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
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    paddingBottom: space.xl,
    gap: space.lg,
  },
  loadingBox: {
    paddingVertical: space.xxxl,
    alignItems: 'center',
  },
  errorCard: {
    gap: space.sm,
  },
  planHeroCard: {
    gap: space.md,
  },
  aiPromoCard: {
    borderColor: colors.hairlineLit,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayBody: {
    gap: space.sm,
  },
  dayTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
  },
  flexOne: {
    flex: 1,
  },
  previewList: {
    marginTop: space.xs,
    gap: space.sm,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  ctaWrap: {
    marginTop: space.sm,
  },
  programsSection: {
    marginTop: space.xs,
    gap: space.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  programsScroll: {
    gap: space.md,
    paddingRight: space.md,
  },
  programCard: {
    width: 248,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    padding: space.lg,
    gap: space.md,
    justifyContent: 'space-between',
  },
  programCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  programTitle: {
    marginTop: space.xs,
  },
  programFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  unlockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  sheetRoot: {
    paddingHorizontal: layout.sheetPaddingX,
    paddingBottom: space.xl,
    gap: space.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetList: {
    maxHeight: 420,
  },
  sheetListContent: {
    gap: space.sm,
  },
  sheetProgCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s2,
    borderRadius: radius.card,
    padding: space.md,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  sheetGridTile: {
    width: 46,
    height: 46,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s3,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
