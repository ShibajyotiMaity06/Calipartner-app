import React from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Button, HiddenMetric, Text, useTheme, space } from '@calipartner/ui';
import type { SocialProfile } from '@calipartner/core';
import { planStyles } from '@/components/onboarding/PlanPrimitives';
import { MemberControls } from './MemberControls';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';

export function PublicSocialProfile({
  profile,
  limitReached,
  onClose,
  onUpgrade,
}: {
  profile: SocialProfile;
  limitReached: boolean;
  onClose: () => void;
  onUpgrade: () => void;
}) {
  useBrowserModalBack(true, onClose);
  const { colors } = useTheme();
  return (
    <Modal visible onRequestClose={onClose} animationType="slide">
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg0 }}>
        <View
          style={{ flexDirection: 'row', gap: space[3], alignItems: 'center', padding: space[3] }}
        >
          <Avatar uri={profile.avatar_url} name={profile.nickname} size="md" />
          <View style={{ flex: 1 }}>
            <Text variant="title1" accessibilityRole="header">
              {profile.nickname}
            </Text>
            <Text variant="label">@{profile.username}</Text>
          </View>
          <Button
            variant="tertiary"
            fullWidth={false}
            label={t('friends.close')}
            onPress={onClose}
            testID="close-public-profile"
          />
        </View>
        <ScrollView contentContainerStyle={planStyles.reviewContent}>
          <MemberControls
            id={profile.id}
            name={profile.nickname}
            profile={profile}
            onBlocked={onClose}
            onRemoved={onClose}
            limitReached={limitReached}
            onUpgrade={onUpgrade}
          />
          {!profile.is_public ? (
            <HiddenMetric label={t('friends.privateProfile')} />
          ) : (
            <>
              <Text>{profile.bio || t('friends.noBio')}</Text>
              {profile.training_style === 'bulk' || profile.training_style === 'cut' ? (
                <Text>{t(profile.training_style === 'bulk' ? 'fixes.bulk' : 'fixes.cut')}</Text>
              ) : null}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
