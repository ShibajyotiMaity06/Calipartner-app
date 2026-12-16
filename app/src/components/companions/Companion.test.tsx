import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

const mockPlayer = {
  loop: false,
  muted: true,
  play: vi.fn(),
  pause: vi.fn(),
  replace: vi.fn(),
  replay: vi.fn(),
  addListener: vi.fn(),
};

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    isReduceMotionEnabled: vi.fn().mockResolvedValue(false),
    addEventListener: vi.fn().mockReturnValue({ remove: vi.fn() }),
  },
  Animated: {
    Value: class {
      constructor(public val: number) {}
      setValue(v: number) {
        this.val = v;
      }
    },
    timing: () => ({ start: (cb?: () => void) => cb?.() }),
    View: 'Animated.View',
  },
  AppState: {
    currentState: 'active',
    addEventListener: vi.fn().mockReturnValue({ remove: vi.fn() }),
  },
  Image: 'Image',
  Platform: { OS: 'web' },
  Pressable: 'Pressable',
  StyleSheet: { create: (v: unknown) => v, absoluteFillObject: {} },
  View: 'View',
}));

vi.mock('expo-video', () => ({
  VideoView: 'VideoView',
  useVideoPlayer: (_source: unknown, setup?: (player: typeof mockPlayer) => void) => {
    setup?.(mockPlayer);
    return mockPlayer;
  },
}));

vi.mock('@calipartner/ui/v1', () => ({
  colors: { s2: '#241E18' },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' } }),
}));

vi.mock('@/services/companionAssets', () => ({
  BUNDLED_EMBER_CLIPS: { idle: 1, water: 2, steps: 3, run: 4 },
  COMPANION_MANIFEST: {
    version: 1,
    characters: {
      ember: { states: { idle: {}, water: {}, steps: {}, run: {} } },
      marlo: { states: { idle: {}, water: {}, steps: {}, run: {} } },
      bean: { states: { idle: {}, water: {}, steps: {}, run: {} } },
    },
  },
  getBundledPoster: () => 99,
}));

vi.mock('@/services/companionService', () => ({
  fetchMyCompanionState: vi.fn().mockResolvedValue({
    selectedCompanion: 'ember',
    showCompanion: true,
    unlockedCompanions: ['ember'],
  }),
  prefetchCompanionAssets: vi.fn().mockResolvedValue({}),
  resolveCompanionVideoSource: vi.fn().mockResolvedValue(1),
  updateMyCompanionPreferences: vi.fn(),
  purchaseCompanion: vi.fn(),
  restoreCompanionPurchases: vi.fn(),
}));

import { Companion } from './Companion';
import { computeActiveSlots, MAX_ACTIVE_COMPANION_PLAYERS } from '@/hooks/useCompanion';

describe('Companion runtime component', () => {
  it('enforces max 2 active video players by priority order', () => {
    expect(MAX_ACTIVE_COMPANION_PLAYERS).toBe(2);
    const map = new Map([
      ['tile-steps', { priority: 1, seq: 1 }],
      ['tile-water', { priority: 1, seq: 2 }],
      ['preview-modal', { priority: 10, seq: 3 }],
    ]);
    const active = computeActiveSlots(map);
    expect(active.size).toBe(2);
    expect(active.has('preview-modal')).toBe(true);
    expect(active.has('tile-steps')).toBe(true);
    expect(active.has('tile-water')).toBe(false);
  });

  it('shows static poster only when showPosterOnly or offScreen is set', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<Companion character="ember" state="steps" showPosterOnly />);
    });
    expect(renderer.root.findAllByType('Image' as never)).toHaveLength(1);
    expect(renderer.root.findAllByType('VideoView' as never)).toHaveLength(0);
    const tile = renderer.root.findByProps({ testID: 'companion-view' });
    expect(JSON.stringify(tile.props.style)).not.toContain('#241E18');
  });

  it('waits for the browser video to be ready and removes the listener on close', () => {
    let ready: ((event: { status: string }) => void) | undefined;
    const remove = vi.fn();
    mockPlayer.addListener.mockImplementation((event, callback) => {
      if (event === 'statusChange') ready = callback;
      return { remove };
    });
    mockPlayer.play.mockClear();
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<Companion character="ember" />);
    });
    expect(mockPlayer.play).not.toHaveBeenCalled();
    act(() => {
      ready?.({ status: 'readyToPlay' });
    });
    expect(mockPlayer.play).toHaveBeenCalledOnce();
    act(() => tree.unmount());
    expect(remove).toHaveBeenCalled();
  });

  it('plays water clip non-looping and returns to idle on playToEnd', () => {
    let endCallback: (() => void) | undefined;
    mockPlayer.addListener.mockImplementation((event: string, cb: () => void) => {
      if (event === 'playToEnd') endCallback = cb;
      return { remove: vi.fn() };
    });
    const onStateComplete = vi.fn();
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <Companion character="ember" state="water" onStateComplete={onStateComplete} />,
      );
    });

    expect(renderer.root.findAllByType('VideoView' as never)).toHaveLength(1);
    expect(mockPlayer.loop).toBe(false);
    expect(mockPlayer.muted).toBe(true);

    act(() => {
      endCallback?.();
    });
    expect(onStateComplete).toHaveBeenCalledWith('water', 'idle');
  });
});
