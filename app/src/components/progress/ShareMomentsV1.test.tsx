import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChallengeCatalog, ChallengeSnapshot } from '@calipartner/core';

const shareMocks = vi.hoisted(() => ({
  shareSvgRefAsPng: vi.fn().mockResolvedValue(undefined),
  shareSvgMarkupAsPng: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('react-native', () => ({
  Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
    visible ? React.createElement('Modal', null, children) : null,
  Platform: { OS: 'android' },
  Pressable: 'Pressable',
  Share: { share: vi.fn() },
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
  View: 'View',
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  G: 'G',
  Polyline: 'Polyline',
  Rect: 'Rect',
  Text: 'SvgText',
}));
vi.mock('@/services/shareCard', () => ({
  escapeXml: (s: string) => s,
  shareSvgRefAsPng: shareMocks.shareSvgRefAsPng,
  shareSvgMarkupAsPng: shareMocks.shareSvgMarkupAsPng,
}));
vi.mock('@calipartner/ui/v1', async () => {
  const theme = await import('../../../../packages/ui/src/v1/theme');
  return {
    ...theme,
    ChevronLeftIcon: 'ChevronLeftIcon',
    ChevronRightIcon: 'ChevronRightIcon',
    CloseIcon: 'CloseIcon',
    IconButton: ({ icon: _icon, ...rest }: Record<string, unknown>) =>
      React.createElement('IconButton', rest),
    PrimaryButton: ({ title, icon: _icon, ...rest }: Record<string, unknown>) =>
      React.createElement('PrimaryButton', rest, title as React.ReactNode),
    ProgressBar: 'ProgressBar',
    SecondaryButton: ({ title, ...rest }: Record<string, unknown>) =>
      React.createElement('SecondaryButton', rest, title as React.ReactNode),
    Segmented: ({
      options,
      onChange,
      testID,
    }: {
      options: Array<{ value: string; label: string }>;
      onChange: (val: string) => void;
      testID?: string;
    }) =>
      React.createElement(
        'View',
        { testID },
        options.map((opt) =>
          React.createElement(
            'Pressable',
            {
              key: opt.value,
              testID: `${testID}-${opt.value}`,
              onPress: () => onChange(opt.value),
            },
            opt.label,
          ),
        ),
      ),
    Sheet: ({
      visible,
      testID,
      children,
    }: {
      visible?: boolean;
      testID?: string;
      children?: React.ReactNode;
    }) => (visible ? React.createElement('View', { testID }, children) : null),
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
  };
});
vi.mock('@calipartner/ui', async () => ({
  ...(await import('../../../../packages/ui/src/tokens')),
  Text: ({ children, ...rest }: Record<string, unknown>) =>
    React.createElement('Text', rest, children as React.ReactNode),
}));
vi.mock('./ChallengeUI', () => ({
  CButton: ({ label, ...rest }: Record<string, unknown>) =>
    React.createElement('Pressable', rest, label as React.ReactNode),
  useCs: () => ({ root: {}, row: {} }),
}));

import { MondayRecapModal } from './MondayRecapModal';
import { ChallengeShareCard } from './ChallengeShareCard';
import { CardioRouteShareSheet } from '../cardio/CardioRouteShareSheet';

describe('Shareable screenshot moments (1–4)', () => {
  let tree: ReactTestRenderer | null = null;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => tree!.unmount());
      tree = null;
    }
  });

  it('walks MondayRecapModal across all 3 Story slides and shares the week card', async () => {
    const onLeaderboard = vi.fn();
    await act(async () => {
      tree = create(
        <MondayRecapModal
          visible
          score={88.5}
          scoreDiff={3.4}
          loggedDays={6}
          goalDays={5}
          onClose={vi.fn()}
          onSeeLeaderboard={onLeaderboard}
        />,
      );
    });

    expect(JSON.stringify(tree!.toJSON())).toContain('88.5');
    expect(JSON.stringify(tree!.toJSON())).toContain('+3.4 vs last week');

    await act(async () => {
      tree!.root.findByProps({ testID: 'monday-recap-modal-next' }).props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('6 of 7 days logged');

    await act(async () => {
      tree!.root.findByProps({ testID: 'monday-recap-modal-next' }).props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('No weight or raw calorie numbers included.');

    await act(async () => {
      await tree!.root.findByProps({ testID: 'monday-recap-modal-share-card' }).props.onPress();
    });
    expect(shareMocks.shareSvgRefAsPng).toHaveBeenCalledTimes(1);
    expect(shareMocks.shareSvgRefAsPng.mock.calls[0]?.[1]).toContain('weekly-recap');
  });

  it('renders ChallengeShareCard in warm apricot v1 style and switches to Clear sticker', async () => {
    const onShared = vi.fn();
    const snapshot = {
      challenge: {
        id: 'ch-1',
        custom_title: 'Protein Week',
        rules_snapshot: { title_key: 'protein_week' },
      },
      self: { benefits: { custom: true } },
      participants: [
        {
          self: true,
          summary: { percent: 86, passed: 6, eligible: 7, chapters: ['chapter_one'] },
        },
      ],
    } as unknown as ChallengeSnapshot;
    const catalog = {
      texts: { protein_week: { en: 'Protein Week' }, chapter_one: { en: 'Starter' } },
    } as unknown as ChallengeCatalog;

    await act(async () => {
      tree = create(
        <ChallengeShareCard snapshot={snapshot} catalog={catalog} onShared={onShared} />,
      );
    });

    const initialJson = JSON.stringify(tree!.toJSON());
    expect(initialJson).toContain('86%');
    expect(initialJson).toContain('CALIPARTNER');
    expect(initialJson).not.toContain('#7C6FF7'); // No legacy iris hex

    await act(async () => {
      tree!.root.findByProps({ testID: 'challenge-share-mode-clear' }).props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Clear sticker works over your photos');

    await act(async () => {
      await tree!.root.findByProps({ testID: 'challenge-share' }).props.onPress();
    });
    expect(shareMocks.shareSvgRefAsPng).toHaveBeenCalledTimes(1);
    expect(shareMocks.shareSvgRefAsPng.mock.calls[0]?.[1]).toContain('clear.png');
    expect(onShared).toHaveBeenCalledTimes(1);
  });

  it('renders CardioRouteShareSheet with GPS polyline and Clear sticker mode', async () => {
    await act(async () => {
      tree = create(
        <CardioRouteShareSheet
          visible
          mode="running"
          primaryStat="5.02 km"
          durationLabel="00:28:14"
          paceOrSpeedLabel="5:37 /km"
          dateLabel="29 Dec"
          points={[
            { lat: 12.9716, lng: 77.5946 },
            { lat: 12.9756, lng: 77.5986 },
          ]}
          onClose={vi.fn()}
        />,
      );
    });

    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain('5.02 km');
    expect(json).toContain('00:28:14 · 5:37 /km');
    expect(json).toContain('Polyline');

    await act(async () => {
      tree!.root.findByProps({ testID: 'cardio-share-mode-clear' }).props.onPress();
    });
    await act(async () => {
      await tree!.root.findByProps({ testID: 'btn-share-cardio-route' }).props.onPress();
    });
    expect(shareMocks.shareSvgRefAsPng).toHaveBeenCalledTimes(1);
    expect(shareMocks.shareSvgRefAsPng.mock.calls[0]?.[1]).toBe('calipartner-running-clear.png');
  });
});
