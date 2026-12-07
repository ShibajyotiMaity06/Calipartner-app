import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
    visible ? React.createElement('Modal', null, children) : null,
  Pressable: 'Pressable',
  StyleSheet: { create: <T,>(s: T) => s },
  View: 'View',
}));

vi.mock('@calipartner/ui/theme', () => ({
  useTheme: () => ({
    colors: {
      bg0: '#0E0B08',
      s1: '#1A1511',
      hairline: '#3A3228',
      textHi: '#F7F0E7',
      textMid: '#C9BCAC',
      apricot: '#F4B67D',
      danger: '#F65C58',
      onDanger: '#1C1109',
    },
  }),
}));

vi.mock('@calipartner/ui', () => ({
  Button: 'Button',
  radius: { sheet: 24, button: 999 },
  space: { 1: 4, 2: 8, 3: 12, 5: 20, 7: 32 },
  Text: 'Text',
}));

vi.mock('@/lib/sound', () => ({
  playClickSound: vi.fn(),
}));

import { SignOutSheet } from './SignOutSheet';

let tree: ReactTestRenderer | undefined;

afterEach(async () => {
  if (tree) {
    await act(async () => {
      tree?.unmount();
    });
    tree = undefined;
  }
});

describe('SignOutSheet', () => {
  it('renders side-by-side apricot-bordered transparent Cancel and destructiveFill Sign Out buttons', async () => {
    const onClose = vi.fn();
    const onConfirmSignOut = vi.fn();

    await act(async () => {
      tree = create(<SignOutSheet visible onClose={onClose} onConfirmSignOut={onConfirmSignOut} />);
    });

    const cancelBtn = tree!.root.findByProps({ testID: 'btn-cancel-sign-out' });
    const signOutBtn = tree!.root.findByProps({ testID: 'btn-confirm-sign-out' });

    const cancelStyle = Object.assign(
      {},
      ...(cancelBtn.props.style({ pressed: false }) as Array<Record<string, unknown>>),
    );
    expect(cancelStyle.borderColor).toBe('#F4B67D');
    expect(cancelStyle.backgroundColor).toBe('transparent');
    expect(cancelStyle.flex).toBe(1);

    expect(signOutBtn.props.variant).toBe('destructiveFill');
    expect(cancelBtn.parent?.props.style).toEqual(
      expect.objectContaining({ flexDirection: 'row' }),
    );

    await act(async () => {
      cancelBtn.props.onPress();
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    await act(async () => {
      await signOutBtn.props.onPress();
    });
    expect(onConfirmSignOut).toHaveBeenCalledTimes(1);
  });
});
