import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Chip,
  LinkButton,
  PrimaryButton,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';
import type { WorkoutProgramWithUnlock } from '@/services/workoutCommerceService';
import { ProgramGridGraphic } from './ProgramGridGraphic';

export interface ProgramUnlockedV1ScreenProps {
  program: WorkoutProgramWithUnlock;
  userFirstName: string;
  busy?: boolean;
  onStartWeekOne: () => void;
  onSeeSchedule: () => void;
}

const CONFETTI_DOTS = [
  { top: 18, left: 48, tone: 'mid' },
  { top: 10, left: 170, tone: 'apricot' },
  { top: 44, left: 136, tone: 'dim' },
  { top: 24, right: 86, tone: 'apricot' },
  { top: 38, right: 34, tone: 'mid' },
  { bottom: 32, left: 32, tone: 'apricot' },
  { bottom: 18, right: 44, tone: 'mid' },
] as const;

function splitHeadlineAccent(title: string): { lead: string; accent: string | null } {
  const parts = title.trim().split(/\s+/);
  if (parts.length < 2) return { lead: title, accent: null };
  const accent = parts.pop() ?? null;
  return { lead: `${parts.join(' ')} `, accent };
}

export function ProgramUnlockedV1Screen({
  program,
  userFirstName,
  busy = false,
  onStartWeekOne,
  onSeeSchedule,
}: ProgramUnlockedV1ScreenProps): React.JSX.Element {
  const { lead, accent } = splitHeadlineAccent(program.title);

  return (
    <SafeAreaView style={styles.safeArea} testID="screen-program-unlocked-v1">
      <View style={styles.bodyCenter}>
        <View style={styles.graphicStage}>
          {CONFETTI_DOTS.map((dot, idx) => (
            <View
              key={idx}
              style={[
                styles.confettiDot,
                dot.tone === 'apricot'
                  ? styles.dotApricot
                  : dot.tone === 'dim'
                    ? styles.dotDim
                    : styles.dotMid,
                {
                  top: 'top' in dot ? dot.top : undefined,
                  bottom: 'bottom' in dot ? dot.bottom : undefined,
                  left: 'left' in dot ? dot.left : undefined,
                  right: 'right' in dot ? dot.right : undefined,
                },
              ]}
            />
          ))}
          <View style={styles.glowHalo}>
            <ProgramGridGraphic cells={program.accent_grid} size="md" />
          </View>
        </View>

        <Text variant="eyebrow" color="apricot" style={styles.eyebrow}>
          {t('workoutsV1.programUnlockedEyebrow')}
        </Text>

        <Text variant="displayL" color="textHi" style={styles.headline}>
          {lead}
          {accent ? (
            <Text variant="displayL" italic color="apricot">
              {accent}
            </Text>
          ) : null}
        </Text>

        <Text variant="body" color="textMid" style={styles.subcopy}>
          {t('workoutsV1.programUnlockedBody', { name: userFirstName || 'friend' })}
        </Text>

        <View style={styles.pillsRow}>
          <Chip
            label={t('workoutsV1.programUnlockedWorkoutsPill', {
              workouts: program.total_workouts,
            })}
            selected={false}
          />
          <Chip label={t('workoutsV1.programUnlockedForeverPill')} selected={false} />
        </View>
      </View>

      <View style={styles.footerActions}>
        <PrimaryButton
          title={t('workoutsV1.programUnlockedStartBtn')}
          showArrow
          loading={busy}
          disabled={busy}
          onPress={onStartWeekOne}
          testID="program-unlocked-start-btn"
        />
        <View style={styles.scheduleLinkWrap}>
          <LinkButton
            title={t('workoutsV1.programUnlockedSeeSchedule')}
            onPress={onSeeSchedule}
            testID="program-unlocked-schedule-btn"
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg0,
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xl,
  },
  bodyCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  graphicStage: {
    width: 240,
    height: 170,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.lg,
    position: 'relative',
  },
  glowHalo: {
    width: 112,
    height: 112,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confettiDot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: radius.tick,
    transform: [{ rotate: '18deg' }],
  },
  dotApricot: {
    backgroundColor: colors.apricot,
  },
  dotMid: {
    backgroundColor: colors.textMid,
  },
  dotDim: {
    backgroundColor: colors.hairlineLit,
  },
  eyebrow: {
    marginBottom: space.sm,
    textAlign: 'center',
  },
  headline: {
    textAlign: 'center',
    marginBottom: space.md,
  },
  subcopy: {
    textAlign: 'center',
    marginBottom: space.xl,
  },
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  footerActions: {
    gap: space.md,
  },
  scheduleLinkWrap: {
    alignItems: 'center',
  },
});
