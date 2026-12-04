import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { SoftPromptVariant } from '@calipartner/core';
import {
  Badge,
  Card,
  CloseIcon,
  FlameIcon,
  IconButton,
  PrimaryButton,
  ScreenTitle,
  SecondaryButton,
  Sheet,
  Text,
  UsersIcon,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';

export interface HomeSoftPromptCardV1Props {
  variant: SoftPromptVariant;
  onStartTrial: () => void;
  onHaveCode?: () => void;
  onDismiss: () => void;
}

/**
 * Screens 139, 141 & 142 · Gentle, skippable Home soft-prompt cards.
 * Never blocks logging, never shows to trial hosts or Pro users.
 */
export function HomeSoftPromptCardV1({
  variant,
  onStartTrial,
  onHaveCode,
  onDismiss,
}: HomeSoftPromptCardV1Props): React.JSX.Element {
  if (variant === 'home_tip') {
    return (
      <Card variant="default" style={styles.tipCard} testID="home-soft-prompt-tip">
        <View style={styles.tipIconTile}>
          <UsersIcon size={18} color={colors.apricot} />
        </View>
        <View style={styles.flex}>
          <Text variant="rowTitle" color="textHi">
            {t('squadTrialV1.softPrompt.tipTitle')}
          </Text>
          <Text variant="meta" color="textLo">
            {t('squadTrialV1.softPrompt.tipBody')}
          </Text>
        </View>
        <PrimaryButton
          compact
          compactHeight={44}
          title={t('squadTrialV1.softPrompt.tipCta')}
          onPress={onStartTrial}
          testID="btn-soft-prompt-try-it"
        />
        <Pressable
          onPress={onDismiss}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('squadTrialV1.softPrompt.dismissLabel')}
          style={styles.dismissBtn}
          testID="btn-soft-prompt-dismiss"
        >
          <CloseIcon size={16} color={colors.textLo} />
        </Pressable>
      </Card>
    );
  }

  const isStreak = variant === 'streak_3';
  return (
    <Card variant="default" style={styles.momentCard} testID={`home-soft-prompt-${variant}`}>
      <View style={styles.momentTopRow}>
        <View style={styles.momentBadgeRow}>
          <FlameIcon size={14} color={colors.apricot} />
          <Badge
            label={
              isStreak
                ? t('squadTrialV1.softPrompt.streakBadge')
                : t('squadTrialV1.softPrompt.firstMealBadge')
            }
            variant="pro"
          />
        </View>
        <Pressable
          onPress={onDismiss}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('squadTrialV1.softPrompt.dismissLabel')}
          style={styles.dismissBtn}
          testID="btn-soft-prompt-dismiss"
        >
          <CloseIcon size={16} color={colors.textLo} />
        </Pressable>
      </View>

      <Text variant="titleS" color="textHi" style={styles.momentTitle}>
        {isStreak
          ? t('squadTrialV1.softPrompt.streakTitle')
          : t('squadTrialV1.softPrompt.firstMealTitle')}
      </Text>
      <Text variant="meta" color="textLo">
        {isStreak
          ? t('squadTrialV1.softPrompt.streakBody')
          : t('squadTrialV1.softPrompt.firstMealBody')}
      </Text>

      <View style={styles.momentCtaRow}>
        <PrimaryButton
          compact
          compactHeight={44}
          title={t('squadTrialV1.softPrompt.startSquadCta')}
          onPress={onStartTrial}
          style={styles.flex}
          testID="btn-soft-prompt-start-squad"
        />
        {onHaveCode ? (
          <SecondaryButton
            size="compact48"
            fullWidth={false}
            title={t('squadTrialV1.softPrompt.haveCodeCta')}
            onPress={onHaveCode}
            testID="btn-soft-prompt-have-code"
          />
        ) : null}
      </View>
    </Card>
  );
}

export interface LockedFeatureSheetV1Props {
  visible: boolean;
  memberName?: string;
  loading?: boolean;
  errorText?: string | null;
  onStartTrial: () => void;
  onClose: () => void;
}

/**
 * Screen 140 · Locked-feature sheet shown only when a Free user taps a gated Pro feature.
 */
export function LockedFeatureSheetV1({
  visible,
  memberName,
  loading = false,
  errorText,
  onStartTrial,
  onClose,
}: LockedFeatureSheetV1Props): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const titlePrefix = memberName
    ? t('squadTrialV1.lockedSheet.mealsTitlePrefix', { name: memberName })
    : t('squadTrialV1.lockedSheet.genericTitlePrefix');
  const titleAccent = memberName
    ? t('squadTrialV1.lockedSheet.mealsTitleAccent')
    : t('squadTrialV1.lockedSheet.genericTitleAccent');
  const body = memberName
    ? t('squadTrialV1.lockedSheet.mealsBody', { name: memberName })
    : t('squadTrialV1.lockedSheet.genericBody');

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={`${titlePrefix}${titleAccent}`}
      testID="sheet-locked-feature"
    >
      <View style={styles.sheetStack}>
        <View style={styles.sheetTopRow}>
          <Badge label="PRO" variant="pro" />
          <IconButton
            icon={<CloseIcon size={18} color={colors.textHi} />}
            accessibilityLabel={t('squadTrialV1.createSheet.closeLabel')}
            onPress={onClose}
            testID="btn-close-locked-sheet"
          />
        </View>

        <ScreenTitle
          title={`${titlePrefix}${titleAccent}`}
          accentWord={titleAccent}
          subtitle={body}
          size="titleM"
          spacingBottom={space.xs}
        />

        {errorText ? (
          <Text variant="meta" color="danger" accessibilityRole="alert">
            {errorText}
          </Text>
        ) : null}

        <PrimaryButton
          title={t('squadTrialV1.lockedSheet.startTrial')}
          loading={loading}
          onPress={onStartTrial}
          testID="btn-locked-start-trial"
        />

        <SecondaryButton
          title={t('squadTrialV1.lockedSheet.notNow')}
          onPress={onClose}
          testID="btn-locked-not-now"
        />

        <Text variant="micro" color="textLo" style={styles.sheetFooter}>
          {t('squadTrialV1.lockedSheet.footerNote')}
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  tipCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  tipIconTile: {
    width: 40,
    height: 40,
    borderRadius: radius.control,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissBtn: {
    minWidth: layout.minTouchTarget,
    minHeight: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  momentCard: {
    gap: space.sm,
  },
  momentTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  momentBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  momentTitle: {
    fontFamily: fonts.bold,
  },
  momentCtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.xs,
  },
  sheetStack: {
    gap: space.md,
  },
  sheetTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetFooter: {
    textAlign: 'center',
  },
});
