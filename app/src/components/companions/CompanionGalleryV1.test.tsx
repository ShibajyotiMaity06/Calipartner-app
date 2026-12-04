import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockUseCompanion = vi.fn();
const mockPrefetch = vi.fn().mockResolvedValue({});

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (v: unknown) => v },
  View: 'View',
}));

vi.mock('expo-router', () => ({
  useRouter: () => ({ back: vi.fn(), canGoBack: () => true, replace: vi.fn() }),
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
    ChevronLeftIcon: 'ChevronLeftIcon',
    CloseIcon: 'CloseIcon',
    IconButton: passThrough('IconButton'),
    PrimaryButton: passThrough('PrimaryButton'),
    ScreenWrapper: passThrough('ScreenWrapper'),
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
    colors: { textHi: '#FFF', textLo: '#AAA', textMid: '#CCC', apricot: '#F4B67D', s2: '#241E18' },
    layout: { screenX: 20 },
    radius: { full: 99, md: 16 },
    space: { xs: 4, sm: 8, md: 14, lg: 20, xl: 32 },
  };
});

vi.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => ({ hasActiveAccess: false }),
}));

vi.mock('@/hooks/useCompanion', () => ({
  useCompanion: () => mockUseCompanion(),
}));

vi.mock('@/i18n', () => ({
  getLocale: () => 'en-IN',
  t: (key: string, params?: Record<string, string | number>) => {
    if (key === 'companionsV1.unlockCta') return `Unlock ${params?.name} · ${params?.price}`;
    if (key === 'companionsV1.previewTitle') return `Meet ${params?.name}`;
    return key;
  },
}));

vi.mock('@/services/companionAssets', () => ({
  COMPANION_MANIFEST: {
    version: 1,
    characters: {
      ember: { shortDesc: 'Ember desc' },
      marlo: { shortDesc: 'Marlo desc' },
      bean: { shortDesc: 'Bean desc' },
    },
  },
}));

vi.mock('@/services/companionService', () => ({
  prefetchCompanionAssets: (...args: unknown[]) => mockPrefetch(...args),
}));

vi.mock('./Companion', () => ({
  Companion: 'Companion',
}));

import { CompanionGalleryV1 } from './CompanionGalleryV1';

describe('CompanionGalleryV1 (Screens 152 & 153)', () => {
  const selectCompanion = vi.fn().mockResolvedValue(undefined);
  const setShowCompanion = vi.fn().mockResolvedValue(undefined);
  const purchaseCompanion = vi.fn().mockResolvedValue('paid');
  const restoreCompanions = vi.fn().mockResolvedValue({ unlockedCompanions: ['ember', 'bean'] });

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseCompanion.mockReturnValue({
      selectedCompanion: 'ember',
      showCompanion: true,
      unlockedCompanions: ['ember'],
      loading: false,
      error: null,
      selectCompanion,
      setShowCompanion,
      purchaseCompanion,
      restoreCompanions,
      refreshCompanions: vi.fn(),
    });
  });

  it('lists Ember (Owned), Marlo & Bean at INR 199 and opens Bean preview sheet with state tabs', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<CompanionGalleryV1 />);
    });

    const allText = JSON.stringify(renderer.toJSON());
    expect(allText).toContain('Ember');
    expect(allText).toContain('Marlo');
    expect(allText).toContain('Bean');
    expect(allText).toContain('₹199');
    expect(allText).not.toContain('₹99');

    act(() => {
      renderer.root.findByProps({ testID: 'companion-card-bean' }).props.onPress();
    });

    expect(mockPrefetch).toHaveBeenCalledWith('bean', { preview: true });
    expect(renderer.root.findByProps({ testID: 'companion-preview-sheet' })).toBeTruthy();
    const sheetText = JSON.stringify(renderer.toJSON());
    expect(sheetText).toContain('Meet Bean');
    expect(sheetText).toContain('Unlock Bean · ₹199');

    // Toggle steps state inside preview sheet
    act(() => {
      renderer.root.findByProps({ testID: 'seg-steps' }).props.onPress();
    });
    expect(renderer.root.findByProps({ testID: 'companion-preview-player' }).props.state).toBe(
      'steps',
    );
  });
});
