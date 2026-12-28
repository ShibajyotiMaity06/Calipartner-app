import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isPro: true,
  isOnline: true as boolean | null,
  runAppCommand: vi.fn(),
  transcribeVoiceNote: vi.fn(),
  acceptAiProcessingConsent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Linking: { openSettings: vi.fn().mockResolvedValue(undefined) },
  PermissionsAndroid: {
    PERMISSIONS: { RECORD_AUDIO: 'android.permission.RECORD_AUDIO' },
    RESULTS: { GRANTED: 'granted', NEVER_ASK_AGAIN: 'never_ask_again', DENIED: 'denied' },
    request: vi.fn().mockResolvedValue('granted'),
  },
  Platform: { OS: 'web', select: (x: Record<string, unknown>) => x.web ?? x.default },
  Pressable: 'Pressable',
  StyleSheet: { create: <T,>(styles: T) => styles },
  TextInput: 'TextInput',
  View: 'View',
}));

vi.mock('expo-audio', () => ({
  AudioQuality: { MEDIUM: 'medium' },
  IOSOutputFormat: { MPEG4AAC: 'aac' },
  getRecordingPermissionsAsync: vi.fn().mockResolvedValue({ granted: true, canAskAgain: true }),
  requestRecordingPermissionsAsync: vi.fn().mockResolvedValue({ granted: true, canAskAgain: true }),
  setAudioModeAsync: vi.fn().mockResolvedValue(undefined),
  useAudioRecorder: () => ({
    isRecording: false,
    uri: null,
    prepareToRecordAsync: vi.fn(),
    record: vi.fn(),
    stop: vi.fn(),
  }),
}));

vi.mock('@calipartner/ui/v1', async () => {
  const theme = await import('../../../../packages/ui/src/v1/theme');
  return {
    ...theme,
    Badge: 'Badge',
    ChevronRightIcon: 'ChevronRightIcon',
    MicIcon: 'MicIcon',
    StopSquareIcon: 'StopSquareIcon',
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
  };
});

vi.mock('@/components/food_photo', () => ({
  AiConsentSheet: 'AiConsentSheet',
}));

vi.mock('@/components/rooms/PaywallModal', () => ({
  PaywallModal: 'PaywallModal',
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1' },
    profile: { timezone: 'Asia/Kolkata' },
  }),
}));

vi.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: mocks.isOnline }),
}));

vi.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => ({
    currentTier: mocks.isPro ? 'pro' : 'free',
    hasActiveAccess: mocks.isPro,
    isTrial: false,
    loading: false,
  }),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ functions: { invoke: vi.fn() } }),
}));

vi.mock('@/services/aiFoodPhotoService', () => ({
  acceptAiProcessingConsent: mocks.acceptAiProcessingConsent,
}));

vi.mock('@/services/appCommandService', () => ({
  AppCommandServiceError: class AppCommandServiceError extends Error {
    constructor(
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  runAppCommand: mocks.runAppCommand,
}));

vi.mock('@/services/quickNoteService', () => ({
  QuickNoteServiceError: class QuickNoteServiceError extends Error {
    constructor(
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  bytesToBase64: () => 'YQ==',
  readAudioUriAsBase64: vi.fn(),
  transcribeVoiceNote: mocks.transcribeVoiceNote,
}));

import { HomeCommandBarV1 } from './HomeCommandBarV1';

let tree: ReactTestRenderer;
const byId = (id: string) => tree.root.findByProps({ testID: id });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isPro = true;
  mocks.isOnline = true;
});

afterEach(async () => {
  await act(async () => tree?.unmount());
});

describe('HomeCommandBarV1', () => {
  it('routes explicit "log ..." input straight to Quick Note without calling app-command', async () => {
    const onOpenQuickNote = vi.fn();
    const onExecuteCommand = vi.fn();

    await act(async () => {
      tree = create(
        <HomeCommandBarV1
          todayDate="2026-12-27"
          onOpenQuickNote={onOpenQuickNote}
          onExecuteCommand={onExecuteCommand}
        />,
      );
    });

    await act(async () => byId('home-command-input').props.onChangeText('log 2 boiled eggs'));
    await act(async () => byId('home-command-send-btn').props.onPress());

    expect(onOpenQuickNote).toHaveBeenCalledWith('2 boiled eggs');
    expect(mocks.runAppCommand).not.toHaveBeenCalled();
    expect(onExecuteCommand).not.toHaveBeenCalled();
  });

  it('executes navigation commands directly without opening Quick Note', async () => {
    const onOpenQuickNote = vi.fn();
    const onExecuteCommand = vi.fn();
    mocks.runAppCommand.mockResolvedValue({
      command: { action: 'open_workouts', date: '2026-12-12', view: 'history' },
      label: 'Workouts · 12 Dec 2026',
    });

    await act(async () => {
      tree = create(
        <HomeCommandBarV1
          todayDate="2026-12-27"
          onOpenQuickNote={onOpenQuickNote}
          onExecuteCommand={onExecuteCommand}
        />,
      );
    });

    await act(async () =>
      byId('home-command-input').props.onChangeText(
        'I want to see my workouts on 12th December 2026',
      ),
    );
    await act(async () => byId('home-command-send-btn').props.onPress());

    expect(mocks.runAppCommand).toHaveBeenCalledOnce();
    expect(onExecuteCommand).toHaveBeenCalledWith(
      { action: 'open_workouts', date: '2026-12-12', view: 'history' },
      'Workouts · 12 Dec 2026',
    );
    expect(onOpenQuickNote).not.toHaveBeenCalled();
    expect(byId('home-command-status').props.children).toContain('Workouts · 12 Dec 2026');
  });

  it('routes coaching and app-guide questions seamlessly to AI Coach without Quick Note', async () => {
    const onOpenQuickNote = vi.fn();
    const onExecuteCommand = vi.fn();
    mocks.runAppCommand.mockResolvedValue({
      command: { action: 'ask_coach', prompt: 'How do I toggle off steps on Your day?' },
      label: 'AI coach',
    });

    await act(async () => {
      tree = create(
        <HomeCommandBarV1
          todayDate="2026-12-27"
          onOpenQuickNote={onOpenQuickNote}
          onExecuteCommand={onExecuteCommand}
        />,
      );
    });

    await act(async () =>
      byId('home-command-input').props.onChangeText('How do I toggle off steps on Your day?'),
    );
    await act(async () => byId('home-command-send-btn').props.onPress());

    expect(onExecuteCommand).toHaveBeenCalledWith(
      { action: 'ask_coach', prompt: 'How do I toggle off steps on Your day?' },
      'AI coach',
    );
    expect(onOpenQuickNote).not.toHaveBeenCalled();
  });

  it('handles "come back to today" locally without calling the model or opening workouts', async () => {
    const onExecuteCommand = vi.fn();
    await act(async () => {
      tree = create(
        <HomeCommandBarV1
          todayDate="2026-12-27"
          onOpenQuickNote={vi.fn()}
          onExecuteCommand={onExecuteCommand}
        />,
      );
    });

    await act(async () => byId('home-command-input').props.onChangeText('come back to today'));
    await act(async () => byId('home-command-send-btn').props.onPress());

    expect(mocks.runAppCommand).not.toHaveBeenCalled();
    expect(onExecuteCommand).toHaveBeenCalledWith(
      { action: 'open_diary', date: '2026-12-27' },
      'Today · 27 Dec 2026',
    );
  });

  it('dispatches show_insight for past-day and custom-range questions without leaving Home', async () => {
    const onOpenQuickNote = vi.fn();
    const onExecuteCommand = vi.fn();
    mocks.runAppCommand.mockResolvedValue({
      command: {
        action: 'show_insight',
        start_date: '2026-12-26',
        end_date: '2026-12-27',
        focus: 'progress',
      },
      label: 'Summary · 2 days',
    });

    await act(async () => {
      tree = create(
        <HomeCommandBarV1
          todayDate="2026-12-27"
          onOpenQuickNote={onOpenQuickNote}
          onExecuteCommand={onExecuteCommand}
        />,
      );
    });

    await act(async () =>
      byId('home-command-input').props.onChangeText('whats progress for my 2d'),
    );
    await act(async () => byId('home-command-send-btn').props.onPress());

    expect(onExecuteCommand).toHaveBeenCalledWith(
      {
        action: 'show_insight',
        start_date: '2026-12-26',
        end_date: '2026-12-27',
        focus: 'progress',
      },
      'Summary · 2 days',
    );
    expect(onOpenQuickNote).not.toHaveBeenCalled();
  });

  it('opens paywall when a free user tries to run an app command', async () => {
    mocks.isPro = false;
    const onExecuteCommand = vi.fn();

    await act(async () => {
      tree = create(
        <HomeCommandBarV1
          todayDate="2026-12-27"
          onOpenQuickNote={vi.fn()}
          onExecuteCommand={onExecuteCommand}
        />,
      );
    });

    expect(tree.root.findAllByType('Badge' as React.ElementType)).toHaveLength(1);
    await act(async () => byId('home-command-input').props.onChangeText('open squad progress'));
    await act(async () => byId('home-command-send-btn').props.onPress());

    expect(mocks.runAppCommand).not.toHaveBeenCalled();
    expect(onExecuteCommand).not.toHaveBeenCalled();
    expect(tree.root.findByType('PaywallModal' as React.ElementType)).toBeTruthy();
  });
});
