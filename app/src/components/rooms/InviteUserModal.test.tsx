import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { it, expect, vi, afterEach } from 'vitest';
import { InviteUserModal } from './InviteUserModal';

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  View: 'View',
  StyleSheet: { create: (value: unknown) => value },
}));
vi.mock('@calipartner/ui', () => ({ Avatar: 'Avatar' }));
vi.mock('@calipartner/ui/v1', async () => ({
  ...(await import('../../../../packages/ui/src/v1/theme')),
  Input: 'Input',
  Text: 'Text',
  Sheet: 'Sheet',
  CloseIcon: 'CloseIcon',
  IconButton: 'IconButton',
}));

const people = Array.from({ length: 5 }, (_, i) => ({
  id: 'p' + i,
  username: 'trail_' + i,
  nickname: 'Friend ' + i,
  avatar_url: null,
  is_public: false,
  training_style: '',
  bio: '',
  instagram_handle: '',
  website_url: '',
}));
const props = () => ({
  roomId: 'room',
  visible: true,
  members: ['trail_0'],
  pending: ['trail_1'],
  loading: false,
  error: false,
  hostOnly: false,
  onRetry: vi.fn(),
  onClose: vi.fn(),
  onSearchUsers: vi.fn().mockResolvedValue([]),
  onSendInvitation: vi.fn(),
});
let tree: ReactTestRenderer;
const byId = (testID: string) => tree.root.findByProps({ testID }).props;
afterEach(async () => {
  await act(async () => tree?.unmount());
  vi.useRealTimers();
});

it('searches by handle, omits current members and waits for a confirmed invitation', async () => {
  const settings = props();
  vi.useFakeTimers();
  settings.onSearchUsers.mockResolvedValue(people);
  settings.onSendInvitation.mockResolvedValueOnce(null).mockResolvedValueOnce({
    room_id: 'room',
    request_id: 'invitation',
    recipient_id: 'p4',
    status: 'pending',
  });
  await act(async () => {
    tree = create(<InviteUserModal {...settings} />);
  });
  expect(settings.onSearchUsers).not.toHaveBeenCalled();
  await act(async () => {
    byId('input-search-username').onChangeText('@trail_');
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(320);
  });
  expect(tree.root.findAllByProps({ testID: 'btn-invite-user-trail_0' })).toHaveLength(0);
  expect(byId('btn-invite-user-trail_1').disabled).toBe(true);
  expect(settings.onSearchUsers).toHaveBeenCalledWith('trail_');
  expect(settings.onSendInvitation).not.toHaveBeenCalled();
  const invite = () => byId('btn-invite-user-trail_4').onPress();
  await act(async () => {
    invite();
    invite();
  });
  expect(settings.onSendInvitation).toHaveBeenCalledOnce();
  expect(settings.onSendInvitation).toHaveBeenCalledWith('room', 'trail_4');
  expect(byId('squad-invite-error')).toBeDefined();
  expect(byId('btn-invite-user-trail_4').disabled).toBe(false);
  await act(async () => {
    invite();
  });
  expect(byId('btn-invite-user-trail_4').disabled).toBe(true);
});

it('deduplicates username matches once and clears old search results', async () => {
  vi.useFakeTimers();
  const settings = props();
  settings.onSearchUsers.mockResolvedValue([
    people[2],
    { username: 'trail_new', nickname: 'New person', avatar_url: null },
  ]);
  await act(async () => {
    tree = create(<InviteUserModal {...settings} />);
  });
  const search = async (q: string) => {
    await act(async () => {
      byId('input-search-username').onChangeText(q);
    });
  };
  await search(' @Trail_ ');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(320);
  });
  expect(settings.onSearchUsers).toHaveBeenCalledWith('trail_');
  expect(tree.root.findAllByProps({ testID: 'btn-invite-user-trail_2' })).toHaveLength(1);
  expect(byId('btn-invite-user-trail_new')).toBeDefined();
  await search('x');
  expect(tree.root.findAllByProps({ testID: 'btn-invite-user-trail_new' })).toHaveLength(0);
  await act(async () => {
    tree.update(<InviteUserModal {...settings} hostOnly />);
  });
  expect(tree.root.findAllByProps({ testID: 'btn-invite-user-trail_4' })).toHaveLength(0);
});
