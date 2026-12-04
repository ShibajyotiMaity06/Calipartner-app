import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockFetchSquadXp = vi.fn();
const mockFetchGlobalLb = vi.fn();

vi.mock('react-native', () => ({
  Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
    visible ? React.createElement('ModalRoot', null, children) : null,
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (v: unknown) => v },
  View: 'View',
}));

vi.mock('@calipartner/ui/v1', () => {
  const passThrough = (tag: string) => {
    const Comp = ({
      children,
      title,
      label,
      subtitle,
      icon: _icon,
      ...rest
    }: Record<string, unknown> & { children?: React.ReactNode }) =>
      React.createElement(
        tag,
        rest,
        title as React.ReactNode,
        label as React.ReactNode,
        subtitle as React.ReactNode,
        children,
      );
    Comp.displayName = tag;
    return Comp;
  };
  return {
    AvatarRing: 'AvatarRing',
    Badge: passThrough('Badge'),
    Card: ({
      children,
      onPress,
      testID,
    }: {
      children?: React.ReactNode;
      onPress?: () => void;
      testID?: string;
    }) => React.createElement('Pressable', { onPress, testID }, children),
    CloseIcon: 'CloseIcon',
    IconButton: passThrough('IconButton'),
    PrimaryButton: passThrough('PrimaryButton'),
    ProgressBar: 'ProgressBar',
    ScreenTitle: passThrough('ScreenTitle'),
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
        options.map((o) =>
          React.createElement(
            'Pressable',
            { key: o.value, onPress: () => onChange(o.value), testID: `seg-${o.value}` },
            o.label,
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
    Text: passThrough('Text'),
    TrophyIcon: 'TrophyIcon',
    colors: {
      textHi: '#FFF',
      textLo: '#AAA',
      apricot: '#F4B67D',
      bg0: '#0E0B08',
      s2: '#241E18',
      s3: '#2F2821',
    },
    layout: { screenPaddingX: 20 },
    radius: { full: 99, iconTile: 14 },
    space: { xs: 4, sm: 8, md: 14, xl: 32 },
  };
});

vi.mock('@/hooks/useBrowserModalBack', () => ({
  useBrowserModalBack: vi.fn(),
}));

vi.mock('@/services/squadXpAndBrowseService', () => ({
  fetchSquadXpState: (...args: unknown[]) => mockFetchSquadXp(...args),
  fetchGlobalSquadLeaderboard: (...args: unknown[]) => mockFetchGlobalLb(...args),
}));

vi.mock('@/i18n', () => ({
  t: (key: string, params?: Record<string, string | number>) => {
    if (key === 'squadXpV1.squadLevelLabel') return `Level ${params?.level}`;
    if (key === 'squadXpV1.squadLevelUpHeadline') return `${params?.squad} reached `;
    if (key === 'squadXpV1.squadLevelUpAccent') return `Level ${params?.level}`;
    return key;
  },
}));

import { SquadLevelUpModalV1, SquadXpDetailSheetV1 } from './SquadXpAndLeaderboardV1';

describe('SquadXpAndLeaderboardV1', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchSquadXp.mockResolvedValue({
      room_id: 'room-1',
      room_name: 'Morning Crew',
      is_host: true,
      member_count: 3,
      xp_total: 256,
      level: 3,
      xp_in_level: 56,
      xp_to_next_level: 44,
      squad_streak_days: 14,
      member_xp_leaderboard: [
        {
          user_id: 'u1',
          nickname: 'Priya',
          username: 'priya',
          is_self: true,
          xp_total: 140,
          xp_week: 42,
        },
      ],
    });
    mockFetchGlobalLb.mockResolvedValue([
      {
        room_id: 'room-1',
        room_name: 'Morning Crew',
        xp_total: 256,
        level: 3,
        squad_streak_days: 14,
        member_count: 3,
        is_my_squad: true,
      },
    ]);
  });

  it('renders squad XP sheet with weekly leaderboard & global rankings tab', async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(<SquadXpDetailSheetV1 visible roomId="room-1" onClose={vi.fn()} />);
    });

    const text = JSON.stringify(renderer.toJSON());
    expect(text).toContain('Level 3');
    expect(text).toContain('Priya (You)');
    expect(text).toContain('+42 XP');

    act(() => {
      renderer.root.findByProps({ testID: 'seg-global' }).props.onPress();
    });
    expect(renderer.root.findByProps({ testID: 'global-squad-xp-leaderboard' })).toBeTruthy();
  });

  it('renders Level Up celebration modal without companion character', () => {
    const onShare = vi.fn();
    let modalRenderer!: ReactTestRenderer;
    act(() => {
      modalRenderer = create(
        <SquadLevelUpModalV1
          visible
          squadName="Morning Crew"
          level={4}
          onShareWithSquad={onShare}
          onClose={vi.fn()}
        />,
      );
    });
    const modalText = JSON.stringify(modalRenderer.toJSON());
    expect(modalText).toContain('Morning Crew reached ');
    expect(modalText).toContain('Level 4');
    expect(modalText).toContain('Medal');
    act(() => {
      modalRenderer.root.findByProps({ testID: 'btn-level-up-share' }).props.onPress();
    });
    expect(onShare).toHaveBeenCalledTimes(1);
  });
});
