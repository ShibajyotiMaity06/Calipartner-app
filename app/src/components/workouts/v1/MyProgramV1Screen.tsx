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

export interface MyProgramV1ScreenProps {
  enrollment: ProgramEnrollment;
  completing?: boolean;
  onStartSession: (planDay: GeneratedPlanDay, session: ExpandedProgramSession) => void;
  onMarkComplete: (session: ExpandedProgramSession, allFinished: boolean) => Promise<void>;
  onBack: () => void;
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

  const weekSessions = useMemo(
    () => calendar.sessions.filter((s) => s.weekNumber === selectedWeek),
    [calendar.sessions, selectedWeek],
  );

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
        <Badge
          variant="outlinePro"
          label={t('workoutsV1.myProgramVersionTag', {
            version: enrollment.program_version,
            week: activeSession?.weekNumber ?? selectedWeek,
            total: calendar.totalWeeks,
          })}
          mini
        />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Card style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <Text variant="titleM" color="textHi" style={styles.flexOne} testID="my-program-title">
              {calendar.title}
            </Text>
            <Text variant="numM" color="apricot" tabular testID="my-program-pct">
              {`${progressPct}%`}
            </Text>
          </View>
          <View style={styles.trackBg}>
            <View style={[styles.trackFill, { width: `${progressPct}%` }]} />
          </View>
          <Text variant="meta" color="textLo" tabular testID="my-program-progress-meta">
            {t('workoutsV1.myProgramProgressMeta', {
              done: completedCount,
              total: totalCount,
            })}
          </Text>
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

        {/* Week Selector Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.weekStrip}
        >
          {Array.from({ length: calendar.totalWeeks }, (_, i) => i + 1).map((wk) => {
            const active = wk === selectedWeek;
            return (
              <Pressable
                key={wk}
                onPress={() => {
                  setSelectedWeek(wk);
                  setSelectedSessionKey(null);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.weekChip, active ? styles.weekChipActive : null]}
                testID={`my-program-week-${wk}`}
              >
                <Text variant="meta" color={active ? 'onBrand' : 'textMid'} tabular>
                  {t('workoutsV1.myProgramWeekLabel', { week: wk })}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Sessions in Selected Week */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.weekStrip}
        >
          {weekSessions.map((session) => {
            const selected = activeSession?.sessionKey === session.sessionKey;
            const done = completedSet.has(session.sessionKey);
            return (
              <Pressable
                key={session.sessionKey}
                onPress={() => setSelectedSessionKey(session.sessionKey)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[
                  styles.dayPill,
                  selected ? styles.dayPillSelected : null,
                  done ? styles.dayPillDone : null,
                ]}
                testID={`my-program-day-${session.sessionKey}`}
              >
                <Text variant="micro" color={selected ? 'apricot' : 'textLo'} tabular>
                  {`Day ${session.dayOfWeek}`}
                </Text>
                <Text variant="meta" color={session.isRest ? 'textLo' : 'textHi'} numberOfLines={1}>
                  {session.isRest ? t('workoutsV1.myProgramRestDay') : session.scheduleSlot}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Active / Today's Session Card */}
        {activeSession ? (
          <Card variant="highlight" style={styles.sessionCard} testID="my-program-today-session">
            <View style={styles.sessionTopRow}>
              <Text variant="eyebrow" color="textLo">
                {activeSession.progressionSummary.toUpperCase()}
              </Text>
              <Text variant="meta" color="textLo" tabular>
                {activeSession.date}
              </Text>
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
              {activeSession.isDeload ? <Badge variant="outlinePro" label="Deload" mini /> : null}
              {!activeSession.isRest ? (
                <Text variant="meta" color="textMid" tabular>
                  {`${activeSession.durationMin} min`}
                </Text>
              ) : null}
            </View>

            <View style={styles.ruleCard}>
              <Text variant="eyebrow" color="apricot">
                {t('workoutsV1.myProgramPhaseRule')}
              </Text>
              <Text variant="meta" color="textMid">
                {activeSession.progressionRule}
              </Text>
            </View>

            {activeSession.isRest ? (
              <Text variant="body" color="textMid">
                {t('workoutsV1.restDayBody')}
              </Text>
            ) : (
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
            )}

            {!activeSession.isRest ? (
              <View style={styles.sessionActions}>
                <PrimaryButton
                  title={t('workoutsV1.myProgramStartToday')}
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
            ) : nextPendingSession ? (
              <LinkButton
                title={`${t('workoutsV1.myProgramStartToday')} · ${nextPendingSession.dayLabel}`}
                variant="accent"
                onPress={() => {
                  setSelectedWeek(nextPendingSession.weekNumber);
                  setSelectedSessionKey(nextPendingSession.sessionKey);
                }}
              />
            ) : null}
          </Card>
        ) : null}
      </ScrollView>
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
    paddingBottom: space.xl,
    gap: space.lg,
  },
  progressCard: {
    padding: space.lg,
    gap: space.sm,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  flexOne: {
    flex: 1,
  },
  trackBg: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
  },
  completedCard: {
    padding: space.lg,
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
  weekStrip: {
    gap: space.sm,
  },
  weekChip: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekChipActive: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  dayPill: {
    minWidth: 108,
    minHeight: layout.minTouchTarget,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.control,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    gap: 2,
    justifyContent: 'center',
  },
  dayPillSelected: {
    backgroundColor: colors.s2,
    borderColor: colors.apricot,
  },
  dayPillDone: {
    borderColor: colors.hairlineLit,
  },
  sessionCard: {
    padding: space.lg,
    gap: space.md,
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
  ruleCard: {
    backgroundColor: colors.s2,
    borderRadius: radius.control,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.md,
    gap: space.xs,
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
  sessionActions: {
    gap: space.sm,
    marginTop: space.xs,
  },
  completedBadgeRow: {
    minHeight: layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
});
