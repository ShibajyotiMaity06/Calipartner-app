import React, { useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Text, useTheme, space, getTabBarHeight } from '@calipartner/ui';
import { planStyles } from '@/components/onboarding/PlanPrimitives';
import { SocialProfileEditor } from '@/components/friends/SocialProfileEditor';
import { PublicSocialProfile } from '@/components/friends/PublicSocialProfile';
import { PaywallModal } from '@/components/rooms/PaywallModal';
import { CommunityPanel } from '@/components/friends/CommunityPanel';
import { useFriends } from '@/hooks/useFriends';
import { useAuth } from '@/contexts/AuthContext';
import { t } from '@/i18n';
import { LoadingState } from '@/components/LoadingState';

export function FriendsContent({
  embedded = false,
  onBack,
}: {
  embedded?: boolean;
  onBack?: () => void;
}) {
  const { user } = useAuth();
  return <FriendsView key={user?.id ?? 'guest'} embedded={embedded} onBack={onBack} />;
}

function FriendsView({ embedded = false, onBack }: { embedded?: boolean; onBack?: () => void }) {
  const friends = useFriends();
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ edit?: string }>();
  const [editing, setEditing] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const openedEditor = useRef(false);
  useEffect(() => {
    if (params.edit === '1' && friends.ownProfile && !openedEditor.current) {
      openedEditor.current = true;
      setEditing(true);
    }
  }, [params.edit, friends.ownProfile]);
  const errorLabel = friends.error?.includes('SOCIAL_BACKEND_UNAVAILABLE')
    ? t('fixes.friendsSetup')
    : friends.error?.includes('INVALID_QUERY')
      ? t('friends.queryError')
      : friends.error?.includes('PROFILE_UNAVAILABLE')
        ? t('friends.unavailable')
        : t('friends.genericError');
  const selected = friends.selected;
  const showUpgrade = () => {
    friends.closeProfile();
    setPaywall(true);
  };
  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/chat');
    }
  };
  return (
    <SafeAreaView
      edges={embedded ? [] : undefined}
      style={{ flex: 1, backgroundColor: colors.bg0 }}
    >
      <ScrollView
        contentContainerStyle={[
          planStyles.reviewContent,
          embedded && { paddingBottom: getTabBarHeight() + space[6] },
        ]}
        keyboardShouldPersistTaps="handled"
        testID="friends-screen"
      >
        {!friends.signedIn ? (
          <Button
            label={t('friends.signIn')}
            onPress={() => router.push('/auth/sign-in')}
            testID="friends-sign-in"
          />
        ) : (
          <>
            <CommunityPanel
              initialTab="friends"
              friends={friends}
              embedded={embedded}
              onBack={handleBack}
              onMessages={() => router.navigate('/(tabs)/chat')}
              onEdit={() => setEditing(true)}
              onNotifications={() => router.push('/notifications/settings' as never)}
            />
            {friends.loading ? <LoadingState /> : null}
            {friends.cached && friends.inbox ? (
              <Text variant="bodyS">{t('friends.cached')}</Text>
            ) : null}
            {friends.error ? (
              <Text accessibilityRole="alert" color={colors.danger}>
                {errorLabel}
              </Text>
            ) : null}
            {friends.error ? (
              <Button
                variant="tertiary"
                label={t('friends.retry')}
                onPress={() => void friends.refresh()}
                testID="refresh-friends"
              />
            ) : null}
          </>
        )}
      </ScrollView>
      {editing && friends.ownProfile ? (
        <SocialProfileEditor
          profile={friends.ownProfile}
          busy={friends.busy}
          onClose={() => setEditing(false)}
          onSave={friends.save}
        />
      ) : null}
      {selected ? (
        <PublicSocialProfile
          key={selected.id}
          profile={selected}
          limitReached={friends.inbox?.quota.remaining === 0 && !friends.inbox.quota.premium}
          onClose={friends.closeProfile}
          onUpgrade={showUpgrade}
        />
      ) : null}
      <PaywallModal
        visible={paywall}
        onClose={() => setPaywall(false)}
        context="general"
        preselectedTier="plus"
        onSuccess={() => {
          setPaywall(false);
          void friends.refresh();
        }}
      />
    </SafeAreaView>
  );
}
