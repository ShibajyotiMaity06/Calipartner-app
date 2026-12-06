import { secureStoreAdapter } from '@/lib/secureStore';

const HOME_TOUR_KEY_PREFIX = 'home_tour_v1_seen_';

function tourStorageKey(userId?: string | null): string {
  const cleanId = userId?.trim();
  return `${HOME_TOUR_KEY_PREFIX}${cleanId || 'guest'}`;
}

export async function hasSeenHomeTour(userId?: string | null): Promise<boolean> {
  try {
    const val = await secureStoreAdapter.getItem(tourStorageKey(userId));
    return val === '1';
  } catch {
    return false;
  }
}

export async function markHomeTourSeen(userId?: string | null): Promise<void> {
  try {
    await secureStoreAdapter.setItem(tourStorageKey(userId), '1');
  } catch {
    // Non-fatal persistence failure
  }
}

export async function resetHomeTour(userId?: string | null): Promise<void> {
  try {
    await secureStoreAdapter.removeItem(tourStorageKey(userId));
  } catch {
    // Non-fatal persistence failure
  }
}
