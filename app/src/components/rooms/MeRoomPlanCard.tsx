import { useTheme as useAppearance } from '@calipartner/ui/theme';
import React, { useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, controls, radius, space, Text } from '@calipartner/ui';
import { t } from '@/i18n';
import { useSubscription } from '@/hooks/useSubscription';
import { openDodoPortal } from '@/services/dodoService';
import type { RoomSummary } from '@/types/rooms';
import { playClickSound } from '@/lib/sound';

export interface MeRoomPlanCardProps {
  attachedRoom?: RoomSummary | null;
  onChangePlan: () => void;
  onRestorePurchases?: () => Promise<void> | void;
  compact?: boolean;
}

export function MeRoomPlanCard({
  attachedRoom,
  onChangePlan,
  onRestorePurchases,
  compact = false,
}: MeRoomPlanCardProps) {
  const { colors: dark } = useAppearance();
  const styles = createStyles(dark);

  const { entitlement, hasActiveAccess, isTrial, isLapsed, isUnattached, loading, restore } =
    useSubscription();
  const [restoring, setRestoring] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);

  const handleManageInStore = async () => {
    playClickSound();
    if (entitlement?.source === 'razorpay') {
      if (Platform.OS === 'web') onChangePlan();
      else setRestoreMessage(t('webBilling.webManagement'));
      return;
    }
    if (entitlement?.source === 'dodo') {
      await openDodoPortal().catch(() => setRestoreMessage(t('fixes.storeNotReady')));
      return;
    }
    if (entitlement?.source === 'none') {
      onChangePlan();
      return;
    }
    const storeUrl =
      entitlement?.source === 'apple'
        ? 'https://apps.apple.com/account/subscriptions'
        : entitlement?.source === 'google'
          ? 'https://play.google.com/store/account/subscriptions'
          : Platform.OS === 'ios'
            ? 'https://apps.apple.com/account/subscriptions'
            : 'https://play.google.com/store/account/subscriptions';
    if (Platform.OS === 'web' && !entitlement?.source) {
      setRestoreMessage(t('fixes.nativeManagement'));
      return;
    }
    await Linking.openURL(storeUrl).catch(() => setRestoreMessage(t('fixes.nativeManagement')));
  };

  const handleRestore = async () => {
    playClickSound();
    setRestoring(true);
    setRestoreMessage(null);
    try {
      if (onRestorePurchases) {
        await onRestorePurchases();
      } else {
        if (!(await restore())) {
          setRestoreMessage(t('fixes.paymentPending'));
          return;
        }
      }
      setRestoreMessage(t('fixes.restoreSuccess'));
      setTimeout(() => setRestoreMessage(null), 2500);
    } catch {
      setRestoreMessage('No purchases found');
      setTimeout(() => setRestoreMessage(null), 2500);
    } finally {
      setRestoring(false);
    }
  };

  if (loading && !entitlement) {
    return (
      <Card elevation="s1" style={styles.card} testID="card-me-room-plan-loading">
        <ActivityIndicator size="small" color={dark.apricot} />
        <Text variant="micro" color={dark.textMid} style={styles.loadingText}>
          {t('me.roomPlan.loadingPlan')}
        </Text>
      </Card>
    );
  }

  const tier = hasActiveAccess ? (entitlement?.tier ?? 'free') : 'free';
  const isPaidOrTrial = hasActiveAccess;

  const tierName =
    tier === 'pro'
      ? 'CaliPartner Pro'
      : tier === 'plus'
        ? 'CaliPartner Plus'
        : tier === 'basic'
          ? 'CaliPartner Free'
          : isTrial
            ? 'Plus Free Trial'
            : 'Free Plan';

  const formattedPeriodEnd = entitlement?.period_end
    ? new Date(entitlement.period_end).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  const renewalText = formattedPeriodEnd
    ? isTrial
      ? t('me.roomPlan.trialEnds', { date: formattedPeriodEnd })
      : isLapsed
        ? t('me.roomPlan.expiredDate', { date: formattedPeriodEnd })
        : t('progressRefresh.accessUntil', { date: formattedPeriodEnd })
    : null;

  const planDefaultCap = tier === 'plus' ? 5 : 2;
  const capacityText =
    tier === 'pro'
      ? t('proPlan.unlimited')
      : t('brandRepair.capacityValue', { count: planDefaultCap });
  const hasStorePlan =
    isPaidOrTrial && Boolean(entitlement?.source && entitlement.source !== 'none');
  const webPlan = entitlement?.source === 'dodo' || entitlement?.source === 'razorpay';
  const manageLabel = t(webPlan ? 'progressRefresh.manageWeb' : 'progressRefresh.manageStore');
  const managementNote = t(webPlan ? 'progressRefresh.webNote' : 'progressRefresh.storeNote');

  if (compact) {
    return (
      <Card elevation="s1" style={styles.compactCard} testID="card-me-room-plan">
        <View style={styles.compactHeader}>
          <View style={styles.freeTextGroup}>
            <Text variant="heading">{isPaidOrTrial ? tierName : t('progressRefresh.unlock')}</Text>
            <Text variant="micro" color={dark.textMid} tabular>
              {tier === 'pro'
                ? t('proPlan.rooms')
                : isPaidOrTrial
                  ? t('compactProfile.planSummary', {
                      people: planDefaultCap,
                      rooms: 3,
                    })
                  : t('progressRefresh.unlockBody')}
            </Text>
          </View>
          <Button
            variant="secondary"
            fullWidth={false}
            size="md"
            fontSet="onboarding"
            label={hasStorePlan ? manageLabel : t('progressRefresh.seePlans')}
            onPress={hasStorePlan ? handleManageInStore : onChangePlan}
            testID="btn-me-change-plan"
          />
        </View>
        {renewalText && (
          <Text variant="bodyS" tabular testID="plan-period-status">
            {renewalText}
          </Text>
        )}
        {isTrial && <Text variant="bodyS">{t('progressRefresh.trialNote')}</Text>}
        {restoreMessage ? (
          <Text variant="bodyS" accessibilityLiveRegion="polite">
            {restoreMessage}
          </Text>
        ) : null}
      </Card>
    );
  }

  // 1. FREE STATE: "Free Plan. Personal tracking is 100% free forever." with a quiet "See plans" (Spec N01, O01)
  if (!isPaidOrTrial) {
    return (
      <Card elevation="s1" style={styles.card} testID="card-me-room-plan">
        <View style={styles.freeHeaderRow}>
          <View style={styles.freeTextGroup}>
            <Text variant="heading" color={dark.textHi}>
              Free Plan
            </Text>
            <Text variant="bodyS" color={dark.textMid} style={styles.freeNoticeText}>
              Personal tracking is 100% free forever.
            </Text>
          </View>

          <Button
            variant="secondary"
            fullWidth={false}
            label="See plans"
            onPress={onChangePlan}
            style={styles.seePlansBtn}
            accessibilityRole="button"
            accessibilityLabel="See plans"
            testID="btn-me-change-plan"
          />
        </View>

        <View style={styles.freeFooterRow}>
          <Button
            variant="secondary"
            fullWidth={false}
            label={restoring ? 'Restoring…' : (restoreMessage ?? 'Restore purchases')}
            onPress={handleRestore}
            accessibilityRole="button"
            accessibilityLabel="Restore purchases"
            testID="btn-me-restore-free"
          />
        </View>
      </Card>
    );
  }

  // 2. ACTIVE / TRIAL PLAN STATE (Spec O01)
  return (
    <Card elevation="s1" style={styles.card} testID="card-me-room-plan">
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <Text variant="heading" color={dark.textHi}>
            {tierName}
          </Text>
          <Text variant="bodyS" color={dark.textMid}>
            {attachedRoom?.name ? attachedRoom.name : 'Personal active plan'}
          </Text>
        </View>

        <View style={styles.tierBadge}>
          <Text variant="micro" color={dark.apricot} style={styles.tierBadgeText}>
            {tier.toUpperCase()}
          </Text>
        </View>
      </View>

      {/* Details Section */}
      <View style={styles.detailsSection}>
        <View style={styles.detailRow}>
          <Text variant="micro" color={dark.textMid}>
            {t('brandRepair.capacity')}
          </Text>
          <Text variant="bodyS" color={dark.textHi} style={styles.tabularNum}>
            {capacityText}
          </Text>
        </View>

        {renewalText && (
          <View style={styles.detailRow}>
            <Text variant="micro" color={dark.textMid}>
              Status
            </Text>
            <Text variant="bodyS" color={dark.textHi}>
              {renewalText}
            </Text>
          </View>
        )}
      </View>

      <Text variant="bodyS" color={dark.textMid} testID="plan-management-note">
        {managementNote}
      </Text>
      {tier !== 'pro' && (
        <Text variant="bodyS" color={dark.textMid} testID="hosted-room-quota">
          {t('brandRepair.hostedValue', { count: tier === 'plus' ? 3 : 1 })}
        </Text>
      )}

      {/* Unattached Subscription Note (PRD 6.18 SUB-14) */}
      {isUnattached && (
        <Card elevation="s2" style={styles.unattachedCard} testID="banner-unattached-subscription">
          <Ionicons name="alert-circle-outline" size={18} color={dark.apricot} />
          <View style={styles.unattachedTextWrap}>
            <Text variant="label" color={dark.textHi}>
              {t('me.roomPlan.unattachedAlertTitle')}
            </Text>
            <Text variant="micro" color={dark.textMid}>
              {t('me.roomPlan.unattachedAlertDesc')}
            </Text>
          </View>
        </Card>
      )}

      {/* Action Buttons */}
      <View style={styles.buttonRow}>
        <Button
          variant="secondary"
          label={t('me.roomPlan.changePlanBtn')}
          onPress={hasActiveAccess ? handleManageInStore : onChangePlan}
          testID="btn-me-change-plan"
          style={styles.actionBtn}
        />

        <Button
          variant="secondary"
          label={manageLabel}
          onPress={handleManageInStore}
          testID="btn-me-manage-store"
          style={styles.actionBtn}
        />
      </View>

      <Button
        variant="tertiary"
        fullWidth={false}
        label={restoring ? 'Restoring…' : (restoreMessage ?? 'Restore purchases')}
        onPress={handleRestore}
        style={styles.restoreLink}
        accessibilityRole="button"
        accessibilityLabel="Restore purchases"
        testID="btn-me-restore"
      />
    </Card>
  );
}

const createStyles = (dark: ReturnType<typeof useAppearance>['colors']) =>
  StyleSheet.create({
    compactCard: { padding: space[3] },
    compactHeader: { flexDirection: 'column', alignItems: 'stretch', gap: space[3] },
    compactDisclosure: {
      minHeight: controls.touch,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space[2],
    },
    compactDetails: { gap: space[2] },
    card: {
      padding: space[4],
      marginBottom: space[4],
    },
    loadingText: {
      textAlign: 'center',
      marginTop: space[2],
    },
    freeHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    freeTextGroup: {
      flex: 1,
    },
    freeNoticeText: {
      marginTop: 2,
    },
    seePlansBtn: {
      paddingHorizontal: space[3],
      paddingVertical: space[2],
      borderRadius: radius.control,
      backgroundColor: dark.s2,
      borderWidth: 1,
      borderColor: dark.hairlineLit,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    freeFooterRow: {
      marginTop: space[3],
      paddingTop: space[2],
      borderTopWidth: 1,
      borderTopColor: dark.hairline,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: space[3],
    },
    titleGroup: {
      flex: 1,
    },
    tierBadge: {
      paddingHorizontal: space[2],
      paddingVertical: 3,
      backgroundColor: dark.s2,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: dark.hairlineLit,
    },
    tierBadgeText: {
      fontWeight: '700',
      letterSpacing: 0.5,
    },
    detailsSection: {
      paddingVertical: space[2],
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: dark.hairline,
      gap: space[2],
      marginBottom: space[3],
    },
    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    tabularNum: {
      fontVariant: ['tabular-nums'],
    },
    unattachedCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space[2],
      padding: space[3],
      marginBottom: space[3],
      borderColor: dark.apricot,
    },
    unattachedTextWrap: {
      flex: 1,
    },
    buttonRow: {
      flexDirection: 'row',
      gap: space[2],
    },
    actionBtn: {
      flex: 1,
    },
    restoreLink: {
      marginTop: space[2],
      alignItems: 'center',
      minHeight: 28,
      justifyContent: 'center',
    },
  });
