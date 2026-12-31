import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { calculateProgramPriceMinor, formatMinorCurrency } from '@calipartner/core';
import {
  Badge,
  Card,
  CheckIcon,
  CloseIcon,
  LinkButton,
  PrimaryButton,
  Sheet,
  SparkIcon,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { isDirectApk, webProgramUrl } from '@/lib/directApk';
import { t } from '@/i18n';
import { generateClientUuid } from '@/services/foodService';
import {
  claimProFreeProgram,
  getWorkoutCommerceOrderStatus,
  startWorkoutCommerceCheckout,
  type WorkoutCommerceCatalog,
  type WorkoutProgramWithUnlock,
} from '@/services/workoutCommerceService';
import { ProgramGridGraphic } from './ProgramGridGraphic';

export interface UnlockProgramSheetV1Props {
  visible: boolean;
  program: WorkoutProgramWithUnlock | null;
  catalog: WorkoutCommerceCatalog | null;
  isPro: boolean;
  freeProgramAvailable: boolean;
  onCheckAccess?: (id: string) => Promise<boolean>;
  onClose: () => void;
  onUnlocked: (programId: string) => void;
  onOpenPaywall: () => void;
}

export function UnlockProgramSheetV1({
  visible,
  program,
  catalog,
  isPro,
  freeProgramAvailable,
  onClose,
  onUnlocked,
  onCheckAccess,
  onOpenPaywall,
}: UnlockProgramSheetV1Props): React.JSX.Element | null {
  const [busy, setBusy] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const requestIdRef = useRef<string>(generateClientUuid());

  useBrowserModalBack(visible && Boolean(program), () => {
    if (!busy) onClose();
  });

  useEffect(() => {
    if (visible && program) {
      setErrorMsg(null);
      setBusy(false);
      setPendingOrderId(null);
      requestIdRef.current = generateClientUuid();
    }
  }, [visible, program]);

  useEffect(() => {
    if (!visible || !pendingOrderId || !program) return;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      void getWorkoutCommerceOrderStatus(pendingOrderId)
        .then((state) => {
          if (state === 'paid') {
            clearInterval(timer);
            setPendingOrderId(null);
            setBusy(false);
            onUnlocked(program.id);
          } else if (attempts >= 12) {
            clearInterval(timer);
            setPendingOrderId(null);
            setBusy(false);
            setErrorMsg(t('fixes.paymentPending'));
          }
        })
        .catch(() => {
          if (attempts >= 12) {
            clearInterval(timer);
            setBusy(false);
            setErrorMsg(t('fixes.paymentPending'));
          }
        });
    }, 2500);
    return () => clearInterval(timer);
  }, [visible, pendingOrderId, program, onUnlocked]);

  if (!program) return null;

  const loc =
    typeof Intl !== 'undefined' ? (Intl.DateTimeFormat().resolvedOptions().locale ?? '') : '';
  const currency = catalog?.currency ?? (/^(en-in|hi)/i.test(loc) ? 'INR' : 'USD');
  const catalogProgram = catalog?.programs.find((p) => p.id === program.id);
  const baseMinor =
    catalogProgram?.base_amount ?? (currency === 'INR' ? program.price_inr : program.price_usd);
  const effectiveMinor =
    catalogProgram?.amount ??
    calculateProgramPriceMinor(
      baseMinor,
      isPro,
      program.pro_discount_pct,
      isPro && freeProgramAvailable,
    );

  const canClaimFree = isPro && (catalog?.free_program_available ?? freeProgramAvailable);
  const useWebCheckout = isDirectApk() && !canClaimFree;
  const checkPurchase = async () => {
    if (busy || !onCheckAccess) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (await onCheckAccess(program.id)) onUnlocked(program.id);
      else setErrorMsg(t('workoutsV1.purchaseUnconfirmed'));
    } catch {
      setErrorMsg(t('workoutsV1.programLoadFailed'));
    } finally {
      setBusy(false);
    }
  };
  const formattedPrice = formatMinorCurrency(effectiveMinor, currency);
  const formattedBasePrice = formatMinorCurrency(baseMinor, currency);
  const discountedAfterFreeMinor = calculateProgramPriceMinor(
    baseMinor,
    true,
    program.pro_discount_pct,
    false,
  );
  const formattedAfterFreePrice = formatMinorCurrency(discountedAfterFreeMinor, currency);

  const handleUnlock = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (canClaimFree) {
        await claimProFreeProgram(program.id);
        setBusy(false);
        onUnlocked(program.id);
        return;
      }

      if (useWebCheckout) {
        await Linking.openURL(webProgramUrl(program.id));
        setBusy(false);
        return;
      }
      const outcome = await startWorkoutCommerceCheckout({
        kind: 'program_unlock',
        targetId: program.id,
        amount: effectiveMinor,
        currency,
        provider: catalog?.provider ?? (currency === 'INR' ? 'razorpay' : 'dodo'),
        requestId: requestIdRef.current,
      });

      if (outcome === 'paid') {
        setBusy(false);
        onUnlocked(program.id);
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
      accessibilityLabel={t('workoutsV1.unlockProgramTitle')}
      testID="sheet-unlock-program"
    >
      <View style={styles.root}>
        <View style={styles.headerRow}>
          <Text variant="titleM" color="textHi">
            {t('workoutsV1.unlockProgramTitle')}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
            style={styles.closeBtn}
            testID="unlock-program-close"
          >
            <CloseIcon size={18} color={colors.textHi} />
          </Pressable>
        </View>

        <Card style={styles.previewCard}>
          <View style={styles.previewRow}>
            <View style={styles.gridBadge}>
              <ProgramGridGraphic cells={program.accent_grid} size="sm" />
            </View>
            <View style={styles.flexOne}>
              <Text variant="rowTitle" color="textHi">
                {program.title}
              </Text>
              <Text variant="meta" color="textLo">
                {t('workoutsV1.programWeeksWorkouts', {
                  weeks: program.weeks_count,
                  workouts: program.total_workouts,
                })}
              </Text>
            </View>
          </View>
        </Card>

        <View style={styles.priceBlock}>
          <View style={styles.priceRow}>
            <Text variant="displayL" color="textHi" tabular testID="unlock-program-price">
              {canClaimFree ? t('workoutsV1.unlockFreeBadge') : formattedPrice}
            </Text>
            {canClaimFree || (isPro && effectiveMinor < baseMinor) ? (
              <>
                <Text variant="meta" color="textLo" tabular style={styles.strikePrice}>
                  {formattedBasePrice}
                </Text>
                <Badge
                  variant="pro"
                  label={
                    canClaimFree
                      ? t('workoutsV1.proBadge')
                      : t('workoutsV1.proDiscountBadge', { pct: program.pro_discount_pct })
                  }
                  mini
                />
              </>
            ) : (
              <Text variant="meta" color="textLo" style={styles.priceUnit}>
                {t('workoutsV1.oneTimeLabel')}
              </Text>
            )}
          </View>
          <Text variant="meta" color="textMid">
            {canClaimFree ? t('workoutsV1.unlockFreeSub') : t('workoutsV1.lifetimeYours')}
          </Text>
        </View>

        <View style={styles.bullets}>
          {[
            t('workoutsV1.programBullet1', { weeks: program.weeks_count }),
            t('workoutsV1.programBullet2'),
            t('workoutsV1.programBullet3'),
          ].map((line) => (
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

        {canClaimFree ? (
          <Card variant="inner" style={styles.proPromoCard}>
            <SparkIcon size={16} color={colors.apricot} />
            <Text variant="meta" color="textMid" style={styles.flexOne}>
              {t('workoutsV1.proAfterFreeNote', {
                pct: program.pro_discount_pct,
                price: formattedAfterFreePrice,
              })}
            </Text>
          </Card>
        ) : !isPro && !useWebCheckout ? (
          <Card variant="inner" style={styles.proPromoCard}>
            <SparkIcon size={16} color={colors.apricot} />
            <Text variant="meta" color="textMid" style={styles.flexOne}>
              {t('workoutsV1.proProgramPromo')}
            </Text>
            <LinkButton
              title={t('workoutsV1.seePro')}
              variant="accent"
              onPress={() => {
                onClose();
                onOpenPaywall();
              }}
              testID="unlock-program-see-pro"
            />
          </Card>
        ) : null}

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

        {useWebCheckout ? (
          <Text variant="body" color="textMid">
            {t('workoutsV1.useSameAccount')}
          </Text>
        ) : null}
        <PrimaryButton
          title={
            useWebCheckout
              ? t('workoutsV1.openOnWeb')
              : canClaimFree
                ? t('workoutsV1.claimFreeWithPro')
                : t('workoutsV1.unlockForPrice', { price: formattedPrice })
          }
          showArrow
          loading={busy}
          disabled={busy}
          onPress={() => void handleUnlock()}
          testID="unlock-program-cta"
        />

        {useWebCheckout && onCheckAccess ? (
          <LinkButton
            title={t('workoutsV1.checkPurchase')}
            onPress={() => void checkPurchase()}
            disabled={busy}
            testID="workout-check-purchase"
          />
        ) : null}
        <View style={styles.cancelWrap}>
          <LinkButton
            title={t('workoutsV1.notNow')}
            onPress={onClose}
            testID="unlock-program-not-now"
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
  previewCard: {
    backgroundColor: colors.s2,
    padding: space.md,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  gridBadge: {
    width: 48,
    height: 48,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexOne: {
    flex: 1,
  },
  priceBlock: {
    gap: space.xs,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
  },
  priceUnit: {
    paddingBottom: space.xs,
  },
  strikePrice: {
    textDecorationLine: 'line-through',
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
  proPromoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  statusText: {
    textAlign: 'center',
  },
  cancelWrap: {
    alignItems: 'center',
  },
});
