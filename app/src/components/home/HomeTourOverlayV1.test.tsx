import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockStore = new Map<string, string>();

vi.mock('react-native', () => ({
  Pressable: 'Pressable',
  StyleSheet: {
    create: (v: unknown) => v,
    absoluteFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  },
  View: 'View',
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));

vi.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
}));

vi.mock('@calipartner/ui/v1', () => {
  const passThrough = (tag: string) => {
    const Comp = ({
      children,
      title,
      label,
      icon: _icon,
      ...rest
    }: Record<string, unknown> & { children?: React.ReactNode }) =>
      React.createElement(tag, rest, title as React.ReactNode, label as React.ReactNode, children);
    Comp.displayName = tag;
    return Comp;
  };
  return {
    ChartBarIcon: 'ChartBarIcon',
    ChatBubbleIcon: 'ChatBubbleIcon',
    CloseIcon: 'CloseIcon',
    HomeIcon: 'HomeIcon',
    IconButton: passThrough('IconButton'),
    PlusIcon: 'PlusIcon',
    PrimaryButton: passThrough('PrimaryButton'),
    SecondaryButton: passThrough('SecondaryButton'),
    SquadIcon: 'SquadIcon',
    Text: passThrough('Text'),
    borders: { width: 1, selectedWidth: 1.5 },
    colors: {
      scrim: 'rgba(14,11,8,0.80)',
      s1: '#1A1511',
      s2: '#241E18',
      apricot: '#F4B67D',
      onBrand: '#1C1109',
      textHi: '#F7F0E7',
      textMid: '#C9BCAC',
      hairline: '#3A3228',
    },
    layout: { floatingEdge: 20, screenPaddingX: 20, cardPadding: 20 },
    radius: { full: 999, card: 20 },
    space: { xs: 4, sm: 8, md: 12, xl: 24 },
  };
});

vi.mock('@/lib/secureStore', () => ({
  secureStoreAdapter: {
    getItem: vi.fn(async (key: string) => mockStore.get(key) ?? null),
    setItem: vi.fn(async (key: string, val: string) => {
      mockStore.set(key, val);
    }),
    removeItem: vi.fn(async (key: string) => {
      mockStore.delete(key);
    }),
  },
}));

vi.mock('@/i18n', () => ({
  t: (key: string, params?: Record<string, string | number>) => {
    if (key === 'homeTourV1.stepCounter') return `STEP ${params?.current} OF ${params?.total}`;
    return key;
  },
}));

import { hasSeenHomeTour, markHomeTourSeen, resetHomeTour } from '@/services/homeTourService';
import { HOME_TOUR_STEPS, HomeTourOverlayV1 } from './HomeTourOverlayV1';

describe('HomeTourOverlayV1 & homeTourService', () => {
  beforeEach(() => {
    mockStore.clear();
  });

  it('persists first-time tour state per user', async () => {
    expect(await hasSeenHomeTour('user-1')).toBe(false);
    await markHomeTourSeen('user-1');
    expect(await hasSeenHomeTour('user-1')).toBe(true);
    expect(await hasSeenHomeTour('user-2')).toBe(false);
    await resetHomeTour('user-1');
    expect(await hasSeenHomeTour('user-1')).toBe(false);
  });

  it('renders step 1 (log) with skip, next, and clickable log spotlight', () => {
    const onNext = vi.fn();
    const onSkip = vi.fn();
    const onClose = vi.fn();
    const onTryLog = vi.fn();

    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <HomeTourOverlayV1
          visible
          stepIndex={0}
          bottomOffset={20}
          topInset={0}
          onNext={onNext}
          onSkip={onSkip}
          onClose={onClose}
          onTryLog={onTryLog}
          onOpenProfile={vi.fn()}
        />,
      );
    });

    const json = JSON.stringify(tree.toJSON());
    expect(json).toContain('STEP 1 OF 6');
    expect(json).toContain('homeTourV1.logTitle');

    act(() => {
      tree.root.findByProps({ testID: 'tour-btn-skip' }).props.onPress();
    });
    expect(onSkip).toHaveBeenCalledTimes(1);

    act(() => {
      tree.root.findByProps({ testID: 'tour-spotlight-log' }).props.onPress();
    });
    expect(onTryLog).toHaveBeenCalledTimes(1);
  });

  it('renders navbar steps (today, squad, progress, chat) and top profile spotlight', () => {
    const onClose = vi.fn();
    const onOpenProfile = vi.fn();

    for (let i = 1; i < HOME_TOUR_STEPS.length; i += 1) {
      let tree!: ReactTestRenderer;
      act(() => {
        tree = create(
          <HomeTourOverlayV1
            visible
            stepIndex={i}
            bottomOffset={20}
            topInset={0}
            userInitial="Priya"
            onNext={vi.fn()}
            onSkip={vi.fn()}
            onClose={onClose}
            onTryLog={vi.fn()}
            onOpenProfile={onOpenProfile}
          />,
        );
      });
      expect(tree.root.findByProps({ testID: `tour-card-${HOME_TOUR_STEPS[i]}` })).toBeTruthy();
      expect(
        tree.root.findByProps({ testID: `tour-spotlight-${HOME_TOUR_STEPS[i]}` }),
      ).toBeTruthy();

      if (HOME_TOUR_STEPS[i] === 'profile') {
        act(() => {
          tree.root.findByProps({ testID: 'tour-spotlight-profile' }).props.onPress();
        });
        expect(onOpenProfile).toHaveBeenCalledTimes(1);
      }

      if (i === HOME_TOUR_STEPS.length - 1) {
        act(() => {
          tree.root.findByProps({ testID: 'tour-btn-next' }).props.onPress();
        });
        expect(onClose).toHaveBeenCalledTimes(1);
      }
    }
  });
});
