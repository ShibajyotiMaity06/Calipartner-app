import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { PurchasesOfferings, PurchasesPackage } from 'react-native-purchases';
import {
  DEFAULT_REMOTE_CONFIG,
  getTrialBannerInfo,
  hasPlan as checkHasPlan,
  hasSubscriptionAccess,
  type Entitlement,
  type RemoteConfigMap,
} from '@calipartner/core';
import {
  fetchOfferings,
  fetchRemoteConfig,
  fetchUserEntitlement,
  initPurchases,
  purchasePackage,
  restorePurchases,
  sponsorRoom,
} from '@/services/subscriptionService';
import { getSupabase, sessionStorage, AUTH_STORAGE_KEY } from '@/lib/supabase';
import { getLocalSessionUserId } from '@/lib/localAuth';
import { createLogger } from '@/lib/logger';
import { secureStoreAdapter } from '@/lib/secureStore';
import { isDeviceOffline } from '@/services/networkService';
import { readOfflineSession } from '@/services/sessionPersistence';
import { t } from '@/i18n';

const logger = createLogger('useSubscription');

export function useSubscription(ownerId?: string) {
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [remoteConfig, setRemoteConfig] = useState<RemoteConfigMap>(DEFAULT_REMOTE_CONFIG);
  const [offerings, setOfferings] = useState<PurchasesOfferings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accessClock, setAccessClock] = useState(0);

  const loadSeqRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);

  const loadData = useCallback(async (silent = false) => {
    const seq = ++loadSeqRef.current;
    let loadedCached = false;
    try {
      if (!silent) setLoading(true);
      setError(null);

      const offline = await isDeviceOffline();
      const client = getSupabase();
      const userId = offline
        ? (await readOfflineSession(sessionStorage, AUTH_STORAGE_KEY).catch(() => null))?.user?.id
        : await getLocalSessionUserId(client);

      if (seq !== loadSeqRef.current) return null;
      if (activeUserIdRef.current !== (userId ?? null)) {
        activeUserIdRef.current = userId ?? null;
        setEntitlement(null);
      }

      if (userId) {
        const cachedRaw = await secureStoreAdapter
          .getItem(`calipartner.entitlement.${userId}`)
          .catch(() => null);
        if (cachedRaw) {
          try {
            const parsed = JSON.parse(cachedRaw) as Entitlement;
            loadedCached = true;
            if (seq === loadSeqRef.current) setEntitlement(parsed);
          } catch {
            void secureStoreAdapter.removeItem(`calipartner.entitlement.${userId}`).catch(() => {});
          }
        }
      }

      if (offline) return null;

      if (userId) {
        await initPurchases(userId);
      }

      const [ent, config, offs] = await Promise.all([
        fetchUserEntitlement(client),
        fetchRemoteConfig(client),
        fetchOfferings(),
      ]);

      if (seq !== loadSeqRef.current) return ent;
      setEntitlement(ent);
      if (userId && ent) {
        await secureStoreAdapter
          .setItem(`calipartner.entitlement.${userId}`, JSON.stringify(ent))
          .catch(() => undefined);
      }
      setRemoteConfig(config);
      setOfferings(offs);
      return ent;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!loadedCached && seq === loadSeqRef.current) setError(msg);
      logger.error('Failed to load subscription data', { err });
      return null;
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();

    // Subscribe to realtime changes on user's own entitlements row
    const client = getSupabase();
    let channel: ReturnType<typeof client.channel> | null = null;
    let isMounted = true;

    void getLocalSessionUserId(client)
      .then((userId) => {
        if (!userId || !isMounted) return;

        const channelName = `entitlements:${userId}:${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        channel = client
          .channel(channelName)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'entitlements',
              filter: `user_id=eq.${userId}`,
            },
            (payload) => {
              logger.info('Realtime entitlement update received', { payload });
              if (payload.eventType === 'DELETE') {
                setEntitlement(null);
              } else {
                const next = payload.new as Entitlement;
                if (next && typeof next === 'object' && 'user_id' in next) {
                  setEntitlement(next);
                }
              }
            },
          )
          .subscribe();
      })
      .catch(() => undefined);

    return () => {
      isMounted = false;
      if (channel) {
        void Promise.resolve(client.removeChannel(channel)).catch(() => {});
        channel = null;
      }
    };
  }, [loadData, ownerId]);

  const hasPlan = checkHasPlan(entitlement);
  useEffect(() => {
    if (!entitlement?.period_end) return;
    const delay = Date.parse(entitlement.period_end) - Date.now();
    if (!Number.isFinite(delay) || delay <= 0) return;
    const timer = setTimeout(
      () => setAccessClock((value) => value + 1),
      Math.min(delay + 1, 2147483647),
    );
    return () => clearTimeout(timer);
  }, [entitlement?.period_end, accessClock]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (value) => {
      if (value === 'active') {
        setAccessClock((tick) => tick + 1);
        void loadData(true);
      }
    });
    return () => listener.remove();
  }, [loadData]);
  const hasActiveAccess = hasSubscriptionAccess(entitlement);
  const isTrial = entitlement?.status === 'trial' && hasActiveAccess;
  const isGrace = entitlement?.status === 'grace' && hasActiveAccess;
  const isLapsed =
    entitlement?.status === 'lapsed' ||
    Boolean(
      entitlement?.period_end &&
      !hasActiveAccess &&
      Date.parse(entitlement.period_end) <= Date.now(),
    );
  const isUnattached = Boolean(entitlement?.is_unattached);

  const trialBanner = isTrial ? getTrialBannerInfo(entitlement?.trial_started_at) : null;

  const purchase = async (
    pkg: PurchasesPackage,
    isUpgrade?: boolean,
    oldProductId?: string,
  ): Promise<'verified' | 'pending' | 'cancelled' | 'failed'> => {
    try {
      setLoading(true);
      setError(null);
      const client = getSupabase();
      const userId = await getLocalSessionUserId(client);
      if (!userId) throw new Error(t('fixes.signInPayment'));
      if (!(await initPurchases(userId))) throw new Error(t('fixes.storeNotReady'));
      const result = await purchasePackage(pkg, {
        isUpgrade,
        oldProductIdentifier: oldProductId,
      });
      // A completed checkout is not an entitlement. Wait up to ~15s for the authenticated webhook.
      for (let attempt = 0; attempt < 10; attempt++) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 1500));
        const latest = await fetchUserEntitlement(client).catch(() => null);
        if (
          latest?.user_id === userId &&
          latest.store_product_id === result.productIdentifier &&
          (checkHasPlan(latest) ||
            (latest.status === 'trial' &&
              Boolean(latest.period_end && new Date(latest.period_end) > new Date())))
        ) {
          setEntitlement(latest);
          return 'verified';
        }
      }
      return 'pending';
    } catch (err: unknown) {
      const cancelled = Boolean(
        err && typeof err === 'object' && 'userCancelled' in err && err.userCancelled,
      );
      setError(t(cancelled ? 'fixes.storeCancelled' : 'fixes.paymentFailed'));
      return cancelled ? 'cancelled' : 'failed';
    } finally {
      setLoading(false);
    }
  };

  const restore = async (): Promise<boolean> => {
    try {
      setLoading(true);
      setError(null);
      if (Platform.OS !== 'web') {
        const userId = await getLocalSessionUserId(getSupabase());
        if (!userId) throw new Error(t('fixes.signInPayment'));
        if (!(await initPurchases(userId))) throw new Error(t('fixes.storeNotReady'));
        await restorePurchases();
      }
      const latest = await loadData();
      const active =
        checkHasPlan(latest) ||
        Boolean(
          latest?.status === 'trial' &&
          latest.period_end &&
          new Date(latest.period_end) > new Date(),
        );
      if (!active) setError(t('fixes.paymentPending'));
      return active;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const sponsor = async (roomId: string): Promise<boolean> => {
    try {
      setLoading(true);
      setError(null);
      await sponsorRoom(roomId);
      await loadData();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const currentTier = hasActiveAccess ? (entitlement?.tier ?? 'free') : 'free';

  return {
    entitlement,
    currentTier,
    hasActiveAccess,
    remoteConfig,
    offerings,
    hasPlan,
    isTrial,
    isGrace,
    isLapsed,
    isUnattached,
    trialBanner,
    loading,
    error,
    refresh: loadData,
    purchase,
    restore,
    sponsor,
  };
}
