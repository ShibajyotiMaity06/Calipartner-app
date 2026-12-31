import { AppState } from 'react-native';
import { invalidateReadCache } from '@/services/readCache';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { mergeMessagesDeduplicated } from '@calipartner/core';
import type { ChatMessage, ChatServiceError } from '@/types/chat';
import { parseChatError } from '@/types/chat';
import { getSupabase } from '@/lib/supabase';
import { getDb } from '@/db';
import {
  acceptChatTerms,
  blockChatMember,
  deleteChatMessage,
  getChatMessages,
  getChatUnreadCount,
  hasAcceptedChatTerms,
  markChatRead,
  muteChatMember,
  reportChatMessage,
  sendChatMessage,
} from '@/services/chatService';

export interface ChatReadReceiptReader {
  user_id: string;
  nickname: string;
  last_read_at: string;
  last_read_message_id: string | null;
}

export interface ChatReadReceiptsState {
  total_other_members: number;
  readers: ChatReadReceiptReader[];
}

export interface UseRoomChatOptions {
  userId?: string | null;
  userNickname?: string;
  username?: string;
  avatarUrl?: string;
  markRead?: boolean;
}

export function useRoomChat(
  roomId: string | null,
  isVisible = true,
  options: UseRoomChatOptions = {},
) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(roomId && isVisible));
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [readReceipts, setReadReceipts] = useState<ChatReadReceiptsState>({
    total_other_members: 0,
    readers: [],
  });
  const [termsAccepted, setTermsAccepted] = useState<boolean>(false);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [isDormant, setIsDormant] = useState<boolean>(false);
  const [error, setError] = useState<ChatServiceError | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const chatInstance = useRef(`${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const loadedMessageIdsRef = useRef<Set<string>>(new Set());
  loadedMessageIdsRef.current = new Set(messages.map((m) => m.id));

  const userId = options.userId;

  const scopeKey = JSON.stringify([roomId, userId, isVisible, options.markRead !== false]);
  const activeScope = useRef(scopeKey);
  activeScope.current = scopeKey;
  const cursor = useRef<{ created_at: string; id: string } | null>(null);
  const fetchingGap = useRef<string | null>(null),
    fetchingOlder = useRef<string | null>(null);
  const initialVersion = useRef(0);
  const shouldMarkRead = options.markRead !== false;
  const loadReadReceipts = useCallback(async () => {
    if (!roomId || !userId || !isVisible) return;
    try {
      const { data, error: receiptErr } = await getSupabase().rpc('get_chat_read_receipts', {
        p_room_id: roomId,
      });
      if (!receiptErr && data && activeScope.current === scopeKey) {
        const parsed = data as Partial<ChatReadReceiptsState>;
        setReadReceipts({
          total_other_members:
            typeof parsed.total_other_members === 'number' ? parsed.total_other_members : 0,
          readers: Array.isArray(parsed.readers) ? parsed.readers : [],
        });
      }
    } catch {
      // Ignore receipt fetch errors gracefully without breaking chat
    }
  }, [roomId, userId, isVisible, scopeKey]);

  const updateRead = useCallback(
    async (newest: ChatMessage | undefined) => {
      if (!roomId || !userId) return;
      const client = getSupabase(),
        db = await getDb();
      if (shouldMarkRead && isVisible && newest) {
        await markChatRead(client, db, roomId, userId, newest.id);
        if (activeScope.current === scopeKey) setUnreadCount(0);
      } else {
        const count = await getChatUnreadCount(client, roomId);
        if (activeScope.current === scopeKey) setUnreadCount(count);
      }
    },
    [roomId, userId, shouldMarkRead, isVisible, scopeKey],
  );
  const loadInitialMessages = useCallback(async () => {
    if (!roomId || !userId) {
      setMessages([]);
      setLoading(false);
      return;
    }
    const requestVersion = ++initialVersion.current;
    setLoading(true);
    setError(null);
    try {
      const client = getSupabase(),
        db = await getDb();
      const state = await client.from('rooms').select('state').eq('id', roomId).single();
      const fetched = await getChatMessages(client, db, roomId, { limit: 50, ownerId: userId });
      if (activeScope.current !== scopeKey) return;
      setIsLocked(state.data?.state === 'locked');
      setIsDormant(state.data?.state === 'dormant');
      const hidden = await client.rpc('get_chat_hidden_senders', { p_room_id: roomId });
      if (hidden.error && !/fetch|network|offline|timeout/i.test(JSON.stringify(hidden.error)))
        throw hidden.error;
      for (const sender of (hidden.data ?? []) as string[]) {
        await db.runAsync('UPDATE local_chat_messages SET reply_json = NULL WHERE room_id = ?', [
          roomId,
        ]);
        await db.runAsync(
          'DELETE FROM local_chat_attachments WHERE message_id IN (SELECT id FROM local_chat_messages WHERE room_id=? AND sender_id=?)',
          [roomId, sender],
        );
        await db.runAsync('DELETE FROM local_chat_messages WHERE room_id=? AND sender_id=?', [
          roomId,
          sender,
        ]);
      }
      if (activeScope.current !== scopeKey || initialVersion.current !== requestVersion) return;
      setMessages((previous) =>
        mergeMessagesDeduplicated(
          previous.filter((m) => !((hidden.data ?? []) as string[]).includes(m.sender_id ?? '')),
          fetched,
        ).map((message) =>
          message.reply && ((hidden.data ?? []) as string[]).includes(message.reply.sender_id)
            ? { ...message, reply: null }
            : message,
        ),
      );
      const remote = fetched.filter((m) => m.sync_state === 'synced');
      setHasMore(remote.length >= 50);
      const newest = remote.at(-1);
      if (newest) cursor.current = { created_at: newest.created_at, id: newest.id };
      await updateRead(newest);
      void loadReadReceipts();
    } catch (error) {
      if (activeScope.current === scopeKey) {
        const parsed = parseChatError(error);
        setError(parsed);
        if (parsed.code === 'ROOM_LOCKED') setIsLocked(true);
        if (
          ['PLUS_REQUIRED', 'NOT_ROOM_MEMBER', 'ROOM_LOCKED', 'NOT_AUTHORIZED'].includes(
            parsed.code,
          )
        )
          setMessages([]);
      }
    } finally {
      if (activeScope.current === scopeKey) setLoading(false);
    }
  }, [roomId, userId, scopeKey, updateRead, loadReadReceipts]);
  const loadMore = useCallback(async () => {
    if (!roomId || !userId || fetchingOlder.current === scopeKey || !hasMore) return;
    const oldest = messages.find((m) => m.sync_state === 'synced');
    if (!oldest) return;
    fetchingOlder.current = scopeKey;
    setLoadingMore(true);
    try {
      const fetched = await getChatMessages(getSupabase(), await getDb(), roomId, {
        limit: 50,
        beforeCreatedAt: oldest.created_at,
        beforeId: oldest.id,
        ownerId: userId,
      });
      if (activeScope.current !== scopeKey) return;
      setMessages((previous) => mergeMessagesDeduplicated(fetched, previous));
      setHasMore(fetched.filter((m) => m.sync_state === 'synced').length >= 50);
    } catch (error) {
      if (activeScope.current === scopeKey) setError(parseChatError(error));
    } finally {
      if (fetchingOlder.current === scopeKey) fetchingOlder.current = null;
      if (activeScope.current === scopeKey) setLoadingMore(false);
    }
  }, [roomId, userId, hasMore, messages, scopeKey]);
  const gapFillReconnect = useCallback(async () => {
    if (!roomId || !userId || fetchingGap.current === scopeKey) return;
    if (!cursor.current) {
      await loadInitialMessages();
      return;
    }
    fetchingGap.current = scopeKey;
    try {
      const client = getSupabase(),
        db = await getDb();
      for (let page = 0; page < 20; page++) {
        const after: { created_at: string; id: string } | null = cursor.current;
        if (!after) break;
        const fetched = await getChatMessages(client, db, roomId, {
          limit: 50,
          afterCreatedAt: after.created_at,
          afterId: after.id,
          ownerId: userId,
        });
        if (activeScope.current !== scopeKey) return;
        const remote = fetched.filter((m) => m.sync_state === 'synced'),
          newest = remote.at(-1);
        if (!newest) break;
        if (newest.created_at === after.created_at && newest.id === after.id) break;
        cursor.current = { created_at: newest.created_at, id: newest.id };
        setMessages((previous) => mergeMessagesDeduplicated(previous, fetched));
        await updateRead(newest);
        if (remote.length < 50) break;
      }
    } catch (error) {
      if (activeScope.current === scopeKey) setError(parseChatError(error));
    } finally {
      if (fetchingGap.current === scopeKey) fetchingGap.current = null;
    }
  }, [roomId, userId, scopeKey, loadInitialMessages, updateRead]);
  useEffect(() => {
    activeScope.current = scopeKey;
    let current = true;
    setMessages([]);
    setUnreadCount(0);
    setReadReceipts({ total_other_members: 0, readers: [] });
    setTermsAccepted(false);
    setIsLocked(false);
    setIsDormant(false);
    cursor.current = null;
    if (!roomId || !userId || !isVisible) {
      setLoading(false);
      return;
    }
    const client = getSupabase();
    void getDb()
      .then((db) => hasAcceptedChatTerms(client, db, userId))
      .then(
        (accepted) => {
          if (current) setTermsAccepted(accepted);
        },
        () => {},
      );
    void loadInitialMessages();
    const invalidateChat = () => invalidateReadCache('chat:' + roomId);
    const channel = client
      .channel(`chat:${roomId}:${userId}:${chatInstance.current}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          invalidateChat();
          void gapFillReconnect();
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_messages',
          filter: `room_id=eq.${roomId}`,
        },
        (payload: { new: ChatMessage }) => {
          if (!current) return;
          invalidateChat();
          const row = payload.new;
          if (row.deleted_at)
            setMessages((previous) =>
              previous.map((m) =>
                m.id === row.id
                  ? { ...m, deleted_at: row.deleted_at, text: null, attachments: [] }
                  : m.reply_to_id === row.id
                    ? { ...m, reply: null }
                    : m,
              ),
            );
          void loadInitialMessages();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_attachments' },
        (payload: { new?: { message_id?: string }; old?: { message_id?: string } }) => {
          const msgId = payload?.new?.message_id ?? payload?.old?.message_id;
          if (msgId && !loadedMessageIdsRef.current.has(msgId)) return;
          invalidateChat();
          void loadInitialMessages();
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        () => {
          invalidateChat();
          void loadInitialMessages();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_read_state', filter: `room_id=eq.${roomId}` },
        () => {
          void loadReadReceipts();
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          invalidateChat();
          void gapFillReconnect();
        }
      });
    channelRef.current = channel;
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        invalidateReadCache('chat:' + roomId);
        void loadInitialMessages();
      }
    });
    return () => {
      current = false;
      foreground.remove();
      activeScope.current = '';
      void client.removeChannel(channel);
    };
  }, [
    roomId,
    userId,
    isVisible,
    scopeKey,
    loadInitialMessages,
    gapFillReconnect,
    loadReadReceipts,
  ]);

  // Send message action
  const sendMessage = useCallback(
    async (
      text?: string | null,
      attachments?: Array<{
        storage_key: string;
        size: number;
        mime_type: string;
        width?: number;
        height?: number;
        local_uri?: string;
      }>,
      clientId?: string,
      replyToId?: string | null,
    ) => {
      if (!roomId || !userId) throw new Error('UNAUTHENTICATED');

      const supabase = getSupabase();
      const db = await getDb();

      try {
        const sent = await sendChatMessage(supabase, db, roomId, userId, {
          text,
          attachments,
          clientId,
          replyToId,
          nickname: options.userNickname,
          username: options.username,
          avatarUrl: options.avatarUrl,
        });

        invalidateReadCache('chat:' + roomId);
        // Add to local state
        if (activeScope.current === scopeKey)
          setMessages((prev) => mergeMessagesDeduplicated(prev, [sent]));
        void gapFillReconnect();
        return sent;
      } catch (err: unknown) {
        const chatErr = parseChatError(err);
        setError(chatErr);
        throw chatErr;
      }
    },
    [
      roomId,
      userId,
      options.userNickname,
      options.username,
      options.avatarUrl,
      gapFillReconnect,
      scopeKey,
    ],
  );

  // Delete message action
  const deleteMessage = useCallback(
    async (messageId: string) => {
      if (!roomId) return;
      const supabase = getSupabase();
      const db = await getDb();

      try {
        await deleteChatMessage(supabase, db, messageId);
        invalidateReadCache('chat:' + roomId);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  text: '[Message deleted]',
                  deleted_at: new Date().toISOString(),
                  attachments: [],
                }
              : m,
          ),
        );
      } catch (err: unknown) {
        const chatErr = parseChatError(err);
        setError(chatErr);
        throw chatErr;
      }
    },
    [roomId],
  );

  // Report message action
  const reportMessage = useCallback(async (messageId: string, reason: string, details?: string) => {
    const supabase = getSupabase();
    try {
      await reportChatMessage(supabase, messageId, reason, details);
    } catch (err: unknown) {
      const chatErr = parseChatError(err);
      setError(chatErr);
      throw chatErr;
    }
  }, []);

  // Mute member action
  const muteMember = useCallback(async (targetUserId: string) => {
    const supabase = getSupabase();
    try {
      await muteChatMember(supabase, targetUserId);
      // Purge hidden messages from the offline cache as well as this screen.
      setMessages((prev) => prev.filter((m) => m.sender_id !== targetUserId));
      const db = await getDb();
      await db.runAsync(
        'DELETE FROM local_chat_attachments WHERE message_id IN (SELECT id FROM local_chat_messages WHERE sender_id=?)',
        [targetUserId],
      );
      await db.runAsync('DELETE FROM local_chat_messages WHERE sender_id=?', [targetUserId]);
    } catch (err: unknown) {
      const chatErr = parseChatError(err);
      setError(chatErr);
      throw chatErr;
    }
  }, []);

  // Block member action (Apple App Store Guideline 1.2 UGC instant block)
  const blockMember = useCallback(async (targetUserId: string) => {
    const supabase = getSupabase();
    try {
      await blockChatMember(supabase, targetUserId);
      invalidateReadCache();
      // Immediately purge their messages from active state and local SQLite
      setMessages((prev) => prev.filter((m) => m.sender_id !== targetUserId));
      try {
        const db = await getDb();
        await db.runAsync(
          'DELETE FROM local_chat_attachments WHERE message_id IN (SELECT id FROM local_chat_messages WHERE sender_id=?)',
          [targetUserId],
        );
        await db.runAsync('DELETE FROM local_chat_messages WHERE sender_id = ?', [targetUserId]);
      } catch {
        // ignore local delete error
      }
    } catch (err: unknown) {
      const chatErr = parseChatError(err);
      setError(chatErr);
      throw chatErr;
    }
  }, []);

  // Accept terms action
  const acceptTermsAction = useCallback(async () => {
    if (!userId) return;
    const supabase = getSupabase();
    const db = await getDb();
    try {
      await acceptChatTerms(supabase, db, userId);
      setTermsAccepted(true);
    } catch (err: unknown) {
      const chatErr = parseChatError(err);
      setError(chatErr);
      throw chatErr;
    }
  }, [userId]);

  return {
    messages,
    loading,
    loadingMore,
    hasMore,
    unreadCount,
    readReceipts,
    isLocked,
    isDormant,
    termsAccepted,
    error,
    loadMore,
    sendMessage,
    deleteMessage,
    reportMessage,
    muteMember,
    blockMember,
    acceptTerms: acceptTermsAction,
    refresh: loadInitialMessages,
  };
}
