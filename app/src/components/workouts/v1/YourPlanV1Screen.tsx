import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { GeneratedPlanDay, GeneratedWorkoutPlan } from '@calipartner/core';
import {
  Card,
  ChevronLeftIcon,
  ChevronRightIcon,
  LinkButton,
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
import type { GoalLabelKey } from './BuildPlanV1Screen';

export interface YourPlanV1ScreenProps {
  plan: GeneratedWorkoutPlan;
  goalType: GoalLabelKey;
  totalWeeks: number;
  retriesRemaining: number;
  rebuildCredits: number;
  cooldownActive: boolean;
  onStartPlan: () => void;
  onOpenDay: (day: GeneratedPlanDay) => void;
  onRetryOrRebuild: () => void;
  onEditDays: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
}

function splitTitleParts(plan: GeneratedWorkoutPlan): { lead: string; accent: string } {
  const split = plan.ai_inputs?.split;
  if (split === 'ppl') return { lead: 'Push · Pull · ', accent: 'Legs' };
  if (split === 'upper_lower') return { lead: 'Upper · ', accent: 'Lower' };
  if (split === 'full_body') return { lead: 'Full ', accent: 'body' };
  const parts = plan.name.trim().split(/\s+/);
  if (parts.length > 1) {
    const accent = parts[parts.length - 1]!;
    return { lead: `${parts.slice(0, -1).join(' ')} `, accent };
  }
  return { lead: '', accent: plan.name };
}

function locationLabel(plan: GeneratedWorkoutPlan): string {
  switch (plan.ai_inputs?.location) {
    case 'basic_gym':
      return t('workoutsV1.locBasicTitle');
    case 'home':
      return t('workoutsV1.locHomeTitle');
    default:
      return t('workoutsV1.locAdvancedTitle');
  }
}

function goalMetaText(goalType: GoalLabelKey): string {
  if (goalType === 'bulk') return t('workoutsV1.goalGainMuscle');
  if (goalType === 'maintain') return t('workoutsV1.goalMaintain');
  return t('workoutsV1.goalLoseFat');
}

export function YourPlanV1Screen({
  plan,
  goalType,
  totalWeeks,
  retriesRemaining,
  rebuildCredits,
  cooldownActive,
  onStartPlan,
  onOpenDay,
  onRetryOrRebuild,
  onEditDays,
  onOpenSettings,
  onBack,
}: YourPlanV1ScreenProps): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);

  const trainingDays = plan.days.filter((d) => !d.is_rest);
  const titleParts = splitTitleParts(plan);
  const daysPerWeek = plan.ai_inputs?.days_per_week ?? trainingDays.length;

  const secondaryLabel =
    retriesRemaining > 0
      ? t('workoutsV1.retryWithCount', { count: retriesRemaining })
      : rebuildCredits > 0
        ? t('workoutsV1.rebuildWithCreditCount', { count: rebuildCredits })
        : t('workoutsV1.rebuildPlanCta');

  const metaSummary =
    plan.source === 'ai'
      ? `${t('workoutsV1.daysPerWeekShort', { count: daysPerWeek })} · ${locationLabel(plan)} · ${goalMetaText(goalType)}`
      : `${t('workoutsV1.daysPerWeekShort', { count: daysPerWeek })} · ${goalMetaText(goalType)}`;

  return (
    <SafeAreaView style={styles.safeArea} testID="screen-your-plan-v1">
      <View style={styles.headerRow}>
        <Pressable
          onPress={onBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
          testID="your-plan-back-btn"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>

        <Text variant="rowTitle" color="textHi" accessibilityRole="header">
          {t('workoutsV1.yourPlanTitle')}
        </Text>

        <Pressable
          onPress={() => setMenuOpen(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('workoutsV1.planActionMenuSettings')}
          style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
          testID="your-plan-menu-btn"
        >
          <MoreDotsIcon size={18} color={colors.textHi} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Card variant="highlight" style={styles.heroCard} testID="your-plan-hero-card">
          <Text variant="eyebrow" color="textLo">
            {plan.source === 'ai'
              ? t('workoutsV1.aiPlanWeeksEyebrow', { weeks: totalWeeks })
              : t('workoutsV1.customPlanWeeksEyebrow')}
          </Text>
          <Text variant="title" color="textHi">
            {titleParts.lead}
            <Text variant="title" italic color="apricot">
              {titleParts.accent}
            </Text>
          </Text>
          <Text variant="meta" color="textMid">
            {metaSummary}
          </Text>

          {/* 3-segment progression bar */}
          <View style={styles.phaseBlock}>
            <View style={styles.phaseBarRow}>
              <View style={[styles.phaseSeg, styles.phaseSegFoundation]} />
              <View style={[styles.phaseSeg, styles.phaseSegBuild]} />
              <View style={[styles.phaseSeg, styles.phaseSegPeak]} />
            </View>
            <View style={styles.phaseLabelsRow}>
              <Text variant="micro" color="textLo">
                {t('workoutsV1.phaseFoundation')}
              </Text>
              <Text variant="micro" color="textLo">
                {t('workoutsV1.phaseBuild')}
              </Text>
              <Text variant="micro" color="textLo">
                {t('workoutsV1.phasePeak')}
              </Text>
            </View>
          </View>
        </Card>

        <View style={styles.weekSection}>
          <Text variant="eyebrow" color="textLo">
            {t('workoutsV1.yourWeekEyebrow')}
          </Text>
          <View style={styles.daysList}>
            {trainingDays.map((day, idx) => (
              <Pressable
                key={`${day.weekday}-${day.name}`}
                onPress={() => onOpenDay(day)}
                accessibilityRole="button"
                accessibilityLabel={`${day.name}, ${day.exercises.length} exercises`}
                style={({ pressed }) => [styles.dayRowCard, pressed ? styles.pressedBg : null]}
                testID={`your-plan-day-${day.weekday}`}
              >
                <View style={styles.dayNumBadge}>
                  <Text variant="label" color="textHi" tabular>
                    {String(idx + 1)}
                  </Text>
                </View>
                <View style={styles.flexOne}>
                  <Text variant="rowTitle" color="textHi">
                    {day.name}
                  </Text>
                  <Text variant="meta" color="textLo" tabular>
                    {t('workoutsV1.exercisesMinutesMeta', {
                      exercises: day.exercises.length,
                      minutes: day.about_minutes || 45,
                    })}
                  </Text>
                </View>
                <ChevronRightIcon size={18} color={colors.textLo} />
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton
          title={t('workoutsV1.startPlan')}
          showArrow
          onPress={onStartPlan}
          testID="your-plan-start-btn"
        />
        <SecondaryButton
          title={secondaryLabel}
          onPress={onRetryOrRebuild}
          testID="your-plan-retry-btn"
        />
        <Text variant="micro" color="textLo" style={styles.cooldownNote}>
          {cooldownActive || retriesRemaining > 0
            ? t('workoutsV1.fullRebuildCooldownNote')
            : t('workoutsV1.builderFooterNote')}
        </Text>
      </View>

      <Sheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        accessibilityLabel={t('workoutsV1.yourPlanTitle')}
        testID="sheet-your-plan-menu"
      >
        <View style={styles.menuRoot}>
          <Pressable
            onPress={() => {
              setMenuOpen(false);
              onEditDays();
            }}
            style={styles.menuItem}
            testID="plan-menu-edit-days"
          >
            <Text variant="rowTitle" color="textHi">
              {t('workoutsV1.planActionMenuEditDays')}
            </Text>
            <ChevronRightIcon size={18} color={colors.textLo} />
          </Pressable>
          <Pressable
            onPress={() => {
              setMenuOpen(false);
              onRetryOrRebuild();
            }}
            style={styles.menuItem}
            testID="plan-menu-rebuild"
          >
            <Text variant="rowTitle" color="textHi">
              {t('workoutsV1.planActionMenuBuildNew')}
            </Text>
            <ChevronRightIcon size={18} color={colors.textLo} />
          </Pressable>
          <Pressable
            onPress={() => {
              setMenuOpen(false);
              onOpenSettings();
            }}
            style={styles.menuItem}
            testID="plan-menu-settings"
          >
            <Text variant="rowTitle" color="textHi">
              {t('workoutsV1.planActionMenuSettings')}
            </Text>
            <ChevronRightIcon size={18} color={colors.textLo} />
          </Pressable>
          <View style={styles.menuCancel}>
            <LinkButton title={t('common.cancel')} onPress={() => setMenuOpen(false)} />
          </View>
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
    gap: space.xl,
  },
  heroCard: {
    gap: space.sm,
    borderColor: colors.hairlineLit,
  },
  phaseBlock: {
    marginTop: space.sm,
    gap: space.xs,
  },
  phaseBarRow: {
    flexDirection: 'row',
    gap: space.xs,
  },
  phaseSeg: {
    flex: 1,
    height: 4,
    borderRadius: radius.bar,
  },
  phaseSegFoundation: {
    backgroundColor: colors.apricotPressed,
  },
  phaseSegBuild: {
    backgroundColor: colors.apricot,
  },
  phaseSegPeak: {
    backgroundColor: colors.apricot,
  },
  phaseLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weekSection: {
    gap: space.md,
  },
  daysList: {
    gap: space.sm,
  },
  dayRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.optionCard,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 68,
  },
  dayNumBadge: {
    width: 34,
    height: 34,
    borderRadius: radius.control,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexOne: {
    flex: 1,
  },
  footer: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    paddingBottom: space.lg,
    gap: space.sm,
  },
  cooldownNote: {
    textAlign: 'center',
  },
  menuRoot: {
    paddingHorizontal: layout.sheetPaddingX,
    paddingBottom: space.xl,
    gap: space.sm,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.s2,
    borderRadius: radius.card,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: layout.minTouchTarget,
  },
  menuCancel: {
    alignItems: 'center',
    paddingTop: space.xs,
  },
});
