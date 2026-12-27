import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import {
  Card,
  Input,
  ScreenWrapper,
  SearchIcon,
  Segmented,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { matchesPerson } from '@/components/people/personSearch';
import type { SocialProfile } from '@calipartner/core';
import { searchSocialProfiles } from '@/services/socialProfileService';
import { listSquadContacts } from '@/services/directMessageService';
import { useRooms } from '@/hooks/useRooms';
import { t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import { getChatMessages, getChatUnreadCount } from '@/services/chatService';
import {
  getOrCreateDirectThread,
  listDirectThreads,
  type DirectThreadSummary,
} from '@/services/directMessageService';
import type { RoomSummary } from '@/types/rooms';

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return t('messagesV1.nowLabel');
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

export function MessagesInboxV1Screen(): React.JSX.Element {
  const { user, profile } = useAuth();
  const initial = (
    profile?.nickname?.trim() ||
    profile?.username?.trim() ||
    user?.email?.trim() ||
    'Y'
  )
    .charAt(0)
    .toUpperCase();
  return <Inbox key={user?.id ?? 'guest'} owner={user?.id} profileInitial={initial} />;
}

function Inbox({ owner, profileInitial }: { owner?: string; profileInitial: string }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const opening = useRef(false);
  const focus = useRef(0);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  const { rooms, loading: roomsLoading, error: roomsError, refresh } = useRooms();

  const [tab, setTab] = useState<'squads' | 'direct'>(
    params.tab === 'squads' ? 'squads' : 'direct',
  );

  useEffect(() => {
    if (params.tab === 'squads' || params.tab === 'direct') {
      setTab(params.tab);
      router.setParams({ tab: undefined });
    }
  }, [params.tab, router]);
  const [searchOpen, setSearchOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [directThreads, setDirectThreads] = useState<DirectThreadSummary[]>([]);
  const [directLoading, setDirectLoading] = useState(true);
  const [directError, setDirectError] = useState<string | null>(null);
  const [squadPreviews, setSquadPreviews] = useState<
    Record<string, { text: string; date?: string; unread: number }>
  >({});

  const [contacts, setContacts] = useState<SocialProfile[]>([]);
  const [matches, setMatches] = useState<SocialProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [attempt, retry] = useState(0);
  const handle = query.trim().toLowerCase().replace(/^@/, '');
  useFocusEffect(
    useCallback(() => {
      let current = true;
      setSearchError(false);
      setMatches([]);
      setSearching(false);
      if (!owner || tab !== 'direct' || !/^[a-z0-9_.]{3,20}$/.test(handle)) return;
      setSearching(true);
      const timer = setTimeout(
        async () => {
          try {
            const result = await searchSocialProfiles(
              await getDb(),
              getSupabase(),
              owner,
              handle,
              true,
            );
            if (current) setMatches(result.data);
          } catch {
            if (current) setSearchError(true);
          } finally {
            if (current) setSearching(false);
          }
        },
        attempt > 0 ? 150 : 300,
      );
      return () => {
        current = false;
        clearTimeout(timer);
      };
    }, [owner, tab, handle, attempt]),
  );
  const loadDirect = useCallback(async () => {
    if (!owner) {
      setDirectThreads([]);
      setDirectLoading(false);
      return;
    }
    setDirectLoading(true);
    setDirectError(null);
    try {
      const [inbox, people] = await Promise.allSettled([listDirectThreads(), listSquadContacts()]);
      setDirectThreads(inbox.status === 'fulfilled' ? inbox.value : []);
      setContacts(people.status === 'fulfilled' ? people.value : []);
      if (inbox.status === 'rejected' || people.status === 'rejected')
        setDirectError(t('messagesV1.listFailed'));
    } catch {
      setDirectError(t('messagesV1.listFailed'));
    } finally {
      setDirectLoading(false);
    }
  }, [owner]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      void loadDirect();
      return () => {
        focus.current++;
      };
    }, [loadDirect, refresh]),
  );

  useEffect(() => {
    let active = true;
    if (!rooms.length) {
      setSquadPreviews({});
      return;
    }
    void (async () => {
      const db = await getDb();
      const entries = await Promise.all(
        rooms.map(async (room) => {
          try {
            const [messages, unread] = await Promise.all([
              getChatMessages(getSupabase(), db, room.id, { limit: 1, ownerId: owner }),
              getChatUnreadCount(getSupabase(), room.id),
            ]);
            const last = messages.at(-1);
            return [
              room.id,
              {
                text: last?.deleted_at ? t('chat.deletedMessage') : (last?.text ?? ''),
                date: last?.created_at,
                unread,
              },
            ] as const;
          } catch {
            return [room.id, { text: '', unread: 0 }] as const;
          }
        }),
      );
      if (active) {
        setSquadPreviews(Object.fromEntries(entries));
      }
    })();
    return () => {
      active = false;
    };
  }, [rooms, owner]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredRooms = useMemo(() => {
    if (!normalizedQuery) return rooms;
    return rooms.filter((r) => r.name.toLowerCase().includes(normalizedQuery));
  }, [normalizedQuery, rooms]);

  const filteredDirect = useMemo(() => {
    if (!normalizedQuery) return directThreads;
    return directThreads.filter(
      (d) =>
        matchesPerson(normalizedQuery, d.partner_name, d.partner_username) ||
        (d.last_message ?? '').toLowerCase().includes(normalizedQuery),
    );
  }, [directThreads, normalizedQuery]);

  const started = new Set(directThreads.map((d) => d.partner_id));
  const unstarted = Array.from(
    new Map([...contacts, ...matches].map((person) => [person.id, person])).values(),
  ).filter(
    (person) =>
      !started.has(person.id) && matchesPerson(normalizedQuery, person.nickname, person.username),
  );
  const startConversation = async (partner: string) => {
    if (opening.current || !owner) return;
    const current = focus.current;
    opening.current = true;
    setOpeningId(partner);
    setOpenFailed(false);
    try {
      const threadId = await getOrCreateDirectThread(
        partner,
        contacts.some((c) => c.id === partner) ? 'squad' : 'username',
      );
      if (current === focus.current) router.push(`/messages/${threadId}` as never);
    } catch {
      if (current === focus.current) setOpenFailed(true);
    } finally {
      opening.current = false;
      setOpeningId(null);
    }
  };

  const openRoom = (room: RoomSummary) => {
    router.push({
      pathname: '/(tabs)/room',
      params: { room: room.id, tab: 'chat', chat: 'open', returnTo: 'chat' },
    });
  };

  return (
    <ScreenWrapper padded={false} testID="messages-inbox-v1">
      <View style={styles.headerRow}>
        <Text variant="displayL" color={colors.textHi}>
          {t('messagesV1.title')}
        </Text>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => {
              setSearchOpen((prev) => !prev);
              if (searchOpen) setQuery('');
            }}
            accessibilityRole="button"
            accessibilityLabel={t('messagesV1.searchToggleLabel')}
            testID="messages-search-toggle"
            style={styles.searchBtn}
          >
            <SearchIcon size={18} color={colors.textHi} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/(tabs)/me' as Href)}
            accessibilityRole="button"
            accessibilityLabel={t('tabs.me')}
            style={({ pressed }) => [styles.profileBtn, pressed ? styles.profilePressed : null]}
            testID="messages-profile-avatar"
          >
            <Text variant="buttonS" color="onBrand">
              {profileInitial}
            </Text>
          </Pressable>
        </View>
      </View>

      {searchOpen ? (
        <View style={styles.searchWrap}>
          <Input
            value={query}
            autoCorrect={false}
            autoCapitalize="none"
            onChangeText={(value) => {
              retry(0);
              setQuery(value);
            }}
            placeholder={t(
              tab === 'direct'
                ? 'rooms.inviteModal.searchPlaceholder'
                : 'messagesV1.searchPlaceholder',
            )}
            accessibilityLabel={t(
              tab === 'direct'
                ? 'rooms.inviteModal.searchPlaceholder'
                : 'messagesV1.searchPlaceholder',
            )}
            testID="messages-search-input"
          />
        </View>
      ) : null}

      <View style={styles.segmentWrap}>
        <Segmented
          options={[
            { value: 'squads', label: t('messagesV1.tabSquads') },
            { value: 'direct', label: t('messagesV1.tabDirect') },
          ]}
          value={tab}
          onChange={(val) => {
            setTab(val as 'squads' | 'direct');
            setQuery('');
          }}
          testID="messages-segmented"
        />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {tab === 'direct' ? (
          <>
            {directError || searchError ? (
              <Card>
                <Text variant="meta" color={colors.danger} accessibilityRole="alert">
                  {directError || t('common.errorBody')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  testID="retry-direct-inbox"
                  style={styles.link}
                  onPress={() => {
                    void loadDirect();
                    retry((n) => n + 1);
                  }}
                >
                  <Text variant="label" color={colors.apricot}>
                    {t('common.retry')}
                  </Text>
                </Pressable>
              </Card>
            ) : null}
            {filteredDirect.length > 0 ? (
              <Card style={styles.listCard}>
                {filteredDirect.map((item, idx) => {
                  const initial = item.partner_name.slice(0, 1).toUpperCase() || 'P';
                  const preview = item.last_message || t('messagesV1.sayHiPrompt');
                  const timeLabel = formatRelativeTime(item.last_message_at ?? item.created_at);
                  const unread = item.unread_count > 0;
                  return (
                    <Pressable
                      key={item.thread_id}
                      onPress={() => router.push(`/messages/${item.thread_id}` as never)}
                      accessibilityRole="button"
                      accessibilityLabel={item.partner_name}
                      testID={`direct-thread-${item.thread_id}`}
                      style={[styles.threadRow, idx > 0 && styles.threadDivider]}
                    >
                      <View
                        style={[
                          styles.avatarCircle,
                          unread ? styles.avatarHighlight : styles.avatarMuted,
                        ]}
                      >
                        <Text variant="rowTitle" color={unread ? colors.onBrand : colors.textHi}>
                          {initial}
                        </Text>
                      </View>
                      <View style={styles.threadMain}>
                        <Text variant="body" color={colors.textHi}>
                          {item.partner_name}
                        </Text>
                        <Text variant="meta" color={colors.textMid}>
                          {preview}
                        </Text>
                      </View>
                      <View style={styles.threadMeta}>
                        {timeLabel ? (
                          <Text variant="micro" color={colors.textLo}>
                            {timeLabel}
                          </Text>
                        ) : null}
                        {unread ? <View style={styles.unreadDot} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </Card>
            ) : null}
            {openFailed ? (
              <Text
                variant="meta"
                color={colors.danger}
                accessibilityRole="alert"
                testID="open-contact-error"
              >
                {t('messagesV1.openFailed')}
              </Text>
            ) : null}
            {unstarted.length > 0 && (
              <>
                <Text variant="rowTitle" color="textHi" accessibilityRole="header">
                  {t('messagesV1.newConversation')}
                </Text>
                <Card style={styles.listCard}>
                  {unstarted.map((person, idx) => {
                    const name = person.nickname || person.username;
                    return (
                      <Pressable
                        key={person.id}
                        disabled={openingId != null}
                        accessibilityRole="button"
                        accessibilityLabel={t('messagesV1.startChat', { name })}
                        onPress={() => void startConversation(person.id)}
                        style={[styles.threadRow, idx > 0 && styles.threadDivider]}
                        testID={`direct-contact-${person.id}`}
                      >
                        <View style={[styles.avatarCircle, styles.avatarMuted]}>
                          <Text variant="rowTitle" color={colors.textHi}>
                            {name.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                        <View style={styles.threadMain}>
                          <Text variant="body" color={colors.textHi}>
                            {name}
                          </Text>
                          <Text variant="meta" color={colors.textMid}>
                            @{person.username}
                          </Text>
                        </View>
                        {openingId === person.id && <ActivityIndicator color={colors.apricot} />}
                      </Pressable>
                    );
                  })}
                </Card>
              </>
            )}
            {directLoading || searching ? (
              <ActivityIndicator
                style={styles.centerState}
                color={colors.apricot}
                accessibilityLabel={t('common.loading')}
              />
            ) : !directError &&
              !searchError &&
              !filteredDirect.length &&
              !unstarted.length &&
              normalizedQuery ? (
              <Card>
                <Text variant="body" color={colors.textMid}>
                  {t(handle.length < 3 ? 'rooms.inviteModal.searchMinHint' : 'community.noMatches')}
                </Text>
              </Card>
            ) : null}
          </>
        ) : roomsLoading && rooms.length === 0 ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.apricot} />
          </View>
        ) : roomsError ? (
          <Card>
            <Text variant="meta" color={colors.danger}>
              {roomsError.message || t('common.errorBody')}
            </Text>
          </Card>
        ) : filteredRooms.length === 0 ? (
          <Card>
            <Text variant="body" color={colors.textMid}>
              {t('messagesV1.emptySquads')}
            </Text>
          </Card>
        ) : (
          <Card style={styles.listCard}>
            {filteredRooms.map((room, idx) => {
              const preview = squadPreviews[room.id];
              const unread = (preview?.unread ?? 0) > 0;
              const initial = room.name.slice(0, 1).toUpperCase() || 'S';
              return (
                <Pressable
                  key={room.id}
                  onPress={() => openRoom(room)}
                  accessibilityRole="button"
                  accessibilityLabel={room.name}
                  testID={`chat-thread-${room.id}`}
                  style={[styles.threadRow, idx > 0 && styles.threadDivider]}
                >
                  <View
                    style={[
                      styles.avatarCircle,
                      unread ? styles.avatarHighlight : styles.avatarMuted,
                    ]}
                  >
                    <Text variant="rowTitle" color={unread ? colors.onBrand : colors.textHi}>
                      {initial}
                    </Text>
                  </View>
                  <View style={styles.threadMain}>
                    <Text variant="body" color={colors.textHi}>
                      {room.name}
                    </Text>
                    <Text variant="meta" color={colors.textMid}>
                      {preview?.text || t('messagesV1.sayHiPrompt')}
                    </Text>
                  </View>
                  <View style={styles.threadMeta}>
                    {preview?.date ? (
                      <Text variant="micro" color={colors.textLo}>
                        {formatRelativeTime(preview.date)}
                      </Text>
                    ) : null}
                    {unread ? <View style={styles.unreadDot} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </Card>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.md,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  profileBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profilePressed: {
    backgroundColor: colors.apricotPressed,
  },
  searchBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  segmentWrap: {
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  scrollContent: {
    paddingHorizontal: space.lg,
    paddingBottom: layout.tabBarClearance,
    gap: space.md,
  },
  centerState: {
    paddingVertical: space.xxl,
    alignItems: 'center',
  },
  listCard: {
    paddingVertical: space.xs,
    paddingHorizontal: space.md,
  },
  threadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    minHeight: 68,
  },
  threadDivider: {
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarHighlight: {
    backgroundColor: colors.apricot,
  },
  avatarMuted: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  threadMain: {
    flex: 1,
    gap: space.xs,
  },
  threadMeta: {
    alignItems: 'flex-end',
    gap: space.xs,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
  },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  helperText: {
    paddingHorizontal: space.xs,
    paddingTop: space.xs,
  },
});
