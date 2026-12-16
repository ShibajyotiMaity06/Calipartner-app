import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { FriendProgress } from './FriendProgress';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('@/services/foodService', () => ({ generateClientUuid: () => 'revision' }));
vi.mock('react-native', () => ({
  View: 'View',
  AppState: { addEventListener: () => ({ remove: vi.fn() }) },
}));
vi.mock('@calipartner/ui/v1', () => ({ Switch: 'Switch', layout: { navRowHeight: 44 } }));
vi.mock('@calipartner/ui', () => ({
  Button: 'Button',
  Text: 'Text',
  Card: 'Card',
  HiddenMetric: 'HiddenMetric',
  space: { 2: 2, 3: 3 },
}));
it('keeps friend permissions directional and retries with the same revision after a lost response', async () => {
  rpc
    .mockResolvedValueOnce({
      data: {
        fields: [],
        revision: null,
        request: 'accepted',
        progress: { steps: 9876 },
        date: '2026-12-14',
      },
    })
    .mockResolvedValueOnce({ error: 'offline' })
    .mockResolvedValueOnce({ data: 'revision' });
  let view!: ReactTestRenderer;
  await act(async () => {
    view = create(<FriendProgress friend="trainer" name="Sam" />);
  });
  const find = (testID: string) => view.root.findByProps({ testID });
  expect(view.root.findAllByProps({ label: 'Latest weight is private' })).toHaveLength(1);
  expect(find('share-steps').props.value).toBe(false);
  await act(async () => find('share-workouts').props.onValueChange(true));
  await act(async () => find('save-friend-sharing').props.onPress());
  expect(find('save-friend-sharing').props.label).toBe('Try again');
  await act(async () => find('save-friend-sharing').props.onPress());
  expect(rpc.mock.calls[1]).toEqual([
    'set_friend_progress',
    {
      p_friend: 'trainer',
      p_request: 'accepted',
      p_fields: ['workouts'],
      p_revision: 'revision',
      p_previous: null,
    },
  ]);
  expect(rpc.mock.calls[1]).toEqual(rpc.mock.calls[2]);
  expect(find('save-friend-sharing').props.disabled).toBe(true);
  await act(async () => view.unmount());
});
