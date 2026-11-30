import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';
import { useAuth } from '@/contexts/AuthContext';
import { getSupabase } from '@/lib/supabase';
import { fetchOfferings, initPurchases, purchasePackage } from '@/services/subscriptionService';

export async function fetchCaliCashPacks(
  userId: string,
  allowedIds: string[],
): Promise<PurchasesPackage[]> {
  if (Platform.OS === 'web') return [];
  if (!(await initPurchases(userId))) return [];
  const offerings = await fetchOfferings();
  return (offerings?.all.cc?.availablePackages ?? []).filter((pkg) =>
    allowedIds.includes(pkg.product.identifier),
  );
}

export async function buyCaliCashPack(pkg: PurchasesPackage, allowedIds: string[]): Promise<void> {
  if (Platform.OS === 'web' || !allowedIds.includes(pkg.product.identifier)) {
    throw new Error('INVALID_CC_PACK');
  }
  await purchasePackage(pkg);
}

export interface CaliCashPack {
  id: string;
  store_product_id: string;
  cc: number;
  active: boolean;
}

export interface CaliCashLedgerEntry {
  id: number | string;
  wallet: 'earned' | 'purchased';
  delta: number;
  reason: string;
  created_at: string;
}

export interface CaliCashWalletState {
  balances: { earned: number; purchased: number };
  packs: CaliCashPack[];
  ledger: CaliCashLedgerEntry[];
}

export function useCaliCash() {
  const { user } = useAuth();
  const [state, setState] = useState<CaliCashWalletState | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setState(null);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await getSupabase().rpc('get_cc_wallet');
      if (!error && data && typeof data === 'object') {
        const raw = data as Partial<CaliCashWalletState>;
        setState({
          balances: {
            earned: Number(raw.balances?.earned ?? 0),
            purchased: Number(raw.balances?.purchased ?? 0),
          },
          packs: Array.isArray(raw.packs) ? raw.packs : [],
          ledger: Array.isArray(raw.ledger) ? raw.ledger : [],
        });
      }
    } catch {
      // Non-fatal in offline/guest contexts
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const totalBalance = state ? state.balances.earned + state.balances.purchased : null;

  return { state, totalBalance, loading, refresh };
}
