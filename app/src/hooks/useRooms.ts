import { invalidateReadCache } from '@/services/readCache';
import { useCallback, useEffect, useRef, useState } from 'react';
import { generateClientUuid } from '@/services/foodService';
import { getSupabase } from '@/lib/supabase';
import { runWithActionRateLimit } from '@/lib/rateLimit';
import {
  createRoom as apiCreateRoom,
  createTrialSquad as apiCreateTrialSquad,
  declineOwnershipTransfer as apiDeclineOwnershipTransfer,
  joinRoomByCode as apiJoinRoomByCode,
  leaveRoom as apiLeaveRoom,
  listUserRooms,
  lookupRoomByCode as apiLookupRoomByCode,
  nudgeHostToResume as apiNudgeHostToResume,
  requestOwnershipTransfer as apiRequestOwnershipTransfer,
  startTrialAndUnlockRooms as apiStartTrialAndUnlockRooms,
  takeOwnershipByCode as apiTakeOwnershipByCode,
} from '@/services/roomService';
import { parseRoomError, RoomServiceError, type RoomSummary } from '@/types/rooms';
import { squadNameEvents } from '@/services/squadNameService';

export function useRooms() {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<RoomServiceError | null>(null);
  const revision = useRef(0);
  const confirmedNames = useRef(new Map<string, { name: string }>());

  const refresh = useCallback(async () => {
    const request = ++revision.current;
    const namesAtStart = new Map(confirmedNames.current);
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const data = await listUserRooms(supabase);
      if (request === revision.current)
        setRooms(
          data.map((room) => {
            const confirmed = confirmedNames.current.get(room.id);
            return confirmed && confirmed !== namesAtStart.get(room.id)
              ? { ...room, name: confirmed.name }
              : room;
          }),
        );
    } catch (err: unknown) {
      const serviceErr = err instanceof RoomServiceError ? err : parseRoomError(err);
      if (request === revision.current) setError(serviceErr);
    } finally {
      if (request === revision.current) setLoading(false);
    }
  }, []);

  useEffect(
    () =>
      squadNameEvents.subscribe(({ room_id, name }) => {
        confirmedNames.current.set(room_id, { name });
        setRooms((previous) =>
          previous.map((room) => (room.id === room_id ? { ...room, name } : room)),
        );
        setError(null);
      }),
    [],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const createRequest = useRef<{ name: string; id: string } | null>(null);
  const createRoom = useCallback(
    async (name: string, friendIds?: string[]) => {
      const guarded = await runWithActionRateLimit('rooms.create', 1000, async () => {
        setError(null);
        try {
          const supabase = getSupabase();
          if (createRequest.current?.name !== name)
            createRequest.current = { name, id: generateClientUuid() };
          const result = await apiCreateRoom(
            supabase,
            name,
            undefined,
            createRequest.current.id,
            friendIds,
          );
          createRequest.current = null;
          invalidateReadCache('rooms');
          invalidateReadCache('room-snapshot:');
          invalidateReadCache('squad');
          await refresh();
          return result;
        } catch (err: unknown) {
          const serviceErr = err instanceof RoomServiceError ? err : parseRoomError(err);
          setError(serviceErr);
          throw serviceErr;
        }
      });
      if (!guarded) throw parseRoomError('RATE_LIMITED');
      return guarded;
    },
    [refresh],
  );

  const joinByCode = useCallback(
    async (code: string) => {
      const guarded = await runWithActionRateLimit('rooms.join', 1000, async () => {
        setError(null);
        try {
          const supabase = getSupabase();
          const result = await apiJoinRoomByCode(supabase, code);
          invalidateReadCache('rooms');
          invalidateReadCache('room-snapshot:');
          invalidateReadCache('squad');
          await refresh();
          return result;
        } catch (err: unknown) {
          const serviceErr = err instanceof RoomServiceError ? err : parseRoomError(err);
          setError(serviceErr);
          throw serviceErr;
        }
      });
      if (!guarded) throw parseRoomError('RATE_LIMITED');
      return guarded;
    },
    [refresh],
  );

  const createTrialSquad = useCallback(
    async (name: string, friendIds?: string[]) => {
      const guarded = await runWithActionRateLimit('rooms.createTrial', 1000, async () => {
        setError(null);
        try {
          const supabase = getSupabase();
          const result = await apiCreateTrialSquad(supabase, name, {
            friendIds,
          });
          invalidateReadCache('rooms');
          invalidateReadCache('room-snapshot:');
          invalidateReadCache('squad');
          await refresh();
          return result;
        } catch (err: unknown) {
          const serviceErr = err instanceof RoomServiceError ? err : parseRoomError(err);
          setError(serviceErr);
          throw serviceErr;
        }
      });
      if (!guarded) throw parseRoomError('RATE_LIMITED');
      return guarded;
    },
    [refresh],
  );

  const lookupRoomByCode = useCallback(async (code: string) => {
    const supabase = getSupabase();
    return apiLookupRoomByCode(supabase, code);
  }, []);

  const takeOwnershipByCode = useCallback(
    async (code: string) => {
      setError(null);
      try {
        const supabase = getSupabase();
        const result = await apiTakeOwnershipByCode(supabase, code);
        invalidateReadCache('rooms');
        invalidateReadCache('room-snapshot:');
        invalidateReadCache('squad');
        await refresh();
        return result;
      } catch (err: unknown) {
        const serviceErr = err instanceof RoomServiceError ? err : parseRoomError(err);
        setError(serviceErr);
        throw serviceErr;
      }
    },
    [refresh],
  );

  const requestOwnershipTransfer = useCallback(
    async (roomId: string, targetUserId: string) => {
      setError(null);
      try {
        const supabase = getSupabase();
        const result = await apiRequestOwnershipTransfer(supabase, roomId, targetUserId);
        invalidateReadCache('rooms');
        await refresh();
        return result;
      } catch (err: unknown) {
        const serviceErr = err instanceof RoomServiceError ? err : parseRoomError(err);
        setError(serviceErr);
        throw serviceErr;
      }
    },
    [refresh],
  );

  const declineOwnershipTransfer = useCallback(
    async (roomId: string) => {
      setError(null);
      try {
        const supabase = getSupabase();
        const result = await apiDeclineOwnershipTransfer(supabase, roomId);
        invalidateReadCache('rooms');
        await refresh();
        return result;
      } catch (err: unknown) {
        const serviceErr = err instanceof RoomServiceError ? err : parseRoomError(err);
        setError(serviceErr);
        throw serviceErr;
      }
    },
    [refresh],
  );

  const nudgeHostToResume = useCallback(async (roomId: string) => {
    const supabase = getSupabase();
    return apiNudgeHostToResume(supabase, roomId);
  }, []);

  const startTrialAndUnlock = useCallback(
    async (trialId?: string) => {
      const guarded = await runWithActionRateLimit('rooms.startTrialUnlock', 1000, async () => {
        setError(null);
        try {
          const supabase = getSupabase();
          const result = await apiStartTrialAndUnlockRooms(supabase, trialId);
          invalidateReadCache('rooms');
          invalidateReadCache('room-snapshot:');
          invalidateReadCache('squad');
          await refresh();
          return result;
        } catch (err: unknown) {
          const serviceErr = err instanceof RoomServiceError ? err : parseRoomError(err);
          setError(serviceErr);
          throw serviceErr;
        }
      });
      if (!guarded) throw parseRoomError('RATE_LIMITED');
      return guarded;
    },
    [refresh],
  );

  const leaveRoom = useCallback(
    async (roomId: string) => {
      setError(null);
      try {
        const supabase = getSupabase();
        const result = await apiLeaveRoom(supabase, roomId);
        invalidateReadCache('rooms');
        invalidateReadCache('room-snapshot:');
        invalidateReadCache('squad');
        await refresh();
        return result;
      } catch (err: unknown) {
        const serviceErr = err instanceof RoomServiceError ? err : parseRoomError(err);
        setError(serviceErr);
        throw serviceErr;
      }
    },
    [refresh],
  );

  return {
    rooms,
    loading,
    error,
    refresh,
    createRoom,
    createTrialSquad,
    lookupRoomByCode,
    takeOwnershipByCode,
    requestOwnershipTransfer,
    declineOwnershipTransfer,
    nudgeHostToResume,
    startTrialAndUnlock,
    joinByCode,
    leaveRoom,
  };
}
