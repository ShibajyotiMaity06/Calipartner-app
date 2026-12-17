import { weekdayLabel } from './workoutLabels';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AiWorkoutInputs } from '@calipartner/core';
import {
  ChevronLeftIcon,
  Chip,
  CloseIcon,
  CubeIcon,
  DumbbellIcon,
  HomeIcon,
  LinkButton,
  PrimaryButton,
  Sheet,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';

export type GoalLabelKey = 'cut' | 'bulk' | 'maintain';

export interface BuildPlanV1ScreenProps {
  inputs: AiWorkoutInputs;
  goalType: GoalLabelKey;
  onChangeInputs: (next: AiWorkoutInputs) => void;
  onChangeGoalType: (nextGoal: GoalLabelKey) => void;
  onBuild: () => void;
  onBack: () => void;
}

function formatGoalText(goal: GoalLabelKey): string {
  if (goal === 'bulk') return t('workoutsV1.goalGainMuscle');
  if (goal === 'maintain') return t('workoutsV1.goalMaintain');
  return t('workoutsV1.goalLoseFat');
}

export function BuildPlanV1Screen({
  inputs,
  goalType,
  onChangeInputs,
  onChangeGoalType,
  onBuild,
  onBack,
}: BuildPlanV1ScreenProps): React.JSX.Element {
  const [editSheetOpen, setEditSheetOpen] = useState(false);

  useBrowserModalBack(editSheetOpen, () => setEditSheetOpen(false));

  const splitOptions: Array<{
    id: AiWorkoutInputs['split'];
    title: string;
    subtitle: string;
  }> = [
    {
      id: 'ppl',
      title: t('workoutsV1.splitPplTitle'),
      subtitle: t('workoutsV1.splitPplSub'),
    },
    {
      id: 'upper_lower',
      title: t('workoutsV1.splitUpperLowerTitle'),
      subtitle: t('workoutsV1.splitUpperLowerSub'),
    },
    {
      id: 'full_body',
      title: t('workoutsV1.splitFullBodyTitle'),
      subtitle: t('workoutsV1.splitFullBodySub'),
    },
    {
      id: 'auto',
      title: t('workoutsV1.splitAutoTitle'),
      subtitle: t('workoutsV1.splitAutoSub'),
    },
  ];

  const locationOptions: Array<{
    id: AiWorkoutInputs['location'];
    title: string;
    subtitle: string;
    icon: (color: string) => React.ReactNode;
  }> = [
    {
      id: 'advanced_gym',
      title: t('workoutsV1.locAdvancedTitle'),
      subtitle: t('workoutsV1.locAdvancedSub'),
      icon: (color) => <DumbbellIcon size={20} color={color} />,
    },
    {
      id: 'basic_gym',
      title: t('workoutsV1.locBasicTitle'),
      subtitle: t('workoutsV1.locBasicSub'),
      icon: (color) => <CubeIcon size={20} color={color} />,
    },
    {
      id: 'home',
      title: t('workoutsV1.locHomeTitle'),
      subtitle: t('workoutsV1.locHomeSub'),
      icon: (color) => <HomeIcon size={20} color={color} />,
    },
  ];

  return (
    <SafeAreaView style={styles.safeArea} testID="screen-build-plan-v1">
      <View style={styles.headerRow}>
        <Pressable
          onPress={onBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
          testID="build-plan-back-btn"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>
        <Text variant="rowTitle" color="textHi" accessibilityRole="header">
          {t('workoutsV1.aiPlanHeader')}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.titleBlock}>
          <Text variant="eyebrow" color="textLo">
            {t('workoutsV1.aiWorkoutPlanEyebrow')}
          </Text>
          <Text variant="title" color="textHi">
            {t('workoutsV1.twoQuestionsLead')}{' '}
            <Text variant="title" italic color="apricot">
              {t('workoutsV1.twoQuestionsAccent')}
            </Text>
          </Text>
        </View>

        {/* Profile Summary Box */}
        <View style={styles.profileCard}>
          <View style={styles.profileRow}>
            <View style={styles.profileChips}>
              <Chip
                small
                selected={false}
                label={t('workoutsV1.goalChip', { goal: formatGoalText(goalType) })}
                onPress={() => setEditSheetOpen(true)}
                testID="build-plan-goal-chip"
              />
              <Chip
                small
                selected={false}
                label={t('workoutsV1.daysPerWeekChip', { count: inputs.days_per_week })}
                onPress={() => setEditSheetOpen(true)}
                testID="build-plan-days-chip"
              />
            </View>
            <LinkButton
              title={t('workoutsV1.editProfileInputs')}
              variant="accent"
              onPress={() => setEditSheetOpen(true)}
              testID="build-plan-edit-profile-btn"
            />
          </View>
          <Text variant="meta" color="textLo">
            {inputs.training_days.map(weekdayLabel).join(' · ')}
          </Text>
        </View>

        {/* 1 · PICK A SPLIT */}
        <View style={styles.sectionBlock}>
          <Text variant="eyebrow" color="textLo">
            {t('workoutsV1.pickSplitEyebrow')}
          </Text>
          <View style={styles.splitGrid}>
            {splitOptions.map((item) => {
              const selected = inputs.split === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => onChangeInputs({ ...inputs, split: item.id })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={({ pressed }) => [
                    styles.splitCard,
                    selected ? styles.cardSelected : null,
                    pressed ? styles.pressedBg : null,
                  ]}
                  testID={`build-split-${item.id}`}
                >
                  <Text variant="rowTitle" color="textHi">
                    {item.title}
                  </Text>
                  <Text variant="meta" color="textLo">
                    {item.subtitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 2 · WHERE DO YOU TRAIN */}
        <View style={styles.sectionBlock}>
          <Text variant="eyebrow" color="textLo">
            {t('workoutsV1.whereTrainEyebrow')}
          </Text>
          <View style={styles.locRow}>
            {locationOptions.map((item) => {
              const selected = inputs.location === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => onChangeInputs({ ...inputs, location: item.id })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={({ pressed }) => [
                    styles.locCard,
                    selected ? styles.cardSelected : null,
                    pressed ? styles.pressedBg : null,
                  ]}
                  testID={`build-location-${item.id}`}
                >
                  <View style={[styles.locIconBox, selected ? styles.locIconBoxSelected : null]}>
                    {item.icon(selected ? colors.apricot : colors.textMid)}
                  </View>
                  <Text variant="label" color="textHi" style={styles.locTitle}>
                    {item.title}
                  </Text>
                  <Text variant="micro" color="textLo" style={styles.locSub}>
                    {item.subtitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text variant="meta" color="textLo" style={styles.footerNote}>
          {t('workoutsV1.builderFooterNote')}
        </Text>
      </ScrollView>

      <View style={styles.ctaBar}>
        <PrimaryButton
          title={t('workoutsV1.buildMyPlan')}
          showArrow
          onPress={onBuild}
          testID="build-plan-submit-btn"
        />
      </View>

      <Sheet
        visible={editSheetOpen}
        onClose={() => setEditSheetOpen(false)}
        accessibilityLabel={t('workoutsV1.editGoalsDaysSheetTitle')}
        testID="sheet-edit-goal-days"
      >
        <View style={styles.sheetRoot}>
          <View style={styles.sheetHeader}>
            <Text variant="titleM" color="textHi">
              {t('workoutsV1.editGoalsDaysSheetTitle')}
            </Text>
            <Pressable
              onPress={() => setEditSheetOpen(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              style={styles.sheetCloseBtn}
            >
              <CloseIcon size={18} color={colors.textHi} />
            </Pressable>
          </View>

          <View style={styles.sheetSection}>
            <Text variant="eyebrow" color="textLo">
              {t('youV1.yourPlan')}
            </Text>
            <View style={styles.chipsWrap}>
              {(['cut', 'bulk', 'maintain'] as const).map((g) => (
                <Chip
                  key={g}
                  selected={goalType === g}
                  label={formatGoalText(g)}
                  onPress={() => onChangeGoalType(g)}
                  testID={`edit-goal-${g}`}
                />
              ))}
            </View>
          </View>

          <View style={styles.sheetSection}>
            <Text variant="eyebrow" color="textLo">
              {t('workoutsV1.trainingDaysLabel')}
            </Text>
            <View style={styles.chipsWrap}>
              {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                const selected = inputs.training_days.includes(day);
                return (
                  <Chip
                    key={day}
                    label={weekdayLabel(day)}
                    selected={selected}
                    onPress={() => {
                      const days = selected
                        ? inputs.training_days.filter((d) => d !== day)
                        : [...inputs.training_days, day].sort((a, b) => a - b);
                      if (days.length >= 1 && days.length <= 6)
                        onChangeInputs({
                          ...inputs,
                          training_days: days,
                          days_per_week: days.length,
                        });
                    }}
                    testID={'edit-days-' + day}
                  />
                );
              })}
            </View>
          </View>

          <PrimaryButton
            title={t('workoutsV1.saveSchedule')}
            onPress={() => setEditSheetOpen(false)}
            testID="edit-goal-days-done"
          />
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
  headerSpacer: {
    width: layout.minTouchTarget,
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.md,
    paddingBottom: space.xl,
    gap: space.xl,
  },
  titleBlock: {
    gap: layout.eyebrowToTitle,
  },
  profileCard: {
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    padding: space.lg,
    gap: space.sm,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  profileChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    flex: 1,
  },
  sectionBlock: {
    gap: space.md,
  },
  splitGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
  },
  splitCard: {
    width: '47.5%',
    flexGrow: 1,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.optionCard,
    padding: space.lg,
    gap: space.xs,
  },
  locRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  locCard: {
    flex: 1,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.optionCard,
    paddingHorizontal: space.sm,
    paddingVertical: space.lg,
    alignItems: 'center',
    gap: space.xs,
  },
  locIconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  locIconBoxSelected: {
    backgroundColor: colors.s3,
  },
  locTitle: {
    textAlign: 'center',
  },
  locSub: {
    textAlign: 'center',
  },
  cardSelected: {
    backgroundColor: colors.s2,
    borderWidth: borders.selectedWidth,
    borderColor: colors.apricot,
  },
  footerNote: {
    textAlign: 'center',
  },
  ctaBar: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    paddingBottom: space.xl,
  },
  sheetRoot: {
    paddingHorizontal: layout.sheetPaddingX,
    paddingBottom: space.xl,
    gap: space.lg,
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
  sheetSection: {
    gap: space.sm,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
});
