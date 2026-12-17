import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ProgramEnrollment, GeneratedPlanDay, GeneratedWorkoutPlan } from '@calipartner/core';
import {
  Badge,
  Card,
  ChevronRightIcon,
  ChevronLeftIcon,
  LinkButton,
  PrimaryButton,
  SecondaryButton,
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
import { ProgramsBrowseV1Modal } from './ProgramsBrowseV1Modal';

export interface WorkoutStartV1ScreenProps {
  loading: boolean;
  error: string | null;
  activePlan: GeneratedWorkoutPlan | null;
  todayPlanDay: GeneratedPlanDay | null;
  upNextPlanDay: GeneratedPlanDay | null;
  inProgressSession: ActiveWorkoutSession | null;
  isPro: boolean;
  currentWeek: number;
  onDiscardDraft?: () => void;
  enrollments?: Record<string, ProgramEnrollment>;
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
export function WorkoutStartV1Screen({
  loading,
  error,
  activePlan,
  todayPlanDay,
  upNextPlanDay,
  inProgressSession,
  isPro,
  currentWeek,
  onDiscardDraft,
  enrollments = {},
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

  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const draft = inProgressSession;
  const owned = programs.filter((p) => p.unlocked);
  const setCount =
    draft?.exercises.flatMap((ex) => ex.sets).filter((set) => set.completed).length ?? 0;
  const TodayButton = activePlan || owned.length > 0 ? SecondaryButton : PrimaryButton;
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

        {loading && !draft && programs.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.apricot} />
          </View>
        ) : null}
        {draft ? (
          <Card variant="highlight" style={styles.planHeroCard} testID="workout-draft">
            <Text variant="eyebrow" color="textLo">
              {t('workoutsV1.unfinished')}
            </Text>
            <Text variant="titleS" color="textHi">
              {draft.name}
            </Text>
            <Text variant="body" color="textMid" tabular>
              {t('workoutsV1.draftInfo', { date: draft.local_date, done: setCount })}
            </Text>
            {confirmDiscard ? (
              <>
                <Text variant="body" color="textHi">
                  {t('workoutsV1.discardQuestion')}
                </Text>
                <PrimaryButton
                  disabled={loading}
                  title={t('workoutsV1.discardDraft')}
                  onPress={() => {
                    setConfirmDiscard(false);
                    onDiscardDraft?.();
                  }}
                  testID="workout-confirm-discard"
                />
                <LinkButton
                  title={t('common.cancel')}
                  onPress={() => setConfirmDiscard(false)}
                  testID="workout-cancel-discard"
                />
              </>
            ) : (
              <>
                <PrimaryButton
                  disabled={loading}
                  title={t('workoutsV1.continueLogging')}
                  onPress={onResumeWorkout}
                  testID="workout-start-resume-btn"
                />
                {onDiscardDraft ? (
                  <LinkButton
                    title={t('workoutsV1.discardDraft')}
                    onPress={() => setConfirmDiscard(true)}
                    testID="workout-discard-btn"
                  />
                ) : null}
              </>
            )}
          </Card>
        ) : (
          <>
            {activePlan ? (
              <Card
                variant="highlight"
                style={styles.planHeroCard}
                testID="workout-start-plan-card"
              >
                <View style={styles.row}>
                  <Text variant="eyebrow" color="textMid" style={styles.flexOne}>
                    {activePlan.source === 'ai'
                      ? t('workoutsV1.aiPlanWeekBadge', { week: currentWeek })
                      : t('workoutsV1.customPlanBadge')}
                  </Text>
                  <LinkButton
                    title={t('workoutsV1.viewWeek')}
                    variant="accent"
                    onPress={onOpenYourPlan}
                    testID="workout-start-open-your-plan"
                  />
                </View>
                <Text variant="titleM" color="textHi">
                  {displayDay ? displayDay.name : t('workoutsV1.restDayTitle')}
                </Text>
                {displayDay ? (
                  <>
                    <Text variant="body" color="textMid">
                      {t(
                        displayDay.exercises.length === 1
                          ? 'workoutsV1.todayOne'
                          : 'workoutsV1.todayCount',
                        { count: displayDay.exercises.length },
                      )}
                    </Text>
                    <PrimaryButton
                      disabled={loading}
                      title={t('workoutsV1.startToday')}
                      onPress={onStartPlanWorkout}
                      testID="workout-start-begin-btn"
                    />
                  </>
                ) : upNextPlanDay ? (
                  <SecondaryButton
                    disabled={loading}
                    title={t('workoutsV1.nextTraining', { name: upNextPlanDay.name })}
                    onPress={onTrainNextDay}
                    testID="workout-start-next-day-btn"
                  />
                ) : null}
              </Card>
            ) : null}
            {owned.length > 0 ? (
              <View style={styles.group}>
                <Text variant="eyebrow" color="textLo">
                  {t('workoutsV1.myPrograms')}
                </Text>
                {owned.map((program) => {
                  const entry = enrollments[program.id];
                  return (
                    <Pressable
                      key={program.id}
                      testID={'workout-owned-' + program.id}
                      accessibilityRole="button"
                      accessibilityLabel={program.title}
                      disabled={loading}
                      onPress={() => onPressProgram(program)}
                      style={({ pressed }) => [styles.item, pressed && styles.pressedBg]}
                    >
                      <ProgramGridGraphic cells={program.accent_grid} size="sm" />
                      <View style={styles.flexOne}>
                        <Text variant="rowTitle" color="textHi">
                          {program.title}
                        </Text>
                        <Text variant="meta" color="textMid" tabular>
                          {entry?.status === 'completed'
                            ? t('workoutsV1.myProgramDoneLabel')
                            : entry?.completed_session_keys.length
                              ? t('workoutsV1.programProgress', {
                                  count: entry.completed_session_keys.length,
                                })
                              : t('workoutsV1.startFirstDay')}
                        </Text>
                      </View>
                      <ChevronRightIcon size={space.lg} color={colors.textMid} />
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {!owned.length && !activePlan ? (
              <View style={styles.group}>
                <Text variant="titleM" color="textHi">
                  {t('workoutsV1.logTitle')}
                </Text>
                <Text variant="body" color="textMid">
                  {t('workoutsV1.logHint')}
                </Text>
              </View>
            ) : null}
            <TodayButton
              disabled={loading}
              title={t('workoutsV1.customWorkout')}
              onPress={onStartEmptyWorkout}
              testID="workout-start-empty-btn"
            />
          </>
        )}
        {!activePlan ? (
          <Card
            style={styles.planHeroCard}
            testID={isPro ? 'workout-start-pro-no-plan' : 'workout-start-free-locked'}
          >
            <View style={styles.row}>
              <Text variant="rowTitle" color="textHi" style={styles.flexOne}>
                {t('workoutsV1.aiOption')}
              </Text>
              {!isPro ? <Badge variant="pro" label={t('workoutsV1.proBadge')} mini /> : null}
            </View>
            <Text variant="body" color="textMid">
              {t('workoutsV1.aiHelp')}
            </Text>
            <LinkButton
              title={isPro ? t('workoutsV1.buildMyPlan') : t('workoutsV1.unlockWithPro')}
              variant="accent"
              onPress={isPro ? onBuildPlan : onOpenPaywall}
              testID={isPro ? 'workout-start-build-plan-btn' : 'workout-start-unlock-pro-btn'}
            />
          </Card>
        ) : null}
        <Pressable
          style={({ pressed }) => [styles.item, pressed && styles.pressedBg]}
          onPress={() => onSetSeeAllProgramsOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t('workoutsV1.browsePrograms')}
          testID="workout-programs-see-all"
        >
          <View style={styles.flexOne}>
            <Text variant="rowTitle" color="textHi">
              {t('workoutsV1.browsePrograms')}
            </Text>
            <Text variant="meta" color="textMid">
              {t('workoutsV1.browseHint')}
            </Text>
          </View>
          <ChevronRightIcon size={space.lg} color={colors.textMid} />
        </Pressable>
      </ScrollView>

      {/* 47 · Programs full browse screen */}
      <ProgramsBrowseV1Modal
        visible={seeAllProgramsOpen}
        programs={programs}
        onSelectProgram={(prog) => {
          onSetSeeAllProgramsOpen(false);
          onPressProgram(prog);
        }}
        onClose={() => onSetSeeAllProgramsOpen(false)}
      />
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
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  group: { gap: space.sm },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    minHeight: layout.minTouchTarget,
    backgroundColor: colors.s1,
    borderRadius: radius.optionCard,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  flexOne: { flex: 1, gap: space.xs },
});
