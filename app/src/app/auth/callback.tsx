import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Text, colors, space } from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { t } from '@/i18n';
import { afterSetupDestination } from '@/services/pairOnboardingService';

/**
 * Handles the `calipartner://auth/callback` deep link after Google / Apple OAuth.
 * `AuthContext` exchanges the URL tokens/code via `Linking` listener; this screen
 * prevents Expo Router's "Unmatched Route" error and forwards the signed-in user.
 */
export default function AuthCallbackScreen() {
  const router = useRouter();
  const { user, isLoading } = useAuth();

  useEffect(() => {
    let active = true;
    if (user?.id) {
      void import('@/services/onboardingStatus')
        .then(async ({ isUserOnboarded }) => {
          const onboarded = await isUserOnboarded(user.id);
          const destination = onboarded ? await afterSetupDestination(user.id) : '/onboarding';
          if (active) router.replace(destination as never);
        })
        .catch(() => {
          if (active) router.replace('/onboarding');
        });
      return () => {
        active = false;
      };
    }

    // Fallback: if OAuth was cancelled or failed silently, return to sign-in instead of hanging.
    const timer = setTimeout(() => {
      if (active && !isLoading) {
        router.replace('/auth/sign-in?mode=signin');
      }
    }, 6000);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [user?.id, isLoading, router]);

  return (
    <SafeAreaView style={styles.safe} testID="auth-callback-screen">
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.apricot} />
        <Text variant="meta" color="textMid" accessibilityLiveRegion="polite">
          {t('common.loading')}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    padding: space.xl,
  },
});
