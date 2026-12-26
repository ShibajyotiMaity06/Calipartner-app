import { secureStoreAdapter } from '@/lib/secureStore';

const memoryByUser = new Map<string, string>();
const listeners = new Set<(userId: string, roomId: string | null) => void>();

function storageKey(userId: string): string {
  return `selected_squad_id_${userId}`;
}

export function getSelectedSquadIdSync(userId?: string | null): string | null {
  if (!userId) return null;
  return memoryByUser.get(userId) ?? null;
}

export async function loadSelectedSquadId(userId?: string | null): Promise<string | null> {
  if (!userId) return null;
  const cached = memoryByUser.get(userId);
  if (cached) return cached;
  try {
    const stored = await secureStoreAdapter.getItem(storageKey(userId));
    if (stored) {
      memoryByUser.set(userId, stored);
      return stored;
    }
  } catch {
    // Ignore storage read errors safely
  }
  return null;
}

export function setSelectedSquadId(userId: string | null | undefined, roomId: string | null): void {
  if (!userId) return;
  const prev = memoryByUser.get(userId) ?? null;
  if (roomId) {
    memoryByUser.set(userId, roomId);
    void secureStoreAdapter.setItem(storageKey(userId), roomId).catch(() => undefined);
  } else {
    memoryByUser.delete(userId);
    void secureStoreAdapter.removeItem(storageKey(userId)).catch(() => undefined);
  }
  if (prev !== roomId) {
    for (const listener of listeners) listener(userId, roomId);
  }
}

export function subscribeSelectedSquad(
  listener: (userId: string, roomId: string | null) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
