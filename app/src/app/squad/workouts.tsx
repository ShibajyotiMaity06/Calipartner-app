import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Card,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LockIcon,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { SquadCalendarPickerModal } from '@/components/rooms/SquadCalendarPickerModal';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import {
  fetchPartnerWorkoutDay,
  formatShortDateLabel,
  shiftLocalDate,
  type PartnerCompletedExercise,
  type PartnerWorkoutDayData,
} from '@/services/squadRedesignService';

function formatExerciseSummary(ex: PartnerCompletedExercise): string {
  const sets = ex.sets_count || ex.sets.length;
  const reps = ex.reps_sample ?? ex.sets[0]?.reps ?? null;
  const wt = ex.weight_kg_sample ?? ex.sets[0]?.weight_kg ?? null;
  const parts = [`${sets} ${sets === 1 ? 'set' : 'sets'}`];
  if (reps != null && reps > 0) parts.push(`${reps} reps`);
  if (wt != null && wt > 0) parts.push(`${wt} kg`);
  return parts.join(' × ');
}

export default function PartnerWorkoutsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    room: string;
    member: string;
    date?: string;
    name?: string;
  }>();
  const { localDate: today } = useCurrentLocalDate();
  const [date, setDate] = useState(params.date || today);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [data, setData] = useState<PartnerWorkoutDayData | null>(null);
  const [error, setError] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [selectedEx, setSelectedEx] = useState<PartnerCompletedExercise | null>(null);

  const load = useCallback(async () => {
    if (!params.room || !params.member) return;
    try {
      const res = await fetchPartnerWorkoutDay(params.room, params.member, date);
      setData(res);
      setError(false);
    } catch {
      setError(true);
    }
  }, [params.room, params.member, date]);

  useEffect(() => {
    void load();
  }, [load]);

  const titleName = data?.member_name || params.name || 'Partner';
  const total = data?.total_count ?? 0;
  const done = data?.completed_count ?? 0;
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;

  return (
    <SafeAreaView style={styles.root} testID="screen-partner-workouts">
      <View style={styles.header}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/room'))}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="partner-workouts-back"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>
        <Text variant="titleS" color="textHi" style={styles.headerTitle} numberOfLines={1}>
          {`${titleName} – Workouts`}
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
        <View style={styles.dateBar}>
          <Pressable
            onPress={() => setDate((d) => shiftLocalDate(d, -1))}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Previous day"
            testID="workout-day-prev"
          >
            <ChevronLeftIcon size={18} color={colors.textHi} />
          </Pressable>
          <Pressable
            onPress={() => setCalendarOpen(true)}
            style={styles.dateBtn}
            accessibilityRole="button"
            accessibilityLabel="Open calendar"
            testID="workout-day-calendar-btn"
          >
            <Text variant="label" color="textHi" tabular>
              {formatShortDateLabel(date)}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setDate((d) => shiftLocalDate(d, 1))}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Next day"
            testID="workout-day-next"
          >
            <ChevronRightIcon size={18} color={colors.textHi} />
          </Pressable>
        </View>

        {error ? (
          <Card style={styles.card}>
            <Text variant="body" color="danger">
              Could not load workout details.
            </Text>
          </Card>
        ) : data?.hidden ? (
          <Card style={styles.card}>
            <View style={styles.lockedRow}>
              <LockIcon size={16} color={colors.textLo} />
              <Text variant="body" color="textLo">
                Workouts are hidden by this partner’s privacy settings.
              </Text>
            </View>
          </Card>
        ) : (
          <>
            <Card style={styles.summaryCard}>
              <View style={styles.summaryTop}>
                <Text variant="label" color="textHi" tabular>
                  {`${done} of ${total} Workouts Completed`}
                </Text>
                <Text variant="label" color="apricot" tabular>
                  {`${pct}%`}
                </Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${pct}%` }]} />
              </View>
            </Card>

            <View style={styles.section}>
              <Text variant="label" color="textHi">
                {`Completed (${data?.completed.length ?? 0})`}
              </Text>
              {(data?.completed.length ?? 0) === 0 ? (
                <Card style={styles.emptyCard}>
                  <Text variant="meta" color="textLo">
                    No completed exercises logged for this date.
                  </Text>
                </Card>
              ) : (
                data!.completed.map((ex, idx) => (
                  <Pressable
                    key={`${ex.workout_id}-${ex.exercise_name}-${idx}`}
                    onPress={() => setSelectedEx(ex)}
                    style={styles.exerciseRow}
                    accessibilityRole="button"
                    accessibilityLabel={`${ex.exercise_name}, ${formatExerciseSummary(ex)}`}
                  >
                    <View style={styles.checkBoxDone}>
                      <CheckIcon size={14} color={colors.onBrand} strokeWidth={2.8} />
                    </View>
                    <View style={styles.exBody}>
                      <Text variant="label" color="textHi">
                        {ex.exercise_name}
                      </Text>
                      <Text variant="meta" color="textMid" tabular>
                        {formatExerciseSummary(ex)}
                      </Text>
                    </View>
                    <ChevronRightIcon size={16} color={colors.textLo} />
                  </Pressable>
                ))
              )}
            </View>

            <View style={styles.section}>
              <Text variant="label" color="textHi">
                {`Pending (${data?.pending.length ?? 0})`}
              </Text>
              {(data?.pending.length ?? 0) === 0 ? (
                <Card style={styles.emptyCard}>
                  <Text variant="meta" color="textLo">
                    No pending exercises for this date.
                  </Text>
                </Card>
              ) : (
                data!.pending.map((ex, idx) => (
                  <View key={`${ex.exercise_name}-${idx}`} style={styles.exerciseRow}>
                    <View style={styles.checkBoxPending} />
                    <View style={styles.exBody}>
                      <Text variant="label" color="textHi">
                        {ex.exercise_name}
                      </Text>
                      {ex.target_sets ? (
                        <Text variant="meta" color="textLo" tabular>
                          {`Target: ${ex.target_sets} sets${ex.target_reps ? ` × ${ex.target_reps} reps` : ''}${ex.target_weight_kg ? ` × ${ex.target_weight_kg} kg` : ''}`}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>

      <SquadCalendarPickerModal
        visible={calendarOpen}
        selectedDate={date}
        onSelectDate={setDate}
        onClose={() => setCalendarOpen(false)}
      />

      <Modal
        visible={Boolean(selectedEx)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedEx(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedEx(null)} />
          <Card style={styles.modalCard}>
            <Text variant="titleS" color="textHi">
              {selectedEx?.exercise_name}
            </Text>
            {selectedEx?.sets.map((s) => (
              <View key={s.set_number} style={styles.setRow}>
                <Text variant="meta" color="textMid" tabular>
                  {`Set ${s.set_number}${s.is_warmup ? ' (W)' : ''}`}
                </Text>
                <Text variant="meta" color="textHi" tabular>
                  {`${s.weight_kg != null ? `${s.weight_kg} kg` : 'BW'} × ${s.reps ?? 0} reps${s.completed ? ' · done' : ''}`}
                </Text>
              </View>
            ))}
            <Pressable
              onPress={() => setSelectedEx(null)}
              style={styles.closeBtn}
              accessibilityRole="button"
            >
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
  dateBtn: {
    paddingHorizontal: space.md,
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
  },
  card: { padding: space.md },
  summaryCard: { padding: space.md, gap: space.sm },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  track: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.apricot },
  section: { gap: space.sm },
  emptyCard: { padding: space.md },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.md,
    minHeight: 62,
  },
  checkBoxDone: {
    width: 24,
    height: 24,
    borderRadius: radius.checkbox,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxPending: {
    width: 24,
    height: 24,
    borderRadius: radius.checkbox,
    borderWidth: 1.5,
    borderColor: colors.hairlineLit,
    backgroundColor: colors.s2,
  },
  exBody: { flex: 1, gap: 2 },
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
