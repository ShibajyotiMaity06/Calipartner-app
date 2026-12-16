import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocialProfile } from '@calipartner/core';
import { HiddenMetric } from '@calipartner/ui';
const api = vi.hoisted(() => ({
  load: vi.fn(),
  respond: vi.fn(),
  send: vi.fn(),
  block: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('@/db', () => ({ getDb: async () => ({}) }));
vi.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: api.rpc }) }));
vi.mock('@/services/foodService', () => ({ generateClientUuid: () => 'uuid' }));
vi.mock('@/services/requestInboxEvents', () => ({ invalidateRequestInboxes: vi.fn() }));
vi.mock('@/services/friendsService', () => ({
  loadSocialProfile: api.load,
  respondFriendRequest: api.respond,
  sendFriendRequest: api.send,
  blockSocialProfile: api.block,
}));
vi.mock('@/hooks/useBrowserModalBack', () => ({ useBrowserModalBack: vi.fn() }));
vi.mock('./FriendProgress', () => ({ FriendProgress: 'FriendProgress' }));
vi.mock('react-native', () => ({
  View: 'View',
  Modal: 'Modal',
  ScrollView: 'ScrollView',
  Linking: { openURL: vi.fn(async () => {}) },
}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('@calipartner/ui', () => ({
  Avatar: 'Avatar',
  Sheet: 'Sheet',
  space: { 2: 8, 3: 12, 4: 16 },
  Button: 'Button',
  HiddenMetric: 'HiddenMetric',
  Text: 'Text',
  SwitchRow: 'SwitchRow',
  SegmentedControl: 'SegmentedControl',
  useTheme: () => ({ colors: { bg0: 'background', danger: 'danger' } }),
}));
vi.mock('@/components/onboarding/PlanPrimitives', () => ({
  PlanTextField: 'TextInput',
  planStyles: { reviewContent: {} },
}));
vi.mock('@/hooks/useTargets', () => ({
  useTargets: () => ({ currentGoalProfile: null }),
}));
import { MemberControls } from './MemberControls';
import { PublicSocialProfile } from './PublicSocialProfile';
import { SocialProfileEditor } from './SocialProfileEditor';

const person: SocialProfile = {
  id: 'person',
  username: 'ari_fit',
  nickname: 'Ari',
  avatar_url: null,
  bio: 'Private bio',
  training_style: 'Private routine',
  instagram_handle: 'private_handle',
  website_url: 'https://example.com/private',
  is_public: false,
  relationship: 'none',
  request_id: null,
};
beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
describe('social profile controls', () => {
  it('renders a lock instead of private social fields and replaces exhausted sends with an upgrade', async () => {
    const send = api.send;
    const upgrade = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <PublicSocialProfile profile={person} limitReached onClose={vi.fn()} onUpgrade={upgrade} />,
      );
    });
    const content = JSON.stringify(renderer.toJSON());
    expect(content).not.toContain(person.bio);
    expect(content).not.toContain(person.training_style);
    expect(content).not.toContain(person.website_url);
    expect(renderer.root.findAllByType(HiddenMetric)).toHaveLength(1);
    expect(renderer.root.findAllByProps({ testID: 'send-friend-request' })).toHaveLength(0);
    await act(async () =>
      renderer.root.findByProps({ testID: 'upgrade-friend-limit' }).props.onPress(),
    );
    expect(upgrade).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
    await act(async () => renderer.unmount());
  });
  it('shows incoming consent controls even with an exhausted sender allowance and disables responses while a request is in progress', async () => {
    let acknowledge!: () => void;
    api.respond.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          acknowledge = resolve;
        }),
    );
    const props = {
      profile: {
        ...person,
        is_public: true,
        relationship: 'incoming' as const,
        request_id: 'request',
      },
      limitReached: true,
      onClose: vi.fn(),
      onUpgrade: vi.fn(),
    };
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(<PublicSocialProfile {...props} />);
    });
    expect(JSON.stringify(renderer.toJSON())).toContain(person.bio);
    expect(renderer.root.findAllByProps({ testID: 'upgrade-friend-limit' })).toHaveLength(0);
    await act(async () =>
      renderer.root.findByProps({ testID: 'accept-friend-request' }).props.onPress(),
    );
    expect(api.respond).toHaveBeenCalledWith({}, 'owner', 'request', 'accept');
    expect(renderer.root.findByProps({ testID: 'accept-friend-request' }).props.disabled).toBe(
      true,
    );
    expect(renderer.root.findByProps({ testID: 'decline-friend-request' }).props.disabled).toBe(
      true,
    );
    api.load.mockResolvedValueOnce({
      data: { ...person, relationship: 'friends', request_id: 'request' },
    });
    await act(async () => acknowledge());
    expect(renderer.root.findByProps({ testID: 'remove-friend-person' })).toBeDefined();
    await act(async () => renderer.unmount());
  });
  it('shows friend and host actions separately, with no actions on self and no stale permissions after switching people', async () => {
    let tree!: ReactTestRenderer;
    const props = { id: 'person', name: 'Ari', onBlocked: vi.fn(), onRemoveMember: vi.fn() };
    api.load.mockResolvedValueOnce({
      data: { ...person, relationship: 'friends', request_id: 'accepted' },
    });
    await act(async () => {
      tree = create(<MemberControls {...props} />);
    });
    const find = (testID: string) => tree.root.findAllByProps({ testID });
    expect(find('remove-friend-person')).toHaveLength(1);
    expect(find('squad-friend-person')).toHaveLength(1);
    expect(find('block-friend-person')).toHaveLength(1);
    expect(find('report-social-profile')).toHaveLength(1);
    expect(tree.root.findAllByProps({ friend: 'person' })).toHaveLength(1);
    await act(async () => find('squad-friend-person')[0]!.props.onPress());
    expect(props.onRemoveMember).not.toHaveBeenCalled();
    await act(async () => find('confirm-friend-action')[0]!.props.onPress());
    expect(props.onRemoveMember).toHaveBeenCalledOnce();
    api.load.mockRejectedValueOnce(Error('PROFILE_UNAVAILABLE'));
    await act(async () =>
      tree.update(<MemberControls id="other" name="Other" onBlocked={vi.fn()} />),
    );
    expect(tree.root.findAllByProps({ friend: 'person' })).toHaveLength(0);
    expect(find('squad-friend-other')).toHaveLength(0);
    expect(find('remove-friend-other')).toHaveLength(0);
    expect(find('block-friend-other')).toHaveLength(1);
    expect(find('report-social-profile')).toHaveLength(1);
    await act(async () => tree.update(<MemberControls {...props} id="owner" />));
    expect(tree.toJSON()).toBeNull();
    await act(async () => tree.unmount());
  });
  it('retries reports with the same target, content and ID until acknowledged', async () => {
    let tree!: ReactTestRenderer;
    api.rpc
      .mockResolvedValueOnce({ error: 'offline' })
      .mockResolvedValueOnce({ data: { status: 'reported', report_id: 'uuid' } });
    await act(async () => {
      tree = create(
        <MemberControls
          id={person.id}
          name={person.nickname}
          profile={person}
          onBlocked={vi.fn()}
        />,
      );
    });
    const find = (testID: string) => tree.root.findByProps({ testID });
    await act(async () => find('report-social-profile').props.onPress());
    expect(find('submit-social-report').props.disabled).toBe(true);
    await act(async () => find('social-report-reason').props.onChangeText('Spam'));
    await act(async () => find('submit-social-report').props.onPress());
    expect(find('social-report-reason').props.editable).toBe(false);
    await act(async () => find('submit-social-report').props.onPress());
    expect(api.rpc.mock.calls[0]).toEqual([
      'report_social_profile',
      {
        p_actor_id: 'owner',
        p_target_id: 'person',
        p_reason: 'Spam',
        p_details: null,
        p_report_id: 'uuid',
      },
    ]);
    expect(api.rpc.mock.calls[1]).toEqual(api.rpc.mock.calls[0]);
    expect(JSON.stringify(tree.toJSON())).toContain('Report sent.');
    await act(async () => tree.unmount());
  });
  it('offers bio and bulk/cut without contact links, preserves explicit sharing and reports failed saves', async () => {
    const save = vi.fn(async () => false);
    const close = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <SocialProfileEditor profile={person} busy={false} onClose={close} onSave={save} />,
      );
    });
    expect(renderer.root.findByProps({ testID: 'social-sharing' }).props.value).toBe(false);
    expect(renderer.root.findAllByProps({ testID: 'social-website' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ testID: 'social-instagram' })).toHaveLength(1);
    await act(async () =>
      renderer.root.findByProps({ testID: 'social-goal' }).props.onChange('bulk'),
    );
    await act(async () =>
      renderer.root.findByProps({ testID: 'social-sharing' }).props.onValueChange(true),
    );
    await act(async () =>
      renderer.root.findByProps({ testID: 'save-social-profile' }).props.onPress(),
    );
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        is_public: true,
        training_style: 'bulk',
        website_url: '',
        instagram_handle: 'private_handle',
      }),
    );
    expect(close).not.toHaveBeenCalled();
    save.mockResolvedValue(true);
    await act(async () =>
      renderer.root.findByProps({ testID: 'save-social-profile' }).props.onPress(),
    );
    expect(close).toHaveBeenCalledOnce();
    await act(async () => renderer.unmount());
  });
});
