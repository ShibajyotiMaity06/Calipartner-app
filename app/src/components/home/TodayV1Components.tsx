import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import {
  rankSquadMembers,
  squadTogetherProgress,
  weeklyPlanDayIndex,
  type DiarySectionSummary,
  type MealSection,
  type RankedSquadMember,
  type TrackingPreferences,
  type WorkoutPlanView,
} from '@calipartner/core';
import {
  AddButton,
  AvatarRing,
  Badge,
  BowlIcon,
  Card,
  ChatBubbleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DumbbellIcon,
  EditIcon,
  LockIcon,
  MoonIcon,
  PlusIcon,
  PrimaryButton,
  Ring,
  SearchIcon,
  Sheet,
  Skeleton,
  SkeletonCircle,
  SkeletonRing,
  SunIcon,
  Text,
  borders,
  colors,
  fonts,
  layout,
  macroColors,
  radius,
  space,
} from '@calipartner/ui/v1';
import { OfflineRefreshPill } from '@/components/OfflineRefreshPill';
import { Companion } from '@/components/companions/Companion';
import { FastingTimerModal } from '@/components/fasting/FastingTimerModal';
import { SquadMemberSheetV1 } from '@/components/rooms/SquadV1Components';
import { WorkoutHubModal } from '@/components/workouts/WorkoutHubModal';
import { useAuth } from '@/contexts/AuthContext';
import { closeBrowserModalsThen, useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { getOrCreateDirectThread } from '@/services/directMessageService';
import { useFasting } from '@/hooks/useFasting';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useRoomActions } from '@/hooks/useRoomActions';
import { useSquadMentions, useSquadToday } from '@/hooks/useSquad';
import { getLocale, t } from '@/i18n';
import { getSelectedSquadIdSync, setSelectedSquadId } from '@/services/selectedSquadStore';
import { workoutEvents } from '@/services/workoutEvents';
import { getWorkoutPlan } from '@/services/workoutRoutineService';
import type { RoomSummary } from '@/types/rooms';

function formatShortHeaderDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(parsed);
  const day = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(parsed);
  const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(parsed);
  return `${weekday} · ${day} ${month}`.toUpperCase();
}

function formatStickyDate(isoDate: string, isToday: boolean): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  const day = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(parsed);
  const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(parsed);
  if (isToday) return `${t('homeV1.todayLabel')}, ${day} ${month}`;
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(parsed);
  return `${weekday}, ${day} ${month}`;
}

function formatWaterCompact(
  valueMl: number,
  targetMl: number | null,
): { current: string; target: string } {
  const formatVol = (ml: number) => {
    if (ml >= 1000) {
      const liters = Math.round((ml / 1000) * 10) / 10;
      return `${liters} L`;
    }
    return `${ml} ml`;
  };
  return {
    current: formatVol(valueMl),
    target: targetMl != null ? ` / ${formatVol(targetMl)}` : '',
  };
}

function formatRelativeAgo(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export interface TodayHeaderV1Props {
  selectedDate: string;
  userName: string;
  isPro: boolean;
  coinBalance?: number | null;
  onSearchPress?: () => void;
  onUpgradePress: () => void;
  onCoinPress?: () => void;
  onProfilePress?: () => void;
}

export function TodayHeaderV1({
  selectedDate,
  userName,
  isPro,
  coinBalance: _coinBalance,
  onSearchPress,
  onUpgradePress,
  onCoinPress: _onCoinPress,
  onProfilePress,
}: TodayHeaderV1Props): React.JSX.Element {
  const cleanInitial = (userName.trim().slice(0, 1) || 'Y').toUpperCase();

  return (
    <View style={styles.headerBlock} testID="today-header-v1">
      <View style={styles.headerTopRow}>
        <Text variant="eyebrow" color="textLo" testID="today-header-date">
          {formatShortHeaderDate(selectedDate)}
        </Text>
        <View style={styles.headerTopRightCluster}>
          {onSearchPress ? (
            <Pressable
              onPress={onSearchPress}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('searchV1.placeholder')}
              style={({ pressed }) => [styles.searchCircleBtn, pressed ? styles.pressedTile : null]}
              testID="today-search-button"
            >
              <SearchIcon size={15} color={colors.textMid} />
            </Pressable>
          ) : null}

          <Pressable
            onPress={onUpgradePress}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={isPro ? t('onboardingV1.paywallColPro') : t('homeV1.upgradeCta')}
            style={({ pressed }) => [
              isPro ? styles.proBadgeTrigger : styles.upgradePill,
              !isPro && pressed ? styles.pressedTile : null,
              isPro && pressed ? styles.pressedOpacity : null,
            ]}
            testID="today-upgrade-pill"
          >
            {isPro ? (
              <Badge variant="outlinePro" label={t('onboardingV1.paywallColPro')} />
            ) : (
              <Text variant="meta" color="textMid" style={styles.upgradeText}>
                {t('homeV1.upgradeCta')}
              </Text>
            )}
          </Pressable>
        </View>
      </View>

      <View style={styles.greetingRow}>
        <Text
          variant="titleM"
          color="textHi"
          style={styles.greetingText}
          testID="today-greeting-title"
        >
          {t('homeV1.helloGreeting', { name: userName })}
        </Text>

        <View style={styles.headerActions}>
          {/* CaliCash hidden from UI for now */}
          <Pressable
            onPress={onProfilePress}
            accessibilityRole="button"
            accessibilityLabel={t('tabs.me')}
            style={({ pressed }) => [
              styles.profileButton,
              pressed ? styles.apricotPressedBg : null,
            ]}
            testID="today-profile-avatar"
          >
            <Text variant="buttonS" color="onBrand">
              {cleanInitial}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export interface TodayDayCardV1Props {
  eatenCalories: number;
  targetCalories: number | null;
  protein: { value: number; target: number | null };
  carbs: { value: number; target: number | null };
  fat: { value: number; target: number | null };
  steps: { value: number; target: number | null; loading?: boolean; error?: boolean };
  stepsLocked?: boolean;
  water: { valueMl: number; targetMl: number | null; loading?: boolean; error?: boolean };
  trackingEnabled?: TrackingPreferences;
  loading: boolean;
  error: boolean;
  errorMessage?: string;
  onRetry: () => void;
  onOpenDetail: () => void;
  onEditTracking?: () => void;
  onQuickAddWater: () => Promise<unknown>;
  onOpenWater: () => void;
}

export function TodayDayCardV1({
  eatenCalories,
  targetCalories,
  protein,
  carbs,
  fat,
  steps,
  stepsLocked = false,
  water,
  trackingEnabled,
  loading,
  error,
  errorMessage,
  onRetry,
  onOpenDetail,
  onEditTracking,
  onQuickAddWater,
  onOpenWater,
}: TodayDayCardV1Props): React.JSX.Element {
  const [stepsLockOpen, setStepsLockOpen] = useState(false);
  const addingWater = useRef(false);
  const [waterSaving, setWaterSaving] = useState(false);
  const [waterSaveFailed, setWaterSaveFailed] = useState(false);
  const addWater = async () => {
    if (addingWater.current) return;
    addingWater.current = true;
    setWaterSaving(true);
    setWaterSaveFailed(false);
    try {
      await onQuickAddWater();
    } catch {
      setWaterSaveFailed(true);
    } finally {
      addingWater.current = false;
      setWaterSaving(false);
    }
  };

  const hasTarget = targetCalories != null && targetCalories > 0;
  const remaining = hasTarget ? targetCalories - eatenCalories : null;
  const isOver = remaining != null && remaining < 0;
  const heroValue = remaining != null ? Math.abs(Math.round(remaining)) : Math.round(eatenCalories);
  const calProgress = hasTarget ? Math.min(1, Math.max(0, eatenCalories / targetCalories)) : 0;

  const showCalories = trackingEnabled?.calories ?? true;
  const showSteps = trackingEnabled?.steps ?? true;
  const showWater = trackingEnabled?.water ?? true;

  const macroRows = [
    {
      key: 'protein',
      label: t('homeV1.protein'),
      value: Math.round(protein.value),
      target: protein.target != null ? Math.round(protein.target) : null,
      color: macroColors.protein,
    },
    {
      key: 'carbs',
      label: t('homeV1.carbs'),
      value: Math.round(carbs.value),
      target: carbs.target != null ? Math.round(carbs.target) : null,
      color: macroColors.carbs,
    },
    {
      key: 'fat',
      label: t('homeV1.fat'),
      value: Math.round(fat.value),
      target: fat.target != null ? Math.round(fat.target) : null,
      color: macroColors.fat,
    },
  ] as const;
  const visibleMacroRows = macroRows.filter((row) => trackingEnabled?.[row.key] ?? true);

  const stepsProgress =
    steps.target != null && steps.target > 0
      ? Math.min(1, Math.max(0, steps.value / steps.target))
      : 0;
  const waterProgress =
    water.targetMl != null && water.targetMl > 0
      ? Math.min(1, Math.max(0, water.valueMl / water.targetMl))
      : 0;
  const waterFormatted = formatWaterCompact(water.valueMl, water.targetMl);

  return (
    <Card variant="hero" style={styles.heroCard} testID="personal-day-card">
      <View style={styles.cardTopRow}>
        <Text variant="rowTitle" color="textHi">
          {t('homeV1.yourDay')}
        </Text>
        {onEditTracking ? (
          <Pressable
            onPress={onEditTracking}
            accessibilityRole="button"
            accessibilityLabel={t('personalDay.editTracking')}
            hitSlop={8}
            style={({ pressed }) => [styles.pencilCircle, pressed ? styles.pressedTile : null]}
            testID="edit-daily-tracking"
          >
            <EditIcon size={15} color={colors.textMid} />
          </Pressable>
        ) : null}
      </View>

      {error && !loading ? (
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={t('common.retry')}
          style={styles.retryTouch}
          testID="personal-day-retry"
        >
          <Text variant="meta" color="danger" accessibilityRole="alert">
            {`${errorMessage ?? t('common.errorBody')} · ${t('common.retry')}`}
          </Text>
        </Pressable>
      ) : loading && eatenCalories === 0 && !hasTarget ? (
        <View style={styles.daySkeletonWrap} testID="personal-day-skeleton">
          <View style={styles.heroSummaryRow}>
            {showCalories ? <SkeletonRing size={132} strokeWidth={12} /> : null}
            {visibleMacroRows.length > 0 ? (
              <View style={styles.macroCol}>
                {visibleMacroRows.map((row) => (
                  <View key={row.key} style={styles.skeletonMacroRow}>
                    <View style={styles.skeletonBetween}>
                      <Skeleton width={52} height={11} borderRadius={radius.checkbox} />
                      <Skeleton width={44} height={11} borderRadius={radius.checkbox} />
                    </View>
                    <Skeleton width="100%" height={6} borderRadius={radius.full} />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
          {showSteps || showWater ? (
            <View style={styles.skeletonTilesRow}>
              {showSteps ? (
                <Skeleton height={68} borderRadius={radius.chip} style={styles.flexOne} />
              ) : null}
              {showWater ? (
                <Skeleton height={68} borderRadius={radius.chip} style={styles.flexOne} />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <>
          {showCalories || visibleMacroRows.length > 0 ? (
            <Pressable
              onPress={onOpenDetail}
              accessibilityRole="button"
              accessibilityLabel={`${heroValue} ${t(isOver ? 'homeV1.kcalOver' : 'homeV1.kcalLeft')}`}
              style={styles.heroSummaryRow}
              testID="personal-day-open"
            >
              {showCalories ? (
                <Ring
                  progress={calProgress}
                  size={132}
                  strokeWidth={12}
                  color={colors.apricot}
                  trackColor={colors.s2}
                  testID="today-calorie-ring"
                >
                  <Text variant="numM" color="textHi" tabular style={styles.ringValue}>
                    {heroValue.toLocaleString(getLocale())}
                  </Text>
                  <Text variant="micro" color="textLo">
                    {t(isOver ? 'homeV1.kcalOver' : 'homeV1.kcalLeft')}
                  </Text>
                </Ring>
              ) : null}

              {visibleMacroRows.length > 0 ? (
                <View style={styles.macroCol}>
                  {visibleMacroRows.map((row) => {
                    const ratio =
                      row.target != null && row.target > 0
                        ? Math.min(1, Math.max(0, row.value / row.target))
                        : 0;
                    return (
                      <View key={row.key} style={styles.macroItem}>
                        <View style={styles.macroLabelRow}>
                          <Text variant="meta" color="textMid">
                            {row.label}
                          </Text>
                          <Text variant="meta" color="textLo" tabular>
                            <Text variant="meta" color="textHi" style={styles.boldInline} tabular>
                              {String(row.value)}
                            </Text>
                            {row.target != null ? ` / ${row.target} g` : ' g'}
                          </Text>
                        </View>
                        <View style={styles.linearTrack}>
                          <View
                            style={[
                              styles.linearFill,
                              { width: `${Math.round(ratio * 100)}%`, backgroundColor: row.color },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </Pressable>
          ) : null}

          {showSteps || showWater ? (
            <View style={styles.miniTilesRow}>
              {showSteps
                ? (() => {
                    const stepsInner = (
                      <>
                        <View style={styles.waterTopRow}>
                          <Text variant="meta" color="textMid">
                            {t('homeV1.steps')}
                          </Text>
                          {stepsLocked ? <LockIcon size={13} color={colors.textLo} /> : null}
                        </View>
                        <View style={styles.miniValueRow}>
                          <Text variant="numS" color="textHi" tabular>
                            {steps.value.toLocaleString(getLocale())}
                          </Text>
                          {steps.target != null ? (
                            <Text variant="meta" color="textLo" tabular>
                              {` / ${steps.target.toLocaleString(getLocale())}`}
                            </Text>
                          ) : null}
                        </View>
                        <View style={styles.linearTrack}>
                          <View
                            style={[
                              styles.linearFill,
                              {
                                width: `${Math.round(stepsProgress * 100)}%`,
                                backgroundColor: colors.apricot,
                              },
                            ]}
                          />
                        </View>
                      </>
                    );

                    if (stepsLocked) {
                      return (
                        <Pressable
                          onPress={() => setStepsLockOpen(true)}
                          accessibilityRole="button"
                          accessibilityLabel={t('homeV1.stepsLockedTitle')}
                          style={[styles.miniTile, styles.innerTileCard]}
                          testID="today-steps-tile"
                        >
                          {stepsInner}
                        </Pressable>
                      );
                    }

                    return (
                      <Card variant="inner" style={styles.miniTile} testID="today-steps-tile">
                        {stepsInner}
                      </Card>
                    );
                  })()
                : null}

              {showWater ? (
                <Pressable
                  onPress={() => {
                    setWaterSaveFailed(false);
                    onOpenWater();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t('homeV1.water')}
                  style={[styles.miniTile, styles.innerTileCard]}
                  testID="today-water-tile"
                >
                  <View style={styles.waterTopRow}>
                    <Text variant="meta" color="textMid">
                      {t('homeV1.water')}
                    </Text>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        void addWater();
                      }}
                      disabled={waterSaving}
                      accessibilityState={{ busy: waterSaving, disabled: waterSaving }}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={t('homeV1.addWaterLabel')}
                      style={({ pressed }) => [
                        styles.waterQuickAdd,
                        pressed ? styles.apricotPressedBg : null,
                      ]}
                      testID="today-water-quick-add"
                    >
                      <PlusIcon size={14} color={colors.onBrand} strokeWidth={2.5} />
                    </Pressable>
                  </View>
                  <View style={styles.miniValueRow}>
                    <Text variant="numS" color="textHi" tabular>
                      {waterFormatted.current}
                    </Text>
                    <Text variant="meta" color="textLo" tabular>
                      {waterFormatted.target}
                    </Text>
                  </View>
                  <View style={styles.linearTrack}>
                    <View
                      style={[
                        styles.linearFill,
                        {
                          width: `${Math.round(waterProgress * 100)}%`,
                          backgroundColor: colors.apricot,
                        },
                      ]}
                    />
                  </View>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {waterSaveFailed ? (
            <Text
              variant="meta"
              color="danger"
              accessibilityRole="alert"
              testID="today-water-save-error"
            >
              {t('waterV1.saveFailed')}
            </Text>
          ) : null}
        </>
      )}
      {stepsLocked && stepsLockOpen ? (
        <Sheet
          visible
          onClose={() => setStepsLockOpen(false)}
          accessibilityLabel={t('homeV1.stepsLockedTitle')}
          testID="steps-locked-sheet"
        >
          <View style={styles.stepsLockedSheetContent}>
            <View style={styles.stepsLockedHeader}>
              <LockIcon size={18} color={colors.apricot} />
              <Text variant="titleM" color="textHi" style={styles.flexOne}>
                {t('homeV1.stepsLockedTitle')}
              </Text>
            </View>
            <Text variant="body" color="textMid">
              {t('homeV1.stepsLockedBody')}
            </Text>
            <PrimaryButton
              title={t('homeV1.stepsLockedButton')}
              onPress={() => setStepsLockOpen(false)}
              testID="steps-locked-dismiss"
            />
          </View>
        </Sheet>
      ) : null}
    </Card>
  );
}

export interface TodaySquadCardV1Props {
  rooms: RoomSummary[];
  loading: boolean;
  error: unknown;
  visible: boolean;
  onRetry: () => void;
}

export function TodaySquadCardV1({
  rooms,
  loading,
  error,
  visible,
  onRetry,
}: TodaySquadCardV1Props): React.JSX.Element {
  const router = useRouter();
  const { user } = useAuth();
  const { isOnline } = useNetworkStatus();
  const sliderRef = useRef<ScrollView | null>(null);
  const [sliderWidth, setSliderWidth] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState(() => {
    const savedId = getSelectedSquadIdSync(user?.id);
    if (!savedId) return 0;
    const found = rooms.findIndex((item) => item.id === savedId);
    return found >= 0 ? found : 0;
  });
  const [activeMember, setActiveMember] = useState<RankedSquadMember | null>(null);
  useBrowserModalBack(Boolean(activeMember), () => setActiveMember(null));
  const safeIndex = Math.min(selectedIndex, Math.max(0, rooms.length - 1));
  const room = rooms[safeIndex] ?? null;

  useEffect(() => {
    const savedId = getSelectedSquadIdSync(user?.id);
    if (!savedId || rooms.length === 0) return;
    const found = rooms.findIndex((item) => item.id === savedId);
    if (found >= 0 && found !== selectedIndex) {
      setSelectedIndex(found);
      if (sliderWidth > 0) {
        sliderRef.current?.scrollTo({ x: found * sliderWidth, animated: false });
      }
    }
  }, [user?.id, rooms, sliderWidth]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectSquadAt = useCallback(
    (index: number, animate = true) => {
      const clamped = Math.max(0, Math.min(rooms.length - 1, index));
      setSelectedIndex(clamped);
      const nextRoom = rooms[clamped];
      if (nextRoom && user?.id) {
        setSelectedSquadId(user.id, nextRoom.id);
      }
      if (sliderWidth > 0 && animate) {
        sliderRef.current?.scrollTo({ x: clamped * sliderWidth, animated: true });
      }
    },
    [rooms, user?.id, sliderWidth],
  );

  const handleSliderLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const width = event.nativeEvent.layout.width;
      if (width > 0 && Math.abs(width - sliderWidth) > 1) {
        setSliderWidth(width);
      }
    },
    [sliderWidth],
  );

  const handleSlideEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (sliderWidth <= 0 || rooms.length <= 1) return;
      const offsetX = event.nativeEvent.contentOffset.x;
      const nextIdx = Math.round(offsetX / sliderWidth);
      if (nextIdx !== safeIndex && nextIdx >= 0 && nextIdx < rooms.length) {
        selectSquadAt(nextIdx, false);
      }
    },
    [sliderWidth, rooms.length, safeIndex, selectSquadAt],
  );

  const actions = useRoomActions(room?.id);
  const squadToday = useSquadToday(room?.id ?? null, visible && Boolean(room));
  const squadMentions = useSquadMentions(room?.id ?? null, visible && Boolean(room));

  if (loading && !rooms.length) {
    return (
      <Card variant="hero" style={styles.squadCard} testID="today-squad-card-skeleton">
        <View style={styles.squadTopRow}>
          <View style={styles.skeletonSquadHeader}>
            <Skeleton width={132} height={16} borderRadius={radius.checkbox} />
            <Skeleton width={76} height={11} borderRadius={radius.checkbox} />
          </View>
          <Skeleton width={38} height={14} borderRadius={radius.checkbox} />
        </View>
        <View style={styles.squadRingsRow}>
          {[0, 1, 2].map((idx) => (
            <View key={idx} style={styles.memberCol}>
              <SkeletonCircle size={48} />
              <Skeleton width={34} height={10} borderRadius={radius.checkbox} />
            </View>
          ))}
        </View>
      </Card>
    );
  }

  if (error && !rooms.length) {
    return (
      <Card variant="hero" style={styles.squadCard} testID="today-squad-card">
        {isOnline === false ? (
          <OfflineRefreshPill testID="today-squad-offline-pill" />
        ) : (
          <Pressable onPress={onRetry} accessibilityRole="button" testID="home-squad-retry">
            <Text variant="meta" color="danger">
              {`${t('repairs.squadError')} · ${t('common.retry')}`}
            </Text>
          </Pressable>
        )}
      </Card>
    );
  }

  if (!room) {
    return (
      <Card
        variant="hero"
        onPress={() =>
          router.push({ pathname: '/(tabs)/room', params: { action: 'create', returnTo: 'home' } })
        }
        style={styles.squadCard}
        testID="today-squad-empty"
      >
        <View style={styles.squadTopRow}>
          <View style={styles.flexOne}>
            <Text variant="rowTitle" color="textHi">
              {t('homeV1.emptySquadTitle')}
            </Text>
            <Text variant="meta" color="textLo">
              {t('homeV1.emptySquadSubtitle')}
            </Text>
          </View>
          <Text variant="label" color="apricot">
            {t('homeV1.emptySquadAction')}
          </Text>
        </View>
      </Card>
    );
  }

  const members: RankedSquadMember[] = squadToday.data?.members
    ? rankSquadMembers(squadToday.data.members)
    : [];
  const squadProgress = squadTogetherProgress(members);
  const latestMention = squadMentions.data?.mentions?.[0] ?? null;

  const renderSquadHeader = (item: RoomSummary) => (
    <View style={styles.squadTopRow}>
      <View
        style={[styles.squadMascotWrap, item.state === 'locked' ? styles.squadMascotDim : null]}
      >
        <Companion
          character={item.companion_id ?? 'ember'}
          state="idle"
          size={38}
          showPosterOnly
          testID="today-squad-mascot"
        />
      </View>
      <View style={styles.squadTitleGroup}>
        <Text variant="rowTitle" color="textHi" style={styles.squadName}>
          {item.name}
        </Text>
        <Text variant="meta" color="textLo" tabular>
          {t('homeV1.membersCount', { count: item.member_count })}
        </Text>
      </View>

      <View style={styles.squadRightActions}>
        <Pressable
          onPress={() => {
            if (user?.id) setSelectedSquadId(user.id, item.id);
            router.push({ pathname: '/(tabs)/room', params: { room: item.id } });
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('homeRefresh.openSquad', { name: item.name })}
          testID="today-squad-open"
        >
          <Text variant="label" color="apricot">
            {t('homeV1.open')}
          </Text>
        </Pressable>
      </View>
    </View>
  );

  const renderSquadBody = (item: RoomSummary, isActiveSlide: boolean) => {
    const slideMembers = isActiveSlide ? members : [];
    const slideProgress = isActiveSlide ? squadProgress : { percent: 0, available: 0, total: 0 };

    return (
      <View style={styles.squadSlideContent}>
        {renderSquadHeader(item)}

        {isOnline === false && isActiveSlide ? (
          <View style={{ marginBottom: space.sm }}>
            <OfflineRefreshPill testID="today-squad-offline-pill" />
          </View>
        ) : null}

        {item.pending_transfer_to_me ? (
          <Pressable
            onPress={() => {
              if (user?.id) setSelectedSquadId(user.id, item.id);
              router.push({ pathname: '/(tabs)/room', params: { room: item.id } });
            }}
            accessibilityRole="button"
            accessibilityLabel={t('squadTrialV1.paused.homeTransferBanner', {
              from:
                item.pending_transfer_from_name ||
                item.plan_holder_name ||
                t('squadTrialV1.paused.ownerFallback'),
            })}
            style={styles.transferNoticeBanner}
            testID="today-squad-transfer-banner"
          >
            <Text variant="meta" color="apricot" style={styles.flexOne}>
              {t('squadTrialV1.paused.homeTransferBanner', {
                from:
                  item.pending_transfer_from_name ||
                  item.plan_holder_name ||
                  t('squadTrialV1.paused.ownerFallback'),
              })}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.squadRingsRow}>
          {slideMembers.slice(0, 4).map((member) => {
            const pct = member.score;
            const label = member.is_self ? t('repairs.you') : member.nickname;
            return (
              <Pressable
                key={member.user_id}
                onPress={() => setActiveMember(member)}
                accessibilityRole="button"
                accessibilityLabel={
                  pct != null ? `${label}, ${Math.round(pct)}%` : `${label}, locked`
                }
                style={styles.memberCol}
                testID={`today-squad-member-${member.user_id}`}
              >
                <AvatarRing
                  initial={member.nickname || label}
                  progress={pct != null ? Math.min(1, Math.max(0, pct / 100)) : 0}
                  color={colors.apricot}
                />
                {pct != null ? (
                  <Text variant="meta" color="textMid" tabular style={styles.memberPct}>
                    {`${Math.round(pct)}%`}
                  </Text>
                ) : (
                  <LockIcon size={12} color={colors.textLo} />
                )}
              </Pressable>
            );
          })}

          <View
            style={styles.memberCol}
            accessible
            accessibilityLabel={
              slideProgress.percent != null
                ? `${t('tabs.room')}, ${slideProgress.percent}%`
                : `${t('tabs.room')}, ${t('squadDesign.noGoals')}`
            }
            testID={isActiveSlide ? 'today-squad-progress' : undefined}
          >
            <Ring
              progress={
                slideProgress.percent != null
                  ? Math.min(1, Math.max(0, slideProgress.percent / 100))
                  : 0
              }
              size={48}
              strokeWidth={4}
              color={colors.apricot}
              trackColor={colors.s3}
            >
              {slideProgress.percent != null ? (
                <Text
                  variant="micro"
                  color="textHi"
                  tabular
                  testID={isActiveSlide ? 'today-squad-progress-value' : undefined}
                >
                  {`${slideProgress.percent}%`}
                </Text>
              ) : (
                <LockIcon size={12} color={colors.textLo} />
              )}
            </Ring>
            <Text variant="meta" color="textLo" style={styles.memberPct}>
              {t('tabs.room')}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <Card variant="hero" style={styles.squadCard} testID="today-squad-card">
      {rooms.length > 1 ? (
        <View onLayout={handleSliderLayout}>
          <ScrollView
            ref={sliderRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            onMomentumScrollEnd={handleSlideEnd}
            onScrollEndDrag={handleSlideEnd}
            scrollEventThrottle={16}
            testID="today-squad-slider"
          >
            {rooms.map((item, idx) => (
              <View
                key={item.id}
                style={[styles.squadSlide, sliderWidth > 0 ? { width: sliderWidth } : null]}
              >
                {renderSquadBody(item, idx === safeIndex)}
              </View>
            ))}
          </ScrollView>

          <View
            style={styles.squadDotsRow}
            accessibilityRole="tablist"
            accessibilityLabel="Squad switcher"
            testID="today-squad-dots"
          >
            {rooms.map((item, idx) => {
              const active = idx === safeIndex;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => selectSquadAt(idx, true)}
                  hitSlop={10}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${item.name} (${idx + 1} of ${rooms.length})`}
                  style={styles.squadDotTouch}
                  testID={`today-squad-dot-${idx}`}
                >
                  <View style={[styles.squadDot, active ? styles.squadDotActive : null]} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        renderSquadBody(room, true)
      )}

      <View style={styles.squadDivider} />

      <Pressable
        onPress={() => {
          if (user?.id) setSelectedSquadId(user.id, room.id);
          router.push({ pathname: '/(tabs)/room', params: { room: room.id } });
        }}
        accessibilityRole="button"
        style={styles.squadFooterRow}
      >
        {latestMention ? (
          <>
            <View style={styles.activityInitial}>
              <Text variant="micro" color="onBrand" style={styles.boldInline}>
                {(latestMention.nickname.slice(0, 1) || '?').toUpperCase()}
              </Text>
            </View>
            <Text variant="meta" color="textMid" style={styles.flexOne}>
              {`${latestMention.nickname} ${latestMention.text}`}
            </Text>
            <Text variant="micro" color="textLo">
              {formatRelativeAgo(latestMention.created_at)}
            </Text>
          </>
        ) : (
          <Text variant="meta" color="textLo">
            {t('homeV1.squadHintFallback')}
          </Text>
        )}
      </Pressable>

      <SquadMemberSheetV1
        visible={Boolean(activeMember)}
        roomId={room.id}
        key={room.id + ':' + activeMember?.user_id}
        member={activeMember}
        onBlocked={() => {
          setActiveMember(null);
          void squadToday.refresh();
        }}
        onRemoveMember={
          room.role === 'host' &&
          activeMember &&
          !activeMember.is_self &&
          activeMember.role !== 'host'
            ? async () => {
                await actions.removeMember(activeMember.user_id);
                setActiveMember(null);
                void squadToday.refresh();
              }
            : undefined
        }
        onClose={() => setActiveMember(null)}
        onCompare={(member) => {
          setActiveMember(null);
          closeBrowserModalsThen(() => {
            const selfOrOther =
              members.find((m) => m.is_self && m.user_id !== member.user_id) ??
              members.find((m) => m.user_id !== member.user_id);
            if (selfOrOther) {
              router.push(
                `/squad/compare?room=${encodeURIComponent(room.id)}&left=${encodeURIComponent(
                  selfOrOther.user_id,
                )}&right=${encodeURIComponent(member.user_id)}` as Href,
              );
            } else {
              router.push({ pathname: '/(tabs)/room', params: { room: room.id } });
            }
          });
        }}
        onMessage={async (member) => {
          const threadId = await getOrCreateDirectThread(member.user_id, 'squad');
          setActiveMember(null);
          closeBrowserModalsThen(() => router.push(`/messages/${threadId}` as Href));
        }}
      />
    </Card>
  );
}

export interface TodayStickyBarV1Props {
  selectedDate: string;
  isToday: boolean;
  caloriesLeft: number | null;
  onPrevDay: () => void;
  onNextDay: () => void;
  onOpenDatePicker: () => void;
  onOpenCaloriesDetail: () => void;
}

export function TodayStickyBarV1({
  selectedDate,
  isToday,
  caloriesLeft,
  onPrevDay,
  onNextDay,
  onOpenDatePicker,
  onOpenCaloriesDetail,
}: TodayStickyBarV1Props): React.JSX.Element {
  return (
    <View style={styles.stickyBar} testID="today-sticky-date-bar">
      <View style={styles.stickyDateCluster}>
        <Pressable
          onPress={onPrevDay}
          accessibilityRole="button"
          accessibilityLabel={t('diary.previousDay')}
          style={styles.stickyArrowBtn}
          testID="sticky-prev-day"
        >
          <ChevronLeftIcon size={16} color={colors.textMid} />
        </Pressable>
        <Pressable
          onPress={onOpenDatePicker}
          accessibilityRole="button"
          accessibilityLabel={selectedDate}
          style={styles.stickyDateLabel}
        >
          <Text variant="label" color="textHi">
            {formatStickyDate(selectedDate, isToday)}
          </Text>
        </Pressable>
        <Pressable
          onPress={onNextDay}
          accessibilityRole="button"
          accessibilityLabel={t('diary.nextDay')}
          style={styles.stickyArrowBtn}
          testID="sticky-next-day"
        >
          <ChevronRightIcon size={16} color={colors.textMid} />
        </Pressable>
      </View>

      {caloriesLeft != null ? (
        <Pressable
          onPress={onOpenCaloriesDetail}
          accessibilityRole="button"
          style={styles.kcalChip}
        >
          <View style={styles.kcalDot} />
          <Text variant="meta" color="textHi" tabular style={styles.boldInline}>
            {`${Math.abs(Math.round(caloriesLeft)).toLocaleString(getLocale())} ${t(
              caloriesLeft < 0 ? 'homeV1.kcalOver' : 'homeV1.kcalLeft',
            )}`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export interface TodayMealRowV1Props {
  section: MealSection;
  summary: DiarySectionSummary;
  suggested: boolean;
  onPress: () => void;
  onAdd: () => void;
}

function mealIcon(section: MealSection) {
  switch (section) {
    case 'breakfast':
      return <SunIcon size={20} color={colors.textMid} />;
    case 'lunch':
      return <BowlIcon size={20} color={colors.textMid} />;
    case 'dinner':
      return <MoonIcon size={20} color={colors.textMid} />;
    case 'snacks':
    default:
      return <View style={styles.snackCircleIcon} />;
  }
}

function emptyMealSubtitle(section: MealSection, suggested: boolean): string {
  if (!suggested) return t('homeV1.nothingYet');
  switch (section) {
    case 'breakfast':
      return t('homeV1.breakfastUsualHint');
    case 'lunch':
      return t('homeV1.lunchUsualHint');
    case 'dinner':
      return t('homeV1.dinnerUsualHint');
    case 'snacks':
    default:
      return t('homeV1.snacksUsualHint');
  }
}

export function TodayMealRowV1({
  section,
  summary,
  suggested,
  onPress,
  onAdd,
}: TodayMealRowV1Props): React.JSX.Element {
  const sectionLabel = t(`diary.sections.${section}` as Parameters<typeof t>[0]);
  const summaryNames =
    summary.entries.length > 0
      ? summary.entries
          .slice(0, 2)
          .map((e) => e.food_name)
          .join(' · ')
      : emptyMealSubtitle(section, suggested);

  return (
    <Card
      onPress={onPress}
      style={styles.mealCard}
      testID={`card-section-${section}`}
      accessibilityLabel={sectionLabel}
    >
      <View style={styles.mealTile44}>{mealIcon(section)}</View>
      <View style={styles.mealBody}>
        <Text variant="rowTitle" color="textHi">
          {sectionLabel}
        </Text>
        <Text variant="meta" color="textLo">
          {summaryNames}
        </Text>
      </View>
      {summary.calories > 0 ? (
        <View style={styles.mealKcalWrap}>
          <Text variant="label" color="textHi" tabular>
            {Math.round(summary.calories).toLocaleString(getLocale())}
          </Text>
          <Text variant="micro" color="textLo">
            {` ${t('homeV1.kcalUnit')}`}
          </Text>
        </View>
      ) : null}
      <AddButton
        filled={suggested}
        size={36}
        onPress={(e) => {
          e.stopPropagation();
          onAdd();
        }}
        accessibilityLabel={t('repairs.addFood', { section: sectionLabel })}
        testID={`btn-add-food-${section}`}
      />
    </Card>
  );
}

export function TodayFastingCardV1(): React.JSX.Element | null {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const {
    settings,
    activeSession,
    computedState,
    gating,
    hasPaidAccess,
    loading,
    startFast,
    endFast,
  } = useFasting({ userId });

  const [timerOpen, setTimerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  if (loading || (!activeSession && (!settings.enabled || !gating.canAccess || !hasPaidAccess))) {
    return null;
  }

  const isFasting = Boolean(activeSession && computedState.isActive);
  const elapsedHours = Math.floor(computedState.elapsedMinutes / 60);
  const elapsedMinutes = computedState.elapsedMinutes % 60;
  const remainingHours = Math.floor(computedState.remainingMinutes / 60);
  const remainingMinutes = computedState.remainingMinutes % 60;
  const protocolLabel = settings.protocol.toUpperCase();

  const subtitle = isFasting
    ? computedState.isCompleted
      ? t('homeV1.fastingTargetReached', { protocol: protocolLabel })
      : t('homeV1.fastingEndsIn', {
          protocol: protocolLabel,
          hours: remainingHours,
          minutes: remainingMinutes,
        })
    : t('homeV1.fastingReadyWindow', {
        protocol: protocolLabel,
        time: settings.eating_window_end || '20:00',
      });

  const handleToggle = async () => {
    try {
      setBusy(true);
      if (isFasting) {
        await endFast();
      } else {
        await startFast();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card onPress={() => setTimerOpen(true)} style={styles.fastingCard} testID="fasting-card">
        <Ring
          progress={isFasting ? Math.min(1, computedState.progressPercentage / 100) : 0}
          size={42}
          strokeWidth={4}
          color={colors.apricot}
          trackColor={colors.s3}
        />
        <View style={styles.flexOne}>
          <Text variant="rowTitle" color="textHi" tabular>
            {isFasting
              ? t('homeV1.fastingElapsedInline', {
                  hours: elapsedHours,
                  minutes: elapsedMinutes,
                })
              : t('homeV1.fastingReadyInline')}
          </Text>
          <Text variant="meta" color="textLo">
            {subtitle}
          </Text>
        </View>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            if (isFasting) setConfirmEnd(true);
            else void handleToggle();
          }}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t(isFasting ? 'homeV1.endFast' : 'homeV1.startFast')}
          style={({ pressed }) => [styles.fastActionPill, pressed ? styles.pressedTile : null]}
          testID="button-fasting-card-action"
        >
          <Text variant="label" color="textHi">
            {t(isFasting ? 'homeV1.endFast' : 'homeV1.startFast')}
          </Text>
        </Pressable>
      </Card>

      <Modal
        visible={confirmEnd}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmEnd(false)}
      >
        <View style={styles.confirmScrim}>
          <Card variant="hero" style={styles.confirmDialog}>
            <Text variant="titleS" color="textHi">
              {t('fasting.endFast')}
            </Text>
            <Text variant="body" color="textMid">
              {t('homeRefresh.fastingRemaining', {
                hours: remainingHours,
                minutes: remainingMinutes,
              })}
            </Text>
            <View style={styles.confirmActions}>
              <Pressable onPress={() => setConfirmEnd(false)} style={styles.confirmSecondary}>
                <Text variant="label" color="textMid">
                  {t('common.cancel')}
                </Text>
              </Pressable>
              <PrimaryButton
                title={t('homeV1.endFast')}
                compact
                onPress={() => {
                  setConfirmEnd(false);
                  void handleToggle();
                }}
              />
            </View>
          </Card>
        </View>
      </Modal>

      <FastingTimerModal visible={timerOpen} onClose={() => setTimerOpen(false)} userId={userId} />
    </>
  );
}

export function TodayWorkoutCardV1({
  localDate,
  hasWorkout,
  onSaved,
}: {
  localDate: string;
  hasWorkout: boolean;
  onSaved: () => void;
}): React.JSX.Element | null {
  const { user } = useAuth();
  const userId = user?.id;
  const router = useRouter();
  const [plan, setPlan] = useState<WorkoutPlanView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [loggerOpen, setLoggerOpen] = useState(false);

  const loadPlan = useCallback(async (uid: string, signal: { active: boolean }) => {
    setLoading(true);
    setError(false);
    try {
      let next = await getWorkoutPlan(uid);
      if (!next || (!next.id && next.days.length === 0)) {
        try {
          const { workoutRedesignService } = await import('@/services/workoutRedesignService');
          const activeRedesign = await workoutRedesignService.fetchActivePlan();
          if (activeRedesign && activeRedesign.days.length > 0) {
            next = {
              id: 'ai-plan',
              user_id: uid,
              name: activeRedesign.name,
              full_access: true,
              needs_initial: false,
              days: activeRedesign.days.map((d) => ({
                day: Math.max(0, d.weekday - 1),
                is_rest: d.is_rest,
                title: d.name,
                minutes: d.about_minutes || 45,
                exercises: d.exercises.map((ex) => ({
                  id: ex.id,
                  name: ex.name,
                  sets: ex.target_sets,
                  reps: ex.target_reps,
                })),
              })),
            } as unknown as WorkoutPlanView;
          }
        } catch {
          // Non-fatal in lightweight test environments without Supabase/NativeModules
        }
      }
      if (signal.active) setPlan(next);
    } catch {
      if (signal.active) setError(true);
    } finally {
      if (signal.active) setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setLoading(false);
        return;
      }
      const signal = { active: true };
      void loadPlan(userId, signal);
      const unsubscribe = workoutEvents.subscribe(() => {
        if (signal.active) void loadPlan(userId, signal);
      });
      return () => {
        signal.active = false;
        unsubscribe();
      };
    }, [userId, loadPlan]),
  );

  if (!userId || loading) return null;
  if (error) {
    return (
      <Card style={styles.workoutCard}>
        <Pressable
          onPress={() => {
            if (userId) void loadPlan(userId, { active: true });
          }}
          testID="home-routine-retry"
        >
          <Text variant="meta" color="danger">
            {`${t('homeRefresh.routineError')} · ${t('common.retry')}`}
          </Text>
        </Pressable>
      </Card>
    );
  }
  if (!plan || (!plan.id && !plan.needs_initial)) return null;
  const day = plan.days.find((item) => item.day === weeklyPlanDayIndex(localDate));
  if (day && !day.exercises.length) return null;

  return (
    <>
      <Card style={styles.workoutCard} testID="home-scheduled-workout">
        <View style={styles.mealTile44}>
          <DumbbellIcon size={20} color={colors.textMid} />
        </View>
        <View style={styles.flexOne}>
          <Text variant="micro" color="textLo" style={styles.workoutEyebrow}>
            {t('homeV1.todaysWorkout')}
          </Text>
          <Text variant="rowTitle" color="textHi">
            {day?.title ?? t('homeRefresh.scheduledRoutine')}
          </Text>
          {day ? (
            <Text variant="meta" color="textLo" tabular>
              {t('homeV1.workoutMeta', {
                minutes: day.minutes,
                count: day.exercises.length,
              })}
            </Text>
          ) : null}
        </View>

        {day || plan.full_access ? (
          <PrimaryButton
            compact
            title={t(hasWorkout ? 'homeV1.workoutLogged' : 'homeV1.workoutStart')}
            onPress={() => setLoggerOpen(true)}
            testID="home-start-scheduled-workout"
          />
        ) : (
          <PrimaryButton
            compact
            title={t('squadDesign.unlock')}
            onPress={() => router.push('/paywall')}
            testID="home-scheduled-workout-upgrade"
          />
        )}
      </Card>

      {loggerOpen ? (
        <WorkoutHubModal
          visible
          defaultDate={localDate}
          onClose={() => setLoggerOpen(false)}
          onSaved={() => {
            setLoggerOpen(false);
            onSaved();
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  boldInline: {
    fontFamily: fonts.bold,
  },
  pressedTile: {
    backgroundColor: colors.s3,
  },
  headerBlock: {
    gap: space.xs,
    marginBottom: space.lg,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTopRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  searchCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upgradePill: {
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    backgroundColor: colors.s1,
    borderRadius: radius.full,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 1,
  },
  proBadgeTrigger: {
    borderRadius: radius.full,
  },
  pressedOpacity: {
    opacity: 0.78,
  },
  upgradeText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  greetingText: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  profileButton: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.full,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: 38,
  },
  coinDot: {
    width: 14,
    height: 14,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinInnerDot: {
    width: 4,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
  },
  coinText: {
    fontSize: 13,
  },
  apricotPressedBg: {
    backgroundColor: colors.apricotPressed,
  },
  heroCard: {
    gap: space.lg,
    marginBottom: space.lg,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pencilCircle: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryTouch: {
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
  },
  heroSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  ringValue: {
    fontSize: 32,
    lineHeight: 34,
  },
  macroCol: {
    flex: 1,
    gap: space.md,
  },
  macroItem: {
    gap: space.xs + 2,
  },
  macroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.xs,
  },
  linearTrack: {
    height: 5,
    borderRadius: radius.bar,
    backgroundColor: colors.s3,
    overflow: 'hidden',
  },
  linearFill: {
    height: '100%',
    borderRadius: radius.bar,
  },
  miniTilesRow: {
    flexDirection: 'row',
    gap: space.md,
  },
  miniTile: {
    flex: 1,
    gap: space.sm,
  },
  innerTileCard: {
    backgroundColor: colors.s2,
    borderRadius: radius.chip,
    paddingVertical: space.md,
    paddingHorizontal: space.optical14,
  },
  miniValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
  },
  waterTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28,
  },
  stepsLockedSheetContent: {
    gap: space.md,
    paddingBottom: space.md,
  },
  stepsLockedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  squadMascotWrap: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squadMascotDim: {
    opacity: 0.45,
  },
  waterQuickAdd: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squadCard: {
    gap: space.md,
    marginBottom: space.xl,
  },
  transferNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.apricot,
    borderRadius: radius.chip,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    minHeight: 44,
  },
  squadTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  squadTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
  },
  squadName: {
    flexShrink: 1,
  },
  squadRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  squadSlide: {
    flexShrink: 0,
  },
  squadSlideContent: {
    gap: space.md,
  },
  squadDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingTop: space.sm,
  },
  squadDotTouch: {
    padding: space.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squadDot: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.hairlineLit,
  },
  squadDotActive: {
    width: 18,
    backgroundColor: colors.apricot,
  },
  squadRingsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingVertical: space.xs,
  },
  memberCol: {
    alignItems: 'center',
    gap: space.xs + 2,
  },
  memberPct: {
    fontSize: 12,
  },
  squadDivider: {
    height: borders.width,
    backgroundColor: colors.s2,
  },
  squadFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 24,
  },
  activityInitial: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.textHi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.md,
    backgroundColor: colors.bg0,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.s2,
  },
  stickyDateCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  stickyArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyDateLabel: {
    paddingHorizontal: space.xs,
    minHeight: 32,
    justifyContent: 'center',
  },
  kcalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.full,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
  },
  kcalDot: {
    width: 7,
    height: 7,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
  },
  mealCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.optical14,
    paddingHorizontal: space.lg,
  },
  mealTile44: {
    width: 44,
    height: 44,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealBody: {
    flex: 1,
    gap: 2,
  },
  mealKcalWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  snackCircleIcon: {
    width: 14,
    height: 14,
    borderRadius: radius.full,
    borderWidth: 1.8,
    borderColor: colors.textMid,
  },
  fastingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  fastActionPill: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    borderRadius: radius.full,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    minHeight: 38,
    justifyContent: 'center',
  },
  confirmScrim: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    paddingHorizontal: layout.screenPaddingX,
  },
  confirmDialog: {
    gap: space.md,
  },
  confirmActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.md,
    marginTop: space.sm,
  },
  confirmSecondary: {
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  workoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  workoutEyebrow: {
    letterSpacing: 1.2,
  },
  coachCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.optical14,
    paddingHorizontal: space.lg,
  },
  coachIconTile: {
    width: 40,
    height: 40,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySkeletonWrap: {
    gap: space.md,
  },
  skeletonMacroRow: {
    gap: 6,
  },
  skeletonBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  skeletonTilesRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  skeletonSquadHeader: {
    gap: 6,
  },
});

export interface TodayCoachCardV1Props {
  isPro: boolean;
  onPress: () => void;
}

export function TodayCoachCardV1({ isPro, onPress }: TodayCoachCardV1Props): React.JSX.Element {
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={t('homeV1.askCoachTitle')}
      style={styles.coachCard}
      testID="today-coach-card"
    >
      <View style={styles.coachIconTile}>
        <ChatBubbleIcon size={18} color={colors.apricot} />
      </View>

      <View style={styles.flexOne}>
        <Text variant="rowTitle" color="textHi">
          {t('homeV1.askCoachTitle')}
        </Text>
        <Text variant="meta" color="textLo">
          {t('homeV1.askCoachSubtitle')}
        </Text>
      </View>

      {isPro ? (
        <ChevronRightIcon size={18} color={colors.textLo} />
      ) : (
        <Badge variant="pro" label={t('onboardingV1.paywallColPro')} />
      )}
    </Card>
  );
}
