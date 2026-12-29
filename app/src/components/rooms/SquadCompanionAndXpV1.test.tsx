import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockFetchSquadChar = vi.fn();
const mockFetchGlobalLb = vi.fn();
const mockSetRoomCompanion = vi.fn();
const mockPurchaseCompanion = vi.fn();
const mockRefreshCompanions = vi.fn();

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
    visible ? React.createElement('ModalRoot', null, children) : null,
  Platform: { OS: 'android' },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Share: { share: vi.fn() },
  StyleSheet: { create: (v: unknown) => v },
  View: 'View',
}));
vi.mock('react-native-svg', () => ({
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Rect: 'Rect',
  Text: 'SvgText',
}));
vi.mock('expo-haptics', () => ({
  NotificationFeedbackType: { Success: 'success' },
  notificationAsync: async () => undefined,
}));
vi.mock('@/services/shareCard', () => ({
  escapeXml: (s: string) => s,
  shareSvgMarkupAsPng: vi.fn(),
  shareSvgRefAsPng: vi.fn(),
}));

vi.mock('@calipartner/ui/v1', () => {
  const passThrough = (tag: string) => {
    const Comp = ({
      children,
      title,
      label,
      subtitle,
      lead,
      accent,
      icon: _icon,
      ...rest
    }: Record<string, unknown> & { children?: React.ReactNode }) =>
      React.createElement(
        tag,
        rest,
        title as React.ReactNode,
        label as React.ReactNode,
        subtitle as React.ReactNode,
        lead as React.ReactNode,
        accent as React.ReactNode,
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
    CheckIcon: 'CheckIcon',
    CloseIcon: 'CloseIcon',
    IconButton: passThrough('IconButton'),
    LockIcon: 'LockIcon',
    PrimaryButton: passThrough('PrimaryButton'),
    ProgressBar: 'ProgressBar',
    ScreenTitle: passThrough('ScreenTitle'),
    SecondaryButton: passThrough('SecondaryButton'),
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
    borders: { hair: 1 },
    colors: {
      textHi: '#FFF',
      textMid: '#DDD',
      textLo: '#AAA',
      apricot: '#F4B67D',
      apricotGlowHigh: 'rgba(244,182,125,0.28)',
      apricotGlowSoft: 'rgba(244,182,125,0.06)',
      apricotGlowLow: 'rgba(244,182,125,0.12)',
      apricotHalo: 'rgba(244,182,125,0.20)',
      bg0: '#0E0B08',
      s2: '#241E18',
      hairline: '#3A3228',
      hairlineLit: '#85755F',
    },
    fonts: {},
    layout: { screenX: 20 },
    radius: { full: 99, md: 16, sm: 8 },
    space: { xs: 4, sm: 8, md: 14, xl: 32 },
  };
});

vi.mock('@/components/companions/Companion', () => ({
  Companion: 'Companion',
}));

vi.mock('@/hooks/useBrowserModalBack', () => ({
  useBrowserModalBack: vi.fn(),
}));

vi.mock('@/services/companionAssets', () => ({
  getBundledPoster: () => 99,
  COMPANION_MANIFEST: {
    characters: {
      ember: { squadDesc: 'Ember squad' },
      marlo: { squadDesc: 'Marlo squad' },
      bean: { squadDesc: 'Bean squad' },
    },
  },
}));

vi.mock('@/hooks/useCompanion', () => ({
  useCompanion: () => ({
    selectedCompanion: 'ember',
    unlockedCompanions: ['ember', 'marlo'],
    showCompanion: true,
    reduceMotion: false,
    waterPulseCount: 0,
    displayCurrency: 'INR',
    purchaseCompanion: (...args: unknown[]) => mockPurchaseCompanion(...args),
    refreshCompanions: (...args: unknown[]) => mockRefreshCompanions(...args),
  }),
}));

vi.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => ({
    currentTier: 'free',
    hasActiveAccess: false,
    isTrial: false,
  }),
}));

vi.mock('@/services/companionService', () => ({
  fetchSquadCharacterState: (...args: unknown[]) => mockFetchSquadChar(...args),
  fetchGlobalSquadLeaderboard: (...args: unknown[]) => mockFetchGlobalLb(...args),
  setRoomCompanion: (...args: unknown[]) => mockSetRoomCompanion(...args),
}));

vi.mock('@/i18n', () => ({
  getLocale: () => 'en-US',
  t: (key: string, params?: Record<string, string | number>) => {
    if (key === 'companionsV1.squadLevelLabel') return `Level ${params?.level}`;
    if (key === 'companionsV1.squadLevelUpHeadline') return `${params?.name} grew to `;
    if (key === 'companionsV1.squadLevelUpAccent') return `Level ${params?.level}`;
    if (key === 'companionsV1.squadLevelUpSub') return `${params?.squad} did it together.`;
    return key;
  },
}));

import {
  PickSquadCharacterSectionV1,
  SquadCharacterDetailSheetV1,
  SquadLevelUpModalV1,
} from './SquadCompanionAndXpV1';

describe('SquadCompanionAndXpV1 (Screens 146, 147, 148)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchSquadChar.mockResolvedValue({
      room_id: 'room-1',
      room_name: 'Morning Crew',
      companion_id: 'bean',
      companion_name: 'Bean',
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
        companion_id: 'bean',
        companion_name: 'Bean',
        xp_total: 256,
        level: 3,
        squad_streak_days: 14,
        member_count: 3,
        is_my_squad: true,
      },
    ]);
    mockSetRoomCompanion.mockResolvedValue({
      room_id: 'room-1',
      companion_id: 'marlo',
      companion_name: 'Marlo',
    });
    mockPurchaseCompanion.mockResolvedValue('paid');
    mockRefreshCompanions.mockResolvedValue(undefined);
  });

  it('renders Screen 146 detail sheet with host switch & global squad leaderboard tab', async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(<SquadCharacterDetailSheetV1 visible roomId="room-1" onClose={vi.fn()} />);
    });

    const text = JSON.stringify(renderer.toJSON());
    expect(text).toContain('Level 3');
    expect(text).toContain('Priya (You)');
    expect(text).toContain('+42 XP');

    // Host switches squad character to unlocked Marlo
    await act(async () => {
      renderer.root.findByProps({ testID: 'host-select-char-marlo' }).props.onPress();
    });
    expect(mockPurchaseCompanion).not.toHaveBeenCalled();
    expect(mockSetRoomCompanion).toHaveBeenCalledWith('room-1', 'marlo');

    // Host taps locked Bean -> purchases Bean then equips Bean
    mockSetRoomCompanion.mockResolvedValueOnce({
      room_id: 'room-1',
      companion_id: 'bean',
      companion_name: 'Bean',
    });
    await act(async () => {
      renderer.root.findByProps({ testID: 'host-select-char-bean' }).props.onPress();
    });
    expect(mockPurchaseCompanion).toHaveBeenCalledWith('bean', false);
    expect(mockSetRoomCompanion).toHaveBeenCalledWith('room-1', 'bean');

    // Switch to global leaderboard tab
    act(() => {
      renderer.root.findByProps({ testID: 'seg-global' }).props.onPress();
    });
    expect(renderer.root.findByProps({ testID: 'global-squad-xp-leaderboard' })).toBeTruthy();
  });

  it('renders Screen 147 selector and Screen 148 Level Up celebration modal', () => {
    const onChange = vi.fn();
    let pickRenderer!: ReactTestRenderer;
    act(() => {
      pickRenderer = create(<PickSquadCharacterSectionV1 value="ember" onChange={onChange} />);
    });
    act(() => {
      pickRenderer.root.findByProps({ testID: 'pick-squad-char-bean' }).props.onPress();
    });
    expect(onChange).toHaveBeenCalledWith('bean');

    const onShare = vi.fn();
    let modalRenderer!: ReactTestRenderer;
    act(() => {
      modalRenderer = create(
        <SquadLevelUpModalV1
          visible
          companionId="bean"
          companionName="Bean"
          squadName="Morning Crew"
          level={4}
          onShareWithSquad={onShare}
          onClose={vi.fn()}
        />,
      );
    });
    const modalText = JSON.stringify(modalRenderer.toJSON());
    expect(modalText).toContain('Bean grew to ');
    expect(modalText).toContain('Level 4');
    expect(modalText).toContain('Medal');
    act(() => {
      modalRenderer.root.findByProps({ testID: 'btn-level-up-share' }).props.onPress();
    });
    expect(onShare).toHaveBeenCalledTimes(1);
  });
});
