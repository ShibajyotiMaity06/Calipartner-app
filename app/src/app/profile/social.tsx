import React from 'react';
import { useRouter } from 'expo-router';
import { Text } from '@calipartner/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useSocialProfile } from '@/hooks/useSocialProfile';
import { SocialProfileEditor } from '@/components/people/SocialProfileEditor';
import { LoadingState } from '@/components/LoadingState';
import { ErrorState } from '@/components/ErrorState';
import { t } from '@/i18n';

export default function SocialProfileScreen() {
  const { user } = useAuth();
  return <SocialProfileView key={user?.id ?? 'guest'} />;
}

function SocialProfileView() {
  const router = useRouter();
  const social = useSocialProfile();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/me'));
  if (!social.signedIn) return <Text>{t('people.signIn')}</Text>;
  if (social.loading) return <LoadingState />;
  if (!social.ownProfile)
    return <ErrorState message={t('people.genericError')} onRetry={() => void social.refresh()} />;
  return (
    <SocialProfileEditor
      profile={social.ownProfile}
      busy={social.busy}
      onClose={close}
      onSave={social.save}
    />
  );
}
