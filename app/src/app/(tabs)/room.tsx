import { getOrCreateDirectThread } from '@/services/directMessageService';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Share,
  BackHandler,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Button, Text, getTabBarHeight } from '@calipartner/ui';
import {
  ChatBubbleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HistoryClockIcon,
  Text as V1Text,
  TrophyIcon,
  ChartBarIcon,
  borders as v1Borders,
  colors as v1Colors,
  fonts as v1Fonts,
  layout as v1Layout,
  radius as v1Radius,
  space as v1Space,
} from '@calipartner/ui/v1';
import {
  evaluateTrialDayProgress,
  getCompanionDefinition,
  type CompanionId,
  type RankedSquadMember,
  type RoomMemberSnapshot,
} from '@calipartner/core';
import { useAuth } from '@/contexts/AuthContext';
import { useRooms } from '@/hooks/useRooms';
import { useRoomSnapshot } from '@/hooks/useRoomSnapshot';
import { useRoomActions } from '@/hooks/useRoomActions';
import { useRoomRequests } from '@/hooks/useRoomRequests';
import { useCompanion } from '@/hooks/useCompanion';
import { useSubscription } from '@/hooks/useSubscription';
import { useRoomChat } from '@/hooks/useRoomChat';
import { OfflineRefreshPill } from '@/components/OfflineRefreshPill';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useSquadActivity, useSquadToday } from '@/hooks/useSquad';
import { closeBrowserModalsThen, useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { ChatView } from '@/components/chat';
import {
  BlockUserModal,
  DormantWaitingState,
  InviteUserModal,
  JoinByCodeModal,
  LockedRoomPausedState,
  PaywallModal,
  ReportModal,
  RequestsInboxModal,
  RoomHeader,
  RoomProgressView,
  RoomSettingsModal,
  type RoomSegment,
} from '@/components/rooms';
import { SquadConnectModal } from '@/components/rooms/SquadConnectModal';
import {
  InviteNeedsTrialSheetV1,
  SquadTrialCardV1,
  TakeOverSquadSheetV1,
  TransferOwnershipModalV1,
  TrialEndingSheetV1,
} from '@/components/rooms/SquadTrialModalsV1';
import { SquadVisibilityModal } from '@/components/rooms/SquadVisibilityModal';
import {
  SquadCharacterCardV1,
  SquadCharacterDetailSheetV1,
  SquadLevelUpModalV1,
} from '@/components/rooms/SquadCompanionAndXpV1';
import { SquadBrowseViewV1, SquadJoinRequestsSheetV1 } from '@/components/people/v1/SquadBrowseV1';
import { SquadActivityMatrixCard } from '@/components/rooms/SquadActivityMatrixCard';
import { SquadCalendarPickerModal } from '@/components/rooms/SquadCalendarPickerModal';
import { ChallengesView } from '@/components/progress/ChallengesView';
import { Companion } from '@/components/companions/Companion';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import {
  fetchSquadDailyMatrix,
  type SquadDailyMatrix,
  type SquadMatrixMember,
} from '@/services/squadRedesignService';
import { secureStoreAdapter } from '@/lib/secureStore';
import {
  getSelectedSquadIdSync,
  loadSelectedSquadId,
  setSelectedSquadId,
} from '@/services/selectedSquadStore';
import { setRoomCompanion } from '@/services/companionService';
import {
  dismissTrialEndingUntilTomorrow,
  hasDismissedTrialEndingToday,
} from '@/services/softPromptService';
import {
  SquadActivitySectionV1,
  SquadChatCardV1,
  SquadCompareCardV1,
  SquadLeaderboardV1,
  SquadMemberSheetV1,
  SquadSwitcherSheetV1,
} from '@/components/rooms/SquadV1Components';
import { setStringAsync } from 'expo-clipboard';
import { t } from '@/i18n';

type ModalName =
  | 'connect'
  | 'join'
  | 'settings'
  | 'privacy'
  | 'invite'
  | 'inbox'
  | 'paywall'
  | 'switcher'
  | 'transfer'
  | 'takeover'
  | 'inviteGate'
  | 'joinRequests'
  | null;

const STICKY_HEADER_SCROLL_Y = 72;

export default function RoomScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const { user, profile } = useAuth();
  const roomsHook = useRooms(user?.id);
  const requests = useRoomRequests();
  const {
    hasActiveAccess,
    currentTier,
    isTrial,
    isLapsed,
    refresh: refreshSub,
    sponsor,
  } = useSubscription();
  const { waterPulseCount } = useCompanion();
  const { localDate: todayLocalDate } = useCurrentLocalDate();
  const [startingTrialInvite, setStartingTrialInvite] = useState(false);
  const [squadTopTab, setSquadTopTab] = useState<'my_squad' | 'discover'>('my_squad');
  const [matrixDate, setMatrixDate] = useState<string>(todayLocalDate);
  const [matrixCalendarOpen, setMatrixCalendarOpen] = useState(false);
  const [matrixData, setMatrixData] = useState<SquadDailyMatrix | null>(null);
  const [challengesOpen, setChallengesOpen] = useState(false);

  const params = useLocalSearchParams<{
    room?: string;
    action?: string;
    tab?: string;
    chat?: string;
    mention?: string;
    prefill?: string;
    returnTo?: string;
  }>();

  const [visible, setVisible] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setVisible(true);
      return () => setVisible(false);
    }, []),
  );

  const [savedSquadId, setSavedSquadId] = useState<string | null>(() =>
    getSelectedSquadIdSync(user?.id),
  );

  useEffect(() => {
    let active = true;
    void loadSelectedSquadId(user?.id).then((id) => {
      if (active && id) setSavedSquadId(id);
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const rememberSquad = useCallback(
    (nextRoomId: string | null) => {
      setSavedSquadId(nextRoomId);
      setSelectedSquadId(user?.id, nextRoomId);
    },
    [user?.id],
  );

  useEffect(() => {
    if (params.room) {
      rememberSquad(params.room);
    }
  }, [params.room, rememberSquad]);

  const preferredRoomId = params.room ?? savedSquadId;
  const room = preferredRoomId
    ? (roomsHook.rooms.find((item) => item.id === preferredRoomId) ??
      (!params.room ? (roomsHook.rooms[0] ?? null) : null))
    : (roomsHook.rooms[0] ?? null);
  const roomId = room?.id ?? null;

  useEffect(() => {
    if (
      !roomsHook.loading &&
      roomsHook.rooms.length > 0 &&
      savedSquadId &&
      !roomsHook.rooms.some((item) => item.id === savedSquadId)
    ) {
      rememberSquad(roomsHook.rooms[0]!.id);
    }
  }, [roomsHook.loading, roomsHook.rooms, savedSquadId, rememberSquad]);

  const inviteBlocked = false;
  const isFreeAtRoomLimit = !hasActiveAccess && !isTrial && roomsHook.rooms.length >= 1;
  const handleCreateSquadAction = () => {
    if (isFreeAtRoomLimit) {
      setTakeoverTarget(null);
      setModal('paywall');
      return;
    }
    setModal('connect');
  };

  const preloadRoomId = roomId ?? preferredRoomId ?? null;
  const { snapshot, refresh: refreshSnapshot } = useRoomSnapshot(roomId, visible, { pageSize: 20 });
  const { isOnline } = useNetworkStatus();
  const squad = useSquadToday(preloadRoomId, visible);
  const activity = useSquadActivity(preloadRoomId, visible);
  const actions = useRoomActions(roomId);

  const [segment, setSegment] = useState<RoomSegment>('today');
  const [modal, setModal] = useState<ModalName>(null);
  const [picker, setPicker] = useState<'left' | 'right' | null>(null);
  const [leftId, setLeftId] = useState<string | null>(null);
  const [rightId, setRightId] = useState<string | null>(null);
  const [activeMemberSheet, setActiveMemberSheet] = useState<RankedSquadMember | null>(null);
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);
  const [chatTypingName, setChatTypingName] = useState<string | null>(null);
  const [scrolledHeader, setScrolledHeader] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [report, setReport] = useState<RoomMemberSnapshot | null>(null);
  const [block, setBlock] = useState<RoomMemberSnapshot | null>(null);
  const [takeoverTarget, setTakeoverTarget] = useState<{
    roomId?: string;
    code?: string;
    name: string;
  } | null>(null);
  const [showTrialEndingSheet, setShowTrialEndingSheet] = useState(false);
  const [showCharDetail, setShowCharDetail] = useState(false);
  const [levelUpCelebration, setLevelUpCelebration] = useState<{
    level: number;
    companionId: CompanionId;
    companionName: string;
    squadName: string;
  } | null>(null);

  const segments = useRef<RoomSegment[]>([]);
  const entryFromHome = useRef(false);

  useEffect(() => {
    if (!visible || !room || !room.level || room.level <= 1) return;
    let active = true;
    const key = `squad_seen_level_${room.id}`;
    void secureStoreAdapter.getItem(key).then((raw) => {
      if (!active) return;
      const seen = raw ? parseInt(raw, 10) : 0;
      if (Number.isFinite(seen) && seen > 0 && room.level! > seen) {
        const compId = room.companion_id ?? 'ember';
        const compName = room.companion_name?.trim() || getCompanionDefinition(compId).name;
        setLevelUpCelebration({
          level: room.level!,
          companionId: compId,
          companionName: compName,
          squadName: room.name,
        });
      }
      if (!seen || room.level! > seen) {
        void secureStoreAdapter.setItem(key, String(room.level));
      }
    });
    return () => {
      active = false;
    };
  }, [visible, room]);

  const trialProgress = useMemo(
    () =>
      room?.host_on_trial
        ? evaluateTrialDayProgress(room.host_trial_started_at, room.host_trial_ends_at)
        : null,
    [room?.host_on_trial, room?.host_trial_started_at, room?.host_trial_ends_at],
  );

  useEffect(() => {
    if (
      !visible ||
      !user?.id ||
      !room ||
      room.role !== 'host' ||
      !trialProgress?.shouldPromptEndingSoon
    ) {
      setShowTrialEndingSheet(false);
      return;
    }
    let cancelled = false;
    void hasDismissedTrialEndingToday(user.id, room.id).then((dismissed) => {
      if (!cancelled && !dismissed) {
        setShowTrialEndingSheet(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [visible, user?.id, room, trialProgress?.shouldPromptEndingSoon]);

  const closeEntry = () => {
    const returnHome = entryFromHome.current;
    entryFromHome.current = false;
    setModal(null);
    router.setParams({ returnTo: undefined });
    if (returnHome) closeBrowserModalsThen(() => router.navigate('/(tabs)/today'));
  };

  useEffect(() => {
    const nextChat = visible && segment === 'chat' ? 'open' : undefined;
    if (params.chat !== nextChat) {
      router.setParams({ chat: nextChat });
    }
  }, [router, visible, segment, params.chat]);

  const selectSegment = (next: RoomSegment) => {
    if (next === segment) return;
    segments.current.push(segment);
    setScrolledHeader(false);
    setSegment(next);
  };

  useEffect(() => {
    setSegment('today');
    segments.current = [];
    setLeftId(null);
    setRightId(null);
    setPicker(null);
    setActiveMemberSheet(null);
    setScrolledHeader(false);
  }, [roomId]);

  useEffect(() => {
    if (params.action === 'create') {
      entryFromHome.current = params.returnTo === 'home';
      if (isFreeAtRoomLimit) {
        setTakeoverTarget(null);
        setModal('paywall');
      } else {
        setModal('connect');
      }
      router.setParams({ action: undefined });
    } else if (params.action === 'invite' && roomId) {
      entryFromHome.current = params.returnTo === 'home';
      setModal('invite');
      router.setParams({ action: undefined });
    } else if (params.action === 'join') {
      entryFromHome.current = params.returnTo === 'home';
      setModal('join');
      router.setParams({ action: undefined });
    }
  }, [params.action, params.returnTo, router, roomId, inviteBlocked, isFreeAtRoomLimit]);

  useEffect(() => {
    const validSegments: readonly RoomSegment[] = ['today', 'chat', 'progress', 'members'];
    if (params.tab && (validSegments as readonly string[]).includes(params.tab) && roomId) {
      setSegment(params.tab as RoomSegment);
      if (params.tab === 'chat' && params.prefill) {
        setChatPrefill(params.prefill);
      }
      router.setParams({ tab: undefined, prefill: undefined });
    }
  }, [params.tab, params.prefill, roomId, router]);

  useBrowserModalBack(
    modal !== null || report !== null || block !== null || activeMemberSheet !== null,
    () => {
      if (activeMemberSheet) setActiveMemberSheet(null);
      else if (
        modal === 'connect' ||
        modal === 'join' ||
        modal === 'invite' ||
        modal === 'inviteGate'
      )
        closeEntry();
      else {
        setModal(null);
        setReport(null);
        setBlock(null);
      }
    },
  );

  useEffect(() => {
    if (!visible || segment === 'today') return;
    return BackHandler.addEventListener('hardwareBackPress', () => {
      if (params.returnTo === 'chat') {
        router.setParams({ returnTo: undefined, chat: undefined });
        router.navigate('/(tabs)/chat' as Href);
        return true;
      }
      setSegment(segments.current.pop() ?? 'today');
      return true;
    }).remove;
  }, [visible, segment, params.returnTo, router]);

  const waiting = Boolean(
    room && !room.is_solo_free && (room.state === 'dormant' || room.member_count < 2),
  );
  const locked = Boolean(
    room && (room.state === 'locked' || (room.host_lapsed_reason != null && !room.is_solo_free)),
  );
  const canChat = Boolean(roomId && room?.state === 'active' && !waiting && !locked);
  const isPro = Boolean(hasActiveAccess && currentTier === 'pro' && !isTrial);
  const chatPreviewOptions = useMemo(
    () => ({
      userId: user?.id,
      markRead: false,
    }),
    [user?.id],
  );
  const preview = useRoomChat(roomId, visible && canChat && segment !== 'chat', chatPreviewOptions);

  const refresh = useCallback(async () => {
    await Promise.all([
      roomsHook.refresh(),
      refreshSnapshot(),
      squad.refresh(),
      activity.refresh(),
      requests.refresh(),
    ]);
  }, [activity, refreshSnapshot, requests, roomsHook, squad]);

  useEffect(() => {
    if (!roomId || !visible || squadTopTab !== 'my_squad') return;
    let active = true;
    void fetchSquadDailyMatrix(roomId, matrixDate)
      .then((res) => {
        if (active) setMatrixData(res);
      })
      .catch(() => {
        if (active) setMatrixData(null);
      });
    return () => {
      active = false;
    };
  }, [roomId, visible, squadTopTab, matrixDate, squad.data?.members]);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, 15000);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  const rawMembers = squad.data?.members;
  const members = useMemo(() => rawMembers ?? [], [rawMembers]);
  const matrixMembers = useMemo<SquadMatrixMember[]>(() => {
    if (matrixData?.room_id === roomId && matrixData.local_date === matrixDate) {
      return matrixData.members;
    }
    return [...members]
      .sort((a, b) => Number(Boolean(b.is_self)) - Number(Boolean(a.is_self)))
      .map((m) => ({
        user_id: m.user_id,
        username: m.username,
        display_name: m.nickname || m.username,
        role: m.role,
        is_self: Boolean(m.is_self),
        avatar_url: m.avatar_url ?? null,
        goal: m.goal ?? null,
        weekly_rate_kg: null,
        height_cm: m.height_cm ?? null,
        weight_kg: m.weight_kg ?? null,
        steps:
          m.steps != null ? { value: Math.round(m.steps), target: m.targets?.steps ?? 8000 } : null,
        workout: { completed: m.workout_today ? 1 : 0, total: 0 },
        nutrition: {
          calories: Math.round(m.calories ?? 0),
          calorie_target: m.targets?.calories ?? 0,
          protein: Math.round(m.protein ?? 0),
          protein_target: m.targets?.protein ?? 0,
          carbs: Math.round(m.carbs ?? 0),
          carbs_target: m.targets?.carbs ?? 0,
          fat: Math.round(m.fat ?? 0),
          fat_target: m.targets?.fat ?? 0,
          fiber: 0,
        },
        water:
          m.water != null ? { ml: Math.round(m.water), target_ml: m.targets?.water ?? 2500 } : null,
      }));
  }, [matrixData, roomId, matrixDate, members]);
  const chatViewOptions = useMemo(
    () => ({
      userId: user?.id,
      userNickname: profile?.nickname,
      username: profile?.username,
    }),
    [user?.id, profile?.nickname, profile?.username],
  );
  const chatMentionMembers = useMemo(
    () =>
      members.map((member) => ({
        user_id: member.user_id,
        username: member.username,
        nickname: member.nickname,
      })),
    [members],
  );
  const left =
    members.find((member) => member.user_id === leftId) ??
    members.find((member) => member.is_self) ??
    members[0];
  const right =
    members.find((member) => member.user_id === rightId && member.user_id !== left?.user_id) ??
    members.find((member) => member.user_id !== left?.user_id);
  const managementMembers = useMemo(() => snapshot?.members ?? [], [snapshot?.members]);

  const openComparePair = (targetLeftId: string, targetRightId: string) => {
    if (!room) return;
    router.push(
      ('/squad/compare?room=' +
        encodeURIComponent(room.id) +
        '&left=' +
        encodeURIComponent(targetLeftId) +
        '&right=' +
        encodeURIComponent(targetRightId)) as Href,
    );
  };

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const y = contentOffset.y;
    const scrollableDistance = contentSize.height - layoutMeasurement.height;
    setScrolledHeader((prev) => {
      if (prev) return y > 16;
      return y > STICKY_HEADER_SCROLL_Y && scrollableDistance > 220;
    });
  }, []);

  const bottomSpacer = getTabBarHeight(fontScale) + insets.bottom + v1Space.lg;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={localStyles.screen} testID="screen-room">
      <RoomHeader
        onBack={() => {
          if (params.returnTo === 'chat') {
            router.setParams({ returnTo: undefined, chat: undefined });
            router.navigate('/(tabs)/chat' as Href);
          } else {
            setSegment(segments.current.pop() ?? 'today');
          }
        }}
        currentRoom={room}
        allRooms={roomsHook.rooms}
        currentUserId={user?.id}
        pendingRequestsCount={requests.incoming.length + (requests.incomingTransfers?.length ?? 0)}
        activeSegment={segment}
        chatUnreadCount={canChat ? preview.unreadCount : 0}
        typingText={segment === 'chat' ? chatTypingName : null}
        collapsed={segment !== 'chat' && scrolledHeader && !waiting && !locked && Boolean(room)}
        isWaiting={waiting}
        onSelectSegment={(nextSeg) => {
          if (locked) return;
          selectSegment(nextSeg);
        }}
        onOpenInbox={() => {
          setModal('inbox');
        }}
        onOpenSettings={() => {
          if (locked) return;
          setModal('settings');
        }}
        onOpenPrivacy={() => {
          if (locked) return;
          setModal('privacy');
        }}
        onOpenSwitcher={() => setModal('switcher')}
        onSwitchRoom={(item) => {
          rememberSquad(item.id);
          router.setParams({ room: item.id, mention: undefined });
        }}
        onCreateOrJoin={handleCreateSquadAction}
      />

      {segment === 'chat' && room ? (
        <View style={localStyles.flex}>
          {!canChat ? (
            <View style={localStyles.emptyStateCard}>
              <V1Text variant="body" color="textMid">
                {t(waiting ? 'rooms.dormant.subtitle' : 'chat.pausedTitle')}
              </V1Text>
            </View>
          ) : (
            <ChatView
              key={room.id}
              roomId={room.id}
              roomName={room.name}
              pinnedGoal={squad.data?.pinned_goal ?? room.pinned_goal}
              prefillText={chatPrefill}
              onPrefillConsumed={() => setChatPrefill(null)}
              onTypingSummaryChange={setChatTypingName}
              isVisible={visible}
              options={chatViewOptions}
              focusedMentionId={params.mention}
              onPressMember={(id) => {
                const member = members.find((item) => item.user_id === id && !item.is_self);
                if (member) setActiveMemberSheet(member);
              }}
              mentionMembers={chatMentionMembers}
            />
          )}
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={handleScroll}
          contentContainerStyle={[localStyles.scrollContent, { paddingBottom: bottomSpacer }]}
          refreshControl={
            <RefreshControl
              refreshing={pullRefreshing}
              onRefresh={() => {
                setPullRefreshing(true);
                void refresh().finally(() => setPullRefreshing(false));
              }}
              tintColor={v1Colors.apricot}
            />
          }
        >
          {roomsHook.loading && !room ? (
            <V1Text variant="body" color="textLo">
              {t('common.loading')}
            </V1Text>
          ) : roomsHook.error && !room ? (
            <View style={localStyles.emptyStateCard}>
              {isOnline === false ? (
                <OfflineRefreshPill testID="room-offline-pill" />
              ) : (
                <>
                  <Text accessibilityRole="alert">{t('common.errorBody')}</Text>
                  <Button
                    variant="secondary"
                    label={t('common.retry')}
                    onPress={() => void refresh()}
                    testID="retry-room-list"
                  />
                </>
              )}
            </View>
          ) : !room ? (
            <View style={localStyles.emptyStateCard}>
              <Text variant="title1">{t('socialUpdate.connect')}</Text>
              <Text>{t('socialUpdate.choose')}</Text>
              <Button
                label={t('homeRefresh.create')}
                onPress={() => setModal('connect')}
                testID="open-squad-connect-modal"
              />
              <Button
                variant="secondary"
                label={t('squadTrialV1.createSheet.footerHasCode')}
                onPress={() => setModal('join')}
                testID="open-squad-join-code-modal"
              />
              <Button
                variant="secondary"
                label={t('companionsV1.finderTabSquads')}
                onPress={() => router.push('/discover?tab=squads' as Href)}
                testID="open-squad-browse-modal"
              />
            </View>
          ) : locked ? (
            <LockedRoomPausedState
              room={room}
              currentUserId={user?.id}
              members={managementMembers}
              onKeepRoomGoing={() => {
                if (isPro) {
                  void sponsor(room.id).then(() => refresh());
                  return;
                }
                setTakeoverTarget({ roomId: room.id, name: room.name });
                setModal('paywall');
              }}
              onTransferOwnership={() => setModal('transfer')}
              onTakeOverSquad={() => {
                setTakeoverTarget({ roomId: room.id, name: room.name });
                setModal('takeover');
              }}
              onAskOwnerToResume={async () => {
                await roomsHook.nudgeHostToResume(room.id);
              }}
              onAcceptTransferWithPro={() => {
                if (isPro) {
                  void sponsor(room.id).then(() => refresh());
                  return;
                }
                setTakeoverTarget({ roomId: room.id, name: room.name });
                setModal('paywall');
              }}
              onDeclineTransfer={async () => {
                await roomsHook.declineOwnershipTransfer(room.id);
                await requests.refresh?.();
              }}
              onLeaveRoom={async () => {
                await roomsHook.leaveRoom(room.id);
                router.setParams({ room: undefined, mention: undefined });
              }}
            />
          ) : waiting ? (
            <DormantWaitingState roomCode={room.code} />
          ) : squad.error && !squad.data ? (
            <View style={localStyles.emptyStateCard}>
              {isOnline === false ? (
                <OfflineRefreshPill testID="room-offline-pill" />
              ) : (
                <>
                  <Text accessibilityRole="alert">{t('common.errorBody')}</Text>
                  <Button
                    variant="secondary"
                    label={t('common.retry')}
                    onPress={() => void squad.refresh()}
                    testID="retry-squad-today"
                  />
                </>
              )}
            </View>
          ) : squad.loading && !squad.data ? (
            <V1Text variant="body" color="textLo">
              {t('common.loading')}
            </V1Text>
          ) : segment === 'progress' ? (
            <View style={localStyles.stack}>
              <SquadLeaderboardV1
                members={members}
                onPressMember={(member) => setActiveMemberSheet(member)}
                onInvite={() => setModal('invite')}
                onShareCode={() => {
                  void setStringAsync(room.code).catch(() => undefined);
                  void Share.share({
                    message: t('squadV1.shareInvite', { name: room.name, code: room.code }),
                  }).catch(() => undefined);
                }}
              />
              <RoomProgressView roomId={room.id} />
            </View>
          ) : (
            <View style={localStyles.stack}>
              {isOnline === false ? (
                <View style={{ marginBottom: v1Space.xs }}>
                  <OfflineRefreshPill testID="room-offline-pill" />
                </View>
              ) : null}

              {/* Top Segmented Toggle: My Squad | Discover */}
              <View style={localStyles.topSegment}>
                <Pressable
                  onPress={() => setSquadTopTab('my_squad')}
                  style={[
                    localStyles.topSegmentBtn,
                    squadTopTab === 'my_squad' ? localStyles.topSegmentBtnActive : null,
                  ]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: squadTopTab === 'my_squad' }}
                  testID="squad-tab-my-squad"
                >
                  <V1Text
                    variant="label"
                    color={squadTopTab === 'my_squad' ? 'onBrand' : 'textMid'}
                    style={localStyles.topSegmentText}
                  >
                    My Squad
                  </V1Text>
                </Pressable>
                <Pressable
                  onPress={() => setSquadTopTab('discover')}
                  style={[
                    localStyles.topSegmentBtn,
                    squadTopTab === 'discover' ? localStyles.topSegmentBtnActive : null,
                  ]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: squadTopTab === 'discover' }}
                  testID="squad-tab-discover"
                >
                  <V1Text
                    variant="label"
                    color={squadTopTab === 'discover' ? 'onBrand' : 'textMid'}
                    style={localStyles.topSegmentText}
                  >
                    Discover
                  </V1Text>
                </Pressable>
              </View>

              {squadTopTab === 'discover' ? (
                <SquadBrowseViewV1 onSquadJoined={() => void refresh()} />
              ) : (
                <>
                  {/* Selected Squad Switcher Card (preserves multi-squad dropdown) */}
                  <Pressable
                    onPress={() => setModal('switcher')}
                    style={localStyles.squadCard}
                    accessibilityRole="button"
                    accessibilityLabel={`Switch squad. Currently ${room.name}`}
                    testID="btn-squad-switcher-card"
                  >
                    <View style={localStyles.squadMascotWrap}>
                      <Companion
                        character={room.companion_id ?? 'ember'}
                        state={waterPulseCount > 0 ? 'water' : 'idle'}
                        size={44}
                        showPosterOnly
                      />
                    </View>
                    <View style={localStyles.flex}>
                      <V1Text
                        variant="titleS"
                        color="textHi"
                        numberOfLines={1}
                        style={localStyles.squadCardName}
                      >
                        {room.name}
                      </V1Text>
                      <V1Text variant="micro" color="textLo" tabular>
                        {`${room.member_count} ${room.member_count === 1 ? 'member' : 'members'}`}
                      </V1Text>
                    </View>
                    <ChevronRightIcon size={18} color={v1Colors.textMid} />
                  </Pressable>

                  {/* Today's Activity Comparison Matrix */}
                  <SquadActivityMatrixCard
                    localDate={matrixDate}
                    members={matrixMembers}
                    onPressDate={() => setMatrixCalendarOpen(true)}
                    onPressMember={(member) => {
                      router.push(
                        `/squad/person?room=${encodeURIComponent(room.id)}&member=${encodeURIComponent(member.user_id)}&date=${encodeURIComponent(matrixDate)}` as Href,
                      );
                    }}
                  />

                  {/* 4 Bottom Quick-Action Tiles */}
                  <View style={localStyles.quickRow}>
                    <Pressable
                      onPress={() =>
                        router.push(`/squad/history?room=${encodeURIComponent(room.id)}` as Href)
                      }
                      style={localStyles.quickTile}
                      accessibilityRole="button"
                      accessibilityLabel="History"
                      testID="btn-squad-quick-history"
                    >
                      <HistoryClockIcon size={20} color={v1Colors.apricot} />
                      <V1Text variant="micro" color="textHi" style={localStyles.quickLabel}>
                        History
                      </V1Text>
                    </Pressable>

                    <Pressable
                      onPress={() => setChallengesOpen(true)}
                      style={localStyles.quickTile}
                      accessibilityRole="button"
                      accessibilityLabel="Challenges"
                      testID="btn-squad-quick-challenges"
                    >
                      <TrophyIcon size={20} color={v1Colors.apricot} />
                      <V1Text variant="micro" color="textHi" style={localStyles.quickLabel}>
                        Challenges
                      </V1Text>
                    </Pressable>

                    <Pressable
                      onPress={() => selectSegment('progress')}
                      style={localStyles.quickTile}
                      accessibilityRole="button"
                      accessibilityLabel="Leaderboard"
                      testID="btn-squad-quick-leaderboard"
                    >
                      <ChartBarIcon size={20} color={v1Colors.apricot} />
                      <V1Text variant="micro" color="textHi" style={localStyles.quickLabel}>
                        Leaderboard
                      </V1Text>
                    </Pressable>

                    <Pressable
                      onPress={() => selectSegment('chat')}
                      style={localStyles.quickTile}
                      accessibilityRole="button"
                      accessibilityLabel="Chat"
                      testID="btn-squad-quick-chat"
                    >
                      <ChatBubbleIcon size={20} color={v1Colors.apricot} />
                      <V1Text variant="micro" color="textHi" style={localStyles.quickLabel}>
                        Chat
                      </V1Text>
                    </Pressable>
                  </View>

                  <SquadTrialCardV1
                    room={room}
                    isOwner={room.role === 'host'}
                    onGoPro={() => {
                      setTakeoverTarget({ roomId: room.id, name: room.name });
                      setModal('paywall');
                    }}
                    onTransfer={() => setModal('transfer')}
                  />
                </>
              )}
            </View>
          )}
        </ScrollView>
      )}

      <SquadMemberSheetV1
        visible={Boolean(activeMemberSheet)}
        roomId={roomId}
        key={roomId + ':' + activeMemberSheet?.user_id}
        member={activeMemberSheet}
        onBlocked={() => {
          setActiveMemberSheet(null);
          void refresh();
        }}
        onRemoveMember={
          room?.role === 'host' &&
          activeMemberSheet &&
          !activeMemberSheet.is_self &&
          activeMemberSheet.role !== 'host'
            ? async () => {
                await actions.removeMember(activeMemberSheet.user_id);
                setActiveMemberSheet(null);
                void refresh();
              }
            : undefined
        }
        onClose={() => setActiveMemberSheet(null)}
        onCompare={(member) => {
          setActiveMemberSheet(null);
          const selfOrOther =
            members.find((m) => m.is_self && m.user_id !== member.user_id) ??
            members.find((m) => m.user_id !== member.user_id);
          if (selfOrOther) {
            openComparePair(selfOrOther.user_id, member.user_id);
          }
        }}
        onMessage={async (member) => {
          const threadId = await getOrCreateDirectThread(member.user_id, 'squad');
          setActiveMemberSheet(null);
          closeBrowserModalsThen(() => router.push(`/messages/${threadId}` as Href));
        }}
      />

      <SquadSwitcherSheetV1
        visible={modal === 'switcher'}
        rooms={roomsHook.rooms}
        currentRoomId={roomId}
        currentUserId={user?.id}
        onClose={() => setModal(null)}
        onSelectRoom={(item) => {
          rememberSquad(item.id);
          router.setParams({ room: item.id, mention: undefined });
        }}
        onCreateSquad={handleCreateSquadAction}
        onJoinByCode={async (code) => {
          const result = await roomsHook.joinByCode(code);
          if (result?.room_id) {
            rememberSquad(result.room_id);
            router.setParams({ room: result.room_id, mention: undefined, returnTo: undefined });
          }
        }}
      />

      {modal === 'connect' && (
        <SquadConnectModal
          visible
          onClose={closeEntry}
          isPlusOrPro={hasActiveAccess || (!isTrial && roomsHook.rooms.length === 0)}
          onOpenPaywall={() => setModal('paywall')}
          onStartTrialSquad={async (name, companionId) => {
            const result = await roomsHook.createTrialSquad(name);
            if (result?.room_id && companionId && companionId !== 'ember') {
              await setRoomCompanion(result.room_id, companionId).catch(() => {});
              await roomsHook.refresh();
            }
            entryFromHome.current = false;
            rememberSquad(result.room_id);
            router.setParams({ room: result.room_id, mention: undefined, returnTo: undefined });
            setModal(null);
            return result;
          }}
          onCreateSquad={async (name, companionId) => {
            const result = await roomsHook.createRoom(name);
            if (result?.room_id && companionId && companionId !== 'ember') {
              await setRoomCompanion(result.room_id, companionId).catch(() => {});
              await roomsHook.refresh();
            }
            entryFromHome.current = false;
            rememberSquad(result.room_id);
            router.setParams({ room: result.room_id, mention: undefined, returnTo: undefined });
            setModal(null);
            return result;
          }}
          onJoinSquad={() => setModal('join')}
        />
      )}
      {modal === 'join' && (
        <JoinByCodeModal
          visible
          onClose={closeEntry}
          onLookupCode={roomsHook.lookupRoomByCode}
          onTakeOverPausedCode={(code, squadName) => {
            setTakeoverTarget({ code, name: squadName || code });
            setModal('takeover');
          }}
          onOpenExistingRoom={(id) => {
            entryFromHome.current = false;
            router.setParams({ room: id, mention: undefined, returnTo: undefined });
          }}
          onStartOwn={() => setModal('connect')}
          onJoinByCode={async (code) => {
            const result = await roomsHook.joinByCode(code);
            if (result?.room_id) {
              entryFromHome.current = false;
              router.setParams({ room: result.room_id, mention: undefined, returnTo: undefined });
            }
          }}
        />
      )}
      {modal === 'inbox' && (
        <RequestsInboxModal
          visible
          incoming={requests.incoming}
          outgoing={requests.outgoing}
          incomingTransfers={requests.incomingTransfers ?? []}
          outgoingTransfers={requests.outgoingTransfers ?? []}
          onClose={() => setModal(null)}
          onRespond={async (id, accept) => {
            await requests.respondToRequest(id, accept);
            await refresh();
          }}
          onCancel={requests.cancelRequest}
          onAcceptTransfer={(transferRoomId) => {
            if (isPro) {
              void sponsor(transferRoomId).then(async () => {
                await refresh();
                await requests.refresh?.();
              });
              return;
            }
            const targetRoom = roomsHook.rooms.find((r) => r.id === transferRoomId);
            setTakeoverTarget({
              roomId: transferRoomId,
              name: targetRoom?.name ?? transferRoomId,
            });
            setModal('paywall');
          }}
          onDeclineTransfer={async (transferRoomId) => {
            await roomsHook.declineOwnershipTransfer(transferRoomId);
            await requests.refresh?.();
          }}
          onOpenPaywall={() => setModal('paywall')}
        />
      )}
      {modal === 'privacy' && roomId && (
        <SquadVisibilityModal visible roomId={roomId} onClose={() => setModal(null)} />
      )}
      {modal === 'settings' && room && (
        <RoomSettingsModal
          visible
          room={room}
          members={managementMembers}
          currentUserId={user?.id ?? ''}
          onClose={() => setModal(null)}
          onSetWhoCanInvite={actions.setWhoCanInvite}
          onRemoveMember={async (id) => {
            await actions.removeMember(id);
            await refresh();
          }}
          onTransferHost={async (id) => {
            await actions.transferHost(id);
            await refresh();
          }}
          onLeaveRoom={async () => {
            const leftId = room.id;
            await roomsHook.leaveRoom(leftId);
            if (savedSquadId === leftId) rememberSquad(null);
            setModal(null);
            router.setParams({ room: undefined, mention: undefined });
          }}
          onReportUser={(member) => {
            setModal(null);
            setReport(member);
          }}
          onBlockUser={(member) => {
            setModal(null);
            setBlock(member);
          }}
          onOpenJoinRequests={room.role === 'host' ? () => setModal('joinRequests') : undefined}
        />
      )}
      {modal === 'joinRequests' && room && (
        <SquadJoinRequestsSheetV1
          visible
          roomId={room.id}
          onClose={() => setModal(null)}
          onUpdated={() => {
            void refresh();
          }}
        />
      )}
      {room ? (
        <SquadCharacterDetailSheetV1
          visible={showCharDetail}
          roomId={room.id}
          onClose={() => setShowCharDetail(false)}
          onCompanionSwitched={() => {
            void roomsHook.refresh();
          }}
        />
      ) : null}
      {levelUpCelebration ? (
        <SquadLevelUpModalV1
          visible
          companionId={levelUpCelebration.companionId}
          companionName={levelUpCelebration.companionName}
          squadName={levelUpCelebration.squadName}
          level={levelUpCelebration.level}
          onShareWithSquad={() => {
            setChatPrefill(
              `${levelUpCelebration.companionName} grew to Level ${levelUpCelebration.level}.`,
            );
            setLevelUpCelebration(null);
            selectSegment('chat');
          }}
          onClose={() => setLevelUpCelebration(null)}
        />
      ) : null}
      {modal === 'inviteGate' && room && (
        <InviteNeedsTrialSheetV1
          visible
          roomName={room.name}
          level={room.level ?? 1}
          companionId={room.companion_id ?? 'ember'}
          trialEligible={!hasActiveAccess && !isTrial && !isLapsed}
          loading={startingTrialInvite}
          onStartTrial={async () => {
            if (startingTrialInvite) return;
            setStartingTrialInvite(true);
            try {
              await roomsHook.startTrialAndUnlock();
              await refreshSub?.();
              await refresh();
              setModal(null);
            } finally {
              setStartingTrialInvite(false);
            }
          }}
          onGoPro={() => {
            setTakeoverTarget({ roomId: room.id, name: room.name });
            setModal('paywall');
          }}
          onClose={closeEntry}
        />
      )}
      {modal === 'invite' && room && (
        <InviteUserModal
          key={room.id + ':' + user?.id}
          visible
          roomId={room.id}
          members={[profile?.username, ...members.map((member) => member.username)].filter(
            (v): v is string => Boolean(v),
          )}
          pending={requests.outgoing
            .filter(
              (request) =>
                request.room_id === room.id &&
                request.type === 'invitation' &&
                request.status === 'pending',
            )
            .map((request) => request.recipient_profile?.username)
            .filter((v): v is string => Boolean(v))}
          hostOnly={room.who_can_invite === 'host_only' && room.role !== 'host'}
          onClose={closeEntry}
          onSearchUsers={requests.searchUsers}
          onSendInvitation={requests.sendInvitation}
        />
      )}
      {modal === 'transfer' && room && (
        <TransferOwnershipModalV1
          visible
          roomName={room.name}
          members={managementMembers}
          currentUserId={user?.id ?? ''}
          onClose={() => setModal(null)}
          onSendRequest={async (targetUserId) => {
            await roomsHook.requestOwnershipTransfer(room.id, targetUserId);
            await requests.refresh?.();
          }}
        />
      )}
      {modal === 'takeover' && takeoverTarget && (
        <TakeOverSquadSheetV1
          visible
          squadName={takeoverTarget.name}
          onClose={() => {
            setTakeoverTarget(null);
            if (entryFromHome.current) closeEntry();
            else setModal(null);
          }}
          onGoProAndTakeOver={() => {
            setModal('paywall');
          }}
        />
      )}
      {showTrialEndingSheet && room && trialProgress && (
        <TrialEndingSheetV1
          visible
          roomName={room.name}
          memberCount={room.member_count}
          endsAtIso={trialProgress.endsAtIso}
          daysRemaining={trialProgress.daysRemaining}
          isOwner={room.role === 'host'}
          onGoPro={() => {
            setShowTrialEndingSheet(false);
            setTakeoverTarget({ roomId: room.id, name: room.name });
            setModal('paywall');
          }}
          onTransfer={() => {
            setShowTrialEndingSheet(false);
            setModal('transfer');
          }}
          onRemindTomorrow={() => {
            if (user?.id) {
              void dismissTrialEndingUntilTomorrow(user.id, room.id);
            }
            setShowTrialEndingSheet(false);
          }}
          onClose={() => setShowTrialEndingSheet(false)}
        />
      )}
      {modal === 'paywall' && (
        <PaywallModal
          visible
          context={locked || takeoverTarget ? 'keep_going' : 'room'}
          sponsorRoomId={takeoverTarget?.roomId ?? (locked ? (roomId ?? undefined) : undefined)}
          sponsorRoomCode={takeoverTarget?.code}
          onClose={() => {
            setTakeoverTarget(null);
            if (entryFromHome.current) closeEntry();
            else setModal(null);
          }}
          onSuccess={() => {
            setModal(null);
            setTakeoverTarget(null);
            void refresh();
          }}
        />
      )}
      {report && (
        <ReportModal
          visible
          targetType="user"
          targetId={report.user_id}
          targetName={report.nickname}
          onClose={() => setReport(null)}
          onSubmitReport={actions.reportTarget}
        />
      )}
      <SquadCalendarPickerModal
        visible={matrixCalendarOpen}
        selectedDate={matrixDate}
        onSelectDate={setMatrixDate}
        onClose={() => setMatrixCalendarOpen(false)}
      />

      <Modal
        visible={challengesOpen}
        animationType="slide"
        onRequestClose={() => setChallengesOpen(false)}
      >
        <SafeAreaView style={localStyles.screen}>
          <View style={localStyles.challengesHeader}>
            <Pressable
              onPress={() => setChallengesOpen(false)}
              style={localStyles.challengesBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <ChevronLeftIcon size={20} color={v1Colors.textHi} />
            </Pressable>
            <V1Text variant="titleS" color="textHi" style={localStyles.squadCardName}>
              Challenges
            </V1Text>
            <View style={localStyles.challengesBack} />
          </View>
          <ChallengesView />
        </SafeAreaView>
      </Modal>

      {block && (
        <BlockUserModal
          visible
          targetMember={block}
          onClose={() => setBlock(null)}
          onConfirmBlock={async (id) => {
            await actions.blockUser(id);
            await refresh();
          }}
        />
      )}
    </SafeAreaView>
  );
}

const localStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: v1Colors.bg0,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: v1Layout.screenPaddingX,
    paddingTop: v1Space.xs,
  },
  stack: {
    gap: v1Space.lg,
  },
  emptyStateCard: {
    padding: v1Space.lg,
    gap: v1Space.md,
  },
  topSegment: {
    flexDirection: 'row',
    backgroundColor: v1Colors.s1,
    borderRadius: v1Radius.full,
    borderWidth: v1Borders.width,
    borderColor: v1Colors.hairline,
    padding: 4,
    gap: 4,
  },
  topSegmentBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: v1Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topSegmentBtnActive: {
    backgroundColor: v1Colors.apricot,
  },
  topSegmentText: {
    fontFamily: v1Fonts.semibold,
  },
  squadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: v1Space.md,
    backgroundColor: v1Colors.s1,
    borderRadius: v1Radius.card,
    borderWidth: v1Borders.width,
    borderColor: v1Colors.hairline,
    paddingHorizontal: v1Space.md,
    paddingVertical: v1Space.sm,
    minHeight: 68,
  },
  squadMascotWrap: {
    width: 48,
    height: 48,
    borderRadius: v1Radius.full,
    backgroundColor: v1Colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  squadCardName: {
    fontFamily: v1Fonts.bold,
  },
  quickRow: {
    flexDirection: 'row',
    gap: v1Space.sm,
  },
  quickTile: {
    flex: 1,
    minHeight: 74,
    backgroundColor: v1Colors.s1,
    borderRadius: v1Radius.card,
    borderWidth: v1Borders.width,
    borderColor: v1Colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: v1Space.sm,
    paddingHorizontal: 4,
  },
  quickLabel: {
    fontFamily: v1Fonts.semibold,
  },
  challengesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: v1Layout.screenPaddingX,
    paddingVertical: v1Space.sm,
    borderBottomWidth: v1Borders.width,
    borderBottomColor: v1Colors.hairline,
  },
  challengesBack: {
    width: v1Layout.minTouchTarget,
    height: v1Layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
