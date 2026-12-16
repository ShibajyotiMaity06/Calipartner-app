import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { PublicUserProfile, SocialProfile } from '@calipartner/core';
import { Avatar } from '@calipartner/ui';
import {
  CloseIcon,
  IconButton,
  Input,
  Sheet,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { matchesPerson } from '@/components/friends/personSearch';
import { t } from '@/i18n';

interface InviteUserModalProps {
  visible: boolean;
  roomId: string;
  friends: SocialProfile[];
  members: string[];
  pending: string[];
  loading: boolean;
  error: boolean;
  hostOnly: boolean;
  onRetry: () => void;
  onClose: () => void;
  onSearchUsers: (prefix: string) => Promise<PublicUserProfile[]>;
  onSendInvitation: (
    roomId: string,
    username: string,
  ) => Promise<{ request_id: string; room_id: string; recipient_id: string; status: string }>;
}

export function InviteUserModal({
  visible,
  roomId,
  friends,
  members,
  pending,
  loading,
  error,
  hostOnly,
  onRetry,
  onClose,
  onSearchUsers,
  onSendInvitation,
}: InviteUserModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PublicUserProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [sent, setSent] = useState(new Set<string>());
  const [sending, setSending] = useState('');
  const [failure, setFailure] = useState('');
  const busy = useRef(false);
  const handle = query.trim().replace(/^@/, '').toLowerCase();
  const canSearch = handle.length >= 3;
  useEffect(() => {
    setResults([]);
    setSearching(canSearch);
    if (!visible || !canSearch || hostOnly) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const rows = await onSearchUsers(handle);
        if (current) setResults(rows);
      } catch {
        if (current) setFailure(t('friends.genericError'));
      } finally {
        if (current) setSearching(false);
      }
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [canSearch, handle, hostOnly, onSearchUsers, visible]);

  const invite = async (person: PublicUserProfile) => {
    if (busy.current || hostOnly) return;
    busy.current = true;
    setSending(person.username);
    setFailure('');
    try {
      const result = await onSendInvitation(roomId, person.username);
      if (!result?.request_id || result.room_id !== roomId || result.status !== 'pending')
        throw new Error();
      setSent((previous) => new Set(previous).add(person.username));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setFailure(
        t(
          message.includes('ROOM_FULL')
            ? 'rooms.roomFull.hostNotice'
            : 'rooms.inviteModal.sendError',
        ),
      );
    } finally {
      busy.current = false;
      setSending('');
    }
  };

  const existing = new Set(members.map((username) => username.toLowerCase()));
  const rows = new Map<string, PublicUserProfile>();
  const invited = new Set(sent);
  for (const friend of friends) {
    if (pending.includes(friend.id)) invited.add(friend.username);
    if (matchesPerson(query, friend.nickname, friend.username))
      rows.set(friend.username.toLowerCase(), friend);
  }
  if (canSearch)
    for (const person of results) {
      const key = person.username.toLowerCase();
      if (key.startsWith(handle) && !rows.has(key)) rows.set(key, person);
    }
  const available = Array.from(rows.values()).filter(
    (person) => !existing.has(person.username.toLowerCase()),
  );
  const empty = handle
    ? canSearch
      ? 'rooms.inviteModal.noUsersFound'
      : 'rooms.inviteModal.searchMinHint'
    : friends.length
      ? 'rooms.inviteModal.noMore'
      : 'friends.friendsEmpty';

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('rooms.inviteModal.title')}
      testID="squad-invite-picker"
    >
      <View style={styles.header}>
        <Text variant="titleS" color="textHi" style={styles.flex} accessibilityRole="header">
          {t('rooms.inviteModal.title')}
        </Text>
        <IconButton
          icon={<CloseIcon size={18} color={colors.textHi} />}
          accessibilityLabel={t('rooms.inviteModal.close')}
          onPress={onClose}
          testID="btn-close-invite-modal"
        />
      </View>
      {hostOnly ? (
        <Text variant="body" color="textMid">
          {t('rooms.inviteModal.hostOnly')}
        </Text>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.stack}>
          <Text variant="body" color="textMid">
            {t('rooms.inviteModal.subtitle')}
          </Text>
          <Input
            value={query}
            onChangeText={(value) => {
              setQuery(value);
              setFailure('');
            }}
            placeholder={t('rooms.inviteModal.searchPlaceholder')}
            accessibilityLabel={t('community.searchFriends')}
            autoCapitalize="none"
            autoCorrect={false}
            testID="input-search-username"
          />
          {error && (
            <View>
              <Text variant="body" color="danger" accessibilityRole="alert">
                {t('friends.genericError')}
              </Text>
              <Pressable
                accessibilityRole="button"
                style={styles.action}
                testID="invite-retry-friends"
                onPress={onRetry}
              >
                <Text variant="label" color="textHi">
                  {t('friends.retry')}
                </Text>
              </Pressable>
            </View>
          )}
          {failure ? (
            <Text
              variant="body"
              color="danger"
              accessibilityRole="alert"
              testID="squad-invite-error"
            >
              {failure}
            </Text>
          ) : null}
          {searching || loading ? (
            <ActivityIndicator color={colors.apricot} accessibilityLabel={t('common.loading')} />
          ) : !available.length && !error ? (
            <Text variant="body" color="textMid">
              {t(empty)}
            </Text>
          ) : null}
          {available.map((person) => {
            const done = invited.has(person.username);
            return (
              <View key={person.username} style={styles.row}>
                <Avatar name={person.nickname || person.username} uri={person.avatar_url} />
                <View style={styles.flex}>
                  <Text variant="rowTitle" color="textHi">
                    {person.nickname}
                  </Text>
                  <Text variant="meta" color="textMid">
                    @{person.username}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={done || !!sending}
                  accessibilityLabel={
                    done
                      ? t('rooms.inviteModal.invited')
                      : t('rooms.inviteModal.sendTo', { username: person.username })
                  }
                  onPress={() => void invite(person)}
                  testID={`btn-invite-user-${person.username}`}
                  style={styles.action}
                >
                  {sending === person.username ? (
                    <ActivityIndicator color={colors.apricot} />
                  ) : (
                    <Text variant="label" color={done ? 'textMid' : 'textHi'}>
                      {t(done ? 'rooms.inviteModal.invited' : 'rooms.inviteModal.sendInviteBtn')}
                    </Text>
                  )}
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.md },
  stack: { gap: space.md, paddingBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  action: {
    minHeight: layout.minTouchTarget,
    minWidth: layout.minTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    paddingHorizontal: space.md,
    maxWidth: '48%',
  },
});
