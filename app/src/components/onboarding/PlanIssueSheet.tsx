import React from 'react';
import { StyleSheet, View } from 'react-native';
import { getCalorieFloor, type GoalProfile, type Sex } from '@calipartner/core';
import {
  InfoCircleIcon,
  PrimaryButton,
  Sheet,
  Text,
  borders,
  colors,
  radius,
  space,
} from '@calipartner/ui/v1';

export interface PlanIssueDetail {
  title: string;
  reason: string;
  howToFix: string;
}

export function describePlanIssue(
  error: unknown,
  goal?: Pick<GoalProfile, 'goal' | 'tdee' | 'current_weight_kg' | 'input_height_cm'>,
  sex?: Sex,
  enteredCalories?: number,
): PlanIssueDetail {
  const code = error instanceof Error ? error.message : String(error ?? '');

  if (code === 'MACRO_RANGE_CALORIES') {
    return {
      title: 'Calories are far from your plan',
      reason: 'That calorie number is more than 500 kcal away from your recommended daily target.',
      howToFix: 'Move calories closer to your recommended target and try again.',
    };
  }
  if (code === 'MACRO_RANGE_PROTEIN') {
    return {
      title: 'Protein is far from your plan',
      reason: 'Protein must stay within 50 g of your recommended target.',
      howToFix: 'Adjust protein within ±50 g of your starting target.',
    };
  }
  if (code === 'MACRO_RANGE_CARBS') {
    return {
      title: 'Carbs are far from your plan',
      reason: 'Carbs must stay within 125 g of your recommended target.',
      howToFix: 'Adjust carbs within ±125 g of your starting target.',
    };
  }
  if (code === 'MACRO_RANGE_FAT') {
    return {
      title: 'Fat is far from your plan',
      reason: 'Fat must stay within 55 g of your recommended target.',
      howToFix: 'Adjust fat within ±55 g of your starting target.',
    };
  }
  if (code === 'INVALID_MACROS') {
    return {
      title: 'Check your numbers',
      reason: 'One of your values is not a valid whole number.',
      howToFix: 'Enter whole numbers only (or leave a field blank to keep your default).',
    };
  }
  if (code === 'INVALID_DAILY_TARGETS') {
    return {
      title: 'Check your daily targets',
      reason: 'Steps must be between 1 and 100,000, and water between 1 and 20,000 ml.',
      howToFix: 'Enter a realistic daily step or water target and try again.',
    };
  }

  // Specific diagnosis for UNSAFE_MACROS
  if (goal && sex) {
    const floor = getCalorieFloor(sex);
    const maxRate = Math.max(1.0, goal.current_weight_kg * 0.01);
    const maxDailyChange = Math.round(maxRate * 1100);
    if (enteredCalories != null && enteredCalories < floor) {
      return {
        title: 'Calories are below your minimum',
        reason: `Your minimum daily target is ${floor.toLocaleString('en-US')} kcal/day. You entered ${Math.round(enteredCalories).toLocaleString('en-US')} kcal.`,
        howToFix: `Raise your calories to at least ${floor.toLocaleString('en-US')} kcal/day.`,
      };
    }
    if (enteredCalories != null && enteredCalories > 10000) {
      return {
        title: 'Calories are unusually high',
        reason: `You entered ${Math.round(enteredCalories).toLocaleString('en-US')} kcal/day, which exceeds 10,000 kcal.`,
        howToFix: 'Lower your daily calorie target closer to your calculated plan.',
      };
    }
    if (
      goal.goal === 'cut' &&
      goal.input_height_cm != null &&
      goal.current_weight_kg / (goal.input_height_cm / 100) ** 2 < 18.5
    ) {
      return {
        title: 'Fat-loss target not recommended',
        reason: 'Your current BMI is below 18.5, so a calorie deficit is paused for safety.',
        howToFix: 'Switch your goal to Maintain or Lean gain.',
      };
    }
    if (enteredCalories != null && goal.goal === 'maintain' && enteredCalories !== goal.tdee) {
      return {
        title: 'Calories must match maintenance',
        reason: `A maintain plan stays at your maintenance level (${Math.round(goal.tdee).toLocaleString('en-US')} kcal/day).`,
        howToFix: 'Keep calories at maintenance, or switch your goal to Cut / Bulk.',
      };
    }
    if (enteredCalories != null && goal.goal === 'cut' && enteredCalories > goal.tdee) {
      return {
        title: 'Cut target is above maintenance',
        reason: `A fat-loss plan needs calories at or below ${Math.round(goal.tdee).toLocaleString('en-US')} kcal/day.`,
        howToFix: 'Lower calories below maintenance, or switch your goal to Bulk.',
      };
    }
    if (enteredCalories != null && goal.goal === 'bulk' && enteredCalories < goal.tdee) {
      return {
        title: 'Bulk target is below maintenance',
        reason: `A muscle-gain plan needs calories at or above ${Math.round(goal.tdee).toLocaleString('en-US')} kcal/day.`,
        howToFix: 'Raise calories above maintenance, or switch your goal to Cut.',
      };
    }
    if (enteredCalories != null && Math.abs(enteredCalories - goal.tdee) > maxDailyChange) {
      const rate = (Math.abs(enteredCalories - goal.tdee) / 1100).toFixed(2);
      return {
        title: 'Weekly pace is too steep',
        reason: `Your daily change corresponds to ${rate} kg/week, above the supported ${maxRate.toFixed(2)} kg/week limit (~${maxDailyChange.toLocaleString('en-US')} kcal/day from maintenance).`,
        howToFix: `Bring calories within ${maxDailyChange.toLocaleString('en-US')} kcal of ${Math.round(goal.tdee).toLocaleString('en-US')} kcal/day.`,
      };
    }
  }

  return {
    title: 'Adjust your targets',
    reason: 'This combination goes outside the supported plan range.',
    howToFix: 'Try a value closer to your calculated target and save again.',
  };
}

export function PlanIssueSheet({
  visible,
  issue,
  onFix,
  onClose,
}: {
  visible: boolean;
  issue: PlanIssueDetail | null;
  onFix: () => void;
  onClose: () => void;
}): React.JSX.Element | null {
  if (!visible || !issue) return null;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={issue.title}
      testID="plan-issue-sheet"
    >
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <InfoCircleIcon size={20} color={colors.apricot} />
          <Text variant="titleM" color="textHi" style={styles.titleText}>
            {issue.title}
          </Text>
        </View>

        <View style={styles.detailCard}>
          <Text variant="body" color="textHi">
            {issue.reason}
          </Text>
          <Text variant="meta" color="textLo">
            {issue.howToFix}
          </Text>
        </View>

        <PrimaryButton
          title="Fix it"
          showArrow={false}
          onPress={onFix}
          testID="btn-plan-issue-fix-it"
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: space.md,
    paddingBottom: space.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  titleText: {
    flex: 1,
  },
  detailCard: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.banner,
    padding: space.md,
    gap: space.xs,
  },
});
