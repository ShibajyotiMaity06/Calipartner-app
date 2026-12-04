import { getSupabase } from '@/lib/supabase';
import { t } from '@/i18n';

export interface SquadLeaderboardMember {
  user_id: string;
  nickname: string;
  username: string;
  is_self: boolean;
  xp_total: number;
  xp_week: number;
}

export interface SquadXpState {
  room_id: string;
  room_name: string;
  is_host: boolean;
  member_count: number;
  xp_total: number;
  level: number;
  xp_in_level: number;
  xp_to_next_level: number;
  squad_streak_days: number;
  member_xp_leaderboard: SquadLeaderboardMember[];
}

export interface GlobalSquadLeaderboardEntry {
  room_id: string;
  room_name: string;
  xp_total: number;
  level: number;
  squad_streak_days: number;
  member_count: number;
  is_my_squad: boolean;
}

export type DiscoverableSquadGoal = 'cut' | 'maintain' | 'bulk' | 'build' | 'run';
export type DiscoverableSquadTime = 'morning' | 'evening' | 'weekends' | 'either';

export interface DiscoverableSquadSummary {
  id: string;
  name: string;
  level: number;
  xp_total: number;
  created_at: string;
  browse_goal: DiscoverableSquadGoal | null;
  browse_time: DiscoverableSquadTime;
  browse_languages: string[];
  browse_bio: string;
  member_count: number;
  member_cap: number;
  activity_label: string;
  has_pending_request: boolean;
}

export interface SquadJoinRequestItem {
  id: string;
  user_id: string;
  nickname: string;
  goal_band: string;
  preferred_time: string;
  age_band: string;
  created_at: string;
}

export interface SquadJoinInboxState {
  room_id: string;
  is_discoverable: boolean;
  browse_goal: DiscoverableSquadGoal | null;
  browse_time: DiscoverableSquadTime;
  browse_languages: string[];
  browse_bio: string;
  requests: SquadJoinRequestItem[];
}

export async function fetchSquadXpState(roomId: string): Promise<SquadXpState> {
  const { data, error } = await getSupabase().rpc('get_squad_character_state', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as SquadXpState;
}

export async function fetchGlobalSquadLeaderboard(
  limit = 25,
): Promise<GlobalSquadLeaderboardEntry[]> {
  const { data, error } = await getSupabase().rpc('get_global_squad_xp_leaderboard', {
    p_limit: limit,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return Array.isArray(data) ? (data as GlobalSquadLeaderboardEntry[]) : [];
}

export async function updateSquadDiscoverability(input: {
  roomId: string;
  isDiscoverable: boolean;
  goal?: DiscoverableSquadGoal | null;
  preferredTime?: DiscoverableSquadTime | null;
  languages?: string[] | null;
  bio?: string | null;
}): Promise<{ room_id: string; is_discoverable: boolean }> {
  const { data, error } = await getSupabase().rpc('set_room_discoverability', {
    p_room_id: input.roomId,
    p_is_discoverable: input.isDiscoverable,
    p_goal: input.goal ?? null,
    p_preferred_time: input.preferredTime ?? null,
    p_languages: input.languages ?? null,
    p_bio: input.bio ?? null,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as { room_id: string; is_discoverable: boolean };
}

export async function fetchDiscoverableSquads(filters: {
  goal?: DiscoverableSquadGoal | null;
  preferredTime?: DiscoverableSquadTime | null;
  language?: string | null;
}): Promise<DiscoverableSquadSummary[]> {
  const { data, error } = await getSupabase().rpc('browse_discoverable_squads', {
    p_goal: filters.goal ?? null,
    p_preferred_time: filters.preferredTime ?? null,
    p_language: filters.language ?? null,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return Array.isArray(data) ? (data as DiscoverableSquadSummary[]) : [];
}

export async function requestToJoinDiscoverableSquad(
  roomId: string,
): Promise<{ status: string; request_id: string }> {
  const { data, error } = await getSupabase().rpc('request_to_join_squad', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as { status: string; request_id: string };
}

export async function fetchSquadJoinInbox(roomId: string): Promise<SquadJoinInboxState> {
  const { data, error } = await getSupabase().rpc('get_squad_join_requests', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as SquadJoinInboxState;
}

export async function respondToSquadJoinRequest(
  requestId: string,
  accept: boolean,
): Promise<{ status: 'accepted' | 'declined'; room_id: string; user_id?: string }> {
  const { data, error } = await getSupabase().rpc('respond_to_squad_join_request', {
    p_request_id: requestId,
    p_accept: accept,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as { status: 'accepted' | 'declined'; room_id: string; user_id?: string };
}
