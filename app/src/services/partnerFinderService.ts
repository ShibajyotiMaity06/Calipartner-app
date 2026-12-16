import { t } from '@/i18n';
import {
  DEFAULT_PARTNER_FILTERS,
  filterAndRankPartners,
  type PartnerCandidate,
  type PartnerFinderFilters,
  type PreferredTrainingTime,
} from '@calipartner/core';
import { getDb } from '@/db';
import { getSupabase } from '@/lib/supabase';
import { loadFriendInbox, respondFriendRequest, sendFriendRequest } from './friendsService';
import { getOrCreateDirectThread } from './directMessageService';
import { invalidateRequestInboxes } from './requestInboxEvents';

export type PartnerFinderBrowseResult = {
  candidates: PartnerCandidate[];
  viewerName: string;
  viewerCity: string | null;
  locked: boolean;
};

export type PartnerLikeResult = {
  matched: boolean;
  threadId: string | null;
};

export async function browsePartnerFinder(
  userId: string,
  filters: PartnerFinderFilters = DEFAULT_PARTNER_FILTERS,
): Promise<PartnerFinderBrowseResult> {
  const db = await getDb();
  const localProfile = await db
    .getFirstAsync<{ nickname?: string | null }>('SELECT nickname FROM profiles WHERE id = ?', [
      userId,
    ])
    .catch(() => null);
  const viewerName = localProfile?.nickname?.trim() || 'You';
  const supabase = getSupabase();

  const { data, error } = await supabase.rpc('browse_partner_finder', {
    p_age_min: filters.ageMin,
    p_age_max: filters.ageMax,
    p_training_styles: filters.trainingStyles.length > 0 ? filters.trainingStyles : null,
    p_preferred_time: filters.preferredTime === 'either' ? null : filters.preferredTime,
    p_distance_km: filters.distanceKm,
  });

  if (error) {
    if (error.message?.includes('UPGRADE_REQUIRED') || error.message?.includes('pro_required')) {
      return { candidates: [], viewerName, viewerCity: null, locked: true };
    }
    throw new Error(error.message || 'PARTNER_FINDER_UNAVAILABLE');
  }

  const rawList = Array.isArray(data) ? (data as PartnerCandidate[]) : [];
  const ranked = filterAndRankPartners(rawList, filters);
  return {
    candidates: ranked,
    viewerName,
    viewerCity: ranked[0]?.city ?? null,
    locked: false,
  };
}

export async function passPartnerCandidate(targetId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('pass_partner_finder', { p_target_id: targetId });
  if (error) throw new Error(error.message || 'PARTNER_PASS_FAILED');
}

export async function likePartnerCandidate(
  userId: string,
  targetId: string,
): Promise<PartnerLikeResult> {
  const supabase = getSupabase();
  const db = await getDb();
  // A request may arrive after the candidate was fetched. Inbox rows identify
  // the other person by id and the relationship itself by request_id.
  const { data: inbox } = await loadFriendInbox(db, supabase, userId, true);
  const incoming = inbox.incoming.find((person) => person.id === targetId);
  if (incoming) {
    if (!incoming.request_id) throw new Error(t('friends.actionUnconfirmed'));
    await respondFriendRequest(db, userId, incoming.request_id, 'accept');
  } else if (!inbox.friends.some((person) => person.id === targetId)) {
    const result = await sendFriendRequest(db, userId, targetId);
    const status = (result.data as { status?: string } | null)?.status;
    if (status === 'pending') {
      invalidateRequestInboxes();
      return { matched: false, threadId: null };
    }
    if (status !== 'accepted') throw new Error(t('friends.actionUnconfirmed'));
  }
  invalidateRequestInboxes();
  const threadId = await getOrCreateDirectThread(targetId, 'partner_finder').catch(() => null);
  return { matched: true, threadId };
}

export async function updatePartnerFinderProfile(input: {
  preferredTime: PreferredTrainingTime;
  interests: string[];
  languages: string[];
  scheduleText: string;
  latitude: number | null;
  longitude: number | null;
}): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('set_partner_finder_profile', {
    p_preferred_time: input.preferredTime,
    p_interests: input.interests,
    p_languages: input.languages,
    p_schedule_text: input.scheduleText,
    p_latitude: input.latitude,
    p_longitude: input.longitude,
  });
  if (error) throw new Error(error.message || 'PARTNER_PROFILE_SAVE_FAILED');
}
