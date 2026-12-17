import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('react-native');
  return {
    ...actual,
    AppState: { currentState: 'active', addEventListener: () => ({ remove: vi.fn() }) },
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
let contacts: Array<{ id: string; nickname: string; username: string }> = [];
const search = vi.fn();
vi.mock('@/services/socialProfileService', () => ({
  searchSocialProfiles: (...args: unknown[]) => search(...args),
}));
vi.mock('@/services/foodService', () => ({ generateClientUuid: () => 'client-id' }));
const listDirectThreadsMock = vi.fn();
const startThread = vi.fn();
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
    React.useEffect(cb, [cb]);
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
}));

vi.mock('@/services/directMessageService', () => ({
  listSquadContacts: async () => contacts,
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
    contacts = [];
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

  it('opens a private thread directly from Partner Finder', async () => {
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
        },
      ],
    });
    startThread.mockResolvedValue('thread-123');

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<PartnerFinderV1Screen />);
    });
    await flush();

    const likeBtn = tree.root.findByProps({ testID: 'partner-finder-message' });
    await act(async () => {
      await likeBtn.props.onPress();
    });

    expect(startThread).toHaveBeenCalledWith('partner-jack', 'partner_finder');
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

  it('shows all five squad contacts without threads, creates nothing on load, and retries on an explicit tap', async () => {
    contacts = Array.from({ length: 5 }, (_, i) => ({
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
    for (const person of contacts)
      expect(tree.root.findByProps({ testID: 'direct-contact-' + person.id })).toBeDefined();
    expect(JSON.stringify(tree.toJSON())).not.toContain('No conversations yet');
    expect(startThread).not.toHaveBeenCalled();
    const press = () => tree.root.findByProps({ testID: 'direct-contact-u3' }).props.onPress();
    await act(async () => {
      press();
      press();
    });
    expect(startThread).toHaveBeenCalledOnce();
    expect(startThread).toHaveBeenCalledWith('u3', 'squad');
    expect(tree.root.findByProps({ testID: 'open-contact-error' })).toBeDefined();
    await act(async () => {
      press();
    });
    expect(pushMock).toHaveBeenCalledWith('/messages/new-thread');
    await act(async () => tree.unmount());
  });

  it('searches by handle outside the squad and opens a DM only when selected', async () => {
    vi.useFakeTimers();
    let tree!: ReactTestRenderer;
    listDirectThreadsMock.mockResolvedValue([]);
    startThread.mockResolvedValue('thread-new');
    search.mockResolvedValue({ data: [{ id: 'new', username: 'runner_1', nickname: 'Run' }] });
    try {
      await act(async () => {
        tree = create(<MessagesInboxV1Screen />);
      });
      await act(async () => {
        tree.root
          .findByProps({ testID: 'messages-search-input' })
          .props.onChangeText(' @Runner_1 ');
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(350);
      });
      expect(search).toHaveBeenCalledWith({}, expect.anything(), 'user-1', 'runner_1', true);
      expect(startThread).not.toHaveBeenCalled();
      await act(async () => {
        await tree.root.findByProps({ testID: 'direct-contact-new' }).props.onPress();
      });
      expect(startThread).toHaveBeenCalledWith('new', 'username');
      expect(pushMock).toHaveBeenCalledWith('/messages/thread-new');
    } finally {
      await act(async () => tree.unmount());
      vi.useRealTimers();
    }
  });
  it('renders 113 Messages inbox Direct and Squads tabs', async () => {
    contacts = [{ id: 'partner-jack', nickname: 'Jack', username: 'jack27' }];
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
    expect(directBlob).not.toContain('direct-contact-partner-jack');
    expect(directBlob).toContain(
      'Personal messages are between two people. Squad chats stay in the Squad tab.',
    );

    await act(async () => {
      tree.root.findByProps({ testID: 'messages-profile-avatar' }).props.onPress();
    });
    expect(pushMock).toHaveBeenCalledWith('/(tabs)/me');

    const row = tree.root.findByProps({ testID: 'direct-thread-thread-1' });
    await act(async () => {
      row.props.onPress();
    });
    expect(pushMock).toHaveBeenCalledWith('/messages/thread-1');

    const segmented = tree.root.findByProps({ testID: 'messages-segmented' });
    expect(segmented.props.options).toEqual([
      { value: 'squads', label: 'Squad' },
      { value: 'direct', label: 'Personal' },
    ]);
    await act(async () => {
      segmented.props.onChange('squads');
    });
    expect(JSON.stringify(tree.toJSON())).toContain('Morning Crew');
  });

  it('acknowledges each new incoming message once while a conversation is open', async () => {
    vi.useFakeTimers();
    let tree!: ReactTestRenderer;
    try {
      const detail = {
        thread_id: 't',
        matched_via: 'squad',
        partner: { id: 'u', nickname: 'Jo', username: 'jo3' },
        messages: [{ id: 'first', sender_id: 'u', body: 'Hello' }],
      };
      listDirectMessagesMock.mockResolvedValue(detail);
      await act(async () => {
        tree = create(<DirectMessageThreadV1Screen threadId="t" />);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000);
      });
      expect(markReadMock).toHaveBeenCalledTimes(1);
      listDirectMessagesMock.mockResolvedValue({
        ...detail,
        messages: [{ id: 'second', sender_id: 'u', body: 'Hi again' }],
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000);
      });
      expect(markReadMock).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(tree.toJSON())).toContain('Hi again');
    } finally {
      await act(async () => tree?.unmount());
      vi.useRealTimers();
    }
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

    expect(sendDirectMessageMock).toHaveBeenCalledWith(
      'thread-1',
      'Training evenings too',
      'client-id',
    );
    expect(JSON.stringify(tree.toJSON())).toContain('Training evenings too');
  });
});
