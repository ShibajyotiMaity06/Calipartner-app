import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import {
  Card,
  ChartBarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DropletIcon,
  DumbbellIcon,
  FlameIcon,
  LockIcon,
  MoreDotsIcon,
  PulseIcon,
  Text,
  UtensilsIcon,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { PartnerProfileDashboard } from '@/components/rooms/PartnerProfileDashboard';
import { SquadMemberControls } from '@/components/rooms/SquadMemberControls';
import { SquadVisibilityModal } from '@/components/rooms/SquadVisibilityModal';
import { useRoomActions } from '@/hooks/useRoomActions';
import { useSquadToday } from '@/hooks/useSquad';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { SquadPersonPanel } from '@/components/rooms/SquadPersonPanel';
import { getSupabase } from '@/lib/supabase';
import {
  getPartnerProfileDashboard,
  type PartnerProfileDashboardData,
} from '@/services/partnerProfileService';
import {
  fetchPartnerWorkoutDay,
  type PartnerWorkoutDayData,
} from '@/services/squadRedesignService';
import { memberName } from '@/components/rooms/SquadViews';

function goalBadge(goal: string | null | undefined, rateKg: number | null | undefined): string {
  const base =
    goal === 'cut'
      ? 'Cutting'
      : goal === 'bulk'
        ? 'Bulking'
        : goal === 'maintain'
          ? 'Maintaining'
          : 'Squad Member';
  if (rateKg && rateKg > 0 && (goal === 'cut' || goal === 'bulk')) {
    return `${base} · ${rateKg} kg/wk`;
  }
  return base;
}

export default function SquadPersonScreen() {
  const params = useLocalSearchParams<{ room: string; member: string; date?: string }>();
  const router = useRouter();
  const { localDate: today } = useCurrentLocalDate();
  const date = params.date || today;
  const [visible, setVisible] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [showFullSummary, setShowFullSummary] = useState(false);
  const [dashboard, setDashboard] = useState<PartnerProfileDashboardData | null>(null);
  const [workoutDay, setWorkoutDay] = useState<PartnerWorkoutDayData | null>(null);
  const [dashboardError, setDashboardError] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setVisible(true);
      return () => setVisible(false);
    }, []),
  );

  const squad = useSquadToday(params.room ?? null, visible);
  const actions = useRoomActions(params.room ?? null);
  const host = squad.data?.members.some((m) => m.is_self && m.role === 'host');
  const person = squad.data?.members.find((member) => member.user_id === params.member);

  const loadData = useCallback(async () => {
    if (!params.room || !params.member || !visible) return;
    try {
      const [dash, wday] = await Promise.all([
        getPartnerProfileDashboard(params.room, params.member, date),
        fetchPartnerWorkoutDay(params.room, params.member, date).catch(() => null),
      ]);
      setDashboard(dash);
      setWorkoutDay(wday);
      setDashboardError(false);
    } catch {
      setDashboardError(true);
    }
  }, [params.room, params.member, visible, date]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!params.room || !params.member || !visible) return;
    let channel: ReturnType<ReturnType<typeof getSupabase>['channel']> | null = null;
    try {
      channel = getSupabase()
        .channel(`partner-profile:${params.room}:${params.member}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'partner_sync_signals',
            filter: `user_id=eq.${params.member}`,
          },
          () => {
            if (AppState.currentState === 'active') void loadData();
          },
        )
        .subscribe();
    } catch {
      // Realtime optional fallback
    }
    return () => {
      if (channel)
        void getSupabase()
          .removeChannel(channel)
          .catch(() => {});
    };
  }, [params.room, params.member, visible, loadData]);

  const back = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: '/(tabs)/room', params: { room: params.room } });

  const refresh = async () => {
    setPullRefreshing(true);
    try {
      await Promise.all([squad.refresh(), loadData()]);
    } finally {
      setPullRefreshing(false);
    }
  };

  const displayName = person ? memberName(person) : dashboard?.profile.nickname || 'Partner';
  const initial = displayName.slice(0, 1).toUpperCase();
  const nut = dashboard?.dashboard.nutrition ?? null;
  const steps = dashboard?.dashboard.steps ?? null;
  const water = dashboard?.dashboard.water ?? null;

  const openHistory = () => {
    const q = new URLSearchParams();
    if (params.room) q.set('room', params.room);
    if (params.member) q.set('member', params.member);
    q.set('name', displayName);
    router.push(`/squad/history?${q.toString()}` as Href);
  };

  const openWorkouts = () => {
    const q = new URLSearchParams();
    if (params.room) q.set('room', params.room);
    if (params.member) q.set('member', params.member);
    q.set('date', date);
    q.set('name', displayName);
    router.push(`/squad/workouts?${q.toString()}` as Href);
  };

  const openFoodLog = () => {
    const q = new URLSearchParams();
    if (params.room) q.set('room', params.room);
    if (params.member) q.set('member', params.member);
    q.set('date', date);
    router.push(`/squad/history/food?${q.toString()}` as Href);
  };

  return (
    <SafeAreaView style={styles.root} testID="screen-squad-person">
      <View style={styles.header}>
        <Pressable
          onPress={back}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="person-back"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>
        <Text variant="titleS" color="textHi" style={styles.headerTitle} numberOfLines={1}>
          {displayName}
        </Text>
        <Pressable
          onPress={() => setPrivacyOpen(true)}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Partner privacy settings"
          testID="btn-partner-privacy-menu"
        >
          <MoreDotsIcon size={20} color={colors.textHi} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.apricot}
          />
        }
      >
        {/* Identity & preserved cutting/bulking info (no green dot!) */}
        <Card style={styles.identityCard}>
          <View style={styles.avatar}>
            <Text variant="title" color="onBrand" style={styles.avatarText}>
              {initial}
            </Text>
          </View>
          <View style={styles.identityText}>
            <Text variant="titleS" color="textHi" style={styles.nameText}>
              {displayName}
            </Text>
            <Text variant="meta" color="apricot">
              {goalBadge(
                dashboard?.profile.goal ?? person?.goal,
                dashboard?.profile.weekly_rate_kg,
              )}
            </Text>
            <View style={styles.hwRow}>
              {dashboard?.profile.height_cm != null ? (
                <Text variant="micro" color="textLo" tabular>
                  {`${dashboard.profile.height_cm} cm`}
                </Text>
              ) : null}
              {dashboard?.profile.current_weight_kg != null ? (
                <Text variant="micro" color="textLo" tabular>
                  {`${Number(dashboard.profile.current_weight_kg).toFixed(1)} kg`}
                </Text>
              ) : null}
            </View>
          </View>
        </Card>

        {/* Segmented pill: Today | History */}
        <View style={styles.segmented}>
          <View style={[styles.segPill, styles.segActive]}>
            <Text variant="label" color="onBrand">
              Today
            </Text>
          </View>
          <Pressable
            onPress={openHistory}
            style={styles.segPill}
            accessibilityRole="button"
            accessibilityLabel="Partner history"
            testID="btn-partner-history-tab"
          >
            <Text variant="label" color="textMid">
              History
            </Text>
          </Pressable>
        </View>

        {/* Bento Metric Grid (real Supabase data, lock icon when hidden) */}
        {dashboard ? (
          <>
            <View style={styles.bentoRow}>
              <Card style={styles.bentoTile}>
                <View style={styles.tileTop}>
                  <PulseIcon size={16} color={colors.apricot} />
                  <Text variant="micro" color="textLo">
                    Steps
                  </Text>
                </View>
                {steps ? (
                  <Text variant="titleS" color="textHi" tabular>
                    {Math.round(steps.count).toLocaleString()}
                  </Text>
                ) : (
                  <LockIcon size={16} color={colors.textLo} />
                )}
              </Card>

              <Card style={styles.bentoTile}>
                <View style={styles.tileTop}>
                  <DumbbellIcon size={16} color={colors.apricot} />
                  <Text variant="micro" color="textLo">
                    Workout
                  </Text>
                </View>
                {dashboard.permissions.share_logged_workouts ? (
                  <Text variant="titleS" color="textHi" tabular>
                    {workoutDay && !workoutDay.hidden
                      ? workoutDay.total_count > 0
                        ? `${workoutDay.completed_count} / ${workoutDay.total_count}`
                        : `${workoutDay.completed_count}`
                      : '0'}
                  </Text>
                ) : (
                  <LockIcon size={16} color={colors.textLo} />
                )}
              </Card>

              <Card style={styles.bentoTile}>
                <View style={styles.tileTop}>
                  <FlameIcon size={16} color={colors.apricot} />
                  <Text variant="micro" color="textLo">
                    Calories
                  </Text>
                </View>
                {nut ? (
                  <Text variant="titleS" color="textHi" tabular>
                    {`${Math.round(nut.calories).toLocaleString()}`}
                  </Text>
                ) : (
                  <LockIcon size={16} color={colors.textLo} />
                )}
              </Card>
            </View>

            <View style={styles.bentoRow}>
              <Card style={[styles.bentoTile, styles.bentoWide]}>
                <View style={styles.tileTop}>
                  <UtensilsIcon size={16} color={colors.apricot} />
                  <Text variant="micro" color="textLo">
                    Macros
                  </Text>
                </View>
                {nut ? (
                  <Text variant="meta" color="textHi" tabular>
                    {`P ${Math.round(nut.protein)} g   C ${Math.round(nut.carbs)} g   F ${Math.round(nut.fat)} g`}
                  </Text>
                ) : (
                  <LockIcon size={16} color={colors.textLo} />
                )}
              </Card>

              <Card style={styles.bentoTile}>
                <View style={styles.tileTop}>
                  <DropletIcon size={16} color={colors.apricot} />
                  <Text variant="micro" color="textLo">
                    Water
                  </Text>
                </View>
                {water ? (
                  <Text variant="titleS" color="textHi" tabular>
                    {`${(water.ml / 1000).toFixed(1)} L`}
                  </Text>
                ) : (
                  <LockIcon size={16} color={colors.textLo} />
                )}
              </Card>
            </View>

            {/* 3 Primary Action Rows */}
            <Pressable
              onPress={openWorkouts}
              style={[styles.navRow, styles.navRowAccent]}
              accessibilityRole="button"
              testID="btn-partner-view-workouts"
            >
              <DumbbellIcon size={20} color={colors.apricot} />
              <Text variant="label" color="textHi" style={styles.navLabel}>
                View Today’s Workouts
              </Text>
              <ChevronRightIcon size={18} color={colors.apricot} />
            </Pressable>

            <Pressable
              onPress={openFoodLog}
              style={styles.navRow}
              accessibilityRole="button"
              testID="btn-partner-view-food"
            >
              <UtensilsIcon size={20} color={colors.apricot} />
              <Text variant="label" color="textHi" style={styles.navLabel}>
                View Food Log
              </Text>
              <ChevronRightIcon size={18} color={colors.textLo} />
            </Pressable>

            <Pressable
              onPress={() => setShowFullSummary((v) => !v)}
              style={styles.navRow}
              accessibilityRole="button"
              testID="btn-partner-view-summary"
            >
              <ChartBarIcon size={20} color={colors.apricot} />
              <Text variant="label" color="textHi" style={styles.navLabel}>
                {showFullSummary ? 'Hide Full Day Summary' : 'View Full Day Summary'}
              </Text>
              <ChevronRightIcon size={18} color={colors.textLo} />
            </Pressable>

            {showFullSummary ? <PartnerProfileDashboard data={dashboard} /> : null}
          </>
        ) : dashboardError && person ? (
          <SquadPersonPanel
            roomId={params.room}
            person={person}
            members={squad.data?.members ?? []}
            visible={visible}
          />
        ) : null}

        {visible && person ? (
          <SquadMemberControls
            roomId={params.room}
            person={person}
            onBlocked={back}
            onRemoveMember={
              host && !person.is_self && person.role !== 'host'
                ? async () => {
                    await actions.removeMember(person.user_id);
                    back();
                  }
                : undefined
            }
          />
        ) : null}
      </ScrollView>

      {params.room ? (
        <SquadVisibilityModal
          visible={privacyOpen}
          roomId={params.room}
          onClose={() => {
            setPrivacyOpen(false);
            void loadData();
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: fonts.bold },
  iconBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: layout.screenPaddingX, gap: space.md, paddingBottom: space.xxl },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.bold },
  identityText: { flex: 1, gap: 2 },
  nameText: { fontFamily: fonts.bold },
  hwRow: { flexDirection: 'row', gap: space.md, marginTop: 2 },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.s1,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: 4,
    gap: 4,
  },
  segPill: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segActive: {
    backgroundColor: colors.apricot,
  },
  bentoRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  bentoTile: {
    flex: 1,
    padding: space.md,
    gap: space.xs,
    minHeight: 78,
    justifyContent: 'space-between',
  },
  bentoWide: {
    flex: 1.8,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingHorizontal: space.lg,
    minHeight: 58,
  },
  navRowAccent: {
    borderColor: colors.apricot,
    backgroundColor: colors.s2,
  },
  navLabel: { flex: 1, fontFamily: fonts.semibold },
});
