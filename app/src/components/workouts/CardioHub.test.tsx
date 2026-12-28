import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({ os: 'android' as 'android' | 'ios' | 'web', direct: false }));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return env.os;
    },
  },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  View: 'View',
  StyleSheet: { create: (value: unknown) => value },
}));
vi.mock('@/lib/directApk', () => ({
  isDirectApk: () => env.direct,
}));
vi.mock('@calipartner/ui', async () => ({
  Button: (await import('@/test/ButtonStub')).ButtonStub,
  ...(await import('../../../../packages/ui/src/tokens')),
  Text: 'Text',
  NavigationIcon: 'NavigationIcon',
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));

import { CardioHub } from './CardioHub';

beforeEach(() => {
  env.os = 'android';
  env.direct = false;
});

it('enables cycling, running, and steps on Play Store and App Store builds', async () => {
  for (const os of ['android', 'ios'] as const) {
    env.os = os;
    env.direct = false;
    const select = vi.fn();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<CardioHub onSelect={select} onBack={vi.fn()} />);
    });
    expect(tree.root.findAllByProps({ testID: 'cardio-launch-notice' })).toHaveLength(0);
    for (const flow of ['cycling', 'running', 'steps']) {
      const item = tree.root.findByProps({ testID: `cardio-${flow}` });
      expect(item.props.disabled).toBe(false);
    }
    await act(async () => tree.root.findByProps({ testID: 'cardio-running' }).props.onPress());
    expect(select).toHaveBeenCalledWith('running');
    await act(async () => tree.unmount());
  }
});

it('keeps cycling, running, and steps disabled on direct APK and web builds', async () => {
  for (const scenario of [
    { os: 'android' as const, direct: true },
    { os: 'web' as const, direct: false },
  ]) {
    env.os = scenario.os;
    env.direct = scenario.direct;
    const select = vi.fn();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<CardioHub onSelect={select} onBack={vi.fn()} />);
    });
    expect(tree.root.findByProps({ testID: 'cardio-launch-notice' })).toBeDefined();
    for (const flow of ['cycling', 'running', 'steps']) {
      const item = tree.root.findByProps({ testID: `cardio-${flow}` });
      expect(item.props.disabled).toBe(true);
    }
    await act(async () => tree.unmount());
  }
});
