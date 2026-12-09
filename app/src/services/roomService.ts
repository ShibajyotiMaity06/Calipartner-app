import { cachedRead } from './offlineReadService';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  MealSection,
  PublicUserProfile,
  RoomPrivacySettings,
  RoomReactionType,
  RoomSnapshot,
} from '@calipartner/core';
import {
  parseRoomError,
  type PendingOwnershipTransfer,
  type RoomCodeLookupPreview,
  type RoomRequestWithDetails,
  type RoomSummary,
  type TagSharedMealInput,
  type UserSummary,
} from '@/types/rooms';
import { generateClientUuid } from './foodService';
import { getOrGenerateDeviceHash } from './deviceService';

/**
 * List all active rooms the authenticated user belongs to.
 */
export async function listUserRooms(client: SupabaseClient): Promise<RoomSummary[]> {
  return cachedRead(client, 'rooms', async () => {
    const { data, error } = await client.rpc('get_my_rooms');
    if (error) throw parseRoomError(error);
    return (data ?? []) as RoomSummary[];
  });
}

/**
 * Create the user's single onboarding free solo room (1 member cap until trial or Pro).
 */
export async function createFreeSoloRoom(
  client: SupabaseClient,
  name: string,
  clientId = generateClientUuid(),
): Promise<{
  room_id: string;
  name: string;
  code: string;
  role: string;
  state: string;
  is_solo_free?: boolean;
}> {
  try {
    const { data, error } = await client.rpc('create_free_solo_room', {
      p_room_id: clientId,
      p_name: name.trim(),
    });
    if (error) throw parseRoomError(error);
    return data as {
      room_id: string;
      name: string;
      code: string;
      role: string;
      state: string;
      is_solo_free?: boolean;
    };
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Activate the 7-day no-card trial and unlock existing solo rooms (up to 20 members & unlimited rooms).
 */
export async function startTrialAndUnlockRooms(
  client: SupabaseClient,
  trialId = generateClientUuid(),
  deviceHash?: string,
): Promise<unknown> {
  const hash = deviceHash ?? (await getOrGenerateDeviceHash());
  try {
    const { data, error } = await client.rpc('start_trial_and_unlock_rooms', {
      p_trial_id: trialId,
      p_device_hash: hash,
    });
    if (error) throw parseRoomError(error);
    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Create a room without starting a trial or changing existing rooms.
 */
export async function createRoom(
  client: SupabaseClient,
  name: string,
  deviceHash?: string,
  clientId = generateClientUuid(),
  friendIds?: string[],
): Promise<{ room_id: string; name: string; code: string; role: string; state: string }> {
  const hash = deviceHash ?? (await getOrGenerateDeviceHash());
  try {
    const { data, error } = await client.rpc(
      friendIds ? 'create_squad_with_friends' : 'create_room_v3',
      {
        p_client_id: clientId,
        p_name: name,
        ...(friendIds ? { p_friend_ids: friendIds } : { p_device_hash: hash }),
      },
    );
    if (error) throw parseRoomError(error);

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Join an existing room using its short invite code.
 */
export async function joinRoomByCode(
  client: SupabaseClient,
  code: string,
  deviceHash?: string,
): Promise<{ room_id: string; status: string; name: string }> {
  try {
    const hash = deviceHash ?? (await getOrGenerateDeviceHash());
    const { data, error } = await client.rpc('join_by_code', {
      p_code: code.trim(),
      p_device_hash: hash,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Fetch incoming and outgoing room requests for the current user.
 */
export async function getRequestsInbox(client: SupabaseClient): Promise<{
  incoming: RoomRequestWithDetails[];
  outgoing: RoomRequestWithDetails[];
}> {
  try {
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData?.user) {
      throw parseRoomError('UNAUTHENTICATED');
    }
    const userId = userData.user.id;

    const { data, error } = await client
      .from('room_requests')
      .select(
        `id, room_id, sender_id, recipient_id, type, status, expires_at, created_at, responded_at,
         rooms ( id, name, code )`,
      )
      .or(`recipient_id.eq.${userId},sender_id.eq.${userId}`)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) {
      throw parseRoomError(error);
    }

    interface RequestRow {
      id: string;
      room_id: string;
      sender_id: string;
      recipient_id: string | null;
      type: 'invitation' | 'join_request';
      status: 'pending' | 'accepted' | 'declined' | 'expired' | 'cancelled';
      expires_at: string;
      created_at: string;
      responded_at: string | null;
      rooms: {
        id: string;
        name: string;
        code: string;
      } | null;
    }

    const allRequests = ((data ?? []) as unknown as RequestRow[]).filter(
      (request) => request.status === 'pending' && Date.parse(request.expires_at) > Date.now(),
    );
    const profilesMap = new Map<string, UserSummary>();
    if (allRequests.length > 0) {
      const { data: profs, error: identityError } = await client.rpc('get_request_identities', {
        p_request_ids: allRequests.map((request) => request.id),
      });
      if (identityError) throw parseRoomError(identityError);

      for (const p of profs ?? []) {
        profilesMap.set(p.id, {
          id: p.id,
          username: p.username,
          nickname: p.nickname,
          avatar_url: p.avatar_url,
        });
      }
    }

    const incoming: RoomRequestWithDetails[] = [];
    const outgoing: RoomRequestWithDetails[] = [];

    for (const r of allRequests) {
      const room = r.rooms;
      const detail: RoomRequestWithDetails = {
        id: r.id,
        room_id: r.room_id,
        sender_id: r.sender_id,
        recipient_id: r.recipient_id,
        type: r.type,
        status: r.status,
        expires_at: r.expires_at,
        created_at: r.created_at,
        responded_at: r.responded_at,
        room_name: room?.name,
        room_code: room?.code,
        sender_profile: profilesMap.get(r.sender_id),
        recipient_profile: r.recipient_id ? profilesMap.get(r.recipient_id) : undefined,
      };

      if (r.recipient_id === userId) {
        incoming.push(detail);
      } else if (r.sender_id === userId) {
        outgoing.push(detail);
      }
    }

    return { incoming, outgoing };
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Search user by username prefix (min 3 chars). Respects discoverability and excludes blocked users.
 */
export async function searchUserByUsername(
  client: SupabaseClient,
  usernamePrefix: string,
): Promise<PublicUserProfile[]> {
  try {
    const clean = usernamePrefix.trim();
    if (clean.length < 3) return [];

    const { data, error } = await client.rpc('search_users', {
      prefix: clean,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return (data ?? []) as PublicUserProfile[];
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Send an invitation to join a room by exact username.
 */
export async function sendRoomInvitation(
  client: SupabaseClient,
  roomId: string,
  username: string,
): Promise<{ request_id: string; room_id: string; recipient_id: string; status: string }> {
  try {
    const { data, error } = await client.rpc('send_room_invitation', {
      p_room_id: roomId,
      p_username: username.trim(),
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Send a request to join a room by either room code or host username.
 */
export async function requestToJoinRoom(
  client: SupabaseClient,
  roomCodeOrUsername: string,
  deviceHash?: string,
): Promise<{ request_id: string; room_id: string; status: string }> {
  try {
    const hash = deviceHash ?? (await getOrGenerateDeviceHash());
    const { data, error } = await client.rpc('request_to_join', {
      p_target: roomCodeOrUsername.trim(),
      p_device_hash: hash,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Respond to an invitation or join request (Accept or Decline).
 */
export async function respondToRoomRequest(
  client: SupabaseClient,
  requestId: string,
  accept: boolean,
  _deviceHash?: string,
): Promise<{ status: 'accepted' | 'declined'; room_id?: string; user_id?: string }> {
  try {
    const { data, error } = await client.rpc('respond_to_request', {
      p_request_id: requestId,
      p_action: accept ? 'accept' : 'decline',
    });

    if (error) {
      throw parseRoomError(error);
    }
    if (data?.status !== (accept ? 'accepted' : 'declined'))
      throw new Error('REQUEST_RESPONSE_UNCONFIRMED');
    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Cancel a pending outgoing request.
 */
export async function cancelRoomRequest(
  client: SupabaseClient,
  requestId: string,
): Promise<{ status: 'cancelled' }> {
  try {
    const { data, error } = await client.rpc('cancel_request', {
      p_request_id: requestId,
    });

    if (error) {
      throw parseRoomError(error);
    }
    if (data?.status !== 'cancelled') throw new Error('REQUEST_RESPONSE_UNCONFIRMED');
    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Fetch a privacy-enforcing room snapshot.
 * Masks hidden metrics as "locked".
 * Supports search and paging for large rooms.
 */
export async function getRoomSnapshot(
  client: SupabaseClient,
  roomId: string,
  options?: {
    selectedUserId?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  },
): Promise<RoomSnapshot> {
  return cachedRead(
    client,
    'room-snapshot:' + roomId + ':' + JSON.stringify(options ?? {}),
    async () => {
      try {
        const { data, error } = await client.rpc('get_room_snapshot', {
          p_room_id: roomId,
          p_selected_user_id: options?.selectedUserId ?? null,
          p_search: options?.search ?? null,
          p_page: options?.page ?? 1,
          p_page_size: options?.pageSize ?? 20,
        });

        if (error) {
          throw parseRoomError(error);
        }

        return data as RoomSnapshot;
      } catch (err) {
        throw parseRoomError(err);
      }
    },
  );
}

/**
 * Sponsor a room to become its plan holder.
 */
export async function sponsorRoom(
  client: SupabaseClient,
  roomId: string,
): Promise<{ status: string; room_id: string; plan_holder_id: string }> {
  try {
    const { data, error } = await client.rpc('sponsor_room', {
      p_room_id: roomId,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data as { status: string; room_id: string; plan_holder_id: string };
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Read caller's privacy settings for a room.
 */
export async function getPrivacySettings(
  client: SupabaseClient,
  roomId: string,
): Promise<RoomPrivacySettings> {
  try {
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData?.user) {
      throw parseRoomError('UNAUTHENTICATED');
    }

    const { data, error } = await client
      .from('room_members')
      .select('privacy_settings')
      .eq('room_id', roomId)
      .eq('user_id', userData.user.id)
      .single();

    if (error) {
      throw parseRoomError(error);
    }

    return data.privacy_settings as RoomPrivacySettings;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Update caller's privacy settings for a room.
 */
export async function updatePrivacySettings(
  client: SupabaseClient,
  roomId: string,
  settings: Partial<RoomPrivacySettings>,
): Promise<RoomPrivacySettings> {
  try {
    const { data, error } = await client.rpc('set_privacy', {
      p_room_id: roomId,
      p_privacy_settings: settings,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data as RoomPrivacySettings;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Update room setting: who can invite ('host_only' or 'any_member'). Host only.
 */
export async function setWhoCanInvite(
  client: SupabaseClient,
  roomId: string,
  whoCanInvite: 'host_only' | 'any_member',
): Promise<{ who_can_invite: string }> {
  try {
    const { data, error } = await client.rpc('set_who_can_invite', {
      p_room_id: roomId,
      p_who_can_invite: whoCanInvite,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Send friendly nudge to room member (limit: 2/recipient/day).
 */
export async function sendNudge(
  client: SupabaseClient,
  roomId: string,
  recipientId: string,
  messageTemplate: string,
  clientId = generateClientUuid(),
): Promise<{ status: 'sent'; nudge_id: string }> {
  try {
    const { data, error } = await client.rpc('send_room_nudge_v2', {
      p_client_id: clientId,
      p_room_id: roomId,
      p_recipient_id: recipientId,
      p_message: messageTemplate,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * React to a room event from fixed 5 reactions.
 */
export async function sendReaction(
  client: SupabaseClient,
  roomId: string,
  eventId: string,
  reaction: RoomReactionType,
): Promise<{ status: 'reacted'; reaction: string }> {
  try {
    const { data, error } = await client.rpc('react', {
      p_room_id: roomId,
      p_event_id: eventId,
      p_reaction: reaction,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

export async function sendMemberReaction(
  client: SupabaseClient,
  roomId: string,
  targetId: string,
  reaction: RoomReactionType,
) {
  const { data, error } = await client.rpc('react_to_room_member', {
    p_room_id: roomId,
    p_target_user_id: targetId,
    p_reaction: reaction,
  });
  if (error) throw parseRoomError(error);
  return data;
}

/**
 * Tag room members in a shared meal.
 */
export async function tagSharedMeal(
  client: SupabaseClient,
  payload: TagSharedMealInput,
): Promise<{ status: 'created'; shared_meal_id: string }> {
  try {
    const { data, error } = await client.rpc('share_room_meal', {
      p_room_id: payload.roomId,
      p_food_entry_id: payload.foodEntryId,
      p_client_id: payload.clientId,
      p_participant_user_ids: payload.participantIds,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Accept or decline a shared meal. Accepting creates an independent diary entry.
 */
export async function respondSharedMeal(
  client: SupabaseClient,
  sharedMealId: string,
  accept: boolean,
  quantity?: number,
  mealSection?: MealSection,
): Promise<{
  status: 'accepted' | 'declined';
  diary_entry_id?: string;
  quantity?: number;
  calories?: number;
}> {
  try {
    const { data, error } = await client.rpc('respond_shared_meal', {
      p_shared_meal_id: sharedMealId,
      p_accept: accept,
      p_quantity: quantity ?? null,
      p_meal_section: mealSection ?? null,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Leave a room. Transfers host automatically if caller is host.
 */
export async function leaveRoom(
  client: SupabaseClient,
  roomId: string,
): Promise<{ status: 'left'; room_id: string }> {
  try {
    const { data, error } = await client.rpc('leave_room', {
      p_room_id: roomId,
    });

    if (error) throw parseRoomError(error);
    if (!data) throw new Error('ROOM_LEAVE_UNCONFIRMED');
    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Remove a member from the room. Host only.
 */
export async function removeMember(
  client: SupabaseClient,
  roomId: string,
  targetUserId: string,
): Promise<{ status: 'removed'; user_id: string }> {
  try {
    const { data, error } = await client.rpc('remove_member', {
      p_room_id: roomId,
      p_target_user_id: targetUserId,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Transfer room host role to another active member. Host only.
 */
export async function transferHost(
  client: SupabaseClient,
  roomId: string,
  newHostId: string,
): Promise<{ status: 'transferred'; new_host_id: string }> {
  try {
    const { data, error } = await client.rpc('transfer_host', {
      p_room_id: roomId,
      p_target_user_id: newHostId,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Block another user.
 */
export async function blockUser(
  client: SupabaseClient,
  targetUserId: string,
): Promise<{ status: 'blocked'; target_user_id: string }> {
  try {
    const { data, error } = await client.rpc('block_user', {
      p_target_user_id: targetUserId,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Report a user, room, message, or meal.
 */
export async function reportTarget(
  client: SupabaseClient,
  targetType: 'user' | 'room' | 'message' | 'profile' | 'meal',
  targetId: string,
  reason: string,
  details?: string,
): Promise<{ status: 'reported'; report_id: string }> {
  try {
    const { data, error } = await client.rpc('report', {
      p_target_type: targetType,
      p_target_id: targetId,
      p_reason: reason,
      p_details: details ?? null,
    });

    if (error) {
      throw parseRoomError(error);
    }

    return data;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Claim the 7-day no-card trial and create a squad atomically on the server.
 */
export async function createTrialSquad(
  client: SupabaseClient,
  name: string,
  options?: {
    roomId?: string;
    trialId?: string;
    deviceHash?: string;
    friendIds?: string[];
  },
): Promise<{ room_id: string; name: string; code: string; role: string; state: string }> {
  try {
    const hash = options?.deviceHash ?? (await getOrGenerateDeviceHash());
    const { data, error } = await client.rpc('create_trial_squad', {
      p_room_id: options?.roomId ?? generateClientUuid(),
      p_trial_id: options?.trialId ?? generateClientUuid(),
      p_name: name,
      p_device_hash: hash,
      p_friend_ids: options?.friendIds ?? null,
    });
    if (error) throw parseRoomError(error);
    return data as { room_id: string; name: string; code: string; role: string; state: string };
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Look up a squad by code before joining so the UI can preview active vs paused state.
 */
export async function lookupRoomByCode(
  client: SupabaseClient,
  code: string,
): Promise<RoomCodeLookupPreview> {
  try {
    const { data, error } = await client.rpc('lookup_room_by_code', {
      p_code: code.trim(),
    });
    if (error) throw parseRoomError(error);
    return (data ?? { found: false }) as RoomCodeLookupPreview;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Take ownership of a paused squad by its invite code after upgrading to Pro.
 */
export async function takeOwnershipByCode(
  client: SupabaseClient,
  code: string,
): Promise<{ status: string; room_id: string; name: string; plan_holder_id: string }> {
  try {
    const { data, error } = await client.rpc('take_ownership_by_code', {
      p_code: code.trim(),
    });
    if (error) throw parseRoomError(error);
    return data as { status: string; room_id: string; name: string; plan_holder_id: string };
  } catch (err) {
    throw parseRoomError(err);
  }
}

async function dispatchQueuedRoomNotification(
  client: SupabaseClient,
  notificationId?: string | null,
): Promise<void> {
  if (!notificationId || typeof client.functions?.invoke !== 'function') return;
  try {
    await client.functions.invoke('send-push', {
      body: { notification_id: notificationId },
    });
  } catch {
    // Cron delivery acts as a fallback if immediate Edge invocation fails.
  }
}

/**
 * List pending squad ownership transfer requests involving the signed-in user.
 */
export async function getPendingOwnershipTransfers(
  client: SupabaseClient,
): Promise<PendingOwnershipTransfer[]> {
  try {
    const { data, error } = await client.rpc('get_pending_ownership_transfers');
    if (error) throw parseRoomError(error);
    return Array.isArray(data) ? (data as PendingOwnershipTransfer[]) : [];
  } catch {
    return [];
  }
}

/**
 * Request another squad member to accept ownership of this squad (requires them to go Pro).
 */
export async function requestOwnershipTransfer(
  client: SupabaseClient,
  roomId: string,
  targetUserId: string,
): Promise<{ status: string; room_id: string; to_user_id: string; notification_id?: string }> {
  try {
    const { data, error } = await client.rpc('request_ownership_transfer', {
      p_room_id: roomId,
      p_target_user_id: targetUserId,
    });
    if (error) throw parseRoomError(error);
    const result = data as {
      status: string;
      room_id: string;
      to_user_id: string;
      notification_id?: string;
    };
    void dispatchQueuedRoomNotification(client, result?.notification_id);
    return result;
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Decline a pending ownership transfer request.
 */
export async function declineOwnershipTransfer(
  client: SupabaseClient,
  roomId: string,
): Promise<{ status: string; room_id: string }> {
  try {
    const { data, error } = await client.rpc('decline_ownership_transfer', {
      p_room_id: roomId,
    });
    if (error) throw parseRoomError(error);
    return data as { status: string; room_id: string };
  } catch (err) {
    throw parseRoomError(err);
  }
}

/**
 * Gently ask a paused squad's owner to resume the squad with Pro.
 */
export async function nudgeHostToResume(
  client: SupabaseClient,
  roomId: string,
): Promise<{ sent: boolean; room_id: string; notification_id?: string }> {
  try {
    const { data, error } = await client.rpc('nudge_host_to_resume', {
      p_room_id: roomId,
    });
    if (error) throw parseRoomError(error);
    const result = data as { sent: boolean; room_id: string; notification_id?: string };
    void dispatchQueuedRoomNotification(client, result?.notification_id);
    return result;
  } catch (err) {
    throw parseRoomError(err);
  }
}
