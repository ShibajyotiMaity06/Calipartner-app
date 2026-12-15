import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { PartnerFinderV1Screen } from '@/components/friends/v1';

import { FriendsContent } from '@/components/friends/FriendsContent';
export default function FriendsScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  if (params?.tab === 'connections') return <FriendsContent />;
  return <PartnerFinderV1Screen initialTab={params?.tab === 'squads' ? 'squads' : 'people'} />;
}
