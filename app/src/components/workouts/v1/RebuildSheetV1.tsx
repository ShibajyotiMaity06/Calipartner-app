import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatMinorCurrency, REBUILD_PACK_OFFER } from '@calipartner/core';
import {
  Card,
  CheckIcon,
  CloseIcon,
  LinkButton,
  PlusIcon,
  PrimaryButton,
  Sheet,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';
import { generateClientUuid } from '@/services/foodService';
import {
  getWorkoutCommerceOrderStatus,
  startWorkoutCommerceCheckout,
  type WorkoutCommerceCatalog,
} from '@/services/workoutCommerceService';

export interface RebuildSheetV1Props {
  visible: boolean;
  catalog: WorkoutCommerceCatalog | null;
  onClose: () => void;
  onUnlocked: () => void;
}

export function RebuildSheetV1({
  visible,
  catalog,
  onClose,
  onUnlocked,
}: RebuildSheetV1Props): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const requestIdRef = useRef<string>(generateClientUuid());

  useEffect(() => {
    if (visible) {
      setErrorMsg(null);
      setPendingOrderId(null);
      requestIdRef.current = generateClientUuid();
    }
  }, [visible]);

  useBrowserModalBack(visible, () => {
    if (!busy) onClose();
  });

  useEffect(() => {
    if (!visible || !pendingOrderId) return;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      void getWorkoutCommerceOrderStatus(pendingOrderId)
        .then((state) => {
          if (state === 'paid') {
            clearInterval(timer);
            setPendingOrderId(null);
            setBusy(false);
            onUnlocked();
          } else if (attempts >= 12) {
            clearInterval(timer);
            setPendingOrderId(null);
            setBusy(false);
          }
        })
        .catch(() => {
          if (attempts >= 12) {
            clearInterval(timer);
            setBusy(false);
          }
        });
    }, 2500);
    return () => clearInterval(timer);
  }, [visible, pendingOrderId, onUnlocked]);

  const currency = catalog?.currency ?? 'INR';
  const amount =
    catalog?.rebuild_pack.amount ??
    (currency === 'INR' ? REBUILD_PACK_OFFER.priceInrMinor : REBUILD_PACK_OFFER.priceUsdMinor);
  const formattedPrice = formatMinorCurrency(amount, currency);

  const handleBuyRebuilds = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const outcome = await startWorkoutCommerceCheckout({
        kind: 'rebuild_pack_3',
        targetId: REBUILD_PACK_OFFER.id,
        amount,
        currency,
        provider: catalog?.provider ?? (currency === 'INR' ? 'razorpay' : 'dodo'),
        requestId: requestIdRef.current,
      });

      if (outcome === 'paid') {
        setBusy(false);
        onUnlocked();
      } else if (outcome === 'pending') {
        setPendingOrderId(requestIdRef.current);
      } else if (outcome === 'cancelled') {
        setBusy(false);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('workoutsV1.unlockError'));
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={`${t('workoutsV1.wantFreshLead')} ${t('workoutsV1.wantFreshAccent')}`}
      testID="sheet-rebuild-pack"
    >
      <View style={styles.root}>
        <View style={styles.headerRow}>
          <Text variant="titleM" color="textHi" style={styles.flexOne}>
            {t('workoutsV1.wantFreshLead')}{' '}
            <Text variant="titleM" italic color="apricot">
              {t('workoutsV1.wantFreshAccent')}
            </Text>
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
            style={styles.closeBtn}
            testID="rebuild-sheet-close"
          >
            <CloseIcon size={18} color={colors.textHi} />
          </Pressable>
        </View>

        <Text variant="body" color="textMid">
          {t('workoutsV1.rebuildUsedBody')}
        </Text>

        <Card variant="highlight" style={styles.offerCard}>
          <View style={styles.offerRow}>
            <View style={styles.plusTile}>
              <PlusIcon size={18} color={colors.apricot} />
            </View>
            <View style={styles.flexOne}>
              <Text variant="rowTitle" color="textHi">
                {t('workoutsV1.threeMoreRebuilds')}
              </Text>
              <Text variant="meta" color="textLo">
                {t('workoutsV1.threeMoreRebuildsSub')}
              </Text>
            </View>
            <View style={styles.priceCol}>
              <Text variant="titleS" color="textHi" tabular testID="rebuild-pack-price">
                {formattedPrice}
              </Text>
              <Text variant="micro" color="textLo">
                {t('workoutsV1.oneTimeLabel')}
              </Text>
            </View>
          </View>
        </Card>

        <View style={styles.bullets}>
          {[t('workoutsV1.rebuildBullet1'), t('workoutsV1.rebuildBullet2')].map((line) => (
            <View key={line} style={styles.bulletRow}>
              <View style={styles.checkCircle}>
                <CheckIcon size={12} color={colors.apricot} strokeWidth={2.4} />
              </View>
              <Text variant="body" color="textMid" style={styles.flexOne}>
                {line}
              </Text>
            </View>
          ))}
        </View>

        {pendingOrderId ? (
          <Text variant="meta" color="apricot" style={styles.statusText}>
            {t('workoutsV1.paymentPending')}
          </Text>
        ) : null}

        {errorMsg ? (
          <Text variant="meta" color="danger" accessibilityRole="alert" style={styles.statusText}>
            {errorMsg}
          </Text>
        ) : null}

        <PrimaryButton
          title={t('workoutsV1.unlockThreeRebuilds')}
          showArrow
          loading={busy}
          disabled={busy}
          onPress={() => void handleBuyRebuilds()}
          testID="rebuild-sheet-cta"
        />

        <View style={styles.cancelWrap}>
          <LinkButton
            title={t('workoutsV1.notNow')}
            onPress={onClose}
            testID="rebuild-sheet-not-now"
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: layout.sheetPaddingX,
    paddingBottom: space.xl,
    gap: space.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offerCard: {
    borderColor: colors.apricot,
    backgroundColor: colors.s2,
  },
  offerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  plusTile: {
    width: 40,
    height: 40,
    borderRadius: radius.control,
    backgroundColor: colors.s3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexOne: {
    flex: 1,
  },
  priceCol: {
    alignItems: 'flex-end',
  },
  bullets: {
    gap: space.sm,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: {
    textAlign: 'center',
  },
  cancelWrap: {
    alignItems: 'center',
  },
});
