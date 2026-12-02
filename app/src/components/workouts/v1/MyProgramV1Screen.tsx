import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  expandProgramCalendar,
  expandedSessionToPlanDay,
  type ExpandedProgramExercise,
  type ExpandedProgramSession,
  type GeneratedPlanDay,
  type ProgramEnrollment,
} from '@calipartner/core';
import {
  Badge,
  Card,
  CheckIcon,
  ChevronLeftIcon,
  CloseIcon,
  MoreDotsIcon,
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
import { ProgramGridGraphic } from './ProgramGridGraphic';

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;
const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export interface MyProgramV1ScreenProps {
  enrollment: ProgramEnrollment;
  completing?: boolean;
  initialScheduleOpen?: boolean;
  onStartSession: (planDay: GeneratedPlanDay, session: ExpandedProgramSession) => void;
  onMarkComplete: (session: ExpandedProgramSession, allFinished: boolean) => Promise<void>;
  onBack: () => void;
}

function splitHeadlineAccent(title: string): { lead: string; accent: string | null } {
  const parts = title.trim().split(/\s+/);
  if (parts.length < 2) return { lead: title, accent: null };
  const accent = parts.pop() ?? null;
  return { lead: `${parts.join(' ')} `, accent };
}

function formatExercisePrescription(ex: ExpandedProgramExercise): string {
  const parts: string[] = [];
  if (ex.sets !== undefined) {
    if (ex.duration_sec !== undefined) parts.push(`${ex.sets} × ${ex.duration_sec}s`);
    else if (ex.work_sec !== undefined) parts.push(`${ex.sets} × ${ex.work_sec}s work`);
    else if (ex.reps !== undefined) parts.push(`${ex.sets} × ${ex.reps}`);
    else if (ex.duration_min !== undefined) parts.push(`${ex.duration_min} min`);
    else parts.push(`${ex.sets} sets`);
  } else if (ex.rounds !== undefined) {
    parts.push(`${ex.rounds} rounds${ex.work_sec ? ` · ${ex.work_sec}s` : ''}`);
  } else if (ex.duration_min !== undefined) {
    parts.push(`${ex.duration_min} min`);
  }
  if (ex.rest_sec !== undefined) {
    parts.push(`${ex.rest_sec}s rest`);
  }
  return parts.join(' · ');
}

export function MyProgramV1Screen({
  enrollment,
  completing = false,
  initialScheduleOpen = false,
  onStartSession,
  onMarkComplete,
  onBack,
}: MyProgramV1ScreenProps): React.JSX.Element {
  const calendar = useMemo(
    () => expandProgramCalendar(enrollment.program_snapshot, enrollment.started_at),
    [enrollment.program_snapshot, enrollment.started_at],
  );

  const completedSet = useMemo(
    () => new Set(enrollment.completed_session_keys),
    [enrollment.completed_session_keys],
  );

  const workoutsOnly = useMemo(
    () => calendar.sessions.filter((s) => !s.isRest),
    [calendar.sessions],
  );

  const nextPendingSession = useMemo(
    () =>
      workoutsOnly.find((s) => !completedSet.has(s.sessionKey)) ??
      workoutsOnly[workoutsOnly.length - 1] ??
      null,
    [workoutsOnly, completedSet],
  );

  const [selectedWeek, setSelectedWeek] = useState<number>(
    nextPendingSession?.weekNumber ?? enrollment.current_week ?? 1,
  );
  const [selectedSessionKey, setSelectedSessionKey] = useState<string | null>(null);
  const [scheduleSheetOpen, setScheduleSheetOpen] = useState(initialScheduleOpen);

  const weekSessions = useMemo(
    () => calendar.sessions.filter((s) => s.weekNumber === selectedWeek),
    [calendar.sessions, selectedWeek],
  );

  const weekWorkouts = useMemo(() => weekSessions.filter((s) => !s.isRest), [weekSessions]);

  const activeSession: ExpandedProgramSession | null = useMemo(() => {
    if (selectedSessionKey) {
      const manual = calendar.sessions.find((s) => s.sessionKey === selectedSessionKey);
      if (manual) return manual;
    }
    const firstPendingInWeek = weekSessions.find(
      (s) => !s.isRest && !completedSet.has(s.sessionKey),
    );
    if (firstPendingInWeek) return firstPendingInWeek;
    return weekSessions.find((s) => !s.isRest) ?? weekSessions[0] ?? nextPendingSession;
  }, [calendar.sessions, weekSessions, selectedSessionKey, completedSet, nextPendingSession]);

  const completedCount = workoutsOnly.filter((s) => completedSet.has(s.sessionKey)).length;
  const totalCount = Math.max(1, workoutsOnly.length);
  const progressPct = Math.min(100, Math.round((completedCount / totalCount) * 100));
  const isSelectedCompleted = activeSession ? completedSet.has(activeSession.sessionKey) : false;

  const remainingAfterSelected = activeSession
    ? workoutsOnly.filter(
        (s) => s.sessionKey !== activeSession.sessionKey && !completedSet.has(s.sessionKey),
      ).length
    : 0;

  const workoutsLeftInWeek = weekWorkouts.filter((s) => !completedSet.has(s.sessionKey)).length;
  const currentPhaseName =
    activeSession?.phaseName ??
    weekSessions[0]?.phaseName ??
    enrollment.program_snapshot.phases[0]?.name ??
    'Foundation';

  const { lead: titleLead, accent: titleAccent } = splitHeadlineAccent(calendar.title);

  return (
    <SafeAreaView style={styles.safeArea} testID="screen-my-program-v1">
      <View style={styles.headerRow}>
        <Pressable
          onPress={onBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
          testID="my-program-back-btn"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>

        <Text variant="rowTitle" color="textHi" accessibilityRole="header">
          {t('workoutsV1.myProgramTitle')}
        </Text>

        <Pressable
          onPress={() => setScheduleSheetOpen(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('workoutsV1.myProgramScheduleSheetTitle')}
          style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
          testID="my-program-options-btn"
        >
          <MoreDotsIcon size={18} color={colors.textHi} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Hero Progress Card (50 · My program top card) */}
        <Card style={styles.progressCard}>
          <View style={styles.heroHeaderRow}>
            <View style={styles.flexOne}>
              <Text variant="eyebrow" color="textLo">
                {t('workoutsV1.myProgramYoursEyebrow')}
              </Text>
              <Text
                variant="title"
                color="textHi"
                testID="my-program-title"
                style={styles.heroTitle}
              >
                {titleLead}
                {titleAccent ? (
                  <Text variant="title" italic color="apricot">
                    {titleAccent}
                  </Text>
                ) : null}
              </Text>
            </View>
            <ProgramGridGraphic
              cells={
                enrollment.program_snapshot.id === 'boulder-shoulders-12-week'
                  ? [1, 1, 1, 0, 1, 1]
                  : enrollment.program_snapshot.id === 'lean-16-week'
                    ? [1, 0, 1, 1, 0, 1]
                    : [1, 1, 0, 1, 1, 1]
              }
              size="sm"
            />
          </View>

          <View style={styles.weekBarsRow}>
            {Array.from({ length: calendar.totalWeeks }, (_, idx) => {
              const wk = idx + 1;
              const filled = wk <= selectedWeek;
              return (
                <Pressable
                  key={wk}
                  onPress={() => {
                    setSelectedWeek(wk);
                    setSelectedSessionKey(null);
                  }}
                  style={[styles.weekBarSeg, filled ? styles.weekBarSegFilled : null]}
                  accessibilityRole="tab"
                  accessibilityLabel={t('workoutsV1.myProgramWeekLabel', { week: wk })}
                  testID={`my-program-week-${wk}`}
                />
              );
            })}
          </View>

          <View style={styles.progressMetaRow}>
            <Text variant="meta" color="textMid" tabular>
              {t('workoutsV1.myProgramWeekOf', {
                week: selectedWeek,
                total: calendar.totalWeeks,
              })}
            </Text>
            <Text variant="meta" color="textLo">
              {t('workoutsV1.myProgramPhaseSuffix', { phase: currentPhaseName })}
            </Text>
            <Text variant="meta" color="apricot" tabular testID="my-program-pct">
              {`${progressPct}%`}
            </Text>
          </View>
        </Card>

        {enrollment.status === 'completed' || completedCount >= totalCount ? (
          <Card
            variant="highlight"
            style={styles.completedCard}
            testID="my-program-finished-banner"
          >
            <View style={styles.completedRow}>
              <View style={styles.checkDot}>
                <CheckIcon size={14} color={colors.onBrand} strokeWidth={2.6} />
              </View>
              <Text variant="rowTitle" color="textHi" style={styles.flexOne}>
                {t('workoutsV1.myProgramCompletedBanner')}
              </Text>
            </View>
          </Card>
        ) : null}

        {/* Active / Today's Session Highlight Card */}
        {activeSession ? (
          <Card variant="highlight" style={styles.sessionCard} testID="my-program-today-session">
            <View style={styles.sessionTopRow}>
              <Text variant="eyebrow" color="apricot">
                {t('workoutsV1.myProgramTodayMeta', {
                  week: activeSession.weekNumber,
                  day: activeSession.dayOfWeek,
                })}
              </Text>
              {activeSession.isDeload ? <Badge variant="outlinePro" label="Deload" mini /> : null}
            </View>

            <View style={styles.sessionTitleRow}>
              <Text
                variant="title"
                color="textHi"
                style={styles.flexOne}
                testID="my-program-session-label"
              >
                {activeSession.dayLabel}
              </Text>
              {!activeSession.isRest ? (
                <Text variant="meta" color="textMid" tabular>
                  {`${activeSession.durationMin} min`}
                </Text>
              ) : null}
            </View>

            {!activeSession.isRest ? (
              <Text variant="meta" color="textMid" tabular>
                {`${activeSession.exercises.length} exercises · Home or gym version`}
              </Text>
            ) : (
              <Text variant="body" color="textMid">
                {t('workoutsV1.restDayBody')}
              </Text>
            )}

            {!activeSession.isRest ? (
              <View style={styles.sessionActions}>
                <PrimaryButton
                  title={t('workoutsV1.myProgramStartWorkoutBtn')}
                  showArrow
                  onPress={() =>
                    onStartSession(expandedSessionToPlanDay(activeSession), activeSession)
                  }
                  testID="my-program-start-session-btn"
                />

                {isSelectedCompleted ? (
                  <View style={styles.completedBadgeRow} testID="my-program-session-done-badge">
                    <CheckIcon size={14} color={colors.apricot} strokeWidth={2.5} />
                    <Text variant="label" color="apricot">
                      {t('workoutsV1.myProgramSessionCompleted')}
                    </Text>
                  </View>
                ) : (
                  <SecondaryButton
                    title={t('workoutsV1.myProgramMarkComplete')}
                    disabled={completing}
                    onPress={() => {
                      void onMarkComplete(activeSession, remainingAfterSelected === 0);
                    }}
                    testID="my-program-mark-complete-btn"
                  />
                )}
              </View>
            ) : null}
          </Card>
        ) : null}

        {/* 7-Day Week Progress Dots Strip */}
        <Card style={styles.weekDotsCard}>
          <View style={styles.weekDotsRow}>
            {weekSessions.slice(0, 7).map((session, idx) => {
              const done = completedSet.has(session.sessionKey);
              const selected = activeSession?.sessionKey === session.sessionKey;
              const letter = WEEKDAY_LETTERS[idx] ?? String(idx + 1);
              return (
                <Pressable
                  key={session.sessionKey}
                  onPress={() => setSelectedSessionKey(session.sessionKey)}
                  accessibilityRole="button"
                  accessibilityLabel={`${WEEKDAY_NAMES[idx] ?? `Day ${idx + 1}`}: ${session.dayLabel}`}
                  testID={`my-program-day-${session.sessionKey}`}
                  style={[
                    styles.dayDotCircle,
                    done
                      ? styles.dayDotDone
                      : selected && !session.isRest
                        ? styles.dayDotActive
                        : !session.isRest
                          ? styles.dayDotUpcoming
                          : styles.dayDotRest,
                  ]}
                >
                  {done ? (
                    <CheckIcon size={13} color={colors.onBrand} strokeWidth={2.6} />
                  ) : (
                    <Text
                      variant="label"
                      color={
                        selected && !session.isRest
                          ? 'textHi'
                          : session.isRest
                            ? 'textOff'
                            : 'textMid'
                      }
                    >
                      {letter}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
          <Text variant="meta" color="textLo" style={styles.weekDotsSub} tabular>
            {t('workoutsV1.myProgramWorkoutsLeft', { count: workoutsLeftInWeek })}
          </Text>
        </Card>

        {/* THIS WEEK Checklist Rows */}
        <View style={styles.thisWeekSection}>
          <Text variant="eyebrow" color="textLo">
            {t('workoutsV1.myProgramThisWeekHeading')}
          </Text>
          {weekWorkouts.map((session, idx) => {
            const done = completedSet.has(session.sessionKey);
            const isNext = nextPendingSession?.sessionKey === session.sessionKey;
            const rightLabel = done
              ? t('workoutsV1.myProgramDoneLabel')
              : isNext
                ? t('workoutsV1.myProgramTodayLabel')
                : (WEEKDAY_NAMES[session.dayOfWeek - 1] ?? `Day ${session.dayOfWeek}`);

            return (
              <Pressable
                key={session.sessionKey}
                onPress={() => setSelectedSessionKey(session.sessionKey)}
                accessibilityRole="button"
                style={[
                  styles.weekWorkoutRow,
                  idx < weekWorkouts.length - 1 ? styles.weekWorkoutDivider : null,
                ]}
              >
                <View style={[styles.rowCircle, done ? styles.rowCircleDone : null]}>
                  {done ? <CheckIcon size={12} color={colors.onBrand} strokeWidth={2.6} /> : null}
                </View>
                <Text variant="rowTitle" color="textHi">
                  {session.dayLabel}
                </Text>
                <Text variant="meta" color="textLo" style={styles.flexOne}>
                  {`Day ${idx + 1}`}
                </Text>
                <Text variant="meta" color={isNext ? 'apricot' : 'textLo'}>
                  {rightLabel}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Selected Session Exercises & Phase Rule */}
        {activeSession && !activeSession.isRest ? (
          <Card style={styles.exercisesCard}>
            <Text variant="eyebrow" color="apricot">
              {t('workoutsV1.myProgramPhaseRule')}
            </Text>
            <Text variant="meta" color="textMid">
              {activeSession.progressionRule}
            </Text>
            <View style={styles.exerciseList}>
              {activeSession.exercises.map((ex, idx) => (
                <View
                  key={`${ex.name}-${idx}`}
                  style={[
                    styles.exerciseRow,
                    idx < activeSession.exercises.length - 1 ? styles.exerciseDivider : null,
                  ]}
                >
                  <View style={styles.flexOne}>
                    <Text variant="rowTitle" color="textHi">
                      {ex.name}
                    </Text>
                    <Text variant="meta" color="textLo" tabular>
                      {formatExercisePrescription(ex)}
                    </Text>
                    {ex.notes ? (
                      <Text variant="micro" color="textLo">
                        {ex.notes}
                      </Text>
                    ) : null}
                  </View>
                  {ex.progression_note ? (
                    <View style={styles.deltaPill}>
                      <Text variant="micro" color="apricot">
                        {ex.progression_note}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          </Card>
        ) : null}
      </ScrollView>

      {/* Schedule & Weeks Picker Sheet */}
      <Sheet
        visible={scheduleSheetOpen}
        onClose={() => setScheduleSheetOpen(false)}
        accessibilityLabel={t('workoutsV1.myProgramScheduleSheetTitle')}
        testID="my-program-schedule-sheet"
      >
        <View style={styles.scheduleSheetRoot}>
          <View style={styles.scheduleSheetHeader}>
            <Text variant="titleS" color="textHi">
              {t('workoutsV1.myProgramScheduleSheetTitle')}
            </Text>
            <Pressable
              onPress={() => setScheduleSheetOpen(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              style={styles.circleBtn}
            >
              <CloseIcon size={18} color={colors.textHi} />
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.weekChipsRow}
          >
            {Array.from({ length: calendar.totalWeeks }, (_, i) => i + 1).map((wk) => {
              const active = wk === selectedWeek;
              return (
                <Pressable
                  key={wk}
                  onPress={() => {
                    setSelectedWeek(wk);
                    setSelectedSessionKey(null);
                    setScheduleSheetOpen(false);
                  }}
                  style={[styles.weekChip, active ? styles.weekChipActive : null]}
                >
                  <Text variant="meta" color={active ? 'onBrand' : 'textMid'} tabular>
                    {t('workoutsV1.myProgramWeekLabel', { week: wk })}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {enrollment.program_snapshot.phases.map((phase) => (
            <Card key={`${phase.name}-${phase.weeks}`} variant="inner" style={styles.phaseRuleItem}>
              <Text variant="rowTitle" color="textHi">
                {`${phase.name} · Weeks ${phase.weeks}`}
              </Text>
              <Text variant="meta" color="textMid">
                {phase.progression_rule}
              </Text>
            </Card>
          ))}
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
    paddingVertical: space.md,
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
    paddingBottom: space.xxl,
    gap: space.lg,
  },
  progressCard: {
    padding: space.lg,
    gap: space.md,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
  },
  flexOne: {
    flex: 1,
  },
  heroTitle: {
    marginTop: space.xs,
  },
  weekBarsRow: {
    flexDirection: 'row',
    gap: space.xs,
  },
  weekBarSeg: {
    flex: 1,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
  },
  weekBarSegFilled: {
    backgroundColor: colors.apricot,
  },
  progressMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  completedCard: {
    padding: space.md,
    borderColor: colors.apricot,
  },
  completedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  checkDot: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionCard: {
    padding: space.lg,
    gap: space.sm,
    borderColor: colors.hairlineLit,
  },
  sessionTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  sessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  sessionActions: {
    gap: space.sm,
    marginTop: space.sm,
  },
  completedBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingVertical: space.sm,
  },
  weekDotsCard: {
    padding: space.lg,
    gap: space.md,
  },
  weekDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayDotCircle: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayDotDone: {
    backgroundColor: colors.apricot,
  },
  dayDotActive: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.apricot,
  },
  dayDotUpcoming: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  dayDotRest: {
    backgroundColor: colors.bg0,
  },
  weekDotsSub: {
    textAlign: 'center',
  },
  thisWeekSection: {
    gap: space.xs,
  },
  weekWorkoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    minHeight: layout.minTouchTarget,
  },
  weekWorkoutDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  rowCircle: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCircleDone: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  exercisesCard: {
    padding: space.lg,
    gap: space.md,
  },
  exerciseList: {
    gap: space.xs,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingVertical: space.sm,
  },
  exerciseDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  deltaPill: {
    backgroundColor: colors.s2,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.apricot,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  scheduleSheetRoot: {
    paddingHorizontal: layout.sheetPaddingX,
    paddingBottom: space.xl,
    gap: space.md,
  },
  scheduleSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  weekChipsRow: {
    gap: space.sm,
    paddingVertical: space.xs,
  },
  weekChip: {
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  weekChipActive: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  phaseRuleItem: {
    padding: space.md,
    gap: space.xs,
  },
});
