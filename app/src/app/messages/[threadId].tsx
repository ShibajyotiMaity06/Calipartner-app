import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { DirectMessageThreadV1Screen } from '@/components/chat/v1';

export default function DirectMessageThreadRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <DirectMessageThreadV1Screen threadId={String(threadId ?? '')} />;
}
