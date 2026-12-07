vi.mock('@calipartner/ui', async () => ({
  Button: (await import('@/test/ButtonStub')).ButtonStub,
  Text: 'Text',
  type: { body: {} },
  SegmentedControl: (await import('@/test/SegmentedControlStub')).SegmentedControlStub,
}));
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import type { RoomRequestWithDetails } from '@/types/rooms';

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Modal: 'Modal',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
  FlatList: (props: {
    data: unknown[];
    renderItem: (info: { item: unknown }) => React.ReactNode;
  }) =>
    React.createElement(
      'View',
      {},
      props.data.map((item, index) =>
        React.createElement(React.Fragment, { key: index }, props.renderItem({ item })),
      ),
    ),
  StyleSheet: { create: (value: unknown) => value },
}));
vi.mock('@/components/friends/FriendRequests', () => ({ FriendRequests: 'FriendRequests' }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
vi.mock('@/theme/tokens', () => ({ fontSize: {}, radius: {}, spacing: {} }));
vi.mock('@/theme/useTheme', () => ({ useTheme: () => ({ colors: {} }) }));
import { RequestsInboxModal } from './RequestsInboxModal';

describe('free room invitations', () => {
  it('accepts an invitation without opening a subscription screen', async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    const respond = vi.fn(async () => {});
    const paywall = vi.fn();
    let renderer!: ReactTestRenderer;
    const invitation: RoomRequestWithDetails = {
      id: 'invite',
      room_id: 'room',
      sender_id: 'host',
      recipient_id: 'free',
      type: 'invitation',
      status: 'pending',
      expires_at: '2099-01-01',
      created_at: '2026-10-24',
      sender_profile: {
        id: 'host',
        username: 'host_handle',
        nickname: 'Host name',
        avatar_url: null,
      },
    };
    await act(async () => {
      renderer = create(
        <RequestsInboxModal
          visible
          incoming={[invitation]}
          outgoing={[]}
          onClose={vi.fn()}
          onRespond={respond}
          onCancel={vi.fn()}
          onOpenPaywall={paywall}
        />,
      );
    });
    await act(async () => {
      await renderer.root.findByProps({ testID: 'btn-accept-req-invite' }).props.onPress();
    });
    expect(respond).toHaveBeenCalledWith('invite', true);
    expect(
      renderer.root.findByProps({ testID: 'btn-accept-req-invite' }).props.accessibilityLabel,
    ).toBe('Accept request from Host name');
    expect(paywall).not.toHaveBeenCalled();
    await act(async () => renderer.unmount());
  });

  it('shows incoming and outgoing ownership transfers and invokes accept and decline handlers', async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    const onAcceptTransfer = vi.fn();
    const onDeclineTransfer = vi.fn(async () => {});
    let renderer!: ReactTestRenderer;
    const incomingTransfer = {
      id: 'transfer-in-1',
      room_id: 'room-1',
      room_name: 'Our pair',
      from_user_id: 'dipak-1',
      from_name: 'Dipak',
      to_user_id: 'naveen-1',
      to_name: 'Naveen',
      direction: 'incoming' as const,
      status: 'pending',
      created_at: '2026-12-07T13:57:20Z',
    };
    const outgoingTransfer = {
      id: 'transfer-out-1',
      room_id: 'room-2',
      room_name: 'Morning crew',
      from_user_id: 'naveen-1',
      from_name: 'Naveen',
      to_user_id: 'pav-1',
      to_name: 'Pav',
      direction: 'outgoing' as const,
      status: 'pending',
      created_at: '2026-12-07T14:00:00Z',
    };

    await act(async () => {
      renderer = create(
        <RequestsInboxModal
          visible
          incoming={[]}
          outgoing={[]}
          incomingTransfers={[incomingTransfer]}
          outgoingTransfers={[outgoingTransfer]}
          onClose={vi.fn()}
          onRespond={vi.fn(async () => {})}
          onCancel={vi.fn(async () => {})}
          onAcceptTransfer={onAcceptTransfer}
          onDeclineTransfer={onDeclineTransfer}
          onOpenPaywall={vi.fn()}
        />,
      );
    });

    expect(
      renderer.root.findByProps({ testID: 'card-incoming-transfer-transfer-in-1' }),
    ).toBeTruthy();

    await act(async () => {
      await renderer.root
        .findByProps({ testID: 'btn-accept-transfer-inbox-transfer-in-1' })
        .props.onPress();
    });
    expect(onAcceptTransfer).toHaveBeenCalledWith('room-1');

    await act(async () => {
      await renderer.root
        .findByProps({ testID: 'btn-decline-transfer-inbox-transfer-in-1' })
        .props.onPress();
    });
    expect(onDeclineTransfer).toHaveBeenCalledWith('room-1');

    await act(async () => {
      renderer.root.findByProps({ testID: 'tab-inbox-outgoing' }).props.onPress();
    });
    expect(
      renderer.root.findByProps({ testID: 'card-outgoing-transfer-transfer-out-1' }),
    ).toBeTruthy();

    await act(async () => renderer.unmount());
  });
});
