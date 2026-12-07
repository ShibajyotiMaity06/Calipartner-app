import React, { useEffect, useRef, useState } from 'react';
import { useSegments } from 'expo-router';
import { usePlusTrial } from '@/hooks/usePlusTrial';
import { PaywallModal } from '@/components/rooms/PaywallModal';

import { useSubscription } from '@/hooks/useSubscription';

/** Shows the upgrade choice once per app session; Free screens remain available. */
export function PlusTrialExpiryGate() {
  const { offer } = usePlusTrial();
  const { currentTier, hasActiveAccess, isTrial } = useSubscription();
  const [visible, setVisible] = useState(false);
  const shown = useRef(new Set<string>());
  const segments = useSegments();
  const first = segments[0] as string | undefined;
  const isPro = currentTier === 'pro' && hasActiveAccess && !isTrial;

  useEffect(() => {
    if (!offer?.expired || isPro) {
      setVisible(false);
      return;
    }
    if (!first || ['auth', 'onboarding', 'welcome', 'index', 'paywall', 'invite'].includes(first))
      return;
    const key = offer.claim_id ?? offer.ends_at;
    if (key && !shown.current.has(key)) {
      shown.current.add(key);
      setVisible(true);
    }
  }, [offer, first, isPro]);
  return visible && !isPro ? (
    <PaywallModal visible trialExpired onClose={() => setVisible(false)} preselectedTier="pro" />
  ) : null;
}
