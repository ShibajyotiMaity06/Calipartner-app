import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { PartnerFinderV1Screen } from '@/components/friends/v1';

export default function FriendsScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  return <PartnerFinderV1Screen initialTab={params?.tab === 'squads' ? 'squads' : 'people'} />;
}
