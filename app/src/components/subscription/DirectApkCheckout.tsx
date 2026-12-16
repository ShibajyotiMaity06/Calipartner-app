import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, View, StyleSheet } from 'react-native';
import { Button } from '@calipartner/ui';
import { space, Text } from '@calipartner/ui/v1';
import { t } from '@/i18n';
import { webPlansUrl } from '@/lib/directApk';
import { hasSubscriptionAccess } from '@calipartner/core';
import type { useSubscription } from '@/hooks/useSubscription';

export function DirectApkCheckout({
  refresh,
}: {
  refresh: ReturnType<typeof useSubscription>['refresh'];
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const checking = useRef(false);
  const opened = useRef(false);
  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    setBusy(true);
    try {
      const latest = await refresh();
      if (
        !latest ||
        latest.tier !== 'pro' ||
        latest.status === 'trial' ||
        !hasSubscriptionAccess(latest)
      ) {
        setStatus(t('fixes.paymentPending'));
      } else setStatus('');
    } catch {
      setStatus(t('fixes.paymentPending'));
    } finally {
      checking.current = false;
      setBusy(false);
    }
  }, [refresh]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && opened.current) {
        opened.current = false;
        void check();
      }
    });
    return () => subscription.remove();
  }, [check]);
  const open = async () => {
    if (busy) return;
    setStatus('');
    opened.current = true;
    try {
      // Never put session tokens, user identifiers or prices in a browser URL.
      await Linking.openURL(webPlansUrl);
    } catch {
      opened.current = false;
      setStatus(t('webBilling.openFailed'));
    }
  };
  // The parent observes the existing subscription state and handles the confirmed plan.
  return (
    <View style={styles.actions}>
      <Text variant="meta" color="textMid">
        {t('webBilling.sameAccount')}
      </Text>
      {status ? (
        <Text variant="meta" color="textHi" accessibilityRole="alert" testID="apk-payment-status">
          {status}
        </Text>
      ) : null}
      <Button
        label={t('webBilling.viewOnWeb')}
        onPress={() => void open()}
        disabled={busy}
        testID="apk-open-plans"
      />
      <Button
        variant="tertiary"
        label={t('fixes.checkPayment')}
        onPress={() => void check()}
        disabled={busy}
        testID="apk-recheck-payment"
      />
    </View>
  );
}
const styles = StyleSheet.create({ actions: { gap: space.sm } });
