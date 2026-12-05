import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import type { CompanionId } from '@calipartner/core';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchMyCompanionState,
  prefetchCompanionAssets,
  purchaseCompanion as apiPurchaseCompanion,
  restoreCompanionPurchases as apiRestoreCompanions,
  updateMyCompanionPreferences,
  type MyCompanionState,
} from '@/services/companionService';

export const MAX_ACTIVE_COMPANION_PLAYERS = 2;

export interface CompanionContextValue {
  selectedCompanion: CompanionId;
  showCompanion: boolean;
  unlockedCompanions: CompanionId[];
  loading: boolean;
  error: string | null;
  reduceMotion: boolean;
  appActive: boolean;
  lowPowerMode: boolean;
  waterPulseCount: number;
  activeSlotIds: ReadonlySet<string>;
  triggerWaterPulse: () => void;
  refreshCompanions: () => Promise<void>;
  selectCompanion: (id: CompanionId) => Promise<void>;
  setShowCompanion: (show: boolean) => Promise<void>;
  purchaseCompanion: (id: 'marlo' | 'bean', isPro: boolean) => Promise<string>;
  restoreCompanions: () => Promise<MyCompanionState>;
  registerPlayerSlot: (id: string, priority: number) => void;
  unregisterPlayerSlot: (id: string) => void;
}

const DEFAULT_STATE: MyCompanionState = {
  selectedCompanion: 'ember',
  showCompanion: true,
  unlockedCompanions: ['ember'],
};

const CompanionContext = createContext<CompanionContextValue | null>(null);

export function computeActiveSlots(
  candidates: Map<string, { priority: number; seq: number }>,
  limit = MAX_ACTIVE_COMPANION_PLAYERS,
): Set<string> {
  const sorted = Array.from(candidates.entries()).sort((a, b) => {
    if (b[1].priority !== a[1].priority) return b[1].priority - a[1].priority;
    return a[1].seq - b[1].seq;
  });
  const active = new Set<string>();
  for (let i = 0; i < sorted.length && i < limit; i++) {
    const entry = sorted[i];
    if (entry) active.add(entry[0]);
  }
  return active;
}

export function CompanionProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [state, setState] = useState<MyCompanionState>(DEFAULT_STATE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [lowPowerMode, setLowPowerMode] = useState(false);
  const [waterPulseCount, setWaterPulseCount] = useState(0);

  const slotMapRef = useRef(new Map<string, { priority: number; seq: number }>());
  const seqRef = useRef(0);
  const [activeSlotIds, setActiveSlotIds] = useState<Set<string>>(() => new Set());

  const recomputeSlots = useCallback(() => {
    setActiveSlotIds(computeActiveSlots(slotMapRef.current));
  }, []);

  const registerPlayerSlot = useCallback(
    (id: string, priority: number) => {
      const existing = slotMapRef.current.get(id);
      if (existing && existing.priority === priority) return;
      slotMapRef.current.set(id, {
        priority,
        seq: existing?.seq ?? ++seqRef.current,
      });
      recomputeSlots();
    },
    [recomputeSlots],
  );

  const unregisterPlayerSlot = useCallback(
    (id: string) => {
      if (!slotMapRef.current.delete(id)) return;
      recomputeSlots();
    },
    [recomputeSlots],
  );

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const rmSub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      if (mounted) setReduceMotion(Boolean(enabled));
    });

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (mounted) setAppActive(nextState === 'active');
    });

    // Optional battery saver detection on web
    let batteryCleanup: (() => void) | undefined;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
      const navWithBattery = navigator as unknown as {
        getBattery?: () => Promise<{
          charging: boolean;
          level: number;
          addEventListener?: (e: string, fn: () => void) => void;
          removeEventListener?: (e: string, fn: () => void) => void;
        }>;
      };
      navWithBattery
        .getBattery?.()
        .then((battery) => {
          if (!mounted) return;
          const syncBattery = () => {
            setLowPowerMode(!battery.charging && battery.level <= 0.15);
          };
          syncBattery();
          battery.addEventListener?.('levelchange', syncBattery);
          battery.addEventListener?.('chargingchange', syncBattery);
          batteryCleanup = () => {
            battery.removeEventListener?.('levelchange', syncBattery);
            battery.removeEventListener?.('chargingchange', syncBattery);
          };
        })
        .catch(() => {});
    }

    return () => {
      mounted = false;
      rmSub.remove();
      appSub.remove();
      batteryCleanup?.();
    };
  }, []);

  const refreshCompanions = useCallback(async () => {
    if (!userId) {
      setState(DEFAULT_STATE);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await fetchMyCompanionState();
      setState(next);
      if (next.selectedCompanion !== 'ember') {
        void prefetchCompanionAssets(next.selectedCompanion).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refreshCompanions();
  }, [refreshCompanions]);

  const selectCompanion = useCallback(async (id: CompanionId) => {
    const next = await updateMyCompanionPreferences({ selectedCompanion: id });
    setState(next);
    if (id !== 'ember') {
      void prefetchCompanionAssets(id).catch(() => {});
    }
  }, []);

  const setShowCompanion = useCallback(
    async (show: boolean) => {
      setState((prev) => ({ ...prev, showCompanion: show }));
      try {
        const next = await updateMyCompanionPreferences({ showCompanion: show });
        setState(next);
      } catch (err) {
        await refreshCompanions().catch(() => {});
        throw err;
      }
    },
    [refreshCompanions],
  );

  const purchaseCompanion = useCallback(
    async (id: 'marlo' | 'bean', isPro: boolean) => {
      const res = await apiPurchaseCompanion(id, isPro);
      if (res.status === 'paid') {
        await refreshCompanions();
      }
      return res.status;
    },
    [refreshCompanions],
  );

  const restoreCompanions = useCallback(async () => {
    const next = await apiRestoreCompanions();
    setState(next);
    return next;
  }, []);

  const triggerWaterPulse = useCallback(() => {
    setWaterPulseCount((n) => n + 1);
  }, []);

  const value = useMemo<CompanionContextValue>(
    () => ({
      selectedCompanion: state.selectedCompanion,
      showCompanion: state.showCompanion,
      unlockedCompanions: state.unlockedCompanions,
      loading,
      error,
      reduceMotion,
      appActive,
      lowPowerMode,
      waterPulseCount,
      activeSlotIds,
      triggerWaterPulse,
      refreshCompanions,
      selectCompanion,
      setShowCompanion,
      purchaseCompanion,
      restoreCompanions,
      registerPlayerSlot,
      unregisterPlayerSlot,
    }),
    [
      state,
      loading,
      error,
      reduceMotion,
      appActive,
      lowPowerMode,
      waterPulseCount,
      activeSlotIds,
      triggerWaterPulse,
      refreshCompanions,
      selectCompanion,
      setShowCompanion,
      purchaseCompanion,
      restoreCompanions,
      registerPlayerSlot,
      unregisterPlayerSlot,
    ],
  );

  return <CompanionContext.Provider value={value}>{children}</CompanionContext.Provider>;
}

const FALLBACK_SET = new Set<string>();

export function useCompanion(): CompanionContextValue {
  const ctx = useContext(CompanionContext);
  if (ctx) return ctx;
  return {
    selectedCompanion: 'ember',
    showCompanion: true,
    unlockedCompanions: ['ember'],
    loading: false,
    error: null,
    reduceMotion: false,
    appActive: true,
    lowPowerMode: false,
    waterPulseCount: 0,
    activeSlotIds: FALLBACK_SET,
    triggerWaterPulse: () => {},
    refreshCompanions: async () => {},
    selectCompanion: async () => {},
    setShowCompanion: async () => {},
    purchaseCompanion: async () => 'cancelled',
    restoreCompanions: async () => DEFAULT_STATE,
    registerPlayerSlot: () => {},
    unregisterPlayerSlot: () => {},
  };
}
