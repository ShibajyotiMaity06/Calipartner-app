import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('react-native');
  return {
    ...actual,
    Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
      visible ? React.createElement('Modal', null, children) : null,
    TextInput: (props: Record<string, unknown>) => React.createElement('TextInput', props),
  };
});

import { PartnerFinderV1Screen } from './PartnerFinderV1Screen';
import { MessagesInboxV1Screen } from '@/components/chat/v1/MessagesInboxV1Screen';
import { DirectMessageThreadV1Screen } from '@/components/chat/v1/DirectMessageThreadV1Screen';

const pushMock = vi.fn();
const backMock = vi.fn();
const refreshRoomsMock = vi.fn();
const stableRoomsResult = {
  rooms: [
    {
      id: 'room-1',
      name: 'Morning Crew',
      member_cap: 5,
    },
  ],
  loading: false,
  error: null,
  refresh: refreshRoomsMock,
};
const browseMock = vi.fn();
const passMock = vi.fn();
const likeMock = vi.fn();
const listDirectThreadsMock = vi.fn();
const startThread = vi.fn();
const friends = vi.hoisted(() => ({
  inbox: { friends: [] as Array<{ id: string; nickname: string; username: string }> },
  loading: false,
  error: null as string | null,
  refresh: vi.fn(),
}));
vi.mock('@/hooks/useFriends', () => ({ useFriends: () => friends }));
const listDirectMessagesMock = vi.fn();
const sendDirectMessageMock = vi.fn();
const markReadMock = vi.fn();

vi.mock('expo-router', () => ({
  useRouter: () => ({
    push: pushMock,
    back: backMock,
    replace: vi.fn(),
    canGoBack: () => true,
  }),
  useFocusEffect: (cb: () => void) => {
    React.useEffect(() => {
      cb();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
  },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'priya@example.com' },
  }),
}));

vi.mock('@/hooks/useRooms', () => ({
  useRooms: () => stableRoomsResult,
}));

vi.mock('../MemberControls', () => ({ MemberSheet: 'MemberSheet' }));
vi.mock('@/db', () => ({
  getDb: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabase: vi.fn().mockReturnValue({}),
}));

vi.mock('@/services/chatService', () => ({
  getChatMessages: vi.fn().mockResolvedValue([]),
  getChatUnreadCount: vi.fn().mockResolvedValue(0),
}));

vi.mock('@/services/partnerFinderService', () => ({
  browsePartnerFinder: (...args: unknown[]) => browseMock(...args),
  passPartnerCandidate: (...args: unknown[]) => passMock(...args),
  likePartnerCandidate: (...args: unknown[]) => likeMock(...args),
}));

vi.mock('@/services/directMessageService', () => ({
  getOrCreateDirectThread: (...args: unknown[]) => startThread(...args),
  listDirectThreads: (...args: unknown[]) => listDirectThreadsMock(...args),
  listDirectMessages: (...args: unknown[]) => listDirectMessagesMock(...args),
  sendDirectMessage: (...args: unknown[]) => sendDirectMessageMock(...args),
  markDirectThreadRead: (...args: unknown[]) => markReadMock(...args),
}));

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('Partner Finder & Messages v1 (108-114)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    friends.inbox.friends = [];
    friends.error = null;
    markReadMock.mockResolvedValue(undefined);
  });

  it('renders full inline profile on 108 without View full profile and opens 109 filters', async () => {
    browseMock.mockResolvedValue({
      locked: false,
      viewerName: 'Priya',
      viewerCity: 'London',
      candidates: [
        {
          id: 'partner-jack',
          nickname: 'Jack',
          age: 27,
          city: 'London',
          distance_km: 2.4,
          goal: 'cut',
          training_style: 'Gym',
          preferred_time: 'evening',
          bio: 'Training for a half marathon while leaning out.',
          interests: ['Running', 'Strength', 'Football'],
          languages: ['English'],
          schedule_text: 'Weekdays, 6:30–8:00 PM',
          relationship: 'none',
          request_id: null,
        },
      ],
    });

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<PartnerFinderV1Screen />);
    });
    await flush();

    const textBlob = JSON.stringify(tree.toJSON());
    expect(textBlob).toContain('Jack, 27');
    expect(textBlob).toContain('ABOUT');
    expect(textBlob).toContain('INTERESTS');
    expect(textBlob).toContain('LANGUAGES');
    expect(textBlob).toContain('SCHEDULE');
    expect(textBlob).toContain('Weekdays, 6:30–8:00 PM');
    expect(textBlob).not.toContain('View full profile');

    await act(async () =>
      tree.root.findByProps({ testID: 'partner-profile-more' }).props.onPress(),
    );
    const options = tree.root.findByProps({ id: 'partner-jack', name: 'Jack' });
    await act(async () => options.props.onClose());
    const filterBtn = tree.root.findByProps({ testID: 'partner-finder-open-filters' });
    await act(async () => {
      filterBtn.props.onPress();
    });
    const sheet = tree.root.findByProps({ testID: 'partner-filters-sheet' });
    expect(sheet.props.visible).toBe(true);
  });

  it('shows 111 match modal on mutual like and navigates to DM thread', async () => {
    browseMock.mockResolvedValue({
      locked: false,
      viewerName: 'Priya',
      viewerCity: 'London',
      candidates: [
        {
          id: 'partner-jack',
          nickname: 'Jack',
          age: 27,
          city: 'London',
          distance_km: 2.4,
          goal: 'cut',
          training_style: 'Gym',
          preferred_time: 'evening',
          bio: 'Training for a half marathon.',
          interests: ['Running'],
          languages: ['English'],
          schedule_text: 'Weekdays, 6:30–8:00 PM',
          relationship: 'incoming',
          request_id: 'req-1',
        },
      ],
    });
    likeMock.mockResolvedValue({ matched: true, threadId: 'thread-123' });

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<PartnerFinderV1Screen />);
    });
    await flush();

    const likeBtn = tree.root.findByProps({ testID: 'partner-finder-like' });
    await act(async () => {
      await likeBtn.props.onPress();
    });

    const sendMsgBtn = tree.root.findByProps({ testID: 'partner-match-send-message' });
    await act(async () => {
      sendMsgBtn.props.onPress();
    });
    expect(pushMock).toHaveBeenCalledWith('/messages/thread-123');
  });

  it('shows 112 Pro lock state for non-Pro users', async () => {
    browseMock.mockResolvedValue({
      locked: true,
      viewerName: 'Priya',
      viewerCity: null,
      candidates: [],
    });

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<PartnerFinderV1Screen />);
    });
    await flush();

    const unlockBtn = tree.root.findByProps({ testID: 'partner-finder-unlock-pro' });
    await act(async () => {
      unlockBtn.props.onPress();
    });
    expect(pushMock).toHaveBeenCalledWith('/paywall');
  });

  it('shows all five accepted contacts without threads, creates nothing on load, and retries on an explicit tap', async () => {
    friends.inbox.friends = Array.from({ length: 5 }, (_, i) => ({
      id: 'u' + i,
      nickname: 'Friend ' + i,
      username: 'trail_' + i,
    }));
    listDirectThreadsMock.mockResolvedValue([]);
    startThread.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('new-thread');
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<MessagesInboxV1Screen />);
    });
    for (const person of friends.inbox.friends)
      expect(tree.root.findByProps({ testID: 'direct-friend-' + person.id })).toBeDefined();
    expect(JSON.stringify(tree.toJSON())).not.toContain('No conversations yet');
    expect(startThread).not.toHaveBeenCalled();
    const press = () => tree.root.findByProps({ testID: 'direct-friend-u3' }).props.onPress();
    await act(async () => {
      press();
      press();
    });
    expect(startThread).toHaveBeenCalledOnce();
    expect(startThread).toHaveBeenCalledWith('u3', 'friends');
    expect(tree.root.findByProps({ testID: 'open-friend-error' })).toBeDefined();
    await act(async () => {
      press();
    });
    expect(pushMock).toHaveBeenCalledWith('/messages/new-thread');
    await act(async () => tree.unmount());
  });

  it('renders 113 Messages inbox Direct and Squads tabs', async () => {
    friends.inbox.friends = [{ id: 'partner-jack', nickname: 'Jack', username: 'jack27' }];
    listDirectThreadsMock.mockResolvedValue([
      {
        thread_id: 'thread-1',
        partner_id: 'partner-jack',
        partner_name: 'Jack',
        partner_username: 'jack27',
        matched_via: 'partner_finder',
        created_at: new Date().toISOString(),
        last_message: 'You matched today',
        last_message_at: new Date().toISOString(),
        unread_count: 1,
      },
    ]);

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<MessagesInboxV1Screen />);
    });
    await flush();

    const directBlob = JSON.stringify(tree.toJSON());
    expect(directBlob).toContain('Jack');
    expect(directBlob).not.toContain('direct-friend-partner-jack');
    expect(directBlob).toContain(
      'Direct messages are between two people. Squad chats stay inside each squad.',
    );

    const row = tree.root.findByProps({ testID: 'direct-thread-thread-1' });
    await act(async () => {
      row.props.onPress();
    });
    expect(pushMock).toHaveBeenCalledWith('/messages/thread-1');

    const segmented = tree.root.findByProps({ testID: 'messages-segmented' });
    await act(async () => {
      segmented.props.onChange('squads');
    });
    expect(JSON.stringify(tree.toJSON())).toContain('Morning Crew');
  });

  it('renders 114 DM thread and sends a message', async () => {
    listDirectMessagesMock.mockResolvedValue({
      thread_id: 'thread-1',
      matched_via: 'partner_finder',
      created_at: new Date().toISOString(),
      partner: { id: 'partner-jack', nickname: 'Jack', username: 'jack27' },
      messages: [
        {
          id: 'm1',
          thread_id: 'thread-1',
          sender_id: 'partner-jack',
          body: 'Hey! Saw we are both doing a cut',
          created_at: new Date().toISOString(),
        },
      ],
    });
    sendDirectMessageMock.mockResolvedValue({
      id: 'm2',
      thread_id: 'thread-1',
      sender_id: 'user-1',
      body: 'Training evenings too',
      created_at: new Date().toISOString(),
    });

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<DirectMessageThreadV1Screen threadId="thread-1" />);
    });
    await flush();

    expect(JSON.stringify(tree.toJSON())).toContain('Hey! Saw we are both doing a cut');

    for (const testID of ['dm-more', 'dm-profile']) {
      await act(async () => tree.root.findByProps({ testID }).props.onPress());
      const options = tree.root.findByProps({ id: 'partner-jack', name: 'Jack' });
      await act(async () => options.props.onClose());
    }
    expect(listDirectMessagesMock).toHaveBeenCalledTimes(1);
    const input = tree.root.findByProps({ testID: 'dm-composer-input' });
    await act(async () => {
      input.props.onChangeText('Training evenings too');
    });
    const sendBtn = tree.root.findByProps({ testID: 'dm-send-button' });
    await act(async () => {
      await sendBtn.props.onPress();
    });

    expect(sendDirectMessageMock).toHaveBeenCalledWith('thread-1', 'Training evenings too');
    expect(JSON.stringify(tree.toJSON())).toContain('Training evenings too');
  });
});
