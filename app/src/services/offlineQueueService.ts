import { secureStoreAdapter } from '@/lib/secureStore';
import type { RemoteWrite } from './accountDataService';

const QUEUE_KEY_PREFIX = 'calipartner.offline_queue.';

export const ALLOWED_OFFLINE_ENTITIES = new Set<string>([
  'food_entries',
  'foods',
  'weight_logs',
  'water_logs',
  'activity_days',
  'workouts',
  'workout_exercises',
  'workout_sets',
]);

export function isOfflineQueueableEntity(entity: string): boolean {
  return ALLOWED_OFFLINE_ENTITIES.has(entity);
}

export function offlineWriteKey(write: Pick<RemoteWrite, 'entity' | 'id'>): string {
  return `${write.entity}:${write.id}`;
}

export async function readOfflineWrites(userId: string): Promise<RemoteWrite[]> {
  if (!userId || userId === 'guest-user') return [];
  try {
    const raw = await secureStoreAdapter.getItem(`${QUEUE_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RemoteWrite[]) : [];
  } catch {
    return [];
  }
}

export async function enqueueOfflineWrites(userId: string, writes: RemoteWrite[]): Promise<number> {
  if (!userId || userId === 'guest-user' || writes.length === 0) return 0;
  const existing = await readOfflineWrites(userId);
  const byKey = new Map<string, RemoteWrite>();
  for (const item of existing) {
    byKey.set(offlineWriteKey(item), item);
  }
  for (const item of writes) {
    if (!isOfflineQueueableEntity(item.entity)) {
      throw new Error('NETWORK_UNAVAILABLE');
    }
    byKey.set(offlineWriteKey(item), item);
  }
  const next = [...byKey.values()];
  await secureStoreAdapter.setItem(`${QUEUE_KEY_PREFIX}${userId}`, JSON.stringify(next));
  return next.length;
}

export async function clearOfflineWrites(
  userId: string,
  committedKeys?: Set<string>,
): Promise<void> {
  if (!userId || userId === 'guest-user') return;
  const storageKey = `${QUEUE_KEY_PREFIX}${userId}`;
  if (!committedKeys) {
    await secureStoreAdapter.removeItem(storageKey);
    return;
  }
  const remaining = (await readOfflineWrites(userId)).filter(
    (item) => !committedKeys.has(offlineWriteKey(item)),
  );
  if (remaining.length === 0) {
    await secureStoreAdapter.removeItem(storageKey);
  } else {
    await secureStoreAdapter.setItem(storageKey, JSON.stringify(remaining));
  }
}
