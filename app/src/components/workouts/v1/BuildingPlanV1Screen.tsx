import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import type { AiWorkoutInputs } from '@calipartner/core';
import {
  CheckIcon,
  IconButton,
  ChevronLeftIcon,
  PrimaryButton,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

export interface BuildingPlanV1ScreenProps {
  inputs: AiWorkoutInputs;
  error: string | null;
  onRetry: () => void;
  onCancel: () => void;
}

function splitDisplayLabel(split: AiWorkoutInputs['split']): string {
  switch (split) {
    case 'ppl':
      return t('workoutsV1.splitPplTitle');
    case 'upper_lower':
      return t('workoutsV1.splitUpperLowerTitle');
    case 'full_body':
      return t('workoutsV1.splitFullBodyTitle');
    default:
      return t('workoutsV1.splitAutoTitle');
  }
}

function locationDisplayLabel(location: AiWorkoutInputs['location']): string {
  switch (location) {
    case 'basic_gym':
      return t('workoutsV1.locBasicTitle').toLowerCase();
    case 'home':
      return t('workoutsV1.locHomeTitle').toLowerCase();
    default:
      return t('workoutsV1.locAdvancedTitle').toLowerCase();
  }
}

export function BuildingPlanV1Screen({
  inputs,
  error,
  onRetry,
  onCancel,
}: BuildingPlanV1ScreenProps): React.JSX.Element {
  const [stepIndex, setStepIndex] = useState(2);

  useEffect(() => {
    if (error) return;
    setStepIndex(1);
    const timers = [
      setTimeout(() => setStepIndex(2), 450),
      setTimeout(() => setStepIndex(3), 900),
      setTimeout(() => setStepIndex(4), 1350),
      setTimeout(() => setStepIndex(5), 1850),
    ];
    return () => timers.forEach(clearTimeout);
  }, [error, inputs]);

  const steps = [
    t('workoutsV1.buildingStep1'),
    t('workoutsV1.buildingStep2', { split: splitDisplayLabel(inputs.split) }),
    t('workoutsV1.buildingStep3', { location: locationDisplayLabel(inputs.location) }),
    t('workoutsV1.buildingStep4', { days: inputs.days_per_week }),
    t('workoutsV1.buildingStep5'),
  ];

  return (
    <SafeAreaView style={styles.safeArea} testID="screen-building-plan-v1">
      <View style={styles.centerStage}>
        <View style={styles.orbitalWrap} accessible={false}>
          <Svg width={132} height={132} viewBox="0 0 132 132">
            <Circle cx={66} cy={66} r={54} stroke={colors.s3} strokeWidth={7} fill="none" />
            <Circle
              cx={66}
              cy={66}
              r={54}
              stroke={colors.apricotPressed}
              strokeWidth={7}
              strokeLinecap="round"
              strokeDasharray="175 200"
              strokeDashoffset={40}
              fill="none"
            />
            <Circle cx={66} cy={66} r={36} stroke={colors.s2} strokeWidth={7} fill="none" />
            <Circle
              cx={66}
              cy={66}
              r={36}
              stroke={colors.apricot}
              strokeWidth={7}
              strokeLinecap="round"
              strokeDasharray="135 160"
              strokeDashoffset={15}
              fill="none"
            />
          </Svg>
        </View>

        <View style={styles.headingBlock}>
          <Text variant="displayL" color="textHi" style={styles.centerText}>
            {t('workoutsV1.buildingLead')}{' '}
            <Text variant="displayL" italic color="apricot">
              {t('workoutsV1.buildingAccent')}
            </Text>
          </Text>
          <Text variant="body" color="textMid" style={styles.centerText}>
            {t('workoutsV1.buildingSub')}
          </Text>
        </View>

        <View style={styles.stepsList}>
          {steps.map((label, idx) => {
            const done = !error && stepIndex > idx + 1;
            const active = !error && stepIndex === idx + 1;
            return (
              <View key={label} style={styles.stepRow}>
                {done ? (
                  <View style={styles.stepDoneCircle}>
                    <CheckIcon size={13} color={colors.onBrand} strokeWidth={2.5} />
                  </View>
                ) : active ? (
                  <View style={styles.stepActiveRing} />
                ) : (
                  <View style={styles.stepPendingRing} />
                )}
                <Text
                  variant={active ? 'label' : 'body'}
                  color={done || active ? 'textHi' : 'textOff'}
                  style={styles.flexOne}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text variant="body" color="danger" accessibilityRole="alert" style={styles.centerText}>
              {error}
            </Text>
            <PrimaryButton
              title={t('common.retry')}
              onPress={onRetry}
              testID="building-plan-retry-btn"
            />
            <IconButton
              icon={<ChevronLeftIcon size={18} color={colors.textHi} />}
              size={44}
              accessibilityLabel={t('common.back')}
              onPress={onCancel}
              testID="building-plan-back-btn"
            />
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        <Text variant="micro" color="textLo" style={styles.centerText}>
          {t('workoutsV1.buildingFooter')}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  centerStage: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: layout.screenPaddingX,
    gap: space.xl,
  },
  orbitalWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headingBlock: {
    gap: space.xs,
    alignItems: 'center',
  },
  centerText: {
    textAlign: 'center',
  },
  stepsList: {
    gap: space.md,
    paddingHorizontal: space.sm,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  stepDoneCircle: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepActiveRing: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    borderWidth: borders.selectedWidth,
    borderColor: colors.apricot,
  },
  stepPendingRing: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  flexOne: {
    flex: 1,
  },
  errorBox: {
    gap: space.sm,
    alignItems: 'center',
  },
  footer: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xl,
  },
});
