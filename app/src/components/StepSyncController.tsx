import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { addDaysToDateString, calculateStrideLengthCm } from '@calipartner/core';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { upsertActivityDay } from '@/services/activityService';
import { readDeviceSteps } from '@/services/stepIntegrationService';

const PERIODIC_SYNC_MS = 120_000; // 2 min foreground interval — balances freshness and battery

/**
 * Globally synchronizes daily steps from Health Connect / HealthKit to Supabase:
 * - On app start / login
 * - Whenever the app returns to the foreground
 * - Whenever internet connectivity returns after being offline
 * - Every 2 minutes while the app stays active
 *
 * Deduplicated against the last pushed (userId, date, steps, distance) so identical readings
 * never trigger redundant writes. Respects OS background execution limits.
 */
export function StepSyncController() {
  const { user, profile } = useAuth();
  const { localDate, timeZone } = useCurrentLocalDate();
  const lastPushed = useRef<Map<string, string>>(new Map());
  const syncing = useRef(false);

  const userId = user?.id ?? null;
  const strideCm = profile?.height_cm ? calculateStrideLengthCm(profile.height_cm, profile.sex) : 0;

  useEffect(() => {
    if (Platform.OS === 'web' || !userId) return;
    let disposed = false;

    const runSync = async () => {
      if (disposed || syncing.current) return;
      syncing.current = true;
      try {
        const net = await NetInfo.fetch().catch(() => null);
        if (net && net.isConnected === false) return;
        const db = await getDb();
        // Sync today and yesterday to capture midnight rollovers / timezone shifts safely.
        const dates = [localDate, addDaysToDateString(localDate, -1)];
        for (const day of dates) {
          if (disposed) return;
          const reading = await readDeviceSteps(day, timeZone);
          if (!reading || disposed) continue;
          const cacheKey = `${userId}:${day}`;
          const signature = `${reading.steps}:${reading.distance_m ?? 'n'}:${reading.source}`;
          if (lastPushed.current.get(cacheKey) === signature) continue;
          await upsertActivityDay(db, userId, {
            localDate: day,
            steps: reading.steps,
            distanceM: reading.distance_m,
            source: reading.source,
            strideLengthCm: strideCm,
          });
          lastPushed.current.set(cacheKey, signature);
        }
      } catch {
        // Non-fatal background sync error; retried on next resume, reconnect, or interval.
      } finally {
        syncing.current = false;
      }
    };

    void runSync();
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void runSync();
    });
    let wasConnected = true;
    const netSub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected);
      if (online && !wasConnected) {
        // Clear signature cache on reconnect so any pending reading flushes cleanly.
        lastPushed.current.clear();
        void runSync();
      }
      wasConnected = online;
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void runSync();
    }, PERIODIC_SYNC_MS);

    return () => {
      disposed = true;
      appSub.remove();
      netSub();
      clearInterval(timer);
    };
  }, [userId, localDate, timeZone, strideCm]);

  return null;
}
