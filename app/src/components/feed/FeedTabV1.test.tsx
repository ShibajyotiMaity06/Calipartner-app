import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(),
  clipboardSet: vi.fn().mockResolvedValue(undefined),
  feedList: vi.fn(),
  feedLike: vi.fn(),
  feedMedia: vi.fn().mockResolvedValue(null),
  feedCompare: vi.fn(),
  feedRemove: vi.fn().mockResolvedValue(true),
  feedBlock: vi.fn().mockResolvedValue(true),
  feedReport: vi.fn().mockResolvedValue(true),
}));

vi.mock('react-native', () => {
  const AnimatedValue = class {
    constructor(public value: number) {}
    interpolate(config: { outputRange: number[] }) {
      return config.outputRange[0];
    }
  };
  return {
    ActivityIndicator: 'ActivityIndicator',
    Animated: {
      Value: AnimatedValue,
      View: ({ children, ...rest }: Record<string, unknown>) =>
        React.createElement('AnimatedView', rest, children as React.ReactNode),
      FlatList: ({
        data,
        renderItem,
        ListHeaderComponent,
        ListEmptyComponent,
        ...rest
      }: {
        data: Array<{ id?: string }>;
        renderItem: (info: { item: unknown; index: number }) => React.ReactNode;
        ListHeaderComponent?: React.ReactNode;
        ListEmptyComponent?: React.ReactNode;
        [k: string]: unknown;
      }) =>
        React.createElement(
          'AnimatedFlatList',
          rest,
          ListHeaderComponent,
          Array.isArray(data) && data.length > 0
            ? data.map((item, index) => renderItem({ item, index }))
            : ListEmptyComponent,
        ),
      event: () => vi.fn(),
    },
    FlatList: 'FlatList',
    Image: 'Image',
    Platform: { OS: 'ios', select: (opts: Record<string, unknown>) => opts?.ios },
    Pressable: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement(
        'Pressable',
        rest,
        typeof children === 'function'
          ? children({ pressed: false })
          : (children as React.ReactNode),
      ),
    Share: { share: vi.fn().mockResolvedValue(undefined) },
    StyleSheet: {
      create: <T,>(styles: T) => styles,
      flatten: (s: unknown) => s,
    },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1, scale: 2 }),
    View: 'View',
  };
});

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 16, left: 0, right: 0 }),
}));

vi.mock('expo-clipboard', () => ({
  setStringAsync: mocks.clipboardSet,
}));

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: mocks.routerPush, replace: vi.fn(), canGoBack: () => false }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    React.useEffect(() => {
      const cleanup = cb();
      return typeof cleanup === 'function' ? cleanup : undefined;
    }, [cb]);
  },
  useScrollToTop: vi.fn(),
}));

vi.mock('expo-video', () => ({
  VideoView: 'VideoView',
  useVideoPlayer: vi.fn(() => ({
    pause: vi.fn(),
    addListener: vi.fn(() => ({ remove: vi.fn() })),
  })),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-me', email: 'priya@example.com' },
    profile: { nickname: 'Priya', username: 'priya' },
    isLoading: false,
  }),
}));

vi.mock('@/services/foodService', () => ({
  generateClientUuid: () => '44444444-4444-4444-8444-444444444444',
}));

vi.mock('@/services/feedLinks', () => ({
  feedPostLink: (id: string) => `calipartner://feed/post/${id}`,
}));

vi.mock('@/services/feedService', () => ({
  feedApi: {
    list: mocks.feedList,
    like: mocks.feedLike,
    media: mocks.feedMedia,
    compare: mocks.feedCompare,
    remove: mocks.feedRemove,
    block: mocks.feedBlock,
    report: mocks.feedReport,
  },
}));

vi.mock('@calipartner/ui', () => ({
  TAB_BAR_INSET: 12,
  getTabBarHeight: () => 64,
}));

vi.mock('@calipartner/ui/v1', async () => {
  const theme = await import('../../../../packages/ui/src/v1/theme');
  return {
    ...theme,
    ArrowRightIcon: 'ArrowRightIcon',
    Badge: ({ label, ...rest }: Record<string, unknown>) =>
      React.createElement('Badge', rest, label as React.ReactNode),
    Card: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Card', rest, children as React.ReactNode),
    ChatBubbleIcon: 'ChatBubbleIcon',
    ChevronLeftIcon: 'ChevronLeftIcon',
    CloseIcon: 'CloseIcon',
    DumbbellIcon: 'DumbbellIcon',
    FeedImageIcon: 'FeedImageIcon',
    FlagIcon: 'FlagIcon',
    HeartIcon: 'HeartIcon',
    LinkButton: ({ title, onPress, ...rest }: Record<string, unknown>) =>
      React.createElement(
        'Pressable',
        { onPress, ...rest },
        React.createElement('Text', {}, title as React.ReactNode),
      ),
    LockIcon: 'LockIcon',
    MoreDotsIcon: 'MoreDotsIcon',
    PrimaryButton: ({ title, onPress, ...rest }: Record<string, unknown>) =>
      React.createElement(
        'Pressable',
        { onPress, ...rest },
        React.createElement('Text', {}, title as React.ReactNode),
      ),
    SecondaryButton: ({ title, onPress, ...rest }: Record<string, unknown>) =>
      React.createElement(
        'Pressable',
        { onPress, ...rest },
        React.createElement('Text', {}, title as React.ReactNode),
      ),
    ShareUploadIcon: 'ShareUploadIcon',
    Sheet: ({ visible, children, ...rest }: Record<string, unknown>) =>
      visible ? React.createElement('Sheet', rest, children as React.ReactNode) : null,
    SwapIcon: 'SwapIcon',
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
    TrashIcon: 'TrashIcon',
  };
});

import type { FeedPost } from '@/services/feedService';
import { FeedTabV1 } from './FeedTabV1';

const samplePosts: FeedPost[] = [
  {
    id: 'post-1',
    author: { id: 'user-me', username: 'priya.fit', nickname: 'Priya' },
    caption: 'Push day done. New bench PR!',
    description: 'Push day · 45 minutes · 6 exercises · 18 sets · PR',
    media_type: '',
    audience: 'squads',
    published_at: new Date().toISOString(),
    likes: 14,
    liked: true,
    comments: 3,
  },
  {
    id: 'post-2',
    author: { id: 'user-arjun', username: 'arjun.lifts', nickname: 'Arjun' },
    caption: 'Hit my 100th workout today.',
    description: 'Milestone: 100 workouts logged',
    media_type: '',
    audience: 'squads',
    published_at: new Date().toISOString(),
    likes: 32,
    liked: false,
    comments: 8,
  },
];

let tree: ReactTestRenderer | undefined;

describe('FeedTabV1 (51 · Feed & 52 · Feed scrolled)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.feedList.mockResolvedValue(samplePosts);
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => {
        tree?.unmount();
      });
      tree = undefined;
    }
  });

  it('renders animated Feed header without avatar, switches tabs, opens Share win and Post menu', async () => {
    await act(async () => {
      tree = create(<FeedTabV1 />);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(tree!.root.findByProps({ testID: 'feed-animated-header' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'feed-all' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'feed-shared' })).toBeDefined();

    const dump = JSON.stringify(tree!.toJSON());
    expect(dump).toContain('WORKOUT COMPLETE');
    expect(dump).toContain('MILESTONE');
    expect(dump).toContain('Share a win with your squad');

    // No profile avatar icon button in Feed header
    expect(tree!.root.findAllByProps({ testID: 'btn-feed-profile-avatar' })).toHaveLength(0);

    // Tapping prompt navigates to composer
    await act(async () => {
      tree!.root.findByProps({ testID: 'feed-share-win-prompt' }).props.onPress();
    });
    expect(mocks.routerPush).toHaveBeenCalledWith('/feed/create');

    // Switching to Shared with me reloads feed({ shared: true })
    await act(async () => {
      tree!.root.findByProps({ testID: 'feed-shared' }).props.onPress();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.feedList).toHaveBeenLastCalledWith({ shared: true });

    // Tapping ... opens 129 Post menu sheet
    await act(async () => {
      tree!.root.findAllByProps({ testID: 'feed-post-options' })[1]!.props.onPress();
    });
    expect(tree!.root.findAllByProps({ testID: 'feed-post-menu-copy' }).length).toBeGreaterThan(0);
  });
});
