import React from 'react';
import { StyleSheet, View } from 'react-native';
import { PRICING_PLANS } from '@calipartner/core';
import {
  Badge,
  Card,
  CheckIcon,
  ScreenTitle,
  Text,
  borders,
  colors,
  radius,
  space,
} from '@calipartner/ui/v1';
import { Companion } from '@/components/companions/Companion';
import { getLocale, t } from '@/i18n';

function getProQuoteStrings(): { annual: string; monthly: string } {
  const isInr = !getLocale().startsWith('en-US');
  const plan = isInr ? PRICING_PLANS.pro.inr : PRICING_PLANS.pro.usd;
  return {
    annual: plan.annual,
    monthly: plan.perMonthAnnual,
  };
}

export function OnboardingSquadIntroStep(): React.JSX.Element {
  const points: Array<{ title: string; subtitle: string }> = [
    {
      title: t('squadTrialV1.onboardingRoom.introPoint1Title'),
      subtitle: t('squadTrialV1.onboardingRoom.introPoint1Sub'),
    },
    {
      title: t('squadTrialV1.onboardingRoom.introPoint2Title'),
      subtitle: t('squadTrialV1.onboardingRoom.introPoint2Sub'),
    },
    {
      title: t('squadTrialV1.onboardingRoom.introPoint3Title'),
      subtitle: t('squadTrialV1.onboardingRoom.introPoint3Sub'),
    },
  ];

  return (
    <View style={styles.root} testID="onboarding-squad-intro">
      <ScreenTitle
        eyebrow={t('squadTrialV1.onboardingRoom.introEyebrow')}
        title={t('squadTrialV1.onboardingRoom.introTitle')}
        accentWord={t('squadTrialV1.onboardingRoom.introAccent')}
        subtitle={t('squadTrialV1.onboardingRoom.introSubtitle')}
        spacingBottom={space.xl}
        testID="onboarding-title"
      />

      <Card variant="default" style={styles.checklistCard}>
        {points.map((point, index) => (
          <View
            key={point.title}
            style={[styles.checkRow, index > 0 ? styles.checkRowDivider : null]}
          >
            <View style={styles.checkIconCircle}>
              <CheckIcon size={13} color={colors.textMid} />
            </View>
            <View style={styles.flexOne}>
              <Text variant="rowTitle" color="textHi">
                {point.title}
              </Text>
              <Text variant="meta" color="textLo" style={styles.rowSub}>
                {point.subtitle}
              </Text>
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

export function OnboardingEmberMovedInStep({ roomName }: { roomName: string }): React.JSX.Element {
  return (
    <View style={styles.root} testID="onboarding-squad-mascot">
      <ScreenTitle
        eyebrow={roomName.toUpperCase()}
        title={`${t('squadTrialV1.onboardingRoom.movedInTitlePrefix')}${t('squadTrialV1.onboardingRoom.movedInTitleAccent')}`}
        accentWord={t('squadTrialV1.onboardingRoom.movedInTitleAccent')}
        subtitle={t('squadTrialV1.onboardingRoom.movedInSubtitle')}
        spacingBottom={space.xl}
        testID="onboarding-title"
      />

      <View style={styles.mascotHeroWrap} testID="onboarding-ember-hero">
        <Companion
          character="ember"
          state="idle"
          size={168}
          priority={10}
          testID="onboarding-ember-companion"
        />
      </View>

      <View style={styles.chipsRow}>
        <Badge label={t('squadTrialV1.onboardingRoom.chipLevelOne')} variant="outlinePro" />
        <Badge label={t('squadTrialV1.onboardingRoom.chipRoomOfOne')} variant="outlinePro" />
      </View>
    </View>
  );
}

export function OnboardingSquadTrialStep(): React.JSX.Element {
  const quote = getProQuoteStrings();
  const rows: Array<{ title: string; subtitle?: string }> = [
    { title: t('squadTrialV1.onboardingRoom.trialPoint1Title') },
    { title: t('squadTrialV1.onboardingRoom.trialPoint2Title') },
    {
      title: t('squadTrialV1.onboardingRoom.trialPoint3Title'),
      subtitle: t('squadTrialV1.onboardingRoom.trialPoint3Sub'),
    },
    {
      title: t('squadTrialV1.onboardingRoom.trialPoint4Title'),
      subtitle: t('squadTrialV1.onboardingRoom.trialPoint4Sub'),
    },
  ];

  return (
    <View style={styles.root} testID="onboarding-squad-trial">
      <ScreenTitle
        eyebrow={t('squadTrialV1.onboardingRoom.trialEyebrow')}
        title={`${t('squadTrialV1.onboardingRoom.trialTitlePrefix')}${t('squadTrialV1.onboardingRoom.trialTitleAccent')}`}
        accentWord={t('squadTrialV1.onboardingRoom.trialTitleAccent')}
        spacingBottom={space.xl}
        testID="onboarding-title"
      />

      <Card variant="default" style={styles.checklistCard}>
        {rows.map((row, index) => (
          <View
            key={row.title}
            style={[styles.checkRow, index > 0 ? styles.checkRowDivider : null]}
          >
            <View style={styles.checkIconCircle}>
              <CheckIcon size={13} color={colors.textMid} />
            </View>
            <View style={styles.flexOne}>
              <Text variant="rowTitle" color="textHi">
                {row.title}
              </Text>
              {row.subtitle ? (
                <Text variant="meta" color="textLo" style={styles.rowSub}>
                  {row.subtitle}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </Card>

      <Text variant="meta" color="textLo" style={styles.disclosureText}>
        {t('squadTrialV1.onboardingRoom.trialDisclosure', {
          annual: quote.annual,
          monthly: quote.monthly,
        })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: space.md,
  },
  flexOne: {
    flex: 1,
  },
  mascotHeroWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.xl,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    marginTop: space.sm,
  },
  checklistCard: {
    paddingVertical: space.xs,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    paddingVertical: space.md,
  },
  checkRowDivider: {
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
  },
  checkIconCircle: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  rowSub: {
    marginTop: 2,
  },
  disclosureText: {
    lineHeight: 20,
    marginTop: space.xs,
  },
});
