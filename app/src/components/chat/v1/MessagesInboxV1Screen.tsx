import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Card,
  Input,
  ScreenWrapper,
  SearchIcon,
  Segmented,
  Text,
  borders,
  colors,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { useRooms } from '@/hooks/useRooms';
import { t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import { getChatMessages, getChatUnreadCount } from '@/services/chatService';
import { listDirectThreads, type DirectThreadSummary } from '@/services/directMessageService';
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
  const router = useRouter();
  const { user } = useAuth();
  const { rooms, loading: roomsLoading, error: roomsError, refresh } = useRooms();

  const [tab, setTab] = useState<'squads' | 'direct'>('direct');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [directThreads, setDirectThreads] = useState<DirectThreadSummary[]>([]);
  const [directLoading, setDirectLoading] = useState(true);
  const [directError, setDirectError] = useState<string | null>(null);
  const [squadPreviews, setSquadPreviews] = useState<
    Record<string, { text: string; date?: string; unread: number }>
  >({});

  const loadDirect = useCallback(async () => {
    if (!user?.id) {
      setDirectThreads([]);
      setDirectLoading(false);
      return;
    }
    setDirectLoading(true);
    setDirectError(null);
    try {
      const rows = await listDirectThreads();
      setDirectThreads(rows);
    } catch (err) {
      setDirectError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setDirectLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      void loadDirect();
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
              getChatMessages(getSupabase(), db, room.id, { limit: 1, ownerId: user?.id }),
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
  }, [rooms, user?.id]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredRooms = useMemo(() => {
    if (!normalizedQuery) return rooms;
    return rooms.filter((r) => r.name.toLowerCase().includes(normalizedQuery));
  }, [normalizedQuery, rooms]);

  const filteredDirect = useMemo(() => {
    if (!normalizedQuery) return directThreads;
    return directThreads.filter(
      (d) =>
        d.partner_name.toLowerCase().includes(normalizedQuery) ||
        (d.last_message ?? '').toLowerCase().includes(normalizedQuery),
    );
  }, [directThreads, normalizedQuery]);

  const openRoom = (room: RoomSummary) => {
    router.push({
      pathname: '/(tabs)/room',
      params: { room: room.id, tab: 'chat', chat: 'open', returnTo: 'chat' },
    });
  };

  return (
    <ScreenWrapper testID="messages-inbox-v1">
      <View style={styles.headerRow}>
        <Text variant="displayL" color={colors.textHi}>
          {t('messagesV1.title')}
        </Text>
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
      </View>

      {searchOpen ? (
        <View style={styles.searchWrap}>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder={t('messagesV1.searchPlaceholder')}
            accessibilityLabel={t('messagesV1.searchPlaceholder')}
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
          onChange={(val) => setTab(val as 'squads' | 'direct')}
          testID="messages-segmented"
        />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {tab === 'direct' ? (
          <>
            {directLoading && directThreads.length === 0 ? (
              <View style={styles.centerState}>
                <ActivityIndicator color={colors.apricot} />
              </View>
            ) : directError ? (
              <Card>
                <Text variant="meta" color={colors.danger}>
                  {directError}
                </Text>
              </Card>
            ) : filteredDirect.length === 0 ? (
              <Card>
                <Text variant="body" color={colors.textMid}>
                  {t('messagesV1.emptyDirect')}
                </Text>
              </Card>
            ) : (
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
            )}

            <Text variant="micro" color={colors.textLo} style={styles.helperText}>
              {t('messagesV1.directHelper')}
            </Text>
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
    paddingBottom: space.xxl,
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
  helperText: {
    paddingHorizontal: space.xs,
    paddingTop: space.xs,
  },
});
