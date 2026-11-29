import React from 'react';
import { Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Badge, Text } from '@calipartner/ui/v1';
import { controls } from '@calipartner/ui';
import { useSubscription } from '@/hooks/useSubscription';
import { t } from '@/i18n';

export function SubscriptionPill() {
  const { currentTier, hasActiveAccess, loading, error } = useSubscription();
  const router = useRouter();
  const tier = !loading && !error && hasActiveAccess ? currentTier : 'free';
  const pending = loading || Boolean(error);
  const label = pending
    ? 'checking'
    : tier === 'pro'
      ? 'proLabel'
      : tier === 'plus'
        ? 'goProLabel'
        : 'upgradeLabel';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(`progressRefresh.${label}`)}
      testID="btn-header-upgrade"
      onPress={() =>
        tier === 'pro'
          ? router.push('/me')
          : tier === 'plus'
            ? router.push({ pathname: '/paywall', params: { tier: 'pro' } })
            : router.push('/paywall')
      }
      style={{
        minHeight: controls.touch,
        minWidth: controls.touch,
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
      }}
    >
      {tier === 'pro' ? (
        <Badge variant="outlinePro" label={t('onboardingV1.paywallColPro')} />
      ) : (
        <Text variant="meta" color="textMid">
          {t(`progressRefresh.${label}`)}
        </Text>
      )}
    </Pressable>
  );
}
