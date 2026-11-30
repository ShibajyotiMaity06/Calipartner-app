import { CoinAmount } from './CoinAmount';
import React from 'react';
import { Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { avatarLayout } from '@calipartner/ui';
import { useCaliCash } from '@/hooks/useCaliCash';
import { t } from '@/i18n';
export function CCBalance() {
  const { totalBalance } = useCaliCash();
  const router = useRouter();
  if (totalBalance == null) return null;
  return (
    <Pressable
      onPress={() => router.push('/wallet')}
      accessibilityRole="button"
      accessibilityLabel={t('avatar.wallet')}
      testID="header-cc-balance"
      style={{
        minHeight: avatarLayout.tapSize,
        minWidth: avatarLayout.tapSize,
        justifyContent: 'center',
      }}
    >
      <CoinAmount amount={totalBalance} />
    </Pressable>
  );
}
