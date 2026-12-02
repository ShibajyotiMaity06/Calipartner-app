import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  routerBack: vi.fn(),
  routerReplace: vi.fn(),
  canGoBack: vi.fn(() => true),
  clipboardSet: vi.fn().mockResolvedValue(undefined),
  feedComments: vi.fn().mockResolvedValue([]),
  feedPreferences: vi.fn().mockResolvedValue({ accepted: true, muted: [] }),
  feedMedia: vi.fn().mockResolvedValue(null),
  feedLike: vi.fn(),
  feedRemove: vi.fn().mockResolvedValue(true),
  feedBlock: vi.fn().mockResolvedValue(true),
  feedReport: vi.fn().mockResolvedValue(true),
  feedComment: vi.fn().mockResolvedValue({ id: 'c-1' }),
}));

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Image: 'Image',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'ios', select: (opts: Record<string, unknown>) => opts.ios },
  Pressable: ({ children, ...rest }: Record<string, unknown>) =>
    React.createElement(
      'Pressable',
      rest,
      typeof children === 'function' ? children({ pressed: false }) : (children as React.ReactNode),
    ),
  ScrollView: 'ScrollView',
  StyleSheet: {
    create: <T,>(styles: T) => styles,
    flatten: (s: unknown) => s,
  },
  TextInput: 'TextInput',
  View: 'View',
}));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 16, left: 0, right: 0 }),
}));

vi.mock('expo-clipboard', () => ({
  setStringAsync: mocks.clipboardSet,
}));

vi.mock('expo-router', () => ({
  useRouter: () => ({
    back: mocks.routerBack,
    replace: mocks.routerReplace,
    canGoBack: mocks.canGoBack,
  }),
}));

vi.mock('@/services/foodService', () => ({
  generateClientUuid: () => '22222222-2222-4222-8222-222222222222',
}));

vi.mock('@/services/feedLinks', () => ({
  feedPostLink: (id: string) => `calipartner://feed/post/${id}`,
}));

vi.mock('@/services/feedService', () => ({
  feedApi: {
    comments: mocks.feedComments,
    preferences: mocks.feedPreferences,
    media: mocks.feedMedia,
    like: mocks.feedLike,
    remove: mocks.feedRemove,
    block: mocks.feedBlock,
    report: mocks.feedReport,
    comment: mocks.feedComment,
    accept: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock('@calipartner/ui/v1', async () => {
  const theme = await import('../../../../packages/ui/src/v1/theme');
  return {
    ...theme,
    ArrowRightIcon: 'ArrowRightIcon',
    Card: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Card', rest, children as React.ReactNode),
    ChatBubbleIcon: 'ChatBubbleIcon',
    ChevronLeftIcon: 'ChevronLeftIcon',
    CloseIcon: 'CloseIcon',
    FlagIcon: 'FlagIcon',
    HeartIcon: 'HeartIcon',
    LinkButton: ({ title, onPress, ...rest }: Record<string, unknown>) =>
      React.createElement(
        'Pressable',
        { onPress, ...rest },
        React.createElement('Text', {}, title as React.ReactNode),
      ),
    MoreDotsIcon: 'MoreDotsIcon',
    PrimaryButton: ({ title, onPress, ...rest }: Record<string, unknown>) =>
      React.createElement(
        'Pressable',
        { onPress, ...rest },
        React.createElement('Text', {}, title as React.ReactNode),
      ),
    ScreenWrapper: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('ScreenWrapper', rest, children as React.ReactNode),
    Sheet: ({ visible, children, ...rest }: Record<string, unknown>) =>
      visible ? React.createElement('Sheet', rest, children as React.ReactNode) : null,
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
    TrashIcon: 'TrashIcon',
  };
});

import type { FeedPost } from '@/services/feedService';
import { FeedPostV1Screen } from './FeedPostV1Screen';

const otherPost: FeedPost = {
  id: 'post-101',
  author: { id: 'user-jack', username: 'jack', nickname: 'Jack' },
  caption: 'Evening push session done',
  description: '45 min · 4,576 kg',
  audience: 'squads',
  media_type: '',
  likes: 3,
  comments: 0,
  liked: false,
  published_at: new Date().toISOString(),
};

let tree: ReactTestRenderer | undefined;

describe('FeedPostV1Screen (115 & 129)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => {
        tree?.unmount();
      });
      tree = undefined;
    }
  });

  it('opens 129 Post menu sheet on three dots and triggers Copy link & Report', async () => {
    const onChanged = vi.fn();

    await act(async () => {
      tree = create(<FeedPostV1Screen post={otherPost} owner="user-me" onChanged={onChanged} />);
    });

    expect(tree!.root.findByProps({ testID: 'feed-post-v1-screen' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'feed-comment-input' })).toBeDefined();
    expect(tree!.root.findAllByProps({ testID: 'feed-post-menu-copy' })).toHaveLength(0);

    await act(async () => {
      tree!.root.findByProps({ testID: 'feed-post-more' }).props.onPress();
    });

    expect(tree!.root.findByProps({ testID: 'feed-post-menu-sheet' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'feed-post-menu-mute' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'feed-post-menu-hide' })).toBeDefined();

    await act(async () => {
      await tree!.root.findByProps({ testID: 'feed-post-menu-copy' }).props.onPress();
    });
    expect(mocks.clipboardSet).toHaveBeenCalledWith('calipartner://feed/post/post-101');

    await act(async () => {
      tree!.root.findByProps({ testID: 'feed-post-menu-report' }).props.onPress();
    });
    await act(async () => {
      await tree!.root.findByProps({ testID: 'feed-post-menu-report-spam' }).props.onPress();
    });
    expect(mocks.feedReport).toHaveBeenCalledWith(
      'post-101',
      '22222222-2222-4222-8222-222222222222',
      'spam',
    );
  });

  it('shows Delete post for own post and confirms removal', async () => {
    const onChanged = vi.fn();
    const ownPost: FeedPost = {
      ...otherPost,
      id: 'post-own',
      author: { id: 'user-me', username: 'priya', nickname: 'Priya' },
    };

    await act(async () => {
      tree = create(<FeedPostV1Screen post={ownPost} owner="user-me" onChanged={onChanged} />);
    });

    await act(async () => {
      tree!.root.findByProps({ testID: 'feed-post-more' }).props.onPress();
    });

    expect(tree!.root.findByProps({ testID: 'feed-post-menu-delete' })).toBeDefined();

    await act(async () => {
      tree!.root.findByProps({ testID: 'feed-post-menu-delete' }).props.onPress();
    });
    await act(async () => {
      await tree!.root.findByProps({ testID: 'feed-post-menu-confirm-delete' }).props.onPress();
    });

    expect(mocks.feedRemove).toHaveBeenCalledWith('post-own');
    expect(onChanged).toHaveBeenCalledOnce();
    expect(mocks.routerBack).toHaveBeenCalledOnce();
  });
});
