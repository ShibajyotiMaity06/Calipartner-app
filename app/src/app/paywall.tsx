import {
  CHECKOUT_DURATIONS,
  hasPlan,
  type CheckoutDuration,
  type RoomPeriod,
} from '@calipartner/core';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { closeBrowserModalsThen } from '@/hooks/useBrowserModalBack';
import { PaywallV1Step } from '@/components/onboarding/PaywallV1Step';
import { useAuth } from '@/contexts/AuthContext';
import { useSubscription } from '@/hooks/useSubscription';
import { loadOnboardingDraft } from '@/services/onboardingDraft';
import { getDb } from '@/db';

export default function PaywallScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { entitlement, hasActiveAccess, isTrial } = useSubscription();
  const closing = useRef(false);
  const params = useLocalSearchParams<{
    checkout?: string;
    tier?: string;
    duration?: string;
    cancelled?: string;
    feature?: string;
  }>();
  const checkoutReturn:
    { tier: 'plus' | 'pro'; duration: RoomPeriod; requestId: string } | undefined = useMemo(
    () =>
      params.checkout &&
      (params.tier === 'plus' || params.tier === 'pro') &&
      (params.duration === 'monthly' ||
        CHECKOUT_DURATIONS.some((duration) => duration === params.duration))
        ? {
            tier: params.tier,
            duration: params.duration as CheckoutDuration | 'monthly',
            requestId: params.checkout,
          }
        : undefined,
    [params.checkout, params.tier, params.duration],
  );

  const handleClose = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const resolveNavigation = async () => {
      const draft =
        checkoutReturn && user
          ? await getDb()
              .then((db) => loadOnboardingDraft(db, user.id))
              .catch(() => null)
          : null;
      closeBrowserModalsThen(() => {
        if (draft?.currentStep === 'paywall') {
          router.replace('/onboarding?checkoutDone=1' as never);
          return;
        }
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/today' as never);
        }
      });
    };
    void resolveNavigation();
  }, [checkoutReturn, router, user]);

  const isSubscribedPro = Boolean(
    hasActiveAccess &&
    !isTrial &&
    (hasPlan(entitlement) || entitlement?.status === 'paid') &&
    entitlement?.tier === 'pro',
  );

  useEffect(() => {
    if (isSubscribedPro && !checkoutReturn) {
      handleClose();
    }
  }, [isSubscribedPro, checkoutReturn, handleClose]);

  if (isSubscribedPro && !checkoutReturn) {
    return null;
  }

  return (
    <PaywallV1Step
      checkoutReturn={checkoutReturn}
      checkoutCancelled={params.cancelled === '1'}
      initialDuration={
        params.duration === 'semiannual' ||
        params.duration === 'quarterly' ||
        params.duration === 'monthly'
          ? params.duration
          : 'annual'
      }
      onContinueProSuccess={handleClose}
      onContinueFree={handleClose}
      onClose={handleClose}
    />
  );
}
