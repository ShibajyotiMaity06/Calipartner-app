import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('@/components/HeaderActions', () => ({ HeaderActions: 'HeaderActions' }));
vi.mock('./EditSquadName', () => ({ EditSquadName: 'EditSquadName' }));
vi.mock('@/components/companions/Companion', () => ({ Companion: 'Companion' }));
vi.mock('@/components/progress/ChallengesView', () => ({ ChallengesView: 'ChallengesView' }));
vi.mock('@/components/people/v1/SquadBrowseV1', () => ({
  SquadBrowseViewV1: 'SquadBrowseViewV1',
  SquadJoinRequestsSheetV1: () => null,
}));
vi.mock('@/components/rooms/SquadCalendarPickerModal', () => ({
  SquadCalendarPickerModal: () => null,
}));
vi.mock('@/services/squadRedesignService', () => ({
  fetchSquadDailyMatrix: vi.fn().mockRejectedValue(new Error('fallback')),
  formatShortDateLabel: (d: string) => d,
}));
const state = vi.hoisted(() => ({
  paid: false,
  count: 2,
  roomState: 'active',
  params: {} as Record<string, string>,
  push: vi.fn(),
  navigate: vi.fn(),
  setParams: vi.fn(),
  refresh: vi.fn().mockResolvedValue(undefined),
  chat: vi.fn(),
  appState: 'active',
  back: undefined as (() => boolean) | undefined,
}));
vi.mock('react-native', () => ({
  View: 'View',
  AppState: {
    get currentState() {
      return state.appState;
    },
    addEventListener: () => ({ remove: vi.fn() }),
  },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  SafeAreaView: 'SafeAreaView',
  RefreshControl: 'RefreshControl',
  NativeModules: {},
  Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
    visible ? <>{children}</> : null,
  Platform: { OS: 'web', select: (x: any) => x?.default ?? x?.web },
  useWindowDimensions: () => ({ fontScale: 1 }),
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
  BackHandler: {
    addEventListener: (_event: string, fn: () => boolean) => {
      state.back = fn;
      return { remove: vi.fn() };
    },
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('@calipartner/ui/v1', () => ({
  Text: 'Text',
  AvatarRing: 'AvatarRing',
  Badge: 'Badge',
  Card: 'Card',
  Chip: 'Chip',
  Radio: 'Radio',
  ScreenTitle: 'ScreenTitle',
  Segmented: 'Segmented',
  PrimaryButton: 'PrimaryButton',
  SecondaryButton: 'SecondaryButton',
  IconButton: 'IconButton',
  ProgressBar: 'ProgressBar',
  Sheet: ({
    visible,
    testID,
    children,
  }: {
    visible?: boolean;
    testID?: string;
    children?: React.ReactNode;
  }) => (visible ? <div data-testid={testID}>{children}</div> : null),
  ArrowRightIcon: 'ArrowRightIcon',
  BellIcon: 'BellIcon',
  ChartBarIcon: 'ChartBarIcon',
  ChatBubbleIcon: 'ChatBubbleIcon',
  CheckIcon: 'CheckIcon',
  ChevronDownIcon: 'ChevronDownIcon',
  ChevronLeftIcon: 'ChevronLeftIcon',
  ChevronRightIcon: 'ChevronRightIcon',
  CloseIcon: 'CloseIcon',
  DropletIcon: 'DropletIcon',
  DumbbellIcon: 'DumbbellIcon',
  FlameIcon: 'FlameIcon',
  HistoryClockIcon: 'HistoryClockIcon',
  InfoCircleIcon: 'InfoCircleIcon',
  LockIcon: 'LockIcon',
  PauseIcon: 'PauseIcon',
  PlusIcon: 'PlusIcon',
  PulseIcon: 'PulseIcon',
  SettingsIcon: 'SettingsIcon',
  SlidersIcon: 'SlidersIcon',
  SwapIcon: 'SwapIcon',
  TrophyIcon: 'TrophyIcon',
  UsersIcon: 'UsersIcon',
  UtensilsIcon: 'UtensilsIcon',
  borders: { width: 1, selectedWidth: 1.5 },
  colors: {
    bg0: '#0E0B08',
    s1: '#1A1511',
    s2: '#241E18',
    s3: '#2F2821',
    hairline: '#3A3228',
    hairlineLit: '#85755F',
    textHi: '#F7F0E7',
    textMid: '#C9BCAC',
    textLo: '#9A8E7F',
    textOff: '#6F6558',
    apricot: '#F4B67D',
    apricotPressed: '#E19A5C',
    onBrand: '#1C1109',
    danger: '#F65C58',
  },
  type: { body: { fontFamily: 'body' } },
  fonts: {
    display: 'Fraunces',
    regular: 'Manrope',
    medium: 'Manrope',
    semibold: 'Manrope',
    bold: 'Manrope',
  },
  layout: { screenPaddingX: 24, minTouchTarget: 44 },
  radius: {
    control: 12,
    iconTile: 14,
    chip: 16,
    input: 18,
    card: 22,
    hero: 28,
    sheet: 32,
    bar: 4,
    full: 999,
  },
  space: { xs: 4, sm: 8, md: 12, optical14: 14, lg: 16, xl: 20, xxl: 24 },
}));
vi.mock('expo-router', async () => {
  const React = await import('react');
  const router = { push: state.push, navigate: state.navigate, setParams: state.setParams };
  return {
    useRouter: () => router,
    useLocalSearchParams: () => state.params,
    useFocusEffect: (callback: () => void) => React.useEffect(callback, [callback]),
  };
});
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn().mockResolvedValue(true) }));
vi.mock('@calipartner/ui', async () => ({
  ...(await import('../../../../packages/ui/src/tokens')),
  Text: 'Text',
  SegmentedControl: 'SegmentedControl',
  Button: 'Button',
  Card: 'Card',
  Avatar: 'Avatar',
  Sheet: 'Sheet',
  getTabBarHeight: () => 64,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'self' }, profile: { nickname: 'You', username: 'self' } }),
}));
vi.mock('@/hooks/useBrowserModalBack', () => ({
  useBrowserModalBack: vi.fn(),
  closeBrowserModalsThen: (callback: () => void) => callback(),
}));
vi.mock('@/hooks/useRooms', () => ({
  useRooms: () => ({
    rooms: state.count
      ? [
          {
            id: 'room',
            code: 'TEST01',
            name: 'Our squad',
            member_count: state.count,
            member_cap: 20,
            role: 'host',
            state: state.roomState,
          },
        ]
      : [],
    loading: false,
    error: null,
    refresh: state.refresh,
    createRoom: vi.fn(),
    joinByCode: vi.fn(),
    leaveRoom: vi.fn(),
    startTrialAndUnlock: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock('@/hooks/useCompanion', () => ({
  useCompanion: () => ({
    selectedCompanion: 'ember',
    unlockedCompanions: ['ember'],
    showCompanion: true,
    reduceMotion: false,
    waterPulseCount: 0,
    displayCurrency: 'USD',
    activeSlotIds: new Set<string>(),
    registerPlayerSlot: vi.fn(),
    unregisterPlayerSlot: vi.fn(),
    triggerWaterPulse: vi.fn(),
    purchaseCompanion: vi.fn(),
    refreshCompanions: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock('@/components/companions/Companion', () => ({
  Companion: 'Companion',
}));
vi.mock('@/hooks/useRoomSnapshot', () => ({
  useRoomSnapshot: () => ({ snapshot: { members: [] }, refresh: state.refresh }),
}));
vi.mock('@/hooks/useRoomActions', () => ({ useRoomActions: () => ({}) }));
vi.mock('@/hooks/useRoomRequests', () => ({
  useRoomRequests: () => ({ incoming: [], outgoing: [], refresh: state.refresh }),
}));
vi.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => ({
    hasActiveAccess: state.paid,
    currentTier: state.paid ? 'plus' : 'free',
    plusTrial: { eligible: !state.paid, priceText: null },
    loading: false,
  }),
}));
vi.mock('@/hooks/useRoomChat', () => ({
  useRoomChat: (...args: unknown[]) => {
    state.chat(...args);
    return { messages: [], unreadCount: 4 };
  },
}));
vi.mock('@/hooks/useSquad', () => ({
  useSquadDetails: () => ({ data: null, loading: false, error: false, refresh: state.refresh }),
  useSquadActivity: () => ({ data: [], loading: false, error: false, refresh: state.refresh }),
  useSquadToday: () => ({
    data: {
      room_id: 'room',
      members: Array.from({ length: state.count }, (_, index) => ({
        user_id: index ? 'peer' + index : 'self',
        username: 'user' + index,
        nickname: index ? 'Person ' + index : 'You',
        is_self: !index,
        calories: 1200,
        protein: 75,
        carbs: 150,
        fat: 35,
        steps: 4000,
        targets: { calories: 2400, protein: 150, carbs: 300, fat: 70, steps: 8000 },
        score: 50,
        rank: 1,
      })),
    },
    loading: false,
    error: false,
    refresh: state.refresh,
  }),
}));
vi.mock('@/services/roomMealService', () => ({ copyRoomMeal: vi.fn() }));
vi.mock('@/services/foodService', () => ({ generateClientUuid: vi.fn() }));
vi.mock('@/components/chat', () => ({ ChatView: 'ChatView' }));
vi.mock('@/components/rooms/SquadConnectModal', () => ({ SquadConnectModal: 'SquadConnectModal' }));
vi.mock('@/components/rooms/SquadTrialModalsV1', () => ({
  InviteNeedsTrialSheetV1: 'InviteNeedsTrialSheetV1',
  SquadTrialCardV1: 'SquadTrialCardV1',
  TakeOverSquadSheetV1: 'TakeOverSquadSheetV1',
  TransferOwnershipModalV1: 'TransferOwnershipModalV1',
  TrialEndingSheetV1: 'TrialEndingSheetV1',
}));
vi.mock('@/services/softPromptService', () => ({
  hasDismissedTrialEndingToday: vi.fn().mockResolvedValue(true),
  dismissTrialEndingUntilTomorrow: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/components/rooms/SquadMemberPicker', () => ({ SquadMemberPicker: 'SquadMemberPicker' }));
vi.mock('@/components/people/MemberControls', () => ({ MemberControls: 'MemberControls' }));
vi.mock('@/components/rooms/SquadVisibilityModal', () => ({
  SquadVisibilityControls: 'SquadVisibilityControls',
  SquadVisibilityModal: 'SquadVisibilityModal',
}));
vi.mock('@/components/rooms', () =>
  Object.fromEntries(
    [
      'DormantWaitingState',
      'InviteUserModal',
      'JoinByCodeModal',
      'LockedRoomPausedState',
      'PaywallModal',
      'RequestsInboxModal',
      'RoomHeader',
      'RoomProgressView',
      'RoomSettingsModal',
      'BlockUserModal',
      'ReportModal',
    ].map((name) => [name, name]),
  ),
);
import RoomScreen from '@/app/(tabs)/room';
import { RoomHeader } from './RoomHeader';
let tree: ReactTestRenderer;
beforeEach(() => {
  state.paid = false;
  state.count = 2;
  state.roomState = 'active';
  state.params = {};
  vi.clearAllMocks();
});
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  vi.useRealTimers();
});
const rows = () =>
  tree.root.findAll(
    (node) =>
      typeof node.props.testID === 'string' && node.props.testID.startsWith('squad-member-'),
  );
const matrixMembers = () =>
  tree.root.findAll(
    (node) =>
      typeof node.props.testID === 'string' && node.props.testID.startsWith('squad-matrix-member-'),
  );
it('shows both people in Today’s Activity matrix for a Free pair and opens Squad chat without a subscription', async () => {
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  expect(matrixMembers()).toHaveLength(2);
  expect(
    tree.root.findAll((node) => /check-in|nudge|select-all/.test(node.props.testID ?? '')),
  ).toHaveLength(0);
  await act(async () => tree.root.findByProps({ testID: 'btn-squad-quick-chat' }).props.onPress());
  expect(tree.root.findAllByType('ChatView' as React.ElementType)).toHaveLength(1);
  expect(tree.root.findByType('ChatView' as React.ElementType).props.roomId).toBe('room');
});
it('shows all 20 members in Today’s Activity matrix and on Leaderboard without a paid gate', async () => {
  state.count = 20;
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  expect(matrixMembers()).toHaveLength(20);
  await act(async () =>
    tree.root.findByProps({ testID: 'btn-squad-quick-leaderboard' }).props.onPress(),
  );
  expect(rows()).toHaveLength(20);
  await act(async () => rows()[19]!.props.onPress());
  expect(tree.root.findAllByProps({ testID: 'squad-member-sheet' })).toHaveLength(1);
});
it('opens History Hub and switches between My Squad and Discover tabs', async () => {
  state.count = 3;
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  await act(async () =>
    tree.root.findByProps({ testID: 'btn-squad-quick-history' }).props.onPress(),
  );
  expect(state.push).toHaveBeenLastCalledWith('/squad/history?room=room');
  await act(async () => tree.root.findByProps({ testID: 'squad-tab-discover' }).props.onPress());
  expect(tree.root.findAllByType('SquadBrowseViewV1' as React.ElementType)).toHaveLength(1);
});
it('opens the Partner Profile screen when tapping a member in Today’s Activity matrix', async () => {
  state.count = 3;
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  await act(async () =>
    tree.root.findByProps({ testID: 'squad-matrix-member-peer2' }).props.onPress(),
  );
  expect(state.push).toHaveBeenCalledWith(
    expect.stringContaining('/squad/person?room=room&member=peer2'),
  );
});
it('opens the invite picker directly from Leaderboard instead of sharing a code without a choice', async () => {
  state.paid = true;
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  await act(async () =>
    tree.root.findByProps({ testID: 'btn-squad-quick-leaderboard' }).props.onPress(),
  );
  await act(async () => tree.root.findByProps({ testID: 'btn-squad-invite' }).props.onPress());
  const picker = tree.root.findByType('InviteUserModal' as React.ElementType);
  expect(picker.props.roomId).toBe('room');
  expect(picker.props).not.toHaveProperty('friends');
  expect(picker.props.hostOnly).toBe(false);
  expect(tree.root.findByProps({ testID: 'btn-squad-share-code' })).toBeDefined();
});

it('opens the tagged room directly in paid chat and passes its exact message ID', async () => {
  state.paid = true;
  state.params = { room: 'room', tab: 'chat', mention: 'old-message' };
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  const chat = tree.root.findByType('ChatView' as React.ElementType);
  expect(chat.props.roomId).toBe('room');
  expect(chat.props.focusedMentionId).toBe('old-message');
});
it('keeps pending rooms in the acceptance state and polls until another person joins', async () => {
  vi.useFakeTimers();
  state.count = 1;
  state.roomState = 'dormant';
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  expect(tree.root.findByType('DormantWaitingState' as React.ElementType).props.roomCode).toBe(
    'TEST01',
  );
  expect(rows()).toHaveLength(0);
  state.refresh.mockClear();
  state.appState = 'background';
  await act(async () => {
    vi.advanceTimersByTime(15000);
  });
  expect(state.refresh).not.toHaveBeenCalled();
  state.appState = 'active';
  await act(async () => {
    vi.advanceTimersByTime(5000);
  });
  expect(state.refresh).not.toHaveBeenCalled();
  await act(async () => {
    vi.advanceTimersByTime(10000);
  });
  expect(state.refresh).toHaveBeenCalled();
  state.count = 2;
  state.roomState = 'active';
  await act(async () => tree.update(<RoomScreen />));
  state.refresh.mockClear();
  await act(async () => {
    vi.advanceTimersByTime(15000);
  });
  expect(state.refresh).not.toHaveBeenCalled();
});
it('keeps just Overview, Leaderboard and Chat in the squad header for every room size', async () => {
  await act(async () => {
    tree = create(
      <RoomHeader
        currentRoom={{ id: 'room', name: 'Our squad', code: 'TEST01', member_count: 20 } as never}
        allRooms={[]}
        pendingRequestsCount={0}
        activeSegment="today"
        onSelectSegment={vi.fn()}
        onOpenInbox={vi.fn()}
        onOpenSettings={vi.fn()}
        onOpenPrivacy={vi.fn()}
      />,
    );
  });
  expect(
    tree.root
      .findByProps({ testID: 'room-tab' })
      .props.options.map((item: { value: string }) => item.value),
  ).toEqual(['today', 'progress']);
});

it('cancels a Home create/join sheet back to Home instead of leaving you on the Squad screen', async () => {
  state.paid = true;
  state.params = { action: 'create', returnTo: 'home' };
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  await act(async () =>
    tree.root.findByType('SquadConnectModal' as React.ElementType).props.onClose(),
  );
  expect(state.navigate).toHaveBeenLastCalledWith('/(tabs)/today');
});

it('shows subscription plans when a Free user with one room taps create another room', async () => {
  state.paid = false;
  state.params = { action: 'create', returnTo: 'home' };
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  expect(tree.root.findAllByType('PaywallModal' as React.ElementType)).toHaveLength(1);
  expect(tree.root.findAllByType('SquadConnectModal' as React.ElementType)).toHaveLength(0);
});

it('keeps chat header to the squad name and direct settings without tabs, switcher, counts or rename', async () => {
  await act(async () => {
    tree = create(
      <RoomHeader
        currentRoom={{ id: 'room', name: 'Our squad', member_count: 20, role: 'host' } as never}
        allRooms={[]}
        pendingRequestsCount={0}
        activeSegment="chat"
        onSelectSegment={vi.fn()}
        onOpenInbox={vi.fn()}
        onOpenSettings={state.refresh}
        onOpenPrivacy={vi.fn()}
      />,
    );
  });
  expect(tree.root.findAllByProps({ testID: 'room-tab' })).toHaveLength(0);
  expect(tree.root.findAllByProps({ testID: 'btn-room-title-switcher' })).toHaveLength(0);
  expect(tree.root.findAllByType('EditSquadName' as React.ElementType)).toHaveLength(0);
  tree.root.findByProps({ testID: 'btn-room-settings' }).props.onPress();
  expect(state.refresh).toHaveBeenCalledOnce();
});

it('returns an inbox-opened squad conversation to the Chat tab', async () => {
  state.paid = true;
  state.params = { room: 'room', tab: 'chat', returnTo: 'chat' };
  await act(async () => {
    tree = create(<RoomScreen />);
  });
  expect(tree.root.findByType('ChatView' as React.ElementType).props.roomId).toBe('room');
  await act(async () => tree.root.findByType('RoomHeader' as React.ElementType).props.onBack());
  expect(state.navigate).toHaveBeenLastCalledWith('/(tabs)/chat');
});
