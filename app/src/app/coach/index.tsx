import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CoachChatView } from '@/components/coach';

export default function CoachScreen() {
  const router = useRouter();
  const { prompt } = useLocalSearchParams<{ prompt?: string }>();
  const initialPrompt = typeof prompt === 'string' && prompt.trim() ? prompt.trim() : undefined;

  return (
    <CoachChatView
      onBack={() => router.back()}
      initialPrompt={initialPrompt}
      onInitialPromptConsumed={() => router.setParams({ prompt: undefined })}
    />
  );
}
