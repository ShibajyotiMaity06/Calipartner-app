import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Card,
  CheckIcon,
  ScreenTitle,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t, type TranslationKey } from '@/i18n';

export const PAYWALL_FEATURES: readonly TranslationKey[] = [
  'onboardingV1.paywallRowCoach',
  'onboardingV1.paywallRowAdaptive',
  'onboardingV1.paywallRowFinder',
  'onboardingV1.paywallRowSquads',
  'onboardingV1.paywallRowMacros',
  'onboardingV1.paywallRowPhotos',
];

export interface PaywallContentV1Props {
  trialExpired?: boolean;
  contextualSubtitle?: string;
}

export function PaywallContentV1({
  trialExpired = false,
  contextualSubtitle,
}: PaywallContentV1Props): React.JSX.Element {
  return (
    <View style={styles.root}>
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

      <View style={styles.featuresSection} testID="paywall-features-list">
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
    gap: space.sm,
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
