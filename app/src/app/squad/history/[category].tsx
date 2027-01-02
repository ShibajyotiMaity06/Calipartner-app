import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Card,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DropletIcon,
  FlameIcon,
  LockIcon,
  PulseIcon,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { SquadCalendarPickerModal } from '@/components/rooms/SquadCalendarPickerModal';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { useSquadToday } from '@/hooks/useSquad';
import {
  fetchSquadMemberHistory,
  formatShortDateLabel,
  shiftLocalDate,
  type FoodHistoryData,
  type FoodHistoryItem,
  type PartnerCompletedExercise,
  type PartnerWorkoutDayData,
  type SquadHistoryCategory,
  type StepsHistoryData,
  type WaterHistoryData,
} from '@/services/squadRedesignService';

function categoryTitle(cat: SquadHistoryCategory): string {
  switch (cat) {
    case 'steps':
      return 'Steps History';
    case 'workout':
      return 'Workout History';
    case 'food':
      return 'Food History';
    case 'water':
      return 'Water History';
  }
}

function formatLiters(ml: number): string {
  return `${(ml / 1000).toFixed(1)} L`;
}

function formatExSummary(ex: PartnerCompletedExercise): string {
  const sets = ex.sets_count || ex.sets.length;
  const reps = ex.reps_sample ?? ex.sets[0]?.reps ?? null;
  const wt = ex.weight_kg_sample ?? ex.sets[0]?.weight_kg ?? null;
  const parts = [`${sets} ${sets === 1 ? 'set' : 'sets'}`];
  if (reps != null && reps > 0) parts.push(`${reps} reps`);
  if (wt != null && wt > 0) parts.push(`${wt} kg`);
  return parts.join(' × ');
}

export default function SquadHistoryCategoryScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { localDate: today } = useCurrentLocalDate();
  const params = useLocalSearchParams<{
    category: string;
    room: string;
    member?: string;
    date?: string;
  }>();
  const category = (
    ['steps', 'workout', 'food', 'water'].includes(params.category) ? params.category : 'steps'
  ) as SquadHistoryCategory;
  const squad = useSquadToday(params.room ?? null, Boolean(params.room));
  const [selectedMemberId, setSelectedMemberId] = useState<string>(params.member || user?.id || '');
  const [date, setDate] = useState(params.date || today);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [data, setData] = useState<
    StepsHistoryData | PartnerWorkoutDayData | FoodHistoryData | WaterHistoryData | null
  >(null);
  const [foodDetail, setFoodDetail] = useState<FoodHistoryItem | null>(null);
  const [exDetail, setExDetail] = useState<PartnerCompletedExercise | null>(null);

  useEffect(() => {
    if (!selectedMemberId && user?.id) setSelectedMemberId(user.id);
  }, [selectedMemberId, user?.id]);

  const load = useCallback(async () => {
    if (!params.room || !selectedMemberId) return;
    try {
      const res = await fetchSquadMemberHistory<
        StepsHistoryData | PartnerWorkoutDayData | FoodHistoryData | WaterHistoryData
      >(params.room, selectedMemberId, category, date);
      setData(res);
      setError(false);
    } catch {
      setError(true);
    }
  }, [params.room, selectedMemberId, category, date]);

  useEffect(() => {
    void load();
  }, [load]);

  const members = squad.data?.members ?? [];

  return (
    <SafeAreaView style={styles.root} testID={`screen-squad-history-${category}`}>
      <View style={styles.header}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/room'))}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="history-category-back"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>
        <Text variant="titleS" color="textHi" style={styles.headerTitle}>
          {categoryTitle(category)}
        </Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={() => {
              setPullRefreshing(true);
              void load().finally(() => setPullRefreshing(false));
            }}
            tintColor={colors.apricot}
          />
        }
      >
        {/* Member selector pills for multi-member squads */}
        {members.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.memberStrip}
          >
            {members.map((m) => {
              const active = m.user_id === selectedMemberId;
              return (
                <Pressable
                  key={m.user_id}
                  onPress={() => setSelectedMemberId(m.user_id)}
                  style={[styles.memberPill, active ? styles.memberPillActive : null]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text variant="meta" color={active ? 'onBrand' : 'textMid'}>
                    {m.is_self ? 'You' : m.nickname || m.username}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Calendar button — closed by default, opens only when tapped */}
        <View style={styles.dateBar}>
          <Pressable
            onPress={() => setDate((d) => shiftLocalDate(d, -1))}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Previous day"
          >
            <ChevronLeftIcon size={18} color={colors.textHi} />
          </Pressable>
          <Pressable
            onPress={() => setCalendarOpen(true)}
            style={styles.calendarBtn}
            accessibilityRole="button"
            accessibilityLabel="Calendar"
            testID="history-calendar-btn"
          >
            <Text variant="label" color="textHi" tabular>
              {`Calendar · ${formatShortDateLabel(date)}`}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setDate((d) => shiftLocalDate(d, 1))}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Next day"
          >
            <ChevronRightIcon size={18} color={colors.textHi} />
          </Pressable>
        </View>

        {error ? (
          <Card style={styles.card}>
            <Text variant="body" color="danger">
              Could not load history for this date.
            </Text>
          </Card>
        ) : data?.hidden ? (
          <Card style={styles.card}>
            <View style={styles.lockedRow}>
              <LockIcon size={16} color={colors.textLo} />
              <Text variant="body" color="textLo">
                This history is hidden by privacy settings.
              </Text>
            </View>
          </Card>
        ) : category === 'steps' ? (
          (() => {
            const s = data as StepsHistoryData | null;
            const stepsVal = s?.steps ?? 0;
            const target = s?.target ?? 8000;
            const recent = s?.recent_days ?? [];
            return (
              <>
                <Card style={styles.heroCard}>
                  <View style={styles.heroRow}>
                    <PulseIcon size={24} color={colors.apricot} />
                    <Text variant="title" color="textHi" tabular>
                      {`${stepsVal.toLocaleString()} / ${target.toLocaleString()} steps`}
                    </Text>
                  </View>
                </Card>
                <View style={styles.listStack}>
                  {recent.length === 0 ? (
                    <Card style={styles.card}>
                      <Text variant="meta" color="textLo">
                        No past step records found.
                      </Text>
                    </Card>
                  ) : (
                    recent.map((row) => (
                      <Pressable
                        key={row.local_date}
                        onPress={() => setDate(row.local_date)}
                        style={styles.listRow}
                      >
                        <Text variant="label" color="textMid" tabular>
                          {formatShortDateLabel(row.local_date)}
                        </Text>
                        <Text variant="label" color="textHi" tabular>
                          {row.steps.toLocaleString()}
                        </Text>
                      </Pressable>
                    ))
                  )}
                </View>
              </>
            );
          })()
        ) : category === 'workout' ? (
          (() => {
            const w = data as PartnerWorkoutDayData | null;
            return (
              <>
                <Card style={styles.heroCard}>
                  <View style={styles.summaryTop}>
                    <Text variant="label" color="textHi">
                      Workouts Completed
                    </Text>
                    <Text variant="titleS" color="apricot" tabular>
                      {`${w?.completed_count ?? 0} / ${w?.total_count ?? 0}`}
                    </Text>
                  </View>
                </Card>
                {(w?.completed ?? []).map((ex, idx) => (
                  <Pressable
                    key={`${ex.workout_id}-${idx}`}
                    onPress={() => setExDetail(ex)}
                    style={styles.listRow}
                  >
                    <View style={styles.checkDone}>
                      <CheckIcon size={14} color={colors.onBrand} strokeWidth={2.8} />
                    </View>
                    <View style={styles.flexOne}>
                      <Text variant="label" color="textHi">
                        {ex.exercise_name}
                      </Text>
                      <Text variant="meta" color="textMid" tabular>
                        {formatExSummary(ex)}
                      </Text>
                    </View>
                    <ChevronRightIcon size={16} color={colors.textLo} />
                  </Pressable>
                ))}
                {(w?.pending ?? []).map((ex, idx) => (
                  <View key={`p-${idx}`} style={styles.listRow}>
                    <View style={styles.checkPending} />
                    <View style={styles.flexOne}>
                      <Text variant="label" color="textHi">
                        {ex.exercise_name}
                      </Text>
                      <Text variant="micro" color="textLo">
                        Incomplete
                      </Text>
                    </View>
                  </View>
                ))}
                {(w?.completed.length ?? 0) === 0 && (w?.pending.length ?? 0) === 0 ? (
                  <Card style={styles.card}>
                    <Text variant="meta" color="textLo">
                      No workouts logged for this date.
                    </Text>
                  </Card>
                ) : null}
              </>
            );
          })()
        ) : category === 'food' ? (
          (() => {
            const f = data as FoodHistoryData | null;
            const items = f?.items ?? [];
            return (
              <>
                <Card style={styles.heroCard}>
                  <View style={styles.heroRow}>
                    <FlameIcon size={22} color={colors.apricot} />
                    <Text variant="title" color="textHi" tabular>
                      {`${Math.round(f?.calories ?? 0).toLocaleString()} / ${Math.round(f?.calorie_target ?? 0).toLocaleString()} kcal`}
                    </Text>
                  </View>
                  <Text variant="meta" color="textMid" tabular>
                    {`Macros: P ${Math.round(f?.protein ?? 0)} g   C ${Math.round(f?.carbs ?? 0)} g   F ${Math.round(f?.fat ?? 0)} g`}
                  </Text>
                </Card>
                <Text variant="label" color="textHi">
                  {`Logged Foods (${items.length})`}
                </Text>
                {items.length === 0 ? (
                  <Card style={styles.card}>
                    <Text variant="meta" color="textLo">
                      No food entries logged for this date.
                    </Text>
                  </Card>
                ) : (
                  items.map((item) => (
                    <Pressable
                      key={item.id}
                      onPress={() => setFoodDetail(item)}
                      style={styles.listRow}
                    >
                      <View style={styles.flexOne}>
                        <Text variant="label" color="textHi">
                          {item.food_name}
                        </Text>
                        <Text variant="micro" color="textLo">
                          {`${item.meal_section} · ${item.quantity} ${item.unit}`}
                        </Text>
                      </View>
                      <Text variant="meta" color="apricot" tabular>
                        {`${Math.round(item.calories)} kcal`}
                      </Text>
                      <ChevronRightIcon size={16} color={colors.textLo} />
                    </Pressable>
                  ))
                )}
              </>
            );
          })()
        ) : (
          (() => {
            const wt = data as WaterHistoryData | null;
            const entries = wt?.entries ?? [];
            return (
              <>
                <Card style={styles.heroCard}>
                  <View style={styles.heroRow}>
                    <DropletIcon size={24} color={colors.apricot} />
                    <Text variant="title" color="textHi" tabular>
                      {`${formatLiters(wt?.total_ml ?? 0)} / ${formatLiters(wt?.target_ml ?? 2500)}`}
                    </Text>
                  </View>
                </Card>
                <Text variant="label" color="textHi">
                  Intake Log
                </Text>
                {entries.length === 0 ? (
                  <Card style={styles.card}>
                    <Text variant="meta" color="textLo">
                      No water entries logged for this date.
                    </Text>
                  </Card>
                ) : (
                  entries.map((e) => (
                    <View key={e.id} style={styles.listRow}>
                      <Text variant="label" color="textMid" tabular>
                        {new Date(e.logged_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </Text>
                      <Text variant="label" color="textHi" tabular>
                        {`${Math.round(e.amount_ml)} ml`}
                      </Text>
                    </View>
                  ))
                )}
              </>
            );
          })()
        )}
      </ScrollView>

      <SquadCalendarPickerModal
        visible={calendarOpen}
        selectedDate={date}
        onSelectDate={setDate}
        onClose={() => setCalendarOpen(false)}
      />

      {/* Food Entry Detail Modal */}
      <Modal
        visible={Boolean(foodDetail)}
        transparent
        animationType="fade"
        onRequestClose={() => setFoodDetail(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setFoodDetail(null)} />
          <Card style={styles.modalCard}>
            <Text variant="titleS" color="textHi">
              {foodDetail?.food_name}
            </Text>
            <Text variant="meta" color="textMid">
              {`${foodDetail?.quantity ?? 0} ${foodDetail?.unit ?? ''} · ${foodDetail?.meal_section ?? ''}`}
            </Text>
            <Text variant="body" color="apricot" tabular>
              {`${Math.round(foodDetail?.calories ?? 0)} kcal`}
            </Text>
            <Text variant="meta" color="textHi" tabular>
              {`Protein: ${foodDetail?.protein ?? 0} g · Carbs: ${foodDetail?.carbs ?? 0} g · Fat: ${foodDetail?.fat ?? 0} g`}
            </Text>
            <Pressable onPress={() => setFoodDetail(null)} style={styles.closeBtn}>
              <Text variant="label" color="onBrand">
                Close
              </Text>
            </Pressable>
          </Card>
        </View>
      </Modal>

      {/* Workout Exercise Set Detail Modal */}
      <Modal
        visible={Boolean(exDetail)}
        transparent
        animationType="fade"
        onRequestClose={() => setExDetail(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setExDetail(null)} />
          <Card style={styles.modalCard}>
            <Text variant="titleS" color="textHi">
              {exDetail?.exercise_name}
            </Text>
            {exDetail?.sets.map((s) => (
              <View key={s.set_number} style={styles.setRow}>
                <Text variant="meta" color="textMid" tabular>
                  {`Set ${s.set_number}${s.is_warmup ? ' (W)' : ''}`}
                </Text>
                <Text variant="meta" color="textHi" tabular>
                  {`${s.weight_kg != null ? `${s.weight_kg} kg` : 'BW'} × ${s.reps ?? 0} reps`}
                </Text>
              </View>
            ))}
            <Pressable onPress={() => setExDetail(null)} style={styles.closeBtn}>
              <Text variant="label" color="onBrand">
                Close
              </Text>
            </Pressable>
          </Card>
        </View>
      </Modal>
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
  spacer: { width: layout.minTouchTarget },
  content: { padding: layout.screenPaddingX, gap: space.md, paddingBottom: space.xxl },
  memberStrip: { gap: space.xs },
  memberPill: {
    paddingHorizontal: space.md,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  memberPillActive: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingHorizontal: space.xs,
  },
  calendarBtn: {
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  heroCard: { padding: space.lg, gap: space.sm },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  listStack: { gap: space.sm },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.md,
    minHeight: 58,
  },
  flexOne: { flex: 1, gap: 2 },
  checkDone: {
    width: 24,
    height: 24,
    borderRadius: radius.checkbox,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkPending: {
    width: 24,
    height: 24,
    borderRadius: radius.checkbox,
    borderWidth: 1.5,
    borderColor: colors.hairlineLit,
    backgroundColor: colors.s2,
  },
  card: { padding: space.md },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: layout.screenPaddingX,
  },
  modalCard: { width: '100%', maxWidth: 360, padding: space.lg, gap: space.sm },
  setRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space.xs,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  closeBtn: {
    marginTop: space.sm,
    backgroundColor: colors.apricot,
    borderRadius: radius.button,
    minHeight: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
