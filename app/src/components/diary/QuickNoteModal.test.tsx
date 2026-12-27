import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  saveItems: vi.fn(),
  isPro: true,
  isOnline: true,
}));

vi.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Modal: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
    visible ? React.createElement('Modal', null, children) : null,
  TextInput: 'TextInput',
  ActivityIndicator: 'ActivityIndicator',
  Platform: { OS: 'ios' },
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('expo-audio', () => ({
  AudioQuality: { MEDIUM: 64 },
  IOSOutputFormat: { MPEG4AAC: 'aac ' },
  getRecordingPermissionsAsync: vi.fn().mockResolvedValue({ granted: true, canAskAgain: true }),
  requestRecordingPermissionsAsync: vi.fn().mockResolvedValue({ granted: true }),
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
    CheckIcon: 'CheckIcon',
    CloseIcon: 'CloseIcon',
    IconButton: 'IconButton',
    MicIcon: 'MicIcon',
    PrimaryButton: 'PrimaryButton',
    SecondaryButton: 'SecondaryButton',
    StopSquareIcon: 'StopSquareIcon',
    Text: 'Text',
  };
});
vi.mock('@/components/food_photo', () => ({ AiConsentSheet: 'AiConsentSheet' }));
vi.mock('@/components/rooms/PaywallModal', () => ({ PaywallModal: 'PaywallModal' }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, profile: { units: 'metric' } }),
}));
vi.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => ({
    currentTier: mocks.isPro ? 'pro' : 'free',
    hasActiveAccess: mocks.isPro,
    isTrial: false,
    loading: false,
  }),
}));
vi.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: mocks.isOnline }),
}));
vi.mock('@/hooks/useBrowserModalBack', () => ({ useBrowserModalBack: vi.fn() }));
vi.mock('@/db', () => ({ getDb: async () => ({}) }));
vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ functions: { invoke: mocks.invoke } }),
}));
vi.mock('@/services/quickNoteService', async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return {
    ...actual,
    saveQuickNoteItems: mocks.saveItems,
  };
});

import { QuickNoteModal } from './QuickNoteModal';

let tree: ReactTestRenderer;

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  mocks.isPro = true;
  mocks.isOnline = true;
  mocks.saveItems.mockResolvedValue({ savedCount: 2 });
  mocks.invoke.mockResolvedValue({
    data: {
      items: [
        {
          id: 'qn-1',
          kind: 'workout',
          exercise_name: 'Dumbbell press',
          sets: [
            { reps: 10, weight_kg: 30 },
            { reps: 10, weight_kg: 30 },
            { reps: 10, weight_kg: 30 },
          ],
          duration_minutes: 10,
        },
        { id: 'qn-2', kind: 'water', amount_ml: 500 },
      ],
      warnings: [],
    },
    error: null,
  });
});

afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
});

describe('QuickNoteModal', () => {
  it('allows typing in notepad, parsing via quick-note-parse, toggling items, and saving', async () => {
    const onLogged = vi.fn();
    const onClose = vi.fn();
    await act(async () => {
      tree = create(
        <QuickNoteModal
          visible
          defaultSection="lunch"
          localDate="2026-12-27"
          onClose={onClose}
          onLogged={onLogged}
        />,
      );
    });

    expect(tree.root.findByProps({ testID: 'quick-note-mic-btn' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'quick-note-log-btn' }).props.disabled).toBe(true);

    await act(async () => {
      tree.root
        .findByProps({ testID: 'quick-note-input' })
        .props.onChangeText('dumbbell press 3 sets 10 reps 30kg, 500ml water');
    });

    expect(tree.root.findByProps({ testID: 'quick-note-log-btn' }).props.disabled).toBe(false);

    await act(async () => {
      await tree.root.findByProps({ testID: 'quick-note-log-btn' }).props.onPress();
    });

    expect(mocks.invoke).toHaveBeenCalledWith(
      'quick-note-parse',
      expect.objectContaining({
        body: expect.objectContaining({
          text: 'dumbbell press 3 sets 10 reps 30kg, 500ml water',
        }),
      }),
    );

    expect(tree.root.findByProps({ testID: 'quick-note-item-qn-1' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'quick-note-item-qn-2' })).toBeTruthy();

    // Toggle off water item, save only workout
    await act(async () => {
      tree.root.findByProps({ testID: 'quick-note-item-qn-2' }).props.onPress();
    });
    await act(async () => {
      await tree.root.findByProps({ testID: 'quick-note-save-btn' }).props.onPress();
    });

    expect(mocks.saveItems).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        items: [expect.objectContaining({ kind: 'workout', exercise_name: 'Dumbbell press' })],
      }),
    );
    expect(onLogged).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
