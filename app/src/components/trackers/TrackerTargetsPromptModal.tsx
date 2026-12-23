import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  CloseIcon,
  IconButton,
  PrimaryButton,
  Sheet,
  Text,
  colors,
  space,
} from '@calipartner/ui/v1';
import { DailyTargetsStep } from '@/components/onboarding/DailyTargetsStep';
import { t } from '@/i18n';

export interface TrackerTargetsPromptModalProps {
  visible: boolean;
  showSteps: boolean;
  showWater: boolean;
  initialStepGoal: number;
  initialWaterMlGoal: number;
  onSave: (stepGoal: number, waterMlGoal: number) => Promise<void>;
  onClose: () => void;
}

export function TrackerTargetsPromptModal({
  visible,
  showSteps,
  showWater,
  initialStepGoal,
  initialWaterMlGoal,
  onSave,
  onClose,
}: TrackerTargetsPromptModalProps): React.JSX.Element {
  const [stepGoal, setStepGoal] = useState(initialStepGoal > 0 ? initialStepGoal : 8000);
  const [waterMlGoal, setWaterMlGoal] = useState(
    initialWaterMlGoal > 0 ? initialWaterMlGoal : 2500,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError(false);
    try {
      await onSave(stepGoal, waterMlGoal);
      onClose();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={saving ? () => {} : onClose}
      accessibilityLabel={t('onboardingV1.targetsTitle')}
      testID="tracker-targets-prompt-modal"
    >
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}>
            <Text variant="titleM" color="textHi">
              {t('onboardingV1.targetsTitle')}
            </Text>
            <Text variant="meta" color="textLo">
              {t('onboardingV1.targetsPromptSubtitle')}
            </Text>
          </View>
          <IconButton
            icon={<CloseIcon size={16} color={colors.textHi} />}
            size={36}
            inSheet
            disabled={saving}
            onPress={onClose}
            accessibilityLabel={t('homeRefresh.close')}
            testID="close-tracker-targets-prompt"
          />
        </View>

        <DailyTargetsStep
          stepGoal={stepGoal}
          waterMlGoal={waterMlGoal}
          showSteps={showSteps}
          showWater={showWater}
          onChangeSteps={setStepGoal}
          onChangeWater={setWaterMlGoal}
        />

        {error ? (
          <Text variant="meta" color="danger" accessibilityRole="alert">
            {t('common.errorBody')}
          </Text>
        ) : null}

        <PrimaryButton
          title={saving ? t('common.saving') : t('onboardingV1.targetsPromptSave')}
          showArrow={false}
          loading={saving}
          disabled={saving}
          onPress={() => void handleSave()}
          testID="save-tracker-targets-prompt"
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.md,
  },
  headerCopy: {
    flex: 1,
    gap: space.xs,
  },
});
