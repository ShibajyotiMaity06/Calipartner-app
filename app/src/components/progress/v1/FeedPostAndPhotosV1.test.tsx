import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('react-native');
  return {
    ...actual,
    Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
      visible ? React.createElement('Modal', null, children) : null,
    Image: (props: Record<string, unknown>) => React.createElement('Image', props),
    TextInput: (props: Record<string, unknown>) => React.createElement('TextInput', props),
  };
});

import { FeedPostV1Screen } from '@/components/feed/FeedPostV1Screen';
import { ProgressPhotosV1Modal } from './ProgressPhotosV1Modal';

const commentsMock = vi.fn();
const prefsMock = vi.fn();
const commentSendMock = vi.fn();
const likeMock = vi.fn();
const getProgressPhotosMock = vi.fn();
const saveProgressPhotoMock = vi.fn();
const deleteProgressPhotoMock = vi.fn();

vi.mock('expo-router', () => ({
  useRouter: () => ({
    push: vi.fn(),
    back: vi.fn(),
    replace: vi.fn(),
    canGoBack: () => true,
  }),
}));

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: vi.fn().mockResolvedValue({ granted: true }),
  requestMediaLibraryPermissionsAsync: vi.fn().mockResolvedValue({ granted: true }),
  launchCameraAsync: vi.fn().mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///new-photo.jpg' }],
  }),
  launchImageLibraryAsync: vi.fn().mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///lib-photo.jpg' }],
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'priya@example.com' },
  }),
}));

vi.mock('@/db', () => ({
  getDb: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/services/foodService', () => ({
  generateClientUuid: () => '11111111-1111-4111-8111-111111111111',
}));

vi.mock('@/services/feedService', () => ({
  feedApi: {
    comments: (...args: unknown[]) => commentsMock(...args),
    preferences: (...args: unknown[]) => prefsMock(...args),
    comment: (...args: unknown[]) => commentSendMock(...args),
    like: (...args: unknown[]) => likeMock(...args),
    accept: vi.fn().mockResolvedValue(true),
    media: vi.fn().mockResolvedValue({ url: '' }),
  },
}));

vi.mock('@/services/progressPhotoService', () => ({
  getProgressPhotos: (...args: unknown[]) => getProgressPhotosMock(...args),
  saveProgressPhoto: (...args: unknown[]) => saveProgressPhotoMock(...args),
  deleteProgressPhoto: (...args: unknown[]) => deleteProgressPhotoMock(...args),
}));

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('FeedPostV1Screen (115) & ProgressPhotosV1Modal (118-120)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders 115 feed post + comments and submits a new comment', async () => {
    commentsMock.mockResolvedValue([
      {
        id: 'c1',
        post_id: 'p1',
        body: '62.5 kg! You crushed it',
        created_at: new Date().toISOString(),
        author: { id: 'u2', nickname: 'Jack', username: 'jack27' },
      },
    ]);
    prefsMock.mockResolvedValue({ accepted: true });
    commentSendMock.mockResolvedValue(undefined);

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <FeedPostV1Screen
          owner="user-1"
          onChanged={vi.fn()}
          post={{
            id: 'p1',
            caption: 'Morning push session done. New PR on bench.',
            description: 'Push day · 45 min · 18 sets',
            audience: 'squads',
            media_type: 'image/jpeg',
            published_at: new Date().toISOString(),
            likes: 4,
            comments: 1,
            liked: false,
            author: { id: 'user-1', nickname: 'Priya', username: 'priya' },
          }}
        />,
      );
    });
    await flush();

    const blob = JSON.stringify(tree.toJSON());
    expect(blob).toContain('62.5 kg! You crushed it');
    expect(blob).toContain('1 COMMENTS');

    const input = tree.root.findByProps({ testID: 'feed-comment-input' });
    await act(async () => {
      input.props.onChangeText('Thank you');
    });
    const sendBtn = tree.root.findByProps({ testID: 'feed-comment-send' });
    await act(async () => {
      await sendBtn.props.onPress();
    });

    expect(commentSendMock).toHaveBeenCalledWith(
      'p1',
      '11111111-1111-4111-8111-111111111111',
      'Thank you',
    );
  });

  it('renders 118 gallery, 119 capture privacy pill, and 120 compare delta', async () => {
    getProgressPhotosMock.mockResolvedValue([
      {
        id: 'ph-1',
        user_id: 'user-1',
        photo_uri: 'file:///sep.jpg',
        captured_date: '2026-09-07',
        weight_kg: 76,
        pose: 'front',
        notes: '',
        created_at: '2026-09-07T10:00:00Z',
        updated_at: '2026-09-07T10:00:00Z',
      },
      {
        id: 'ph-2',
        user_id: 'user-1',
        photo_uri: 'file:///nov.jpg',
        captured_date: '2026-11-23',
        weight_kg: 73.5,
        pose: 'front',
        notes: '',
        created_at: '2026-11-23T10:00:00Z',
        updated_at: '2026-11-23T10:00:00Z',
      },
    ]);

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<ProgressPhotosV1Modal visible onClose={vi.fn()} />);
    });
    await flush();

    expect(JSON.stringify(tree.toJSON())).toContain('Progress photos');

    const addBtn = tree.root.findByProps({ testID: 'photos-gallery-add' });
    await act(async () => {
      addBtn.props.onPress();
    });
    expect(JSON.stringify(tree.toJSON())).toContain('Only you can see this');

    const closeCapture = tree.root.findByProps({ testID: 'photos-capture-close' });
    await act(async () => {
      closeCapture.props.onPress();
    });

    const compareBtn = tree.root.findByProps({ testID: 'photos-open-compare' });
    await act(async () => {
      compareBtn.props.onPress();
    });
    const compareBlob = JSON.stringify(tree.toJSON());
    expect(compareBlob).toContain('Compare');
    expect(compareBlob).toContain('-2.5 kg over 11 weeks');
  });
});
