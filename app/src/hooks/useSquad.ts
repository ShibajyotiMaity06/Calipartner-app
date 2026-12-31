import { AppState } from 'react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentLocalDate } from './useCurrentLocalDate';
import { diaryEvents } from '@/services/diaryEvents';
import { peekReadCache } from '@/services/readCache';
import {
  getSquadActivity,
  getSquadCompare,
  getSquadToday,
  getSquadMemberDetails,
  getSquadMentions,
  getSquadUnreadCount,
} from '@/services/squadService';
import type { CompareRange } from '@calipartner/core';

function useSquadRead<T>(
  roomId: string | null,
  visible: boolean,
  read: (room: string) => Promise<T>,
  scope = '',
  pollMs = 0,
  cacheKeyPrefix?: string,
) {
  const { user } = useAuth();
  const { localDate } = useCurrentLocalDate();
  const key = JSON.stringify([user?.id, roomId, visible, scope, localDate]);
  const active = useRef(key);
  active.current = key;
  const version = useRef(0);
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    error: boolean;
    loading: boolean;
  }>();
  const warmData =
    visible && roomId && user?.id && cacheKeyPrefix
      ? peekReadCache<T>(user.id, cacheKeyPrefix + roomId)
      : null;
  const refresh = useCallback(async () => {
    if (!roomId || !user?.id || !visible) return;
    const request = ++version.current;
    setState((previous) => ({
      key,
      data: previous?.key === key ? previous.data : null,
      error: false,
      loading: true,
    }));
    try {
      const data = await read(roomId);
      if (active.current === key && request === version.current)
        setState({ key, data, error: false, loading: false });
    } catch {
      // Revoke stale data immediately on authorization and network failures alike.
      if (active.current === key && request === version.current)
        setState({ key, data: null, error: true, loading: false });
    }
  }, [roomId, user?.id, visible, read, key]);
  const invalidate = useCallback(() => {
    version.current++;
  }, []);
  const instanceId = useRef(`${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  useEffect(() => {
    if (!roomId || !user?.id || !visible) return;
    void refresh();
    const unsubscribe = diaryEvents.subscribe(() => void refresh());
    let channel: ReturnType<ReturnType<typeof getSupabase>['channel']> | null = null;
    if (cacheKeyPrefix === 'squad:' || Boolean(scope && roomId)) {
      try {
        const supabase = getSupabase();
        channel = supabase
          .channel(`partner-signals:${roomId}:${scope || 'all'}:${instanceId.current}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'partner_sync_signals',
              filter: `room_id=eq.${roomId}`,
            },
            () => {
              if (AppState.currentState === 'active') void refresh();
            },
          )
          .subscribe();
      } catch {
        // Realtime unavailable in offline/test environments; polling fallback remains active.
      }
    }
    const timer = pollMs
      ? setInterval(
          () => {
            if (AppState.currentState === 'active') void refresh();
          },
          Math.max(pollMs, 60000),
        )
      : null;
    return () => {
      invalidate();
      unsubscribe();
      if (channel) void Promise.resolve(getSupabase().removeChannel(channel)).catch(() => {});
      if (timer) clearInterval(timer);
    };
  }, [roomId, user?.id, visible, refresh, invalidate, pollMs, cacheKeyPrefix, scope]);
  const current = state?.key === key ? state : null;
  const resolvedData = visible ? (current?.data ?? warmData ?? null) : null;
  return {
    data: resolvedData,
    error: current?.error ?? false,
    loading:
      visible && Boolean(roomId && user?.id) && resolvedData == null && (current?.loading ?? true),
    refresh,
  };
}
export function useSquadToday(roomId: string | null, visible = true) {
  return useSquadRead(roomId, visible, getSquadToday, '', 15000, 'squad:');
}
export function useSquadDetails(roomId: string | null, memberId: string | null, enabled: boolean) {
  const read = useCallback((room: string) => getSquadMemberDetails(room, memberId!), [memberId]);
  return useSquadRead(roomId, enabled && Boolean(memberId), read, memberId ?? '');
}
export function useSquadMentions(roomId: string | null, visible = true) {
  return useSquadRead(roomId, visible, getSquadMentions, '', 15000);
}
export function useSquadActivity(roomId: string | null, visible = true) {
  return useSquadRead(roomId, visible, getSquadActivity, '', 30000, 'squad-activity:');
}
export function useSquadCompare(
  roomId: string | null,
  leftId: string | null,
  rightId: string | null,
  range: CompareRange,
  visible = true,
) {
  const enabled = visible && Boolean(roomId && leftId && rightId);
  const read = useCallback(
    (room: string) => getSquadCompare(room, leftId!, rightId!, range),
    [leftId, rightId, range],
  );
  return useSquadRead(roomId, enabled, read, `${leftId ?? ''}:${rightId ?? ''}:${range}`);
}

/** Count only: viewing Home never acknowledges or fetches chat history. */
export function useSquadUnread(roomId: string, visible: boolean) {
  const { user } = useAuth();
  const state = useSquadRead(roomId, visible, getSquadUnreadCount, '', 60000);
  const unreadInstance = useRef(`${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  useEffect(() => {
    if (!visible || !user?.id) return;
    const client = getSupabase();
    const channel = client
      .channel(`home-unread:${roomId}:${user.id}:${unreadInstance.current}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages', filter: 'room_id=eq.' + roomId },
        () => diaryEvents.emitChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_read_state', filter: 'room_id=eq.' + roomId },
        () => diaryEvents.emitChange(),
      )
      .subscribe();
    return () => {
      void Promise.resolve(client.removeChannel(channel)).catch(() => {});
    };
  }, [visible, roomId, user?.id]);
  return state;
}
