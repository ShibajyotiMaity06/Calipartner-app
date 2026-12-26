import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SessionCompletionStats } from '@calipartner/core';
import {
  Card,
  CheckIcon,
  PrimaryButton,
  Text,
  TrophyIcon,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

export interface WorkoutCompleteV1ScreenProps {
  workoutName: string;
  userFirstName: string;
  weightUnit: 'kg' | 'lbs';
  programPending?: boolean;
  stats: SessionCompletionStats;
  onDone: () => void;
}

export function WorkoutCompleteV1Screen({
  workoutName,
  userFirstName,
  weightUnit,
  programPending,
  stats,
  onDone,
}: WorkoutCompleteV1ScreenProps): React.JSX.Element {
  const factor = weightUnit === 'lbs' ? 2.20462 : 1;
  const displayVolume = Math.round(stats.totalVolumeKg * factor).toLocaleString('en-US');
  const topPr = stats.achievedPrs[0] ?? null;

  return (
    <SafeAreaView style={styles.safeArea} testID="screen-workout-complete">
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {programPending ? (
          <Text variant="body" color="textHi" accessibilityRole="alert">
            {t('workoutsV1.programRetry')}
          </Text>
        ) : null}
        <View style={styles.confettiStage}>
          <View style={[styles.dotApricot, styles.dotPos1]} />
          <View style={[styles.dotLight, styles.dotPos2]} />
          <View style={[styles.dotApricot, styles.dotPos3]} />
          <View style={[styles.dotLight, styles.dotPos4]} />
          <View style={[styles.dotMuted, styles.dotPos5]} />
          <View style={[styles.dotApricot, styles.dotPos6]} />

          <View style={styles.checkRingOuter}>
            <View style={styles.checkRingInner}>
              <CheckIcon size={36} color={colors.apricot} strokeWidth={2.8} />
            </View>
          </View>
        </View>

        <View style={styles.titleBlock}>
          <Text variant="displayL" color="textHi" style={styles.headline}>
            {`${workoutName} `}
            <Text variant="displayL" italic color="apricot">
              {t('workoutsV1.completeWord')}
            </Text>
          </Text>
          <Text variant="body" color="textMid" style={styles.subtitle}>
            {t('workoutsV1.niceWorkSummary', {
              name: userFirstName,
              minutes: stats.durationMinutes,
            })}
          </Text>
          <Text variant="meta" color="apricot" testID="workout-saved-success">
            Workout saved successfully.
          </Text>
        </View>

        <View style={styles.bentoGrid}>
          <Card style={styles.statCard}>
            <Text variant="numM" color="textHi" tabular testID="complete-stat-time">
              {stats.formattedDuration}
            </Text>
            <Text variant="meta" color="textLo">
              {t('workoutsV1.timeStat')}
            </Text>
          </Card>

          <Card style={styles.statCard}>
            <View style={styles.statValRow}>
              <Text variant="numM" color="textHi" tabular testID="complete-stat-volume">
                {displayVolume}
              </Text>
              <Text variant="label" color="textHi">
                {weightUnit}
              </Text>
            </View>
            <Text variant="meta" color="textLo">
              {t('workoutsV1.volumeStat')}
            </Text>
          </Card>

          <Card style={styles.statCard}>
            <Text variant="numM" color="textHi" tabular testID="complete-stat-sets">
              {String(stats.completedSets)}
            </Text>
            <Text variant="meta" color="textLo">
              {t('workoutsV1.setsStat')}
            </Text>
          </Card>

          <Card style={styles.statCard}>
            <Text variant="numM" color="textHi" tabular testID="complete-stat-exercises">
              {String(stats.exercisesCount)}
            </Text>
            <Text variant="meta" color="textLo">
              {t('workoutsV1.exercisesStat')}
            </Text>
          </Card>
        </View>

        {topPr ? (
          <Card variant="highlight" style={styles.prCard} testID="complete-pr-card">
            <View style={styles.prRow}>
              <View style={styles.prIconTile}>
                <TrophyIcon size={20} color={colors.apricot} />
              </View>
              <View style={styles.flexOne}>
                <Text variant="eyebrow" color="apricot">
                  {t('workoutsV1.newPrEyebrow')}
                </Text>
                <Text variant="rowTitle" color="textHi">
                  {topPr.exerciseName}
                </Text>
                <Text variant="meta" color="textLo" tabular>
                  {topPr.previousWeightKg !== null
                    ? t('workoutsV1.prUpFrom', {
                        weight: Math.round(topPr.weightKg * factor * 10) / 10,
                        reps: topPr.reps,
                        prev: Math.round(topPr.previousWeightKg * factor * 10) / 10,
                        unit: weightUnit,
                      })
                    : t('workoutsV1.prFirstRecord', {
                        weight: Math.round(topPr.weightKg * factor * 10) / 10,
                        reps: topPr.reps,
                        unit: weightUnit,
                      })}
                </Text>
              </View>
            </View>
          </Card>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton
          title={t('workoutsV1.doneAction')}
          onPress={onDone}
          testID="complete-done-btn"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.xl,
    paddingBottom: space.xl,
    gap: space.xl,
  },
  confettiStage: {
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  checkRingOuter: {
    width: 96,
    height: 96,
    borderRadius: radius.full,
    borderWidth: borders.selectedWidth,
    borderColor: colors.apricot,
    backgroundColor: colors.apricotGlowLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkRingInner: {
    width: 78,
    height: 78,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotApricot: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
  },
  dotLight: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: radius.full,
    backgroundColor: colors.textHi,
  },
  dotMuted: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.hairlineLit,
  },
  dotPos1: { top: 18, left: 42 },
  dotPos2: { top: 8, left: 146 },
  dotPos3: { top: 12, right: 98 },
  dotPos4: { top: 36, right: 44 },
  dotPos5: { top: 74, right: 42 },
  dotPos6: { bottom: 16, right: 56 },
  titleBlock: {
    alignItems: 'center',
    gap: space.sm,
  },
  headline: {
    textAlign: 'center',
  },
  subtitle: {
    textAlign: 'center',
  },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
  },
  statCard: {
    width: '47.5%',
    flexGrow: 1,
    gap: space.xs,
    borderRadius: radius.bento,
    padding: space.lg,
  },
  statValRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.xs,
  },
  prCard: {
    borderColor: colors.hairlineLit,
    backgroundColor: colors.s1,
  },
  prRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  prIconTile: {
    width: 44,
    height: 44,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexOne: {
    flex: 1,
  },
  footer: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xl,
    paddingTop: space.sm,
    gap: space.sm,
  },
});
