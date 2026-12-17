import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocialProfile } from '@calipartner/core';
const api = vi.hoisted(() => ({
  load: vi.fn(),
  block: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('@/db', () => ({ getDb: async () => ({}) }));
vi.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: api.rpc }) }));
vi.mock('@/services/foodService', () => ({ generateClientUuid: () => 'uuid' }));
vi.mock('@/services/requestInboxEvents', () => ({ invalidateRequestInboxes: vi.fn() }));
vi.mock('@/services/socialProfileService', () => ({
  blockSocialProfile: api.block,
}));
vi.mock('@/hooks/useBrowserModalBack', () => ({ useBrowserModalBack: vi.fn() }));
vi.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  StyleSheet: { create: (s: unknown) => s },
  Modal: 'Modal',
  ScrollView: 'ScrollView',
  Linking: { openURL: vi.fn(async () => {}) },
}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('expo-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@calipartner/ui/v1', async () => ({
  ...(await import('../../../../packages/ui/src/v1/theme')),
  Text: 'Label',
  FlagIcon: 'Flag',
  LockIcon: 'Lock',
  TrashIcon: 'Trash',
  AvatarRing: 'AvatarRing',
  IconButton: 'IconButton',
  CloseIcon: 'CloseIcon',
}));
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
};
beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
describe('social profile controls', () => {
  it('confirms block or host removal separately and offers neither on self', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const blocked = vi.fn();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <MemberControls id="person" name="Ari" onBlocked={blocked} onRemoveMember={remove} />,
      );
    });
    const press = async (testID: string) =>
      act(async () => {
        await tree.root.findByProps({ testID }).props.onPress();
      });
    await press('member-remove');
    expect(remove).not.toHaveBeenCalled();
    await press('member-confirm');
    expect(remove).toHaveBeenCalledOnce();
    await press('member-block');
    await press('member-confirm');
    expect(api.block).toHaveBeenCalledWith({}, 'owner', 'person');
    expect(blocked).toHaveBeenCalledOnce();
    await act(async () => {
      tree.update(<MemberControls id="owner" name="Ari" onBlocked={blocked} />);
    });
    expect(tree.toJSON()).toBeNull();
    await act(async () => tree.unmount());
  });
  it('retries reports with the same target, content and ID until acknowledged', async () => {
    let tree!: ReactTestRenderer;
    api.rpc
      .mockResolvedValueOnce({ error: 'offline' })
      .mockResolvedValueOnce({ data: { status: 'reported', report_id: 'uuid' } });
    await act(async () => {
      tree = create(<MemberControls id={person.id} name={person.nickname} onBlocked={vi.fn()} />);
    });
    const find = (testID: string) => tree.root.findByProps({ testID });
    await act(async () => find('member-report').props.onPress());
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
