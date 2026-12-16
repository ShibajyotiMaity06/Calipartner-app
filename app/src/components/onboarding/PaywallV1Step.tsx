import { isDirectApk } from '@/lib/directApk';
import { DirectApkCheckout } from '@/components/subscription/DirectApkCheckout';
import { openPolicy } from '@/components/legal/openPolicy';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { hasPlan, type DodoCatalogProduct, type RoomPeriod } from '@calipartner/core';
import {
  Badge,
  ChevronLeftIcon,
  IconButton,
  PrimaryButton,
  Radio,
  ScreenTitle,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { PAYWALL_FEATURES, PaywallContentV1 } from '@/components/subscription/PaywallContentV1';
import { useAuth } from '@/contexts/AuthContext';
import { useSubscription } from '@/hooks/useSubscription';
import { getLocale, t, type TranslationKey } from '@/i18n';
import { generateClientUuid } from '@/services/foodService';
import { findSubscriptionPackage } from '@/services/subscriptionPackages';
import {
  fetchWebCatalog,
  getCachedWebCatalog,
  startWebCheckout,
  type WebPaymentProvider,
} from '@/services/webBillingService';

export type PaywallV1Duration = 'annual' | 'semiannual' | 'quarterly' | 'monthly';

export interface PaywallV1StepProps {
  onContinueProSuccess: () => void;
  onContinueFree: () => void;
  onBack?: () => void;
  onClose?: () => void;
  viewMode?: 'compare' | 'all_plans';
  onViewModeChange?: (mode: 'compare' | 'all_plans') => void;
  initialDuration?: PaywallV1Duration;
  checkoutReturn?: { tier: 'plus' | 'pro'; duration: RoomPeriod; requestId: string };
  checkoutCancelled?: boolean;
}

export type PaywallV1TableRow = {
  id: string;
  labelKey: TranslationKey;
  freeValue?: TranslationKey;
  proValue?: TranslationKey;
  isNew?: boolean;
};

export const PAYWALL_V1_COMPARISON_ROWS: readonly PaywallV1TableRow[] = PAYWALL_FEATURES.map(
  (labelKey, idx) => ({
    id: `feature_${idx}`,
    labelKey,
  }),
);

export const PAYWALL_V1_DURATIONS: readonly {
  id: PaywallV1Duration;
  months: number;
  titleKey: TranslationKey;
  periodKey: TranslationKey;
  renewalKey: TranslationKey;
}[] = [
  {
    id: 'annual',
    months: 12,
    titleKey: 'onboardingV1.paywallPlan12Months',
    periodKey: 'onboardingV1.paywallPeriodYear',
    renewalKey: 'onboardingV1.paywallRenewalAnnual',
  },
  {
    id: 'semiannual',
    months: 6,
    titleKey: 'onboardingV1.paywallPlan6Months',
    periodKey: 'onboardingV1.paywallPeriod6Months',
    renewalKey: 'onboardingV1.paywallRenewalSemiannual',
  },
  {
    id: 'quarterly',
    months: 3,
    titleKey: 'onboardingV1.paywallPlan3Months',
    periodKey: 'onboardingV1.paywallPeriod3Months',
    renewalKey: 'onboardingV1.paywallRenewalQuarterly',
  },
  {
    id: 'monthly',
    months: 1,
    titleKey: 'onboardingV1.paywallPlan1Month',
    periodKey: 'onboardingV1.paywallPeriodMonth',
    renewalKey: 'onboardingV1.paywallRenewalMonthly',
  },
];

function formatMoney(amount: number, currency: string): string {
  const locale = currency === 'INR' ? 'en-IN' : currency === 'USD' ? 'en-US' : getLocale();
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    ...(currency === 'INR' ? { maximumFractionDigits: 0 } : { maximumFractionDigits: 2 }),
  }).format(amount);
}

function PolicyLinks() {
  return (
    <View style={styles.policyLinks}>
      {(['terms', 'privacy'] as const).map((page) => (
        <Pressable
          key={page}
          accessibilityRole="link"
          testID={'link-paywall-' + page}
          style={styles.smallTextAction}
          onPress={() => void openPolicy(page)}
        >
          <Text variant="meta" color="textMid">
            {t(page === 'privacy' ? 'entryRefresh.privacy' : 'entryRefresh.terms')}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function PaywallV1Step({
  onContinueProSuccess,
  onContinueFree,
  onClose,
  viewMode: controlledMode,
  onViewModeChange,
  initialDuration,
  checkoutReturn,
  checkoutCancelled = false,
}: PaywallV1StepProps): React.JSX.Element | null {
  const { session, profile } = useAuth();
  const {
    offerings,
    entitlement,
    purchase,
    restore,
    refresh,
    hasActiveAccess,
    loading: subLoading,
  } = useSubscription();

  const isSubscribedPro = Boolean(
    hasActiveAccess && entitlement?.tier === 'pro' && entitlement?.status !== 'trial',
  );

  const [internalMode, setInternalMode] = useState<'compare' | 'all_plans'>('compare');
  const viewMode = controlledMode ?? internalMode;
  const setViewMode = (nextMode: 'compare' | 'all_plans') => {
    if (onViewModeChange) onViewModeChange(nextMode);
    else setInternalMode(nextMode);
  };

  const [selectedDuration, setSelectedDuration] = useState<PaywallV1Duration>(
    checkoutReturn?.duration ?? initialDuration ?? 'annual',
  );
  const cached = Platform.OS === 'web' ? getCachedWebCatalog(session?.access_token) : undefined;
  const [priceError, setPriceError] = useState(false);
  const [priceAttempt, setPriceAttempt] = useState(0);
  const [catalog, setCatalog] = useState<DodoCatalogProduct[]>(cached?.products ?? []);
  const [webProvider, setWebProvider] = useState<WebPaymentProvider>(
    cached?.provider ?? 'razorpay',
  );
  const [actionLoading, setActionLoading] = useState(false);
  const [awaitingWebhook, setAwaitingWebhook] = useState(
    Boolean(checkoutReturn) && !checkoutCancelled,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(
    checkoutCancelled ? t('fixes.storeCancelled') : null,
  );
  const requestRef = useRef<{ key: string; id: string } | null>(
    checkoutReturn
      ? { key: `${checkoutReturn.tier}_${checkoutReturn.duration}`, id: checkoutReturn.requestId }
      : null,
  );

  useEffect(() => {
    if (isSubscribedPro && !checkoutReturn) {
      onContinueProSuccess();
    }
  }, [isSubscribedPro, checkoutReturn, onContinueProSuccess]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !profile?.id) return;
    let active = true;
    setPriceError(false);
    void fetchWebCatalog({ force: priceAttempt > 0 })
      .then((res) => {
        if (!active) return;
        setCatalog(res.products);
        setWebProvider(res.provider);
      })
      .catch(() => {
        if (active) setPriceError(true);
      });
    return () => {
      active = false;
    };
  }, [profile?.id, session?.access_token, priceAttempt]);

  useEffect(() => {
    if (!awaitingWebhook) return;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const latest = await refresh().catch(() => null);
      if (cancelled) return;
      if (hasPlan(latest) && latest?.tier === 'pro') {
        setAwaitingWebhook(false);
        onContinueProSuccess();
        return;
      }
      if (++attempts < 15) {
        timer = setTimeout(() => {
          void poll();
        }, 2000);
      } else {
        setStatusMessage(t('fixes.paymentPending'));
      }
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [awaitingWebhook, refresh, onContinueProSuccess]);

  const getPlanQuote = useCallback(
    (duration: PaywallV1Duration) => {
      const meta =
        PAYWALL_V1_DURATIONS.find((item) => item.id === duration) ?? PAYWALL_V1_DURATIONS[0]!;
      const nativePkg =
        Platform.OS !== 'web' ? findSubscriptionPackage(offerings, 'pro', duration) : null;
      const webProd =
        Platform.OS === 'web' ? catalog.find((item) => item.key === `pro_${duration}`) : undefined;
      const formattedTotal =
        nativePkg?.product.priceString ??
        (webProd ? formatMoney(webProd.amount, webProd.currency) : null);
      return { ...meta, formattedTotal };
    },
    [catalog, offerings],
  );
  const selectedQuote = getPlanQuote(selectedDuration);
  const plans = PAYWALL_V1_DURATIONS.filter((plan) => getPlanQuote(plan.id).formattedTotal);
  const firstAvailable = plans[0]?.id;
  useEffect(() => {
    if (firstAvailable && !selectedQuote.formattedTotal && !checkoutReturn)
      setSelectedDuration(firstAvailable);
  }, [firstAvailable, selectedQuote.formattedTotal, checkoutReturn]);
  const missingPrice = !selectedQuote.formattedTotal;
  const retryPrices =
    Platform.OS === 'web' && profile?.id && (priceError || (catalog.length > 0 && !plans.length));
  const renewal =
    Platform.OS === 'web' ? t('onboardingV1.paywallWebTerms') : t(selectedQuote.renewalKey);
  const ctaTitle = awaitingWebhook
    ? t('fixes.checkPayment')
    : retryPrices
      ? t('fixes.retryPrices')
      : selectedQuote.formattedTotal
        ? t('onboardingV1.paywallAllContinuePeriod', {
            price: selectedQuote.formattedTotal,
            period: t(selectedQuote.periodKey),
          })
        : Platform.OS === 'web'
          ? profile?.id
            ? t('fixes.loadingPrices')
            : t('onboardingV1.paywallWebProfileNote')
          : t('setup.storeUnavailable');
  if (isSubscribedPro && !awaitingWebhook) {
    return null;
  }

  const handleContinuePro = async () => {
    if (actionLoading) return;
    if (awaitingWebhook) {
      setActionLoading(true);
      try {
        const latest = await refresh();
        if (latest?.tier === 'pro' && hasPlan(latest)) {
          setAwaitingWebhook(false);
          onContinueProSuccess();
        } else setStatusMessage(t('fixes.paymentPending'));
      } catch {
        setStatusMessage(t('fixes.paymentPending'));
      } finally {
        setActionLoading(false);
      }
      return;
    }
    if (retryPrices) {
      setPriceAttempt((value) => value + 1);
      return;
    }
    if (missingPrice) return;
    setActionLoading(true);
    setStatusMessage(null);
    try {
      if (isSubscribedPro) {
        onContinueProSuccess();
        return;
      }

      if (Platform.OS === 'web') {
        if (!profile?.id) {
          setStatusMessage(t('onboardingV1.paywallWebProfileNote'));
          return;
        }
        let products = catalog;
        let provider = webProvider;
        if (!products.length) {
          const fresh = await fetchWebCatalog({ force: true });
          products = fresh.products;
          provider = fresh.provider;
          setCatalog(products);
          setWebProvider(provider);
        }
        const key = `pro_${selectedDuration}`;
        if (!products.some((product) => product.key === key)) {
          if (selectedDuration === 'monthly') {
            setStatusMessage(t('onboardingV1.paywallMonthlyStoreOnly'));
            return;
          }
          setPriceError(true);
          return;
        }
        if (selectedDuration === 'monthly' && provider !== 'razorpay') {
          setStatusMessage(t('onboardingV1.paywallMonthlyStoreOnly'));
          return;
        }
        if (requestRef.current?.key !== key) {
          requestRef.current = { key, id: generateClientUuid() };
        }
        const result = await startWebCheckout(
          provider,
          'pro',
          selectedDuration,
          requestRef.current.id,
        );
        if (result === 'pending') {
          setAwaitingWebhook(true);
          setStatusMessage(t('fixes.paymentPending'));
        } else if (result === 'cancelled') {
          requestRef.current = null;
          setStatusMessage(t('fixes.storeCancelled'));
        }
        return;
      }

      const targetPkg = findSubscriptionPackage(offerings, 'pro', selectedDuration);
      if (!targetPkg) {
        setStatusMessage(t('setup.storeUnavailable'));
        return;
      }
      const outcome = await purchase(targetPkg, false);
      if (outcome === 'verified') {
        onContinueProSuccess();
      } else if (outcome === 'pending') {
        setAwaitingWebhook(true);
        setStatusMessage(t('fixes.paymentPending'));
      }
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleRestore = async () => {
    if (actionLoading) return;
    setActionLoading(true);
    setStatusMessage(null);
    try {
      const ok = await restore();
      if (ok) {
        setStatusMessage(t('onboardingV1.paywallRestoreSuccess'));
        onContinueProSuccess();
      } else {
        setStatusMessage(t('onboardingV1.paywallRestoreNone'));
      }
    } catch {
      setStatusMessage(t('onboardingV1.paywallRestoreNone'));
    } finally {
      setActionLoading(false);
    }
  };

  if ((Platform.OS === 'web' || isDirectApk()) && !profile?.id && !awaitingWebhook) {
    return (
      <SafeAreaView style={styles.safe} testID="onboarding-screen-paywall">
        <ScrollView contentContainerStyle={styles.compareScroll}>
          <PaywallContentV1 />
          <Text variant="body" color="textMid">
            {t('onboardingV1.paywallWebProfileNote')}
          </Text>
          <PolicyLinks />
          <PrimaryButton
            title={t('onboardingV1.paywallContinueFreePill')}
            onPress={onClose ?? onContinueFree}
            testID="continue-free-onboarding"
          />
        </ScrollView>
      </SafeAreaView>
    );
  }
  if (isDirectApk()) {
    return (
      <SafeAreaView style={styles.safe} testID="onboarding-screen-paywall">
        <ScrollView contentContainerStyle={styles.compareScroll}>
          <PaywallContentV1 />
          <DirectApkCheckout refresh={refresh} />
          <PolicyLinks />
          <Pressable
            onPress={onClose ?? onContinueFree}
            accessibilityRole="button"
            style={styles.smallTextAction}
            testID="continue-free-onboarding"
          >
            <Text variant="label" color="textHi">
              {t('onboardingV1.paywallContinueFreePill')}
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }
  if (viewMode === 'all_plans') {
    return (
      <SafeAreaView style={styles.safe} testID="onboarding-screen-all-plans">
        <View style={styles.compareTopBar}>
          <IconButton
            icon={<ChevronLeftIcon size={18} color={colors.textHi} />}
            size={44}
            onPress={() => {
              setStatusMessage(null);
              setViewMode('compare');
            }}
            disabled={actionLoading}
            accessibilityLabel={t('onboarding.back')}
            testID="btn-all-plans-back"
          />
          <Pressable
            onPress={onClose ?? onContinueFree}
            disabled={actionLoading}
            accessibilityRole="button"
            accessibilityLabel={t('onboardingV1.paywallContinueFreePill')}
            style={styles.continueFreePill}
            testID="btn-all-plans-free"
          >
            <Text variant="label" color="textMid">
              {t('onboardingV1.paywallContinueFreePill')}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.flexOne}
          contentContainerStyle={styles.allPlansScroll}
          showsVerticalScrollIndicator={false}
        >
          <ScreenTitle
            eyebrow={t('onboardingV1.paywallAllEyebrow')}
            title={t('onboardingV1.paywallAllTitle')}
            accentWord={t('onboardingV1.paywallAllAccent')}
            subtitle={t('onboardingV1.paywallAllSubtitle')}
            spacingBottom={space.xl}
            testID="all-plans-header"
          />

          {statusMessage ? (
            <View style={styles.statusBanner} testID="paywall-status-banner">
              <Text variant="meta" color="textHi" accessibilityRole="alert">
                {statusMessage}
              </Text>
            </View>
          ) : null}

          <View style={styles.planCardsList} accessibilityRole="radiogroup">
            {plans.map((plan) => {
              const quote = getPlanQuote(plan.id as RoomPeriod | 'monthly');
              const selected = selectedDuration === plan.id;
              return (
                <Pressable
                  key={plan.id}
                  onPress={() => {
                    setSelectedDuration(plan.id);
                    setStatusMessage(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  testID={`plan-option-${plan.id}`}
                  style={[styles.planOptionCard, selected ? styles.planOptionSelected : null]}
                >
                  <Radio selected={selected} />
                  <View style={styles.planOptionMiddle}>
                    <View style={styles.planOptionTitleRow}>
                      <Text variant="rowTitle" color="textHi">
                        {t(plan.titleKey)}
                      </Text>
                    </View>
                  </View>
                  <Text variant="numM" color="textHi" tabular testID={`plan-price-${plan.id}`}>
                    {quote.formattedTotal}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text variant="meta" color="textLo" style={styles.allPlansFootNote}>
            {t('onboardingV1.paywallAllFooterNote')}
          </Text>
          <PolicyLinks />
        </ScrollView>

        <View style={styles.floatingDockOuter} pointerEvents="box-none">
          <View style={styles.floatingDockCard}>
            <PrimaryButton
              title={ctaTitle}
              disabled={!awaitingWebhook && missingPrice && !retryPrices}
              showArrow
              loading={actionLoading || subLoading}
              onPress={() => void handleContinuePro()}
              testID="btn-all-plans-continue"
            />
            <View style={styles.bottomActionsRow}>
              <Text variant="micro" color="textLo" style={styles.footerSentence}>
                {renewal}
              </Text>
              {Platform.OS !== 'web' && (
                <Pressable
                  onPress={() => void handleRestore()}
                  disabled={actionLoading}
                  accessibilityRole="button"
                  style={styles.smallTextAction}
                  testID="btn-paywall-restore"
                >
                  <Text variant="micro" color="textMid">
                    {t('onboardingV1.paywallRestore')}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} testID="onboarding-screen-paywall">
      <View style={styles.compareTopBar}>
        <Badge variant="outlinePro" label={t('onboardingV1.paywallColPro')} />
        <Pressable
          onPress={onClose ?? onContinueFree}
          disabled={actionLoading}
          accessibilityRole="button"
          accessibilityLabel={t('onboardingV1.paywallContinueFreePill')}
          style={styles.continueFreePill}
          testID="continue-free-onboarding"
        >
          <Text variant="label" color="textMid">
            {t('onboardingV1.paywallContinueFreePill')}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.flexOne}
        contentContainerStyle={styles.compareScroll}
        showsVerticalScrollIndicator={false}
      >
        {statusMessage ? (
          <View style={styles.statusBanner} testID="paywall-status-banner">
            <Text variant="meta" color="textHi" accessibilityRole="alert">
              {statusMessage}
            </Text>
          </View>
        ) : null}

        <PaywallContentV1 />
        <PolicyLinks />
      </ScrollView>

      <View style={styles.floatingDockOuter} pointerEvents="box-none">
        <View style={styles.floatingDockCard}>
          <View style={styles.summaryOfferRow} testID="paywall-selected-offer">
            <Radio selected />
            <View style={styles.summaryOfferMiddle}>
              <View style={styles.planOptionTitleRow}>
                <Text variant="rowTitle" color="textHi">
                  {t(selectedQuote.titleKey)}
                </Text>
              </View>
            </View>
            <View style={styles.priceRightCol}>
              <Text
                variant={missingPrice ? 'meta' : 'numM'}
                color={missingPrice ? 'textMid' : 'textHi'}
                tabular
                testID="paywall-selected-price"
              >
                {selectedQuote.formattedTotal ??
                  t(
                    Platform.OS === 'web' && profile?.id && !retryPrices
                      ? 'fixes.loadingPrices'
                      : 'fixes.priceUnavailable',
                  )}
              </Text>
            </View>
          </View>

          <PrimaryButton
            title={ctaTitle}
            disabled={!awaitingWebhook && missingPrice && !retryPrices}
            showArrow
            loading={actionLoading || subLoading}
            onPress={() => void handleContinuePro()}
            testID="btn-paywall-pro-continue"
          />

          <View style={styles.bottomActionsRow}>
            <Pressable
              onPress={() => {
                setStatusMessage(null);
                setViewMode('all_plans');
              }}
              disabled={actionLoading}
              accessibilityRole="button"
              style={styles.smallTextAction}
              testID="btn-see-other-plans"
            >
              <Text variant="meta" color="apricot">
                {t('onboardingV1.paywallSeeOtherPlans')}
              </Text>
            </Pressable>
            {Platform.OS !== 'web' && (
              <Pressable
                onPress={() => void handleRestore()}
                disabled={actionLoading}
                accessibilityRole="button"
                style={styles.smallTextAction}
                testID="btn-paywall-restore"
              >
                <Text variant="meta" color="textMid">
                  {t('onboardingV1.paywallRestore')}
                </Text>
              </Pressable>
            )}
          </View>

          <Text variant="micro" color="textLo" style={styles.legalRenewalText}>
            {renewal}
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  flexOne: {
    flex: 1,
  },
  policyLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.lg,
  },
  compareTopBar: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.md,
    minHeight: layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  continueFreePill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compareScroll: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.md,
    paddingBottom: space.md,
  },
  allPlansScroll: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: layout.navToTitle,
    paddingBottom: space.md,
  },
  statusBanner: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.apricot,
    borderRadius: radius.chip,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    marginBottom: space.lg,
  },
  floatingDockOuter: { borderTopWidth: borders.width, borderTopColor: colors.hairline },
  floatingDockCard: {
    backgroundColor: colors.s1,
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    gap: space.xs,
  },
  summaryOfferRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xs,
  },
  bottomActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  smallTextAction: {
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
  footerSentence: {
    flex: 1,
    fontSize: 11,
  },
  summaryOfferMiddle: {
    flexGrow: 1,
  },
  priceRightCol: {
    maxWidth: '100%',
    alignItems: 'flex-end',
  },
  strikePrice: {
    textDecorationLine: 'line-through',
    fontSize: 11,
  },
  dualLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.xs,
  },
  dualLinkHit: {
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
  legalRenewalText: {
    textAlign: 'center',
    fontSize: 11,
  },
  planCardsList: {
    gap: space.md,
  },
  planOptionCard: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.optionCard,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  planOptionSelected: {
    backgroundColor: colors.s2,
    borderWidth: borders.selectedWidth,
    borderColor: colors.apricot,
  },
  planOptionMiddle: {
    flexGrow: 1,
  },
  planOptionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    flexWrap: 'wrap',
  },
  allPlansFootNote: {
    textAlign: 'center',
    marginTop: space.xl,
  },
  centeredSecondary: {
    alignItems: 'center',
  },
});
