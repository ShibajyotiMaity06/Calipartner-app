import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  BellIcon,
  Card,
  CheckIcon,
  LockIcon,
  PinIcon,
  ScreenTitle,
  StarIcon,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { getLocale, t, type TranslationKey } from '@/i18n';

export const PAYWALL_FEATURES: readonly TranslationKey[] = [
  'onboardingV1.paywallRowCoach',
  'onboardingV1.paywallRowAdaptive',
  'onboardingV1.paywallRowFinder',
  'onboardingV1.paywallRowSquads',
  'onboardingV1.paywallRowFriendsFree',
  'onboardingV1.paywallRowProgram',
  'onboardingV1.paywallRowFasting',
  'onboardingV1.paywallRowRecipes',
  'onboardingV1.paywallRowMacros',
  'onboardingV1.paywallRowPhotos',
  'onboardingV1.paywallRowRecaps',
];

function formatDay7Date(): string {
  const target = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  try {
    return new Intl.DateTimeFormat(getLocale() || 'en-US', {
      month: 'short',
      day: 'numeric',
    }).format(target);
  } catch {
    return target.toISOString().slice(0, 10);
  }
}

export interface PaywallContentV1Props {
  trialExpired?: boolean;
  contextualSubtitle?: string;
}

export function PaywallContentV1({
  trialExpired = false,
  contextualSubtitle,
}: PaywallContentV1Props): React.JSX.Element {
  const day7Date = formatDay7Date();

  const timelineSteps = [
    {
      key: 'today',
      icon: <LockIcon size={15} color={colors.onBrand} />,
      nodeStyle: styles.nodeApricot,
      title: t('onboardingV1.paywallTimelineStep1Title'),
      body: t('onboardingV1.paywallTimelineStep1Body'),
    },
    {
      key: 'day5',
      icon: <BellIcon size={15} color={colors.onBrand} />,
      nodeStyle: styles.nodePressed,
      title: t('onboardingV1.paywallTimelineStep2Title'),
      body: t('onboardingV1.paywallTimelineStep2Body'),
    },
    {
      key: 'day7',
      icon: <StarIcon size={15} color={colors.textHi} />,
      nodeStyle: styles.nodeEnd,
      title: trialExpired
        ? t('onboardingV1.paywallExpiredTimelineStep3Title')
        : t('onboardingV1.paywallTimelineStep3Title', { date: day7Date }),
      body: trialExpired
        ? t('onboardingV1.paywallExpiredTimelineStep3Body')
        : t('onboardingV1.paywallTimelineStep3Body'),
    },
  ];

  return (
    <View style={styles.root}>
      {/* Trial timeline header */}
      <ScreenTitle
        title={trialExpired ? t('cardlessTrial.expiredTitle') : t('onboardingV1.paywallTitle')}
        accentWord={trialExpired ? undefined : t('onboardingV1.paywallAccent')}
        subtitle={
          contextualSubtitle ??
          (trialExpired ? t('cardlessTrial.expiredBody') : t('onboardingV1.paywallSubtitle'))
        }
        spacingBottom={space.lg}
        testID="paywall-header"
      />

      {/* Trial timeline */}
      <Card variant="default" style={styles.timelineCard} testID="paywall-trial-timeline">
        <View style={styles.timelineRail} pointerEvents="none" />
        <View style={styles.timelineList}>
          {timelineSteps.map((step) => (
            <View key={step.key} style={styles.timelineRow} testID={`timeline-step-${step.key}`}>
              <View style={[styles.nodeCircle, step.nodeStyle]}>{step.icon}</View>
              <View style={styles.timelineTextCol}>
                <Text variant="rowTitle" color="textHi">
                  {step.title}
                </Text>
                <Text variant="meta" color="textMid" style={styles.timelineBody}>
                  {step.body}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </Card>

      {/* A note from the team */}
      <Card variant="default" style={styles.noteCard} testID="paywall-team-note">
        <View style={styles.notePinWrap}>
          <PinIcon size={18} color={colors.apricot} />
        </View>
        <Text variant="titleS" color="textHi">
          {t('onboardingV1.paywallTeamNoteTitle')}
        </Text>
        <Text variant="body" color="textMid" style={styles.notePara}>
          {t('onboardingV1.paywallTeamNoteP1')}
        </Text>
        <Text variant="body" color="textMid" style={styles.notePara}>
          {t('onboardingV1.paywallTeamNoteP2')}
        </Text>
        <Text variant="body" color="textMid" style={styles.notePara}>
          {t('onboardingV1.paywallTeamNoteP3')}
        </Text>
      </Card>

      {/* Clean minimal feature list: Unlock CaliPartner */}
      <View style={styles.featuresSection} testID="paywall-features-list">
        <ScreenTitle
          title={t('onboardingV1.paywallUnlockTitle')}
          accentWord={t('onboardingV1.paywallUnlockAccent')}
          spacingBottom={space.md}
        />
        <Card variant="default" style={styles.featuresCard}>
          {PAYWALL_FEATURES.map((key, idx) => (
            <View
              key={key}
              style={[
                styles.featureRow,
                idx < PAYWALL_FEATURES.length - 1 ? styles.featureDivider : null,
              ]}
            >
              <View style={styles.checkDot}>
                <CheckIcon size={12} color={colors.onBrand} strokeWidth={2.6} />
              </View>
              <Text variant="rowTitle" color="textHi" style={styles.featureLabel}>
                {t(key)}
              </Text>
            </View>
          ))}
        </Card>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: space.xl,
  },
  timelineCard: {
    position: 'relative',
    padding: layout.cardPadding,
  },
  timelineRail: {
    position: 'absolute',
    left: layout.cardPadding + 14,
    top: layout.cardPadding + 18,
    bottom: layout.cardPadding + 28,
    width: 4,
    borderRadius: radius.full,
    backgroundColor: colors.hairline,
  },
  timelineList: {
    gap: space.lg,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
  },
  nodeCircle: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeApricot: {
    backgroundColor: colors.apricot,
  },
  nodePressed: {
    backgroundColor: colors.apricotPressed,
  },
  nodeEnd: {
    backgroundColor: colors.s3,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
  },
  timelineTextCol: {
    flex: 1,
    gap: space.xs,
  },
  timelineBody: {
    lineHeight: 20,
  },
  noteCard: {
    padding: layout.cardPadding,
    gap: space.sm,
  },
  notePinWrap: {
    marginBottom: space.xs,
  },
  notePara: {
    lineHeight: 22,
  },
  featuresSection: {
    gap: space.xs,
  },
  featuresCard: {
    paddingVertical: space.sm,
    paddingHorizontal: layout.cardPadding,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  featureDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  checkDot: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureLabel: {
    flex: 1,
  },
});
