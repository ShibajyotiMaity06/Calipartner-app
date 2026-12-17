import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockFetchDiscoverableSquads = vi.fn();
const mockRequestToJoin = vi.fn();
const mockFetchJoinInbox = vi.fn();
const mockRespondJoinReq = vi.fn();
const mockUpdateDiscoverability = vi.fn();

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (v: unknown) => v },
  TextInput: 'TextInput',
  View: 'View',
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
    type: { body: { fontFamily: 'body' } },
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
    Chip: ({ label, onPress, testID }: { label: string; onPress?: () => void; testID?: string }) =>
      React.createElement('Pressable', { onPress, testID }, label),
    CloseIcon: 'CloseIcon',
    IconButton: passThrough('IconButton'),
    PrimaryButton: passThrough('PrimaryButton'),
    SecondaryButton: passThrough('SecondaryButton'),
    Sheet: ({
      visible,
      testID,
      children,
    }: {
      visible?: boolean;
      testID?: string;
      children?: React.ReactNode;
    }) => (visible ? React.createElement('View', { testID }, children) : null),
    Switch: 'Switch',
    Text: passThrough('Text'),
    borders: { hair: 1 },
    colors: {
      textHi: '#FFF',
      textLo: '#AAA',
      textMid: '#CCC',
      apricot: '#F4B67D',
      bg0: '#0E0B08',
      hairline: '#3A3228',
    },
    layout: { screenX: 20 },
    radius: { full: 99, sm: 8 },
    space: { xs: 4, sm: 8, md: 14, xl: 32 },
  };
});

vi.mock('@/components/companions/Companion', () => ({
  Companion: 'Companion',
}));

vi.mock('@/hooks/useBrowserModalBack', () => ({
  useBrowserModalBack: vi.fn(),
}));

vi.mock('@/services/companionService', () => ({
  fetchDiscoverableSquads: (...args: unknown[]) => mockFetchDiscoverableSquads(...args),
  requestToJoinDiscoverableSquad: (...args: unknown[]) => mockRequestToJoin(...args),
  fetchSquadJoinInbox: (...args: unknown[]) => mockFetchJoinInbox(...args),
  respondToSquadJoinRequest: (...args: unknown[]) => mockRespondJoinReq(...args),
  updateSquadDiscoverability: (...args: unknown[]) => mockUpdateDiscoverability(...args),
}));

vi.mock('@/i18n', () => ({
  t: (key: string, params?: Record<string, string | number>) => {
    if (key === 'companionsV1.browseSquadMeta') {
      return `Level ${params?.level} · ${params?.members} members · ${params?.activity}`;
    }
    return key;
  },
}));

import { SquadBrowseViewV1, SquadJoinRequestsSheetV1 } from './SquadBrowseV1';

describe('SquadBrowseV1 (Screens 149, 150, 151)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchDiscoverableSquads.mockResolvedValue([
      {
        id: 'sq-1',
        name: 'Dawn Patrol',
        companion_id: 'ember',
        companion_name: 'Ember',
        level: 6,
        xp_total: 520,
        created_at: '2026-10-01T00:00:00Z',
        browse_goal: 'cut',
        browse_time: 'morning',
        browse_languages: ['English'],
        browse_bio: 'Early crew',
        member_count: 4,
        member_cap: 10,
        activity_label: 'Very active',
        has_pending_request: false,
      },
    ]);
    mockRequestToJoin.mockResolvedValue({ status: 'pending', request_id: 'req-1' });
    mockFetchJoinInbox.mockResolvedValue({
      room_id: 'sq-1',
      is_discoverable: true,
      browse_goal: 'cut',
      browse_time: 'morning',
      browse_languages: ['English'],
      browse_bio: 'Early crew',
      requests: [
        {
          id: 'req-1',
          user_id: 'u-9',
          nickname: 'Rohan',
          goal_band: 'cut',
          preferred_time: 'morning',
          age_band: '25-30',
          created_at: '2026-11-01T00:00:00Z',
        },
      ],
    });
    mockRespondJoinReq.mockResolvedValue({ status: 'accepted', room_id: 'sq-1' });
    mockUpdateDiscoverability.mockResolvedValue({ room_id: 'sq-1', is_discoverable: true });
  });

  it('lets users browse discoverable squads, open preview sheet 150, and request to join', async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(<SquadBrowseViewV1 />);
    });

    const text = JSON.stringify(renderer.toJSON());
    expect(text).toContain('Dawn Patrol');
    expect(text).toContain('Level 6 · 4 members · Very active');

    act(() => {
      renderer.root.findByProps({ testID: 'browse-squad-card-sq-1' }).props.onPress();
    });
    expect(renderer.root.findByProps({ testID: 'squad-browse-preview-sheet' })).toBeTruthy();

    await act(async () => {
      renderer.root.findByProps({ testID: 'btn-squad-preview-request-join' }).props.onPress();
    });
    expect(mockRequestToJoin).toHaveBeenCalledWith('sq-1');
  });

  it('lets squad owner configure listing and approve pending join requests (Screen 151)', async () => {
    const onUpdated = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <SquadJoinRequestsSheetV1 visible roomId="sq-1" onClose={vi.fn()} onUpdated={onUpdated} />,
      );
    });

    expect(JSON.stringify(renderer.toJSON())).toContain('Rohan');
    await act(async () => {
      renderer.root.findByProps({ testID: 'btn-approve-req-req-1' }).props.onPress();
    });
    expect(mockRespondJoinReq).toHaveBeenCalledWith('req-1', true);
    expect(onUpdated).toHaveBeenCalled();
  });
});
