import { useTheme as useAppearance } from '@calipartner/ui/theme';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Linking,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { PurchasesPackage } from 'react-native-purchases';
import { Button, Card, controls, space, Text, useReducedMotion } from '@calipartner/ui';
import {
  Badge,
  Card as V1Card,
  CheckIcon,
  ChevronLeftIcon,
  CloseIcon,
  IconButton,
  Radio as V1Radio,
  ScreenTitle,
  Text as V1Text,
  borders as v1Borders,
  colors as v1Colors,
  fonts as v1Fonts,
  layout as v1Layout,
  radius as v1Radius,
  space as v1Space,
} from '@calipartner/ui/v1';
import {
  PAYWALL_V1_COMPARISON_ROWS,
  PAYWALL_V1_DURATIONS,
  type PaywallV1Duration,
} from '@/components/onboarding/PaywallV1Step';
import { getLocale, t } from '@/i18n';
import { useAuth } from '@/contexts/AuthContext';
import { openDodoPortal } from '@/services/dodoService';
import {
  fetchWebCatalog,
  getCachedWebCatalog,
  startWebCheckout,
  fetchRazorpayManagement,
  cancelRazorpayRenewal,
  type WebPaymentProvider,
} from '@/services/webBillingService';
import { generateClientUuid } from '@/services/foodService';
import { findSubscriptionPackage } from '@/services/subscriptionPackages';
import {
  PRICING_PLANS,
  hasPlan,
  isCardlessPlusTrial,
  type CheckoutDuration,
  type RoomPeriod,
  type DodoCatalogProduct,
} from '@calipartner/core';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { checkoutPrice } from './PaywallCheckout';
import { useSubscription } from '@/hooks/useSubscription';
import { playClickSound, playSuccessSound } from '@/lib/sound';
import { getSupabase } from '@/lib/supabase';
import { takeOwnershipByCode } from '@/services/roomService';

export type RoomSizeBracket = '2-5' | '6-20' | '21-50' | 'plus' | 'pro' | 'basic';
export type PlanDuration = CheckoutDuration;
export type PlanTier = 'basic' | 'plus' | 'pro';
export type PaywallContext =
  'room' | 'add_people' | 'coach' | 'partner_finder' | 'keep_going' | 'general' | 'weekly_plan';

export interface PaywallModalProps {
  onContinueFree?: () => void;
  preloadPrices?: boolean;
  completionPending?: boolean;
  trialExpired?: boolean;
  visible: boolean;
  onClose: () => void;
  context?: PaywallContext;
  roomPartnerName?: string;
  roomName?: string;
  preselectedTier?: PlanTier;
  preselectedDuration?: CheckoutDuration;
  sponsorRoomId?: string;
  sponsorRoomCode?: string;
  isUpgrade?: boolean;
  onSuccess?: () => void;
  checkoutReturn?: { tier: 'plus' | 'pro'; duration: RoomPeriod; requestId: string };
  checkoutCancelled?: boolean;
}

function formatMoney(amount: number, currency: string): string {
  const locale = currency === 'INR' ? 'en-IN' : currency === 'USD' ? 'en-US' : getLocale();
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    ...(currency === 'INR' ? { maximumFractionDigits: 0 } : { maximumFractionDigits: 2 }),
  }).format(amount);
}

const DEFAULT_FALLBACK_PRODUCTS: DodoCatalogProduct[] = [
  { key: 'pro_annual', currency: 'INR', amount: 2499, trialDays: 0 },
  { key: 'pro_semiannual', currency: 'INR', amount: 1599, trialDays: 0 },
  { key: 'pro_quarterly', currency: 'INR', amount: 899, trialDays: 0 },
];

export function PaywallModal({
  onContinueFree,
  preloadPrices = false,
  completionPending = false,
  visible,
  onClose,
  context = 'general',
  roomPartnerName,
  preselectedDuration,
  sponsorRoomId,
  sponsorRoomCode,
  isUpgrade,
  onSuccess,
  checkoutReturn,
  checkoutCancelled = false,
  trialExpired = false,
}: PaywallModalProps) {
  const { colors: dark } = useAppearance();
  const styles = createStyles(dark);

  const { profile, session } = useAuth();
  const preparedCatalog =
    Platform.OS === 'web' ? getCachedWebCatalog(session?.access_token) : undefined;
  const reduceMotion = useReducedMotion();
  const {
    offerings,
    entitlement,
    error: subError,
    purchase,
    restore,
    sponsor,
    hasActiveAccess,
    refresh,
    loading: subscriptionLoading,
  } = useSubscription();

  const selectedTier = checkoutReturn?.tier ?? 'pro';
  const [viewMode, setViewMode] = useState<'compare' | 'all_plans'>('compare');
  const [selectedDuration, setSelectedDuration] = useState<PaywallV1Duration>(
    checkoutReturn?.duration ?? preselectedDuration ?? 'annual',
  );
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const completed = useRef(false);
  const actionInFlight = useRef(false);
  const webRequest = useRef<{ key: string; id: string } | null>(
    checkoutReturn
      ? { key: `${checkoutReturn.tier}_${checkoutReturn.duration}`, id: checkoutReturn.requestId }
      : null,
  );
  const [actionLoading, setActionLoading] = useState(false);
  const [awaitingEntitlement, setAwaitingEntitlement] = useState(
    Boolean(checkoutReturn) && !checkoutCancelled,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(
    checkoutCancelled ? t('fixes.storeCancelled') : null,
  );
  const [catalog, setCatalog] = useState<DodoCatalogProduct[]>(
    preparedCatalog?.products?.length ? preparedCatalog.products : DEFAULT_FALLBACK_PRODUCTS,
  );
  const [webProvider, setWebProvider] = useState<WebPaymentProvider>(
    preparedCatalog?.provider ?? 'razorpay',
  );
  const [requiresWebManagement, setRequiresWebManagement] = useState(
    Boolean(preparedCatalog?.managementRequired),
  );
  const [management, setManagement] = useState<{ request_id: string; cancelled: boolean } | null>(
    null,
  );
  const [confirmCancellation, setConfirmCancellation] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const cardlessActive = isCardlessPlusTrial(entitlement);
  const loadCatalog = useCallback(async () => {
    setCatalogLoading(!preparedCatalog);
    setCatalogError(null);
    try {
      const result = await fetchWebCatalog();
      setCatalog(result.products);
      setWebProvider(result.provider);
      setRequiresWebManagement(Boolean(result.managementRequired));
    } catch (err) {
      setCatalog([]);
      setCatalogError(err instanceof Error ? err.message : t('webBilling.unavailable'));
    } finally {
      setCatalogLoading(false);
    }
  }, [preparedCatalog]);
  useEffect(() => {
    if (preparedCatalog) {
      setCatalogError(null);
      setCatalog(preparedCatalog.products);
      setWebProvider(preparedCatalog.provider);
      setRequiresWebManagement(Boolean(preparedCatalog.managementRequired));
      setCatalogLoading(false);
    }
  }, [preparedCatalog]);
  useEffect(() => {
    if ((visible || preloadPrices) && Platform.OS === 'web') void loadCatalog();
  }, [visible, preloadPrices, loadCatalog]);

  // Sub-modal states
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [restoreSuccess, setRestoreSuccess] = useState(false);

  // A redirect is only a cue to poll our server; it never proves that payment succeeded.
  const returnedCheckoutId = checkoutReturn?.requestId ?? webRequest.current?.id;
  const expectedWebSource = checkoutReturn ? 'dodo' : webProvider;
  useEffect(() => {
    if (!visible || !returnedCheckoutId || !awaitingEntitlement) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const check = async () => {
      const latest = await refresh();
      if (cancelled) return;
      const active = hasPlan(latest);
      if (
        active &&
        latest?.source === expectedWebSource &&
        latest.tier === selectedTier &&
        latest.period === selectedDuration
      ) {
        setAwaitingEntitlement(false);
        playSuccessSound();
        completed.current = true;
        setShowSuccessModal(true);
        return;
      }
      if (++attempts < 15)
        timer = setTimeout(() => {
          void check();
        }, 2000);
    };
    void check();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    visible,
    returnedCheckoutId,
    awaitingEntitlement,
    refresh,
    selectedTier,
    selectedDuration,
    expectedWebSource,
  ]);

  const detectedCurrency: 'INR' | 'USD' = useMemo(() => {
    if (catalog[0]?.currency) return catalog[0].currency;
    if (profile?.country && profile.country !== 'IN') return 'USD';
    return getLocale().startsWith('en-US') ? 'USD' : 'INR';
  }, [catalog, profile?.country]);

  // Contextual Subtitle
  const contextualSubtitle = useMemo(() => {
    if (trialExpired) return t('cardlessTrial.expiredBody');
    switch (context) {
      case 'weekly_plan':
        return t('fixNovember.lockedBody');
      case 'room':
        return roomPartnerName
          ? `Keep your room with ${roomPartnerName}. ${t('onboardingV1.paywallSubtitle')}`
          : t('onboardingV1.paywallSubtitle');
      case 'keep_going':
        return `You'll become the plan holder. ${t('onboardingV1.paywallSubtitle')}`;
      default:
        return t('onboardingV1.paywallSubtitle');
    }
  }, [context, roomPartnerName, trialExpired]);

  // Find corresponding RevenueCat package if offerings are loaded
  const matchedPackage: PurchasesPackage | null = useMemo(
    () => findSubscriptionPackage(offerings, 'pro', selectedDuration),
    [offerings, selectedDuration],
  );
  const quote = (tier: 'plus' | 'pro', duration: CheckoutDuration) =>
    Platform.OS === 'web'
      ? checkoutPrice(
          tier,
          duration,
          catalog.find((p) => p.key === tier + '_' + duration),
        )
      : checkoutPrice(
          tier,
          duration,
          undefined,
          findSubscriptionPackage(offerings, tier, duration),
        );

  const getV1PlanQuote = (duration: PaywallV1Duration) => {
    const meta =
      PAYWALL_V1_DURATIONS.find((item) => item.id === duration) ?? PAYWALL_V1_DURATIONS[0]!;
    const nativePkg =
      Platform.OS !== 'web' ? findSubscriptionPackage(offerings, 'pro', duration) : null;
    const webProd =
      Platform.OS === 'web' ? catalog.find((item) => item.key === `pro_${duration}`) : undefined;
    const checkoutQ = duration === 'monthly' ? null : quote('pro', duration as CheckoutDuration);
    const fallbackPlan = detectedCurrency === 'INR' ? PRICING_PLANS.pro.inr : PRICING_PLANS.pro.usd;

    const currency = webProd?.currency ?? nativePkg?.product.currencyCode ?? detectedCurrency;
    const amount =
      webProd?.amount ??
      nativePkg?.product.price ??
      (duration === 'monthly'
        ? fallbackPlan.rawMonthly
        : fallbackPlan.terms[duration as CheckoutDuration].amount);

    const formattedTotal =
      checkoutQ?.total ?? nativePkg?.product.priceString ?? formatMoney(amount, currency);
    const monthlyRate = fallbackPlan.rawMonthly;
    const regularForPeriod = monthlyRate * meta.months;
    const perMonth = Math.round(amount / meta.months);
    const formattedPerMonth = `${formatMoney(
      currency === 'INR' ? perMonth : Math.round((amount / meta.months) * 100) / 100,
      currency,
    )} / month`;
    const savePercent =
      duration === 'monthly'
        ? 0
        : Math.max(0, Math.round(((regularForPeriod - amount) / regularForPeriod) * 100));

    return {
      ...meta,
      currency,
      amount,
      formattedTotal,
      formattedRegular: duration === 'annual' ? formatMoney(regularForPeriod, currency) : null,
      formattedPerMonth,
      savePercent,
    };
  };

  const activeDuration: PaywallV1Duration = selectedDuration;
  const selectedV1Quote = getV1PlanQuote(activeDuration);
  const managing = (hasActiveAccess && !cardlessActive) || requiresWebManagement;
  const requestClose = () => {
    if (completionPending || actionInFlight.current) return;
    onClose();
  };
  useBrowserModalBack(visible, requestClose, {
    depth: 1,
    onDepthChange: requestClose,
  });

  const handlePurchase = async (durationOverride?: RoomPeriod) => {
    if (completionPending || actionInFlight.current) return;
    const duration = durationOverride ?? selectedDuration;
    if (durationOverride) setSelectedDuration(durationOverride);
    actionInFlight.current = true;
    playClickSound();
    setActionLoading(true);
    setStatusMessage(null);

    try {
      if (awaitingEntitlement) {
        const latest = await refresh();
        const active = hasPlan(latest);
        const matches =
          latest?.tier === selectedTier &&
          latest?.period === duration &&
          (Platform.OS !== 'web' || latest?.source === (checkoutReturn ? 'dodo' : webProvider));
        if (!active || !matches) {
          setStatusMessage(t('fixes.paymentPending'));
          return;
        }
        if (sponsorRoomId && !(await sponsor(sponsorRoomId))) {
          setStatusMessage(t('setup.takeoverCheck'));
          return;
        }
        if (sponsorRoomCode) {
          await takeOwnershipByCode(getSupabase(), sponsorRoomCode);
        }
        setAwaitingEntitlement(false);
        playSuccessSound();
        completed.current = true;
        setShowSuccessModal(true);
        return;
      }
      if ((sponsorRoomId || sponsorRoomCode) && hasActiveAccess && !cardlessActive) {
        if (sponsorRoomId) {
          const success = await sponsor(sponsorRoomId);
          if (success) {
            playSuccessSound();
            completed.current = true;
            setShowSuccessModal(true);
            return;
          }
        } else if (sponsorRoomCode) {
          await takeOwnershipByCode(getSupabase(), sponsorRoomCode);
          playSuccessSound();
          completed.current = true;
          setShowSuccessModal(true);
          return;
        }
        if (entitlement?.tier === selectedTier || entitlement?.tier === 'pro') {
          setStatusMessage(t('setup.takeoverCheck'));
          return;
        }
      }

      if (
        (hasActiveAccess && !cardlessActive) ||
        (Platform.OS === 'web' && requiresWebManagement)
      ) {
        if (entitlement?.source === 'razorpay') {
          if (Platform.OS === 'web') {
            setStatusMessage(null);
            setManagement(await fetchRazorpayManagement());
          } else setStatusMessage(t('webBilling.webManagement'));
        } else if (entitlement?.source === 'dodo') await openDodoPortal();
        else if (Platform.OS === 'web') setStatusMessage(t('fixes.nativeManagement'));
        else
          await Linking.openURL(
            Platform.OS === 'android'
              ? 'https://play.google.com/store/account/subscriptions'
              : 'https://apps.apple.com/account/subscriptions',
          );
        return;
      }

      if (Platform.OS === 'web') {
        if (duration === 'monthly') {
          setStatusMessage(t('onboardingV1.paywallMonthlyStoreOnly'));
          return;
        }
        if (!catalog.length) {
          await loadCatalog();
          return;
        }
        const tier = 'pro';
        const webDuration = duration as CheckoutDuration;
        if (!quote(tier, webDuration)) {
          setStatusMessage(t('fixes.priceUnavailable'));
          return;
        }
        const key = `${tier}_${webDuration}`;
        if (webRequest.current?.key !== key) webRequest.current = { key, id: generateClientUuid() };
        const result = await startWebCheckout(
          webProvider,
          tier,
          webDuration,
          webRequest.current.id,
        );
        if (result === 'pending') {
          setAwaitingEntitlement(true);
          setStatusMessage(t('fixes.paymentPending'));
        } else if (result === 'cancelled') {
          webRequest.current = null;
          setStatusMessage(t('fixes.storeCancelled'));
        }
        return;
      }

      const targetPackage =
        duration === selectedDuration
          ? matchedPackage
          : findSubscriptionPackage(offerings, 'pro', duration);
      const nativeCheckoutOk =
        Boolean(targetPackage) &&
        (duration === 'monthly' || Boolean(quote('pro', duration as CheckoutDuration)));
      if (targetPackage && nativeCheckoutOk) {
        const success = await purchase(
          targetPackage,
          Boolean(isUpgrade),
          entitlement?.store_product_id ?? undefined,
        );
        if (success === 'pending') {
          setAwaitingEntitlement(true);
          setStatusMessage(t('fixes.paymentPending'));
          return;
        }
        if (success === 'verified') {
          if (sponsorRoomId && !(await sponsor(sponsorRoomId))) {
            setAwaitingEntitlement(true);
            setStatusMessage(t('setup.subscriptionPending'));
            return;
          }
          if (sponsorRoomCode) {
            await takeOwnershipByCode(getSupabase(), sponsorRoomCode);
          }
          playSuccessSound();
          completed.current = true;
          setShowSuccessModal(true);
          return;
        }
      } else {
        setStatusMessage(t('setup.storeUnavailable'));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(msg);
    } finally {
      actionInFlight.current = false;
      setActionLoading(false);
    }
  };

  const handleRestore = async () => {
    if (completionPending || actionInFlight.current) return;
    actionInFlight.current = true;
    playClickSound();
    setActionLoading(true);
    setStatusMessage(null);

    try {
      const success = await restore();
      setRestoreSuccess(Boolean(success));
      setShowRestoreModal(true);
    } catch {
      setRestoreSuccess(false);
      setShowRestoreModal(true);
    } finally {
      actionInFlight.current = false;
      setActionLoading(false);
    }
  };

  const handleCancelRenewal = async () => {
    if (!management || actionInFlight.current) return;
    actionInFlight.current = true;
    setActionLoading(true);
    try {
      await cancelRazorpayRenewal(management.request_id);
      setManagement({ ...management, cancelled: true });
      setConfirmCancellation(false);
      setStatusMessage(null);
      await refresh();
      await loadCatalog();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : t('webBilling.unavailable'));
    } finally {
      actionInFlight.current = false;
      setActionLoading(false);
    }
  };

  const openUrl = (url: string) => {
    playClickSound();
    Linking.openURL(url).catch(() => {
      Alert.alert('Notice', 'Unable to open link');
    });
  };

  const primaryCtaLabel = awaitingEntitlement
    ? t('fixes.checkPayment')
    : actionLoading
      ? t('fixes.connectingPayment')
      : managing && !sponsorRoomId && !sponsorRoomCode
        ? t('brandRepair.manage')
        : catalogError
          ? t('fixes.retryPrices')
          : viewMode === 'all_plans'
            ? t('onboardingV1.paywallAllContinuePeriod', {
                price: selectedV1Quote.formattedTotal,
                period: t(selectedV1Quote.periodKey),
              })
            : t('onboardingV1.paywallProCta');

  const isCtaDisabled =
    completionPending ||
    actionLoading ||
    (subscriptionLoading && !awaitingEntitlement) ||
    (!managing &&
      (catalogLoading ||
        (!catalogError &&
          !awaitingEntitlement &&
          activeDuration !== 'monthly' &&
          !quote('pro', activeDuration as CheckoutDuration))));

  return (
    <Modal
      visible={visible}
      animationType={reduceMotion ? 'none' : 'slide'}
      transparent={false}
      onRequestClose={requestClose}
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container} testID="modal-paywall">
          {/* Top Bar (supports swipe-down dismiss) */}
          <View
            style={styles.compareTopBar}
            testID="paywall-swipe-header"
            onTouchStart={(event) => {
              swipeStart.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
            }}
            onTouchEnd={(event) => {
              const start = swipeStart.current;
              swipeStart.current = null;
              if (
                start &&
                event.nativeEvent.pageY - start.y > space[8] &&
                event.nativeEvent.pageY - start.y > Math.abs(event.nativeEvent.pageX - start.x)
              )
                requestClose();
            }}
          >
            {viewMode === 'all_plans' ? (
              <IconButton
                icon={<ChevronLeftIcon size={18} color={v1Colors.textHi} />}
                size={44}
                onPress={() => {
                  setViewMode('compare');
                  setStatusMessage(null);
                }}
                disabled={completionPending || actionLoading}
                accessibilityLabel={t('onboarding.back')}
                testID="btn-all-plans-back"
              />
            ) : (
              <Badge variant="outlinePro" label={t('onboardingV1.paywallColPro')} />
            )}

            <View style={styles.topRightCluster}>
              <TouchableOpacity
                onPress={handleRestore}
                accessibilityRole="button"
                disabled={completionPending}
                style={styles.restoreButton}
                testID="btn-restore-purchases"
              >
                <V1Text variant="meta" color="textMid">
                  {t('onboardingV1.paywallRestore')}
                </V1Text>
              </TouchableOpacity>
              <IconButton
                icon={<CloseIcon size={16} color={v1Colors.textHi} />}
                size={44}
                onPress={requestClose}
                disabled={completionPending}
                accessibilityLabel={t('setup.closePremium')}
                testID="btn-close-paywall"
              />
            </View>
          </View>

          <ScrollView
            style={styles.flexOne}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {viewMode === 'all_plans' ? (
              <ScreenTitle
                eyebrow={t('onboardingV1.paywallAllEyebrow')}
                title={t('onboardingV1.paywallAllTitle')}
                accentWord={t('onboardingV1.paywallAllAccent')}
                subtitle={t('onboardingV1.paywallAllSubtitle')}
                spacingBottom={v1Space.xl}
                testID="all-plans-header"
              />
            ) : (
              <ScreenTitle
                title={
                  trialExpired ? t('cardlessTrial.expiredTitle') : t('onboardingV1.paywallTitle')
                }
                accentWord={trialExpired ? undefined : t('onboardingV1.paywallAccent')}
                subtitle={contextualSubtitle}
                spacingBottom={v1Space.xl}
                testID="text-paywall-title"
              />
            )}

            {/* Status / Error Banner if any */}
            {(statusMessage || subError || catalogError) && (
              <View style={styles.statusBanner} testID="banner-paywall-status">
                <V1Text
                  variant="meta"
                  color="textHi"
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  {statusMessage ?? subError ?? catalogError}
                </V1Text>
              </View>
            )}

            {management && Platform.OS === 'web' && (
              <Card elevation="s2" style={styles.statusBanner} testID="razorpay-management">
                <Text variant="heading">{t('webBilling.manageTitle')}</Text>
                <Text>
                  {t(management.cancelled ? 'webBilling.cancelled' : 'webBilling.cancelBody')}
                </Text>
                {!management.cancelled &&
                  (confirmCancellation ? (
                    <>
                      <Button
                        label={t('webBilling.confirmCancel')}
                        variant="destructive"
                        disabled={actionLoading}
                        onPress={handleCancelRenewal}
                        testID="btn-confirm-razorpay-cancel"
                      />
                      <Button
                        label={t('webBilling.keepRenewal')}
                        variant="secondary"
                        disabled={actionLoading}
                        onPress={() => setConfirmCancellation(false)}
                        testID="btn-keep-razorpay-renewal"
                      />
                    </>
                  ) : (
                    <Button
                      label={t('webBilling.cancelRenewal')}
                      variant="secondary"
                      onPress={() => setConfirmCancellation(true)}
                      testID="btn-razorpay-cancel"
                    />
                  ))}
              </Card>
            )}

            {viewMode === 'all_plans' ? (
              <>
                <View style={styles.planCardsList} accessibilityRole="radiogroup">
                  {PAYWALL_V1_DURATIONS.map((plan) => {
                    const q = getV1PlanQuote(plan.id);
                    const selected = activeDuration === plan.id;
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
                        <V1Radio selected={selected} />
                        <View style={styles.planOptionMiddle}>
                          <View style={styles.planOptionTitleRow}>
                            <V1Text variant="rowTitle" color="textHi">
                              {t(plan.titleKey)}
                            </V1Text>
                            {plan.id === 'annual' ? <Badge variant="bestValue" mini /> : null}
                          </View>
                          <V1Text variant="meta" color="textLo" tabular>
                            {plan.id === 'monthly'
                              ? t('onboardingV1.paywallBilledMonthly')
                              : t('onboardingV1.paywallSavePercent', {
                                  perMonth: q.formattedPerMonth,
                                  percent: q.savePercent,
                                })}
                          </V1Text>
                        </View>
                        <V1Text
                          variant="numM"
                          color="textHi"
                          tabular
                          testID={`plan-price-${plan.id}`}
                        >
                          {q.formattedTotal}
                        </V1Text>
                      </Pressable>
                    );
                  })}
                </View>
                <V1Text variant="meta" color="textLo" style={styles.allPlansFootNote}>
                  {t('onboardingV1.paywallAllFooterNote')}
                </V1Text>
              </>
            ) : (
              <View style={styles.tableWrapper}>
                <View style={styles.proHighlightColumn} pointerEvents="none" />

                <View style={styles.tableHeaderRow}>
                  <View style={styles.featureCol}>
                    <V1Text variant="meta" color="textLo">
                      {t('onboardingV1.paywallColIncluded')}
                    </V1Text>
                  </View>
                  <View style={styles.freeCol}>
                    <V1Text variant="meta" color="textLo" style={styles.centerText}>
                      {t('onboardingV1.paywallColFree')}
                    </V1Text>
                  </View>
                  <View style={styles.proCol}>
                    <Badge variant="pro" label={t('onboardingV1.paywallColPro')} mini />
                  </View>
                </View>

                {PAYWALL_V1_COMPARISON_ROWS.map((row, idx) => (
                  <View
                    key={row.id}
                    style={[
                      styles.tableRow,
                      idx < PAYWALL_V1_COMPARISON_ROWS.length - 1 ? styles.tableRowDivider : null,
                    ]}
                  >
                    <View style={styles.featureCol}>
                      <View style={styles.featureTitleWrap}>
                        <V1Text variant="rowTitle" color="textHi" style={styles.featureText}>
                          {t(row.labelKey)}
                        </V1Text>
                        {row.isNew ? <Badge variant="new" mini /> : null}
                      </View>
                    </View>
                    <View style={styles.freeCol}>
                      <V1Text variant="meta" color="textLo" style={styles.centerText}>
                        {row.freeValue ? t(row.freeValue) : '—'}
                      </V1Text>
                    </View>
                    <View style={styles.proCol}>
                      {row.proValue ? (
                        <V1Text variant="label" color="apricot" style={styles.proValueText}>
                          {t(row.proValue)}
                        </V1Text>
                      ) : (
                        <View style={styles.proCheckDot}>
                          <CheckIcon size={12} color={v1Colors.onBrand} strokeWidth={2.8} />
                        </View>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>

          {/* Bottom Dock matching Screenshot 2 */}
          <View style={styles.ctaBottomBar}>
            {viewMode === 'compare' && !managing ? (
              <V1Card
                variant="highlight"
                style={styles.summaryOfferCard}
                testID="paywall-selected-offer"
              >
                <V1Radio selected />
                <View style={styles.summaryOfferMiddle}>
                  <View style={styles.planOptionTitleRow}>
                    <V1Text variant="rowTitle" color="textHi">
                      {t(selectedV1Quote.titleKey)}
                    </V1Text>
                    {activeDuration === 'annual' ? <Badge variant="bestValue" mini /> : null}
                  </View>
                  <V1Text variant="meta" color="textLo" tabular>
                    {activeDuration === 'monthly'
                      ? t('onboardingV1.paywallBilledMonthly')
                      : t('onboardingV1.paywallSavePercent', {
                          perMonth: selectedV1Quote.formattedPerMonth,
                          percent: selectedV1Quote.savePercent,
                        })}
                  </V1Text>
                </View>
                <View style={styles.priceRightCol}>
                  {selectedV1Quote.formattedRegular ? (
                    <V1Text variant="micro" color="textOff" tabular style={styles.strikePrice}>
                      {selectedV1Quote.formattedRegular}
                    </V1Text>
                  ) : null}
                  {catalogLoading ? (
                    <Text
                      testID="paywall-pro-price-placeholder"
                      variant="micro"
                      accessibilityLiveRegion="polite"
                    >
                      {t('fixes.loadingPrices')}
                    </Text>
                  ) : (
                    <V1Text variant="numM" color="textHi" tabular testID="paywall-selected-price">
                      {selectedV1Quote.formattedTotal}
                    </V1Text>
                  )}
                </View>
              </V1Card>
            ) : catalogLoading && !managing ? (
              <Text
                testID="paywall-pro-price-placeholder"
                variant="micro"
                accessibilityLiveRegion="polite"
                style={styles.renewalSentence}
              >
                {t('fixes.loadingPrices')}
              </Text>
            ) : null}

            <Button
              variant="primary"
              label={primaryCtaLabel}
              onPress={() => void handlePurchase()}
              disabled={isCtaDisabled}
              testID="btn-paywall-cta"
              style={styles.ctaButton}
            />

            {awaitingEntitlement ? (
              <Button
                variant="secondary"
                size="md"
                label={t('fixes.choosePlanAgain')}
                onPress={() => {
                  setAwaitingEntitlement(false);
                  setStatusMessage(null);
                }}
                testID="btn-resume-plan-selection"
              />
            ) : null}

            {viewMode === 'compare' ? (
              <View style={styles.dualLinksRow}>
                <Pressable
                  onPress={() => {
                    setStatusMessage(null);
                    setViewMode('all_plans');
                  }}
                  disabled={actionLoading}
                  accessibilityRole="button"
                  style={styles.dualLinkHit}
                  testID="btn-see-other-plans"
                >
                  <V1Text variant="meta" color="textMid">
                    {t('onboardingV1.paywallSeeOtherPlans')}
                  </V1Text>
                </Pressable>

                <Pressable
                  onPress={onContinueFree ?? onClose}
                  disabled={completionPending || actionLoading}
                  accessibilityRole="button"
                  style={styles.dualLinkHit}
                  testID={
                    onContinueFree
                      ? 'continue-free-onboarding'
                      : trialExpired
                        ? 'continue-free-after-trial'
                        : 'continue-free-paywall'
                  }
                >
                  <V1Text variant="meta" color="textMid">
                    {t('onboardingV1.paywallContinueFree')}
                  </V1Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.centeredSecondary}>
                <Pressable
                  onPress={onContinueFree ?? onClose}
                  disabled={completionPending || actionLoading}
                  accessibilityRole="button"
                  style={styles.dualLinkHit}
                  testID={
                    onContinueFree
                      ? 'continue-free-onboarding'
                      : trialExpired
                        ? 'continue-free-after-trial'
                        : 'continue-free-paywall'
                  }
                >
                  <V1Text variant="meta" color="textMid">
                    {t('onboardingV1.paywallContinueFree')}
                  </V1Text>
                </Pressable>
              </View>
            )}

            <View style={styles.footerLinksRow}>
              <V1Text variant="micro" color="textLo" style={styles.renewalSentence}>
                {t(selectedV1Quote.renewalKey)} · {t('proPlan.tax')}
              </V1Text>
              <TouchableOpacity
                onPress={() => openUrl('https://app.calipartner.site/terms')}
                accessibilityRole="link"
                style={styles.footerLink}
                testID="link-paywall-terms"
              >
                <V1Text variant="micro" color="textLo">
                  Terms
                </V1Text>
              </TouchableOpacity>
              <V1Text variant="micro" color="textOff">
                •
              </V1Text>
              <TouchableOpacity
                onPress={() => openUrl('https://app.calipartner.site/privacy')}
                accessibilityRole="link"
                style={styles.footerLink}
                testID="link-paywall-privacy"
              >
                <V1Text variant="micro" color="textLo">
                  Privacy
                </V1Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* O04 Purchase Success Moment */}
          <Modal
            visible={showSuccessModal}
            transparent
            animationType={reduceMotion ? 'none' : 'fade'}
            onRequestClose={() => {
              setShowSuccessModal(false);
              onClose();
              if (onSuccess) onSuccess();
            }}
          >
            <View style={styles.modalBackdrop}>
              <Card elevation="s1" style={styles.successModalCard} testID="modal-purchase-success">
                <Text variant="title1" color={dark.textHi} style={styles.successTitle}>
                  {t('brandRepair.unlocked', { plan: t('proPlan.pro') })}
                </Text>

                <Button
                  variant="primary"
                  label="Done"
                  onPress={() => {
                    setShowSuccessModal(false);
                    onClose();
                    if (onSuccess) onSuccess();
                  }}
                  testID="btn-paywall-success-done"
                  style={styles.successDoneBtn}
                />
              </Card>
            </View>
          </Modal>

          {/* O09 Restore Results Modal */}
          <Modal
            visible={showRestoreModal}
            transparent
            animationType={reduceMotion ? 'none' : 'fade'}
            onRequestClose={() => setShowRestoreModal(false)}
          >
            <View style={styles.modalBackdrop}>
              <Card elevation="s1" style={styles.resultModalCard} testID="modal-restore-result">
                <Button
                  variant="secondary"
                  label="Close"
                  onPress={() => setShowRestoreModal(false)}
                  testID="btn-restore-result-close"
                  style={[styles.resultCloseBtn, { alignSelf: 'flex-end' }]}
                />
                <Ionicons
                  name={restoreSuccess ? 'checkmark-circle' : 'alert-circle-outline'}
                  size={36}
                  color={restoreSuccess ? dark.teal : dark.apricot}
                  style={styles.successIcon}
                />
                <Text variant="heading" color={dark.textHi} style={styles.resultTitle}>
                  {restoreSuccess ? 'Purchases Restored' : 'No Purchases Found'}
                </Text>
                <Text variant="bodyS" color={dark.textMid} style={styles.resultSubtitle}>
                  {restoreSuccess
                    ? 'Your plan has been successfully restored.'
                    : 'We could not find any active subscriptions for this store account.'}
                </Text>
              </Card>
            </View>
          </Modal>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const PRO_COL_WIDTH = 72;

const createStyles = (dark: ReturnType<typeof useAppearance>['colors']) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: v1Colors.bg0,
    },
    container: {
      flex: 1,
      backgroundColor: v1Colors.bg0,
    },
    flexOne: {
      flex: 1,
    },
    compareTopBar: {
      paddingHorizontal: v1Layout.screenPaddingX,
      paddingTop: v1Space.md,
      minHeight: v1Layout.minTouchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    topRightCluster: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: v1Space.sm,
    },
    restoreButton: {
      minHeight: v1Layout.minTouchTarget,
      justifyContent: 'center',
      paddingHorizontal: v1Space.xs,
    },
    scrollContent: {
      paddingHorizontal: v1Layout.screenPaddingX,
      paddingTop: v1Space.md,
      paddingBottom: v1Space.xl,
    },
    statusBanner: {
      padding: space[3],
      marginBottom: space[3],
      backgroundColor: dark.s2,
      borderRadius: v1Radius.card,
    },
    tableWrapper: {
      position: 'relative',
    },
    proHighlightColumn: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      right: 0,
      width: PRO_COL_WIDTH,
      backgroundColor: v1Colors.s1,
      borderRadius: v1Radius.control,
      borderWidth: v1Borders.width,
      borderColor: v1Colors.hairlineLit,
    },
    tableHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: v1Space.md,
    },
    tableRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: v1Space.sm + 2,
      minHeight: 40,
    },
    tableRowDivider: {
      borderBottomWidth: v1Borders.width,
      borderBottomColor: v1Colors.s2,
    },
    featureCol: {
      flex: 1,
      paddingRight: v1Space.sm,
    },
    featureTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: v1Space.xs + 2,
      flexWrap: 'wrap',
    },
    featureText: {
      fontFamily: v1Fonts.medium,
      fontSize: 13,
      lineHeight: 18,
    },
    freeCol: {
      width: 56,
      alignItems: 'center',
      justifyContent: 'center',
    },
    proCol: {
      width: PRO_COL_WIDTH,
      alignItems: 'center',
      justifyContent: 'center',
    },
    centerText: {
      textAlign: 'center',
      fontSize: 12,
    },
    proValueText: {
      fontFamily: v1Fonts.bold,
      fontSize: 12,
      textAlign: 'center',
    },
    proCheckDot: {
      width: 20,
      height: 20,
      borderRadius: v1Radius.full,
      backgroundColor: v1Colors.apricot,
      alignItems: 'center',
      justifyContent: 'center',
    },
    planCardsList: {
      gap: v1Space.md,
    },
    planOptionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: v1Space.md,
      backgroundColor: v1Colors.s1,
      borderWidth: v1Borders.width,
      borderColor: v1Colors.hairline,
      borderRadius: v1Radius.optionCard,
      paddingVertical: v1Space.lg,
      paddingHorizontal: v1Space.lg,
    },
    planOptionSelected: {
      backgroundColor: v1Colors.s2,
      borderWidth: v1Borders.selectedWidth,
      borderColor: v1Colors.apricot,
    },
    planOptionMiddle: {
      flex: 1,
      gap: 2,
    },
    planOptionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: v1Space.sm,
      flexWrap: 'wrap',
    },
    allPlansFootNote: {
      textAlign: 'center',
      marginTop: v1Space.xl,
    },
    centeredSecondary: {
      alignItems: 'center',
    },
    ctaBottomBar: {
      paddingHorizontal: v1Layout.screenPaddingX,
      paddingTop: v1Space.md,
      paddingBottom: v1Space.md,
      borderTopWidth: v1Borders.width,
      borderTopColor: v1Colors.s2,
      backgroundColor: v1Colors.bg0,
      gap: v1Space.sm,
    },
    summaryOfferCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: v1Space.md,
      paddingVertical: v1Space.md,
      paddingHorizontal: v1Space.lg,
    },
    summaryOfferMiddle: {
      flex: 1,
      gap: 2,
    },
    priceRightCol: {
      alignItems: 'flex-end',
    },
    strikePrice: {
      textDecorationLine: 'line-through',
      fontSize: 11,
    },
    ctaButton: {
      width: '100%',
    },
    dualLinksRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: v1Space.xs,
    },
    dualLinkHit: {
      minHeight: v1Layout.minTouchTarget,
      justifyContent: 'center',
      paddingHorizontal: v1Space.xs,
    },
    renewalSentence: {
      textAlign: 'center',
      fontSize: 11,
    },
    footerLinksRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      alignItems: 'center',
      gap: space[2],
    },
    footerLink: {
      minHeight: controls.touch,
      minWidth: controls.touch,
      justifyContent: 'center',
      alignItems: 'center',
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.75)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: space[4],
    },
    successModalCard: {
      width: '100%',
      maxWidth: 360,
      padding: space[5],
      alignItems: 'center',
    },
    successIcon: {
      marginBottom: space[3],
    },
    successTitle: {
      marginBottom: space[2],
      textAlign: 'center',
    },
    successDoneBtn: {
      width: '100%',
    },
    resultModalCard: {
      width: '100%',
      maxWidth: 340,
      padding: space[4],
      alignItems: 'center',
    },
    resultTitle: {
      marginBottom: space[2],
    },
    resultSubtitle: {
      marginBottom: space[4],
      textAlign: 'center',
    },
    resultCloseBtn: {
      width: '100%',
    },
  });
