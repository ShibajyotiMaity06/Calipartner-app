import { memoryRead, invalidateReadCache } from './readCache';
import { isDeviceOffline } from './networkService';
import { AUTH_STORAGE_KEY, sessionStorage } from '@/lib/supabase';
import { readOfflineSession } from './sessionPersistence';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Only previously authorized projections are cached, partitioned by the restored account. */
export async function cachedRead<T>(
  client: SupabaseClient,
  key: string,
  read: () => Promise<T>,
): Promise<T> {
  const offline = await isDeviceOffline();
  const owner =
    offline && sessionStorage
      ? (await readOfflineSession(sessionStorage, AUTH_STORAGE_KEY))?.user.id
      : (await client.auth?.getSession?.())?.data.session?.user.id;
  if (!owner) return read();
  const { getDb } = await import('@/db');
  const db = await getDb();
  if (offline) {
    const row = await db.getFirstAsync<{ payload: string }>(
      'SELECT * FROM local_social_cache WHERE owner_id = ? AND cache_key = ?',
      [owner, key],
    );
    if (row) {
      try {
        return JSON.parse(row.payload) as T;
      } catch {
        // Ignore corrupt cache row
      }
    }
    throw new Error('NETWORK_UNAVAILABLE');
  }
  return memoryRead(owner, key, async () => {
    try {
      const data = await read();
      const current = (await client.auth.getSession()).data.session?.user.id;
      if (current !== owner) throw new Error('ACCOUNT_CHANGED');
      if (key === 'rooms' && Array.isArray(data)) {
        const allowed = new Set(
          data
            .filter((room) => !['locked', 'archived'].includes(room.state))
            .map((room) => room.id),
        );
        const entries = await db.getAllAsync<{ cache_key: string }>(
          'SELECT * FROM local_social_cache WHERE owner_id = ?',
          [owner],
        );
        for (const entry of entries) {
          const [kind, roomId] = entry.cache_key.split(':');
          if (
            ['squad', 'squad-details', 'squad-activity', 'room-snapshot', 'chat'].includes(
              kind ?? '',
            ) &&
            !allowed.has(roomId)
          ) {
            invalidateReadCache(entry.cache_key, owner);
            await db.runAsync(
              'DELETE FROM local_social_cache WHERE owner_id = ? AND cache_key = ?',
              [owner, entry.cache_key],
            );
          }
        }
      }
      await db
        .runAsync(
          'INSERT INTO local_social_cache (id,owner_id,cache_key,payload,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at',
          [owner + ':' + key, owner, key, JSON.stringify(data), new Date().toISOString()],
        )
        .catch(() => undefined);
      return data;
    } catch (error) {
      const msg =
        error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
      const isNetworkFailure =
        (await isDeviceOffline()) ||
        msg.includes('network') ||
        msg.includes('fetch') ||
        msg.includes('timeout') ||
        msg.includes('abort');
      if (isNetworkFailure) {
        const row = await db.getFirstAsync<{ payload: string }>(
          'SELECT * FROM local_social_cache WHERE owner_id = ? AND cache_key = ?',
          [owner, key],
        );
        if (row) {
          try {
            return JSON.parse(row.payload) as T;
          } catch {
            // Fall through to rethrow original error
          }
        }
      } else if (
        msg.includes('unauthenticated') ||
        msg.includes('not_room_member') ||
        msg.includes('not_a_room_member') ||
        msg.includes('room_locked') ||
        msg.includes('forbidden') ||
        msg.includes('permission') ||
        msg.includes('revoked') ||
        msg.includes('plus_required') ||
        msg.includes('pro_required') ||
        msg.includes('401') ||
        msg.includes('403')
      ) {
        // Only wipe cached social projections on authoritative auth/permission responses.
        invalidateReadCache('', owner);
        await db.runAsync('DELETE FROM local_social_cache WHERE owner_id = ?', [owner]);
      }
      throw error;
    }
  });
}
