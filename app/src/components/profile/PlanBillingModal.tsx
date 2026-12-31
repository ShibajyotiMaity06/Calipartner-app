import { isDirectApk, webAccountUrl } from '@/lib/directApk';
import { planLabels } from './planLabels';
import { PaywallModal } from '@/components/rooms/PaywallModal';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  hasSubscriptionAccess,
  LEGACY_WORKOUT_PROGRAM_TITLES,
  PRICING_PLANS,
  WORKOUT_PROGRAMS_SEED,
} from '@calipartner/core';
import {
  Badge,
  Card,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PrimaryButton,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { HelpCentreModal } from '@/components/profile/HelpCentreModal';
import { useAuth } from '@/contexts/AuthContext';
import { useSubscription } from '@/hooks/useSubscription';
import { getLocale, t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import { openDodoPortal } from '@/services/dodoService';

export interface PlanBillingModalProps {
  visible: boolean;
  onClose: () => void;
  onUpgrade?: () => void;
}

interface PurchaseRecord {
  id: string;
  title: string;
  subtitle: string;
}

export function PlanBillingModal({
  visible,
  onClose,
  onUpgrade,
}: PlanBillingModalProps): React.JSX.Element {
  const { user } = useAuth();
  const { entitlement, loading: subLoading, restore, refresh } = useSubscription();
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [purchasesLoading, setPurchasesLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusIsError, setStatusIsError] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showBillingNote, setShowBillingNote] = useState(false);

  const isPro = Boolean(entitlement?.tier === 'pro' && hasSubscriptionAccess(entitlement));
  const isPaidPlus = Boolean(entitlement?.tier === 'plus' && hasSubscriptionAccess(entitlement));
  const isActivePaid = isPro || isPaidPlus;
  const [manageRazorpay, setManageRazorpay] = useState(false);
  const webPlan = entitlement?.source === 'dodo' || entitlement?.source === 'razorpay';
  const isIndia = getLocale() === 'hi' || getLocale().toLowerCase().includes('in');
  const lowestMonthlyPrice = isIndia
    ? `₹${PRICING_PLANS.pro.inr.terms.annual.monthlyEquivalent}`
    : `$${PRICING_PLANS.pro.usd.terms.annual.monthlyEquivalent}`;

  const loadPurchases = useCallback(async () => {
    if (!user?.id) {
      setPurchases([]);
      return;
    }
    setPurchasesLoading(true);
    try {
      const supabase = getSupabase();
      const collected: PurchaseRecord[] = [];
      const seenIds = new Set<string>();

      {
        /* CaliCash hidden from UI for now (keep code commented out)
      const { data: ccRows, error: ccErr } = await supabase
        .from('cc_purchases')
        .select('store_txn_id, pack_id, cc_granted, status, created_at')
        .eq('user_id', user.id)
        .eq('status', 'granted')
        .order('created_at', { ascending: false })
        .limit(10);

      if (!ccErr && Array.isArray(ccRows)) {
        for (const row of ccRows) {
          if (row.cc_granted != null) {
            const pid = `cc-${String(row.store_txn_id)}`;
            if (!seenIds.has(pid)) {
              seenIds.add(pid);
              collected.push({
                id: pid,
                title: `${Number(row.cc_granted ?? 0).toLocaleString()} CaliCash`,
                subtitle: t('billingV1.lifetimeAccess'),
              });
            }
          }
        }
      }
      */
      }

      try {
        const { data: unlockRows } = await supabase
          .from('user_program_unlocks')
          .select('id, program_id, source, unlocked_at')
          .eq('user_id', user.id)
          .is('revoked_at', null)
          .order('unlocked_at', { ascending: false })
          .limit(20);
        if (Array.isArray(unlockRows) && unlockRows.length > 0) {
          for (const u of unlockRows) {
            const progId = String(u.program_id ?? '');
            if (!progId || seenIds.has(`prog-${progId}`)) continue;
            seenIds.add(`prog-${progId}`);
            const seeded = WORKOUT_PROGRAMS_SEED.find((p) => p.id === progId);
            collected.push({
              id: `prog-${progId}`,
              title: seeded?.title ?? LEGACY_WORKOUT_PROGRAM_TITLES[progId] ?? progId,
              subtitle:
                u.source === 'pro_free'
                  ? 'Included with Pro · Lifetime access'
                  : t('billingV1.lifetimeAccess'),
            });
          }
        }
      } catch {
        // Ignore if program unlock query fails
      }

      try {
        const { data: orderRows } = await supabase
          .from('workout_commerce_orders')
          .select('id, kind, target_id, state, created_at')
          .eq('user_id', user.id)
          .eq('state', 'paid')
          .order('created_at', { ascending: false })
          .limit(10);
        if (Array.isArray(orderRows)) {
          for (const ord of orderRows) {
            if (ord.kind === 'rebuild_pack_3') {
              const ordId = `ord-${String(ord.id)}`;
              if (!seenIds.has(ordId)) {
                seenIds.add(ordId);
                collected.push({
                  id: ordId,
                  title: t('workoutsV1.threeMoreRebuilds'),
                  subtitle: t('billingV1.lifetimeAccess'),
                });
              }
            }
          }
        }
      } catch {
        // Ignore if order query fails
      }

      setPurchases(collected);
    } catch {
      setPurchases([]);
    } finally {
      setPurchasesLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (visible) {
      setStatusMessage(null);
      setStatusIsError(false);
      void loadPurchases();
    }
  }, [visible, loadPurchases]);

  const handleRestore = async () => {
    if (restoring) return;
    setRestoring(true);
    setStatusMessage(null);
    setStatusIsError(false);
    try {
      const restored = isDirectApk() ? hasSubscriptionAccess(await refresh()) : await restore();
      if (restored) {
        setStatusMessage(t('billingV1.restoredSuccess'));
      } else {
        setStatusMessage(t('billingV1.nothingToRestore'));
      }
    } catch {
      setStatusIsError(true);
      setStatusMessage(t('billingV1.restoreFailed'));
    } finally {
      setRestoring(false);
    }
  };

  const handleManageSubscription = async () => {
    setStatusMessage(null);
    setStatusIsError(false);
    if (isDirectApk() && webPlan) {
      try {
        await Linking.openURL(webAccountUrl);
      } catch {
        setStatusIsError(true);
        setStatusMessage(t('webBilling.openFailed'));
      }
      return;
    }
    if (entitlement?.source === 'razorpay') {
      if (Platform.OS === 'web') setManageRazorpay(true);
      else setStatusMessage(t('webBilling.webManagement'));
      return;
    }
    if (entitlement?.source === 'dodo') {
      try {
        await openDodoPortal();
      } catch {
        setStatusIsError(true);
        setStatusMessage(t('common.errorBody'));
      }
      return;
    }
    if (
      Platform.OS === 'web' &&
      entitlement?.source !== 'apple' &&
      entitlement?.source !== 'google'
    ) {
      setStatusMessage(t('fixes.nativeManagement'));
      return;
    }
    const url =
      entitlement?.source === 'google' ||
      (entitlement?.source !== 'apple' && Platform.OS === 'android')
        ? 'https://play.google.com/store/account/subscriptions'
        : 'https://apps.apple.com/account/subscriptions';
    try {
      await Linking.openURL(url);
    } catch {
      setStatusIsError(true);
      setStatusMessage(t('common.errorBody'));
    }
  };

  const { title: planHeading, subtitle: planSubtitle } = planLabels(
    isActivePaid ? entitlement : null,
  );
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        style={styles.root}
        edges={['top', 'left', 'right', 'bottom']}
        testID="modal-plan-billing"
      >
        <View style={styles.headerRow}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('squadDesign.back')}
            hitSlop={6}
            style={({ pressed }) => [styles.backBtn, pressed ? styles.pressedBg : null]}
            testID="billing-back-button"
          >
            <ChevronLeftIcon size={20} color={colors.textHi} />
          </Pressable>
          <Text variant="body" color="textHi" style={styles.headerTitle} accessibilityRole="header">
            {t('billingV1.title')}
          </Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerWrap}>
            {/* YOUR PLAN */}
            <Card
              style={isActivePaid ? styles.planCard : styles.planCardHighlighted}
              testID="billing-plan-card"
            >
              <View style={styles.planTopRow}>
                <Text variant="eyebrow" color="apricot">
                  {t('youV1.yourPlan')}
                </Text>
                {isPro ? (
                  <Badge variant="pro" label={t('youV1.proBadge')} />
                ) : (
                  <View style={styles.currentChip}>
                    <Text variant="eyebrow" color="textMid" style={styles.currentChipText}>
                      {t('youV1.currentBadge')}
                    </Text>
                  </View>
                )}
              </View>

              {subLoading ? (
                <ActivityIndicator color={colors.apricot} style={styles.loader} />
              ) : (
                <>
                  <Text variant="title" color="textHi" testID="billing-plan-title">
                    {planHeading}
                  </Text>
                  <Text variant="meta" color="textMid">
                    {planSubtitle}
                  </Text>
                </>
              )}

              {!isPro ? (
                <View style={styles.ctaBlock}>
                  <PrimaryButton
                    title={t('youV1.upgradeToPro')}
                    showArrow
                    onPress={onUpgrade}
                    testID="billing-upgrade-button"
                  />
                  <Text variant="micro" color="textLo" style={styles.priceHint}>
                    {t('youV1.priceFromYearly', { price: lowestMonthlyPrice })}
                  </Text>
                </View>
              ) : null}
            </Card>

            {/* YOUR PURCHASES */}
            <View style={styles.sectionBlock}>
              <Text variant="eyebrow" color="textLo" style={styles.sectionEyebrow}>
                {t('billingV1.yourPurchasesEyebrow')}
              </Text>
              <Card style={styles.zeroPadCard} testID="billing-purchases-card">
                {purchasesLoading ? (
                  <View style={styles.emptyPurchasesRow}>
                    <ActivityIndicator color={colors.apricot} />
                  </View>
                ) : purchases.length === 0 ? (
                  <View style={styles.emptyPurchasesRow}>
                    <Text variant="meta" color="textLo">
                      {t('billingV1.noPurchases')}
                    </Text>
                  </View>
                ) : (
                  purchases.map((item, idx) => (
                    <View
                      key={item.id}
                      style={[
                        styles.purchaseRow,
                        idx < purchases.length - 1 ? styles.rowDivider : null,
                      ]}
                    >
                      <View style={styles.purchaseTextCol}>
                        <Text variant="label" color="textHi" style={styles.semiText}>
                          {item.title}
                        </Text>
                        <Text variant="micro" color="textLo">
                          {item.subtitle}
                        </Text>
                      </View>
                      <View style={styles.purchaseCheckCircle}>
                        <CheckIcon size={14} color={colors.onBrand} />
                      </View>
                    </View>
                  ))
                )}
              </Card>
            </View>

            {/* MANAGE */}
            <View style={styles.sectionBlock}>
              <Text variant="eyebrow" color="textLo" style={styles.sectionEyebrow}>
                {t('billingV1.manageEyebrow')}
              </Text>
              <Card style={styles.zeroPadCard}>
                <Pressable
                  onPress={() => void handleRestore()}
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    isDirectApk() ? 'webBilling.refreshPlan' : 'billingV1.restoreTitle',
                  )}
                  disabled={restoring}
                  style={({ pressed }) => [
                    styles.manageRow,
                    styles.rowDivider,
                    pressed ? styles.pressedBg : null,
                  ]}
                  testID="billing-restore-button"
                >
                  <View style={styles.purchaseTextCol}>
                    <Text variant="label" color="textHi" style={styles.semiText}>
                      {restoring
                        ? t('billingV1.restoring')
                        : t(isDirectApk() ? 'webBilling.refreshPlan' : 'billingV1.restoreTitle')}
                    </Text>
                    <Text variant="micro" color="textLo">
                      {t(isDirectApk() ? 'webBilling.refreshPlanHint' : 'billingV1.restoreSub')}
                    </Text>
                  </View>
                  <ChevronRightIcon size={16} color={colors.textLo} />
                </Pressable>

                {isActivePaid && entitlement?.source !== 'none' && (
                  <Pressable
                    onPress={() => void handleManageSubscription()}
                    accessibilityRole="button"
                    accessibilityLabel={t('billingV1.manageSubscriptionTitle')}
                    style={({ pressed }) => [
                      styles.manageRow,
                      styles.rowDivider,
                      pressed ? styles.pressedBg : null,
                    ]}
                    testID="billing-manage-button"
                  >
                    <View style={styles.purchaseTextCol}>
                      <Text variant="label" color="textHi" style={styles.semiText}>
                        {t('billingV1.manageSubscriptionTitle')}
                      </Text>
                      <Text variant="micro" color="textLo">
                        {webPlan ? t('billingV1.manageWebSub') : t('billingV1.manageStoreSub')}
                      </Text>
                    </View>
                    <ChevronRightIcon size={16} color={colors.textLo} />
                  </Pressable>
                )}

                <Pressable
                  onPress={() => setShowBillingNote((prev) => !prev)}
                  accessibilityRole="button"
                  accessibilityLabel={t('billingV1.billingHelpTitle')}
                  style={({ pressed }) => [styles.manageRow, pressed ? styles.pressedBg : null]}
                  testID="billing-help-button"
                >
                  <View style={styles.purchaseTextCol}>
                    <Text variant="label" color="textHi" style={styles.semiText}>
                      {t('billingV1.billingHelpTitle')}
                    </Text>
                  </View>
                  <ChevronRightIcon size={16} color={colors.textLo} />
                </Pressable>
              </Card>
            </View>

            {showBillingNote ? (
              <Card style={styles.helpCard} testID="billing-help-note">
                <Text variant="meta" color="textMid">
                  {t('billingV1.billingHelpBody')}
                </Text>
                <Pressable
                  onPress={() => setShowHelp(true)}
                  accessibilityRole="button"
                  style={styles.helpLinkWrap}
                  testID="billing-open-help-centre"
                >
                  <Text variant="label" color="apricot">
                    {t('settingsV1.helpCentre')}
                  </Text>
                </Pressable>
              </Card>
            ) : null}

            {statusMessage ? (
              <Text
                variant="meta"
                color={statusIsError ? 'danger' : 'apricot'}
                accessibilityLiveRegion="polite"
                style={styles.statusText}
                testID="billing-status-message"
              >
                {statusMessage}
              </Text>
            ) : null}
          </View>
        </ScrollView>

        <HelpCentreModal visible={showHelp} onClose={() => setShowHelp(false)} />
      </SafeAreaView>
      {manageRazorpay && entitlement?.source === 'razorpay' && (
        <PaywallModal
          visible={visible}
          context="general"
          onClose={() => setManageRazorpay(false)}
          onSuccess={() => setManageRazorpay(false)}
        />
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fonts.semibold,
    fontSize: 17,
  },
  headerSpacer: {
    width: 44,
    height: 44,
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.xs,
    paddingBottom: space.xxl,
  },
  innerWrap: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: space.lg,
  },
  planCard: {
    gap: space.xs + 2,
  },
  planCardHighlighted: {
    gap: space.xs + 2,
    borderColor: colors.hairlineLit,
  },
  zeroPadCard: {
    paddingVertical: 0,
    paddingHorizontal: 0,
    overflow: 'hidden',
  },
  planTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  currentChip: {
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  currentChipText: {
    fontSize: 10,
  },
  loader: {
    marginVertical: space.sm,
  },
  ctaBlock: {
    marginTop: space.sm,
    gap: space.xs + 2,
  },
  priceHint: {
    textAlign: 'center',
  },
  sectionBlock: {
    gap: space.xs + 2,
  },
  sectionEyebrow: {
    paddingHorizontal: 2,
  },
  emptyPurchasesRow: {
    padding: space.md,
    minHeight: 54,
    justifyContent: 'center',
  },
  purchaseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: 56,
    gap: space.md,
  },
  purchaseTextCol: {
    flex: 1,
    gap: 2,
  },
  semiText: {
    fontFamily: fonts.semibold,
  },
  purchaseCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: 54,
    gap: space.md,
  },
  rowDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.s2,
  },
  helpCard: {
    gap: space.sm,
  },
  helpLinkWrap: {
    minHeight: 44,
    justifyContent: 'center',
  },
  statusText: {
    textAlign: 'center',
  },
});
