import type { SocialProfile } from '@calipartner/core';
import { getSupabase } from '@/lib/supabase';
import { generateClientUuid } from './foodService';

export type DirectThreadSummary = {
  thread_id: string;
  partner_id: string;
  partner_name: string;
  partner_username: string;
  matched_via: 'partner_finder' | 'username' | 'squad';
  created_at: string;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
};

export type DirectMessageItem = {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export type DirectThreadDetail = {
  thread_id: string;
  matched_via: 'partner_finder' | 'username' | 'squad';
  created_at: string;
  partner_last_read_at?: string | null;
  partner: {
    id: string;
    nickname: string;
    username: string;
  };
  messages: DirectMessageItem[];
};

export async function listDirectThreads(): Promise<DirectThreadSummary[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('list_direct_threads');
  if (error) throw new Error(error.message || 'DM_LIST_FAILED');
  return Array.isArray(data) ? (data as DirectThreadSummary[]) : [];
}

export async function getOrCreateDirectThread(
  partnerId: string,
  matchedVia: 'partner_finder' | 'username' | 'squad' = 'partner_finder',
): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('get_or_create_direct_thread', {
    p_partner_id: partnerId,
    p_matched_via: matchedVia,
  });
  if (error) throw new Error(error.message || 'DM_THREAD_FAILED');
  const threadId = (data as { thread_id?: string } | null)?.thread_id;
  if (!threadId) throw new Error('DM_THREAD_FAILED');
  return threadId;
}

export async function listDirectMessages(
  threadId: string,
  limit = 60,
): Promise<DirectThreadDetail> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('list_direct_messages', {
    p_thread_id: threadId,
    p_limit: limit,
  });
  if (error) throw new Error(error.message || 'DM_MESSAGES_FAILED');
  const detail = data as DirectThreadDetail | null;
  if (!detail?.thread_id) throw new Error('DM_NOT_FOUND');
  return {
    ...detail,
    messages: Array.isArray(detail.messages) ? detail.messages : [],
  };
}

export async function sendDirectMessage(
  threadId: string,
  body: string,
  clientId: string = generateClientUuid(),
): Promise<DirectMessageItem> {
  const trimmed = body.trim();
  if (!trimmed) throw new Error('EMPTY_MESSAGE');
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('send_direct_message', {
    p_id: clientId,
    p_thread_id: threadId,
    p_body: trimmed,
  });
  if (error) throw new Error(error.message || 'DM_SEND_FAILED');
  return data as DirectMessageItem;
}

export async function markDirectThreadRead(threadId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('mark_direct_thread_read', { p_thread_id: threadId });
  if (error) throw new Error(error.message || 'DM_READ_FAILED');
}

export async function listSquadContacts(): Promise<SocialProfile[]> {
  const { data, error } = await getSupabase().rpc('squad_contacts');
  if (error) throw new Error('CONTACTS_UNAVAILABLE');
  return Array.isArray(data) ? data : [];
}
