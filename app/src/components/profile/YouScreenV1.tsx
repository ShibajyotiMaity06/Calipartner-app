import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hasSubscriptionAccess, PRICING_PLANS } from '@calipartner/core';
import { getTabBarHeight } from '@calipartner/ui';
import {
  AvatarRing,
  Badge,
  Card,
  ChevronLeftIcon,
  ChevronRightIcon,
  CompanionIcon,
  DumbbellIcon,
  EditIcon,
  PrimaryButton,
  SecondaryButton,
  SettingsIcon,
  SignOutIcon,
  Text,
  TimerIcon,
  TrashIcon,
  UsersIcon,
  UtensilsIcon,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { DeleteAccountModal } from '@/components/profile/DeleteAccountModal';
import { PlanBillingModal } from '@/components/profile/PlanBillingModal';
import { SignOutSheet } from '@/components/profile/SignOutSheet';
import { WorkoutHubModal } from '@/components/workouts/WorkoutHubModal';
import { useAuth } from '@/contexts/AuthContext';
// CaliCash hidden from UI for now (keep code commented out)
// import { useCaliCash } from '@/hooks/useCaliCash';
import { useIndividualProgress } from '@/hooks/useIndividualProgress';
import { useSubscription } from '@/hooks/useSubscription';
import { useCompanion } from '@/hooks/useCompanion';
import { getCompanionDefinition } from '@calipartner/core';
import { getLocale, t } from '@/i18n';
import {
  workoutRedesignService,
  type WorkoutEligibilityResponse,
} from '@/services/workoutRedesignService';

function formatRenewalDate(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(getLocale() === 'hi' ? 'en-IN' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function YouScreenV1(): React.JSX.Element {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const { profile, user, signOut, deleteAccount } = useAuth();
  // CaliCash hidden from UI for now (keep code commented out)
  // const { totalBalance: coinBalance } = useCaliCash();
  const { entitlement } = useSubscription();
  const { selectedCompanion, showCompanion } = useCompanion();
  const {
    data: progressData,
    loading: progressLoading,
    refresh: refreshProgress,
  } = useIndividualProgress('all');

  const [billingOpen, setBillingOpen] = useState(false);
  const [showSignOut, setShowSignOut] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [workoutModalScreen, setWorkoutModalScreen] = useState<'programs' | 'your_plan' | null>(
    null,
  );
  const [eligibility, setEligibility] = useState<WorkoutEligibilityResponse | null>(null);
  const [activeAiPlanName, setActiveAiPlanName] = useState<string | null>(null);

  const loadWorkoutPlanMeta = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [elig, activePlan] = await Promise.all([
        workoutRedesignService.fetchEligibility().catch(() => null),
        workoutRedesignService.fetchActivePlan().catch(() => null),
      ]);
      setEligibility(elig);
      setActiveAiPlanName(activePlan?.source === 'ai' ? activePlan.name : null);
    } catch {
      // non-fatal
    }
  }, [user?.id]);

  useEffect(() => {
    void loadWorkoutPlanMeta();
  }, [loadWorkoutPlanMeta]);

  useFocusEffect(
    useCallback(() => {
      void refreshProgress();
      void loadWorkoutPlanMeta();
    }, [refreshProgress, loadWorkoutPlanMeta]),
  );

  const displayName =
    profile?.nickname?.trim() ||
    profile?.username?.trim() ||
    user?.email?.split('@')[0] ||
    t('youV1.title');
  const usernameHandle = profile?.username?.trim()
    ? profile.username.startsWith('@')
      ? profile.username
      : `@${profile.username}`
    : '';

  const isPro = Boolean(entitlement?.tier === 'pro' && hasSubscriptionAccess(entitlement));
  const isPaidPlus = Boolean(entitlement?.tier === 'plus' && hasSubscriptionAccess(entitlement));
  const isPaid = isPro || isPaidPlus;

  const isIndia = getLocale() === 'hi' || getLocale().toLowerCase().includes('in');
  const lowestMonthlyPrice = isIndia
    ? `₹${PRICING_PLANS.pro.inr.terms.annual.monthlyEquivalent}`
    : `$${PRICING_PLANS.pro.usd.terms.annual.monthlyEquivalent}`;

  const periodTitle = useMemo(() => {
    if (!isPro) {
      return isPaidPlus ? t('youV1.plusTitle') : t('youV1.freePlanName');
    }
    const pid = (entitlement?.store_product_id ?? '').toLowerCase();
    return pid.includes('month') ? t('youV1.proMonthlyTitle') : t('youV1.proYearlyTitle');
  }, [entitlement?.store_product_id, isPaidPlus, isPro]);

  const renewalDate = formatRenewalDate(entitlement?.period_end);

  const retriesLeft =
    eligibility?.retries_remaining ?? Math.max(0, 2 - (eligibility?.previews_used ?? 0));
  const freeProgramAvailable = eligibility?.free_program_available !== false;
  const totalWeeks = eligibility?.total_weeks ?? 12;
  const currentWeek = eligibility?.current_week ?? 1;
  const aiPlanStatusLine = activeAiPlanName
    ? retriesLeft === 1
      ? t('youV1.aiPlanStatus', { week: currentWeek, total: totalWeeks, retries: retriesLeft })
      : t('youV1.aiPlanStatusPlural', {
          week: currentWeek,
          total: totalWeeks,
          retries: retriesLeft,
        })
    : t('youV1.aiPlanReady');

  const totalWorkouts = progressData?.workouts?.total_workouts ?? 0;
  const loggedDays = progressData?.calories?.logged_days_count ?? 0;
  const weightDelta = progressData?.weight?.total_change_kg ?? null;
  const formattedWeightDelta =
    weightDelta === null ? '0.0' : `${weightDelta > 0 ? '+' : ''}${weightDelta.toFixed(1)}`;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/today' as Href);
    }
  };

  const exploreItems: Array<{
    id: string;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    proBadge?: boolean;
    onPress: () => void;
    testID: string;
  }> = [
    {
      id: 'companions',
      title: t('companionsV1.title'),
      subtitle: `${getCompanionDefinition(selectedCompanion).name} · ${
        showCompanion ? t('companionsV1.showCompanionLabel') : t('companionsV1.subtitle')
      }`,
      icon: <CompanionIcon size={18} color={colors.textMid} />,
      onPress: () => router.push('/companions' as Href),
      testID: 'you-explore-companions',
    },
    {
      id: 'partner-finder',
      title: t('youV1.explorePartnerFinder'),
      subtitle: t('youV1.explorePartnerFinderSub'),
      icon: <UsersIcon size={18} color={colors.textMid} />,
      proBadge: !isPro,
      onPress: () => router.push('/friends' as Href),
      testID: 'you-explore-partner-finder',
    },
    {
      id: 'fasting',
      title: t('youV1.exploreFasting'),
      subtitle: t('youV1.exploreFastingSub'),
      icon: <TimerIcon size={18} color={colors.textMid} />,
      onPress: () => router.push('/fasting' as Href),
      testID: 'you-explore-fasting',
    },
    {
      id: 'recipes',
      title: t('youV1.exploreRecipes'),
      subtitle: t('youV1.exploreRecipesSub'),
      icon: <UtensilsIcon size={18} color={colors.textMid} />,
      onPress: () => router.push('/recipes' as Href),
      testID: 'you-explore-recipes',
    },
    {
      id: 'programs',
      title: t('youV1.explorePrograms'),
      subtitle: t('youV1.exploreProgramsSub'),
      icon: <DumbbellIcon size={18} color={colors.textMid} />,
      onPress: () => setWorkoutModalScreen('programs'),
      testID: 'you-explore-programs',
    },
  ];

  return (
    <View style={styles.root} testID="screen-you">
      {/* Header */}
      <View style={[styles.headerRow, { paddingTop: Math.max(space.sm, insets.top + space.xs) }]}>
        <Pressable
          onPress={handleBack}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('squadDesign.back')}
          style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
          testID="you-back-button"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>

        <Text variant="body" color="textHi" style={styles.headerTitle} accessibilityRole="header">
          {t('youV1.title')}
        </Text>

        <Pressable
          onPress={() => router.push('/settings' as Href)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('settingsV1.openSettings')}
          style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
          testID="you-settings-button"
        >
          <SettingsIcon size={18} color={colors.textHi} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: getTabBarHeight(fontScale) + insets.bottom + space.xl },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.innerWrap}>
          {/* Identity Hero Card */}
          <Card style={styles.heroCard} testID="you-hero-card">
            <View style={styles.heroTopRow}>
              <AvatarRing
                initial={displayName}
                progress={1}
                size={62}
                isSelf
                testID="you-avatar-ring"
              />
              <View style={styles.heroInfoCol}>
                <Text variant="titleM" color="textHi" testID="you-display-name">
                  {displayName}
                </Text>
                {usernameHandle ? (
                  <Text variant="meta" color="textLo" testID="you-username">
                    {usernameHandle}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.heroActionsRow}>
              <Pressable
                onPress={() => router.push('/profile/edit' as Href)}
                accessibilityRole="button"
                accessibilityLabel={t('youV1.editProfile')}
                style={({ pressed }) => [styles.heroActionPill, pressed ? styles.pressedS3 : null]}
                testID="you-edit-profile-button"
              >
                <EditIcon size={15} color={colors.textMid} />
                <Text variant="label" color="textHi" style={styles.semiText}>
                  {t('youV1.editProfile')}
                </Text>
              </Pressable>

              {/* CaliCash hidden from UI for now
              <Pressable
                onPress={() => router.push('/wallet' as Href)}
                accessibilityRole="button"
                accessibilityLabel={
                  coinBalance != null ? `${coinBalance} CaliCash` : 'CaliCash wallet'
                }
                style={({ pressed }) => [styles.heroActionPill, pressed ? styles.pressedS3 : null]}
                testID="you-calicash-button"
              >
                <View style={styles.coinRing}>
                  <View style={styles.coinCore} />
                </View>
                <Text variant="label" color="textHi" tabular style={styles.semiText}>
                  {(coinBalance ?? 0).toLocaleString(getLocale())}
                </Text>
              </Pressable>
              */}
            </View>
          </Card>

          {/* 3 Stat Tiles */}
          <View style={styles.statsRow}>
            <Card style={styles.statCard} testID="you-stat-workouts">
              <Text variant="titleM" color="textHi" tabular>
                {progressLoading ? '--' : totalWorkouts}
              </Text>
              <Text variant="micro" color="textLo">
                {t('youV1.statWorkouts')}
              </Text>
            </Card>

            <Card style={styles.statCard} testID="you-stat-days">
              <Text variant="titleM" color="textHi" tabular>
                {progressLoading ? '--' : loggedDays}
              </Text>
              <Text variant="micro" color="textLo">
                {t('youV1.statDaysLogged')}
              </Text>
            </Card>

            <Card style={styles.statCard} testID="you-stat-weight">
              <View style={styles.weightStatLine}>
                <Text variant="titleM" color="textHi" tabular>
                  {progressLoading ? '--' : formattedWeightDelta}
                </Text>
                <Text variant="label" color="textLo">
                  kg
                </Text>
              </View>
              <Text variant="micro" color="textLo">
                {t('youV1.statSinceStart')}
              </Text>
            </Card>
          </View>

          {/* YOUR PLAN Card */}
          <Card style={!isPaid ? styles.planCardFree : styles.planCardPro} testID="you-plan-card">
            <View style={styles.planHeaderRow}>
              <Text variant="eyebrow" color={isPro ? 'textLo' : 'apricot'}>
                {t('youV1.yourPlan')}
              </Text>
              {isPro ? (
                <Badge variant="pro" label={t('youV1.proBadge')} />
              ) : (
                <View style={styles.currentBadge}>
                  <Text variant="eyebrow" color="textMid" style={styles.currentBadgeText}>
                    {t('youV1.currentBadge')}
                  </Text>
                </View>
              )}
            </View>

            <Text variant="title" color="textHi" testID="you-plan-title">
              {periodTitle}
            </Text>

            {!isPaid ? (
              <>
                <Text variant="meta" color="textMid">
                  {t('youV1.freePlanSummary')}
                </Text>
                <Text variant="meta" color="textLo" style={styles.freePerkText}>
                  {t('youV1.freePlanPerk')}
                </Text>
                <View style={styles.planCtaWrap}>
                  <PrimaryButton
                    title={t('youV1.upgradeToPro')}
                    showArrow
                    onPress={() => router.push('/paywall' as Href)}
                    testID="you-upgrade-button"
                  />
                  <Text variant="micro" color="textLo" style={styles.priceHint}>
                    {t('youV1.priceFromYearly', { price: lowestMonthlyPrice })}
                  </Text>
                </View>
              </>
            ) : (
              <>
                <Text variant="meta" color="textLo">
                  {renewalDate
                    ? t('youV1.renewsOn', { date: renewalDate })
                    : t('youV1.activeSubscription')}
                </Text>

                {isPro ? (
                  <View style={styles.proMetaList}>
                    {freeProgramAvailable ? (
                      <View style={styles.proMetaRow}>
                        <DumbbellIcon size={15} color={colors.textMid} />
                        <Text variant="meta" color="textHi">
                          {t('youV1.freeProgramAvailable')}
                        </Text>
                      </View>
                    ) : null}
                    <Pressable
                      onPress={() => setWorkoutModalScreen('your_plan')}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={aiPlanStatusLine}
                      style={styles.proMetaRow}
                      testID="you-ai-plan-status-btn"
                    >
                      <DumbbellIcon size={15} color={colors.apricot} />
                      <Text variant="meta" color="textHi">
                        {aiPlanStatusLine}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                <View style={styles.planCtaWrap}>
                  <SecondaryButton
                    title={t('youV1.managePlan')}
                    onPress={() => setBillingOpen(true)}
                    testID="you-manage-plan-button"
                  />
                </View>
              </>
            )}
          </Card>

          {/* EXPLORE */}
          <View style={styles.sectionBlock}>
            <Text variant="eyebrow" color="textLo" style={styles.sectionEyebrow}>
              {t('youV1.exploreEyebrow')}
            </Text>
            <Card style={styles.zeroPadCard}>
              {exploreItems.map((item, idx) => (
                <Pressable
                  key={item.id}
                  onPress={item.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={item.title}
                  style={({ pressed }) => [
                    styles.exploreRow,
                    idx < exploreItems.length - 1 ? styles.rowDivider : null,
                    pressed ? styles.pressedBg : null,
                  ]}
                  testID={item.testID}
                >
                  <View style={styles.exploreIconBox}>{item.icon}</View>
                  <View style={styles.exploreTextCol}>
                    <Text variant="label" color="textHi" style={styles.semiText}>
                      {item.title}
                    </Text>
                    <Text variant="micro" color="textLo">
                      {item.subtitle}
                    </Text>
                  </View>
                  {item.proBadge ? <Badge variant="pro" label={t('youV1.proBadge')} /> : null}
                  <ChevronRightIcon size={16} color={colors.textLo} />
                </Pressable>
              ))}
            </Card>
          </View>

          {/* ACCOUNT ACTIONS */}
          <View style={styles.sectionBlock}>
            <Text variant="eyebrow" color="textLo" style={styles.sectionEyebrow}>
              {t('settingsV1.sectionAccount')}
            </Text>
            <Card style={styles.zeroPadCard}>
              <Pressable
                onPress={() => setShowSignOut(true)}
                accessibilityRole="button"
                accessibilityLabel={t('settingsV1.signOut')}
                style={({ pressed }) => [
                  styles.exploreRow,
                  styles.rowDivider,
                  pressed ? styles.pressedBg : null,
                ]}
                testID="btn-sign-out"
              >
                <View style={styles.dangerIconBox}>
                  <SignOutIcon size={18} color={colors.danger} />
                </View>
                <View style={styles.exploreTextCol}>
                  <Text variant="label" color="danger" style={styles.semiText}>
                    {t('settingsV1.signOut')}
                  </Text>
                </View>
              </Pressable>

              <Pressable
                onPress={() => setShowDeleteAccount(true)}
                accessibilityRole="button"
                accessibilityLabel={t('settingsV1.deleteAccount')}
                style={({ pressed }) => [styles.exploreRow, pressed ? styles.pressedBg : null]}
                testID="btn-delete-account"
              >
                <View style={styles.dangerIconBox}>
                  <TrashIcon size={18} color={colors.danger} />
                </View>
                <View style={styles.exploreTextCol}>
                  <Text variant="label" color="danger" style={styles.semiText}>
                    {t('settingsV1.deleteAccount')}
                  </Text>
                </View>
              </Pressable>
            </Card>
          </View>
        </View>
      </ScrollView>

      <PlanBillingModal
        visible={billingOpen}
        onClose={() => setBillingOpen(false)}
        onUpgrade={() => {
          setBillingOpen(false);
          router.push('/paywall' as Href);
        }}
      />

      <SignOutSheet
        visible={showSignOut}
        onClose={() => setShowSignOut(false)}
        onConfirmSignOut={async () => {
          await signOut();
          setShowSignOut(false);
          router.replace('/welcome' as Href);
        }}
      />

      <DeleteAccountModal
        visible={showDeleteAccount}
        onClose={() => setShowDeleteAccount(false)}
        onConfirmDelete={async () => {
          const res = await deleteAccount();
          if (res.error) throw res.error;
          setShowDeleteAccount(false);
          router.replace('/welcome' as Href);
        }}
      />

      {workoutModalScreen ? (
        <WorkoutHubModal
          visible
          initialScreen={workoutModalScreen}
          onClose={() => {
            setWorkoutModalScreen(null);
            void loadWorkoutPlanMeta();
          }}
        />
      ) : null}
    </View>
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
    paddingBottom: space.sm,
  },
  circleBtn: {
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
  pressedBg: {
    backgroundColor: colors.s2,
  },
  pressedS3: {
    backgroundColor: colors.s3,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.xs,
  },
  innerWrap: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: space.md + 2,
  },
  heroCard: {
    gap: space.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  heroInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  xpBarTrack: {
    marginTop: 4,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
    overflow: 'hidden',
  },
  xpBarFill: {
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
  },
  miniLoader: {
    alignSelf: 'flex-start',
  },
  heroActionsRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  heroActionPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs + 2,
    paddingHorizontal: space.md,
  },
  semiText: {
    fontFamily: fonts.semibold,
  },
  coinRing: {
    width: 18,
    height: 18,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinCore: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
  },
  statsRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  statCard: {
    flex: 1,
    gap: 2,
    minHeight: 84,
    justifyContent: 'center',
  },
  weightStatLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  planCardFree: {
    gap: space.xs + 2,
    borderColor: colors.hairlineLit,
  },
  zeroPadCard: {
    paddingVertical: 0,
    paddingHorizontal: 0,
    overflow: 'hidden',
  },
  planCardPro: {
    gap: space.xs + 2,
  },
  planHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  currentBadge: {
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  currentBadgeText: {
    fontSize: 10,
  },
  freePerkText: {
    marginTop: 2,
  },
  proMetaList: {
    marginTop: space.xs,
    gap: space.xs + 2,
  },
  proMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  planCtaWrap: {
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
  exploreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: 58,
    gap: space.md,
  },
  rowDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.s2,
  },
  exploreIconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerIconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exploreTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
});
