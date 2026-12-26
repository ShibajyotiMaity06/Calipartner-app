import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Line, Polyline, Polygon, Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Card,
  ChevronLeftIcon,
  ChevronRightIcon,
  DumbbellIcon,
  LockIcon,
  Text,
  borders,
  colors,
  fonts,
  layout,
  macroColors,
  radius,
  space,
  weightChartColors,
} from '@calipartner/ui/v1';
import type { PartnerProfileDashboardData } from '@/services/partnerProfileService';

function pctOf(value: number, target: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((value / target) * 100)));
}

function formatGoalLabel(goal: string | null, rateKg: number | null): string {
  const base =
    goal === 'cut'
      ? 'Cutting'
      : goal === 'bulk'
        ? 'Bulking'
        : goal === 'maintain'
          ? 'Maintaining'
          : 'Goal not set';
  if (rateKg && rateKg > 0 && (goal === 'cut' || goal === 'bulk')) {
    return `${base} · ${rateKg} kg/week`;
  }
  return base;
}

function LockedNotice({ label }: { label: string }) {
  return (
    <View style={styles.lockedRow}>
      <LockIcon size={14} color={colors.textLo} />
      <Text variant="meta" color="textLo">
        {label} is hidden by privacy settings
      </Text>
    </View>
  );
}

function MiniProgressBar({
  label,
  valueText,
  percent,
  fillColor,
}: {
  label: string;
  valueText: string;
  percent: number;
  fillColor: string;
}) {
  return (
    <View style={styles.barBlock}>
      <View style={styles.barTop}>
        <Text variant="meta" color="textMid">
          {label}
        </Text>
        <Text variant="meta" color="textHi" tabular>
          {`${valueText} (${percent}%)`}
        </Text>
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${percent}%`, backgroundColor: fillColor }]} />
      </View>
    </View>
  );
}

function PartnerWeightGraph({
  starting,
  current,
  goal,
  history,
}: {
  starting: number | null;
  current: number | null;
  goal: number | null;
  history: { local_date: string; weight_kg: number }[];
}) {
  const pts = history.length > 0 ? history.map((h) => h.weight_kg) : [];
  const allVals = [...pts, starting, current, goal].filter(
    (v): v is number => v != null && Number.isFinite(v),
  );
  if (allVals.length === 0) {
    return (
      <Text variant="meta" color="textLo">
        No weight entries logged yet.
      </Text>
    );
  }
  const W = 300;
  const H = 120;
  const PAD = 14;
  const minV = Math.min(...allVals) - 1;
  const maxV = Math.max(...allVals) + 1;
  const span = Math.max(0.1, maxV - minV);
  const toY = (v: number) => PAD + ((maxV - v) / span) * (H - PAD * 2);
  const series = pts.length > 0 ? pts : [starting ?? current ?? allVals[0]!, current ?? allVals[0]!];
  const coords = series.map((v, idx) => {
    const x = series.length === 1 ? W / 2 : PAD + (idx / (series.length - 1)) * (W - PAD * 2);
    return { x, y: toY(v), v };
  });
  const lineStr = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const startY = starting != null ? toY(starting) : null;
  const currentY = current != null ? toY(current) : null;
  const goalY = goal != null ? toY(goal) : null;
  const progressing =
    starting != null &&
    current != null &&
    goal != null &&
    ((goal < starting && current < starting) || (goal > starting && current > starting));

  return (
    <View style={styles.graphWrap}>
      <View style={styles.weightStatsRow}>
        <View style={styles.weightStat}>
          <Text variant="micro" color="textLo">
            Starting
          </Text>
          <Text variant="label" color="textHi" tabular>
            {starting != null ? `${starting.toFixed(1)} kg` : '—'}
          </Text>
        </View>
        <View style={styles.weightStat}>
          <Text variant="micro" color="textLo">
            Current
          </Text>
          <Text variant="label" color="textHi" tabular>
            {current != null ? `${current.toFixed(1)} kg` : '—'}
          </Text>
        </View>
        <View style={styles.weightStat}>
          <Text variant="micro" color="textLo">
            Goal
          </Text>
          <Text variant="label" color="textHi" tabular>
            {goal != null ? `${goal.toFixed(1)} kg` : '—'}
          </Text>
        </View>
      </View>

      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {progressing && startY != null && currentY != null ? (
          <Polygon
            points={`${PAD},${startY} ${W - PAD},${startY} ${W - PAD},${currentY} ${PAD},${currentY}`}
            fill={weightChartColors.progressFill}
          />
        ) : null}
        {goalY != null ? (
          <Line
            x1={PAD}
            y1={goalY}
            x2={W - PAD}
            y2={goalY}
            stroke={weightChartColors.goalLine}
            strokeDasharray="4,4"
            strokeWidth={1.5}
          />
        ) : null}
        {coords.length > 1 ? (
          <Polyline
            points={lineStr}
            fill="none"
            stroke={weightChartColors.line}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {coords.map((p, idx) => (
          <Circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r={idx === coords.length - 1 ? 4.5 : 2.5}
            fill={
              idx === coords.length - 1 && progressing
                ? weightChartColors.progress
                : weightChartColors.line
            }
          />
        ))}
      </Svg>
    </View>
  );
}

export function PartnerProfileDashboard({
  data,
  testID = 'partner-profile-dashboard',
}: {
  data: PartnerProfileDashboardData;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const [foodModalOpen, setFoodModalOpen] = useState(false);
  const [workoutModalOpen, setWorkoutModalOpen] = useState(false);

  const nut = data.dashboard.nutrition;
  const steps = data.dashboard.steps;
  const water = data.dashboard.water;

  return (
    <View style={styles.root} testID={testID}>
      {/* A. Preserved cutting/bulking info */}
      <Card style={styles.card}>
        <Text variant="eyebrow" color="textLo">
          Goal
        </Text>
        <Text variant="titleS" color="textHi">
          {formatGoalLabel(data.profile.goal, data.profile.weekly_rate_kg)}
        </Text>
        <View style={styles.metaRow}>
          {data.profile.height_cm != null ? (
            <Text variant="meta" color="textMid" tabular>
              {`Height: ${data.profile.height_cm} cm`}
            </Text>
          ) : (
            <View style={styles.lockedInline}>
              <LockIcon size={12} color={colors.textLo} />
              <Text variant="meta" color="textLo">
                Height hidden
              </Text>
            </View>
          )}
          {data.profile.current_weight_kg != null ? (
            <Text variant="meta" color="textMid" tabular>
              {`Weight: ${Number(data.profile.current_weight_kg).toFixed(1)} kg`}
            </Text>
          ) : (
            <View style={styles.lockedInline}>
              <LockIcon size={12} color={colors.textLo} />
              <Text variant="meta" color="textLo">
                Weight hidden
              </Text>
            </View>
          )}
        </View>
      </Card>

      {/* B. Partner Homepage Dashboard */}
      <Card style={styles.card} testID="partner-homepage-card">
        <View style={styles.cardHeader}>
          <Text variant="eyebrow" color="textLo">
            Daily dashboard
          </Text>
          <Text variant="micro" color="textLo">
            {data.local_date}
          </Text>
        </View>

        {nut ? (
          <View style={styles.sectionStack}>
            <MiniProgressBar
              label="Calories"
              valueText={`${Math.round(nut.calories)} / ${Math.round(nut.calorie_target)} kcal`}
              percent={pctOf(nut.calories, nut.calorie_target)}
              fillColor={colors.apricot}
            />
            <MiniProgressBar
              label="Protein"
              valueText={`${Math.round(nut.protein)} / ${Math.round(nut.protein_target)} g`}
              percent={pctOf(nut.protein, nut.protein_target)}
              fillColor={macroColors.protein}
            />
            <MiniProgressBar
              label="Carbohydrates"
              valueText={`${Math.round(nut.carbs)} / ${Math.round(nut.carbs_target)} g`}
              percent={pctOf(nut.carbs, nut.carbs_target)}
              fillColor={macroColors.carbs}
            />
            <MiniProgressBar
              label="Fat"
              valueText={`${Math.round(nut.fat)} / ${Math.round(nut.fat_target)} g`}
              percent={pctOf(nut.fat, nut.fat_target)}
              fillColor={macroColors.fat}
            />
            {nut.fiber > 0 ? (
              <Text variant="meta" color="textMid" tabular>
                {`Fiber: ${nut.fiber.toFixed(1)} g`}
              </Text>
            ) : null}
          </View>
        ) : (
          <LockedNotice label="Nutrition macros" />
        )}

        <View style={styles.divider} />

        {steps ? (
          <MiniProgressBar
            label="Daily steps"
            valueText={`${Math.round(steps.count).toLocaleString()} / ${Math.round(steps.target).toLocaleString()} steps`}
            percent={pctOf(steps.count, steps.target)}
            fillColor={colors.apricot}
          />
        ) : (
          <LockedNotice label="Steps" />
        )}

        {water ? (
          <MiniProgressBar
            label="Water intake"
            valueText={`${Math.round(water.ml)} / ${Math.round(water.target_ml)} ml`}
            percent={pctOf(water.ml, water.target_ml)}
            fillColor={colors.apricotPressed}
          />
        ) : (
          <LockedNotice label="Water intake" />
        )}
      </Card>

      {/* C. Logged Food & Logged Workout detail cards */}
      <View style={styles.dualCards}>
        <Pressable
          style={styles.actionCard}
          onPress={() => setFoodModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Logged Food"
          testID="btn-partner-logged-food"
        >
          <Text variant="label" color="textHi">
            Logged Food
          </Text>
          {data.logged_food ? (
            <Text variant="meta" color="textMid" tabular>
              {`${data.logged_food.length} entries today`}
            </Text>
          ) : (
            <View style={styles.lockedInline}>
              <LockIcon size={12} color={colors.textLo} />
              <Text variant="micro" color="textLo">
                Hidden
              </Text>
            </View>
          )}
          <ChevronRightIcon size={16} color={colors.textLo} />
        </Pressable>

        <Pressable
          style={styles.actionCard}
          onPress={() => setWorkoutModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Logged Workout"
          testID="btn-partner-logged-workout"
        >
          <Text variant="label" color="textHi">
            Logged Workout
          </Text>
          {data.logged_workouts ? (
            <Text variant="meta" color="textMid" tabular>
              {`${data.logged_workouts.length} recent sessions`}
            </Text>
          ) : (
            <View style={styles.lockedInline}>
              <LockIcon size={12} color={colors.textLo} />
              <Text variant="micro" color="textLo">
                Hidden
              </Text>
            </View>
          )}
          <ChevronRightIcon size={16} color={colors.textLo} />
        </Pressable>
      </View>

      {/* E. Progress visibility sections */}
      <Card style={styles.card}>
        <Text variant="eyebrow" color="textLo">
          Weight progress
        </Text>
        {data.weight_progress ? (
          <PartnerWeightGraph
            starting={data.weight_progress.starting_weight_kg}
            current={data.weight_progress.current_weight_kg}
            goal={data.weight_progress.goal_weight_kg}
            history={data.weight_progress.history}
          />
        ) : (
          <LockedNotice label="Weight progress" />
        )}
      </Card>

      <Card style={styles.card}>
        <Text variant="eyebrow" color="textLo">
          Nutrition progress
        </Text>
        {data.nutrition_progress ? (
          data.nutrition_progress.length > 0 ? (
            <View style={styles.sectionStack}>
              {data.nutrition_progress.slice(-7).map((row) => (
                <View key={row.local_date} style={styles.trendRow}>
                  <Text variant="meta" color="textLo" tabular>
                    {row.local_date}
                  </Text>
                  <Text variant="meta" color="textHi" tabular>
                    {`${Math.round(row.calories)} kcal · P ${Math.round(row.protein)}g · C ${Math.round(row.carbs)}g · F ${Math.round(row.fat)}g`}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text variant="meta" color="textLo">
              No recent nutrition logs yet.
            </Text>
          )
        ) : (
          <LockedNotice label="Nutrition progress" />
        )}
      </Card>

      <Card style={styles.card}>
        <Text variant="eyebrow" color="textLo">
          Workout progress
        </Text>
        {data.workout_progress ? (
          <View style={styles.sectionStack}>
            <View style={styles.metaRow}>
              <DumbbellIcon size={14} color={colors.apricot} />
              <Text variant="meta" color="textHi" tabular>
                {`${data.workout_progress.workouts_last_30d} in last 30 days · ${data.workout_progress.total_workouts} total`}
              </Text>
            </View>
            {data.workout_progress.exercises.length > 0 ? (
              data.workout_progress.exercises.slice(0, 6).map((ex) => (
                <View key={ex.exercise_name} style={styles.trendRow}>
                  <Text variant="meta" color="textHi">
                    {ex.exercise_name}
                  </Text>
                  <Text variant="micro" color="textLo" tabular>
                    {`${ex.sessions}× · best ${ex.max_weight_kg != null ? `${ex.max_weight_kg} kg` : 'BW'}`}
                  </Text>
                </View>
              ))
            ) : (
              <Text variant="meta" color="textLo">
                No exercise history yet.
              </Text>
            )}
          </View>
        ) : (
          <LockedNotice label="Workout progress" />
        )}
      </Card>

      <Card style={styles.card}>
        <Text variant="eyebrow" color="textLo">
          Progress photos
        </Text>
        {data.progress_photos ? (
          <Text variant="meta" color="textLo">
            No shared cloud photos yet. Progress photos are currently stored on-device only.
          </Text>
        ) : (
          <LockedNotice label="Progress photos" />
        )}
      </Card>

      {/* Logged Food Modal */}
      <Modal
        visible={foodModalOpen}
        animationType="slide"
        onRequestClose={() => setFoodModalOpen(false)}
      >
        <View style={[styles.modalRoot, { paddingTop: Math.max(space.md, insets.top + 6) }]}>
          <View style={styles.modalHeader}>
            <Pressable
              onPress={() => setFoodModalOpen(false)}
              style={styles.modalBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <ChevronLeftIcon size={18} color={colors.textHi} />
            </Pressable>
            <Text variant="titleS" color="textHi">
              Logged Food
            </Text>
            <View style={styles.modalSpacer} />
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            {!data.logged_food ? (
              <LockedNotice label="Logged Food" />
            ) : data.logged_food.length === 0 ? (
              <Text variant="body" color="textLo">
                No food logged today.
              </Text>
            ) : (
              data.logged_food.map((item) => (
                <Card key={item.id} style={styles.detailItem}>
                  <View style={styles.cardHeader}>
                    <Text variant="label" color="textHi" style={styles.flexOne}>
                      {item.food_name}
                    </Text>
                    <Text variant="label" color="apricot" tabular>
                      {`${Math.round(item.calories)} kcal`}
                    </Text>
                  </View>
                  <Text variant="meta" color="textMid" tabular>
                    {`${item.quantity} ${item.unit} · ${item.meal_section}`}
                  </Text>
                  <Text variant="micro" color="textLo" tabular>
                    {`P ${Math.round(item.protein)}g · C ${Math.round(item.carbs)}g · F ${Math.round(item.fat)}g${item.fiber ? ` · Fiber ${Number(item.fiber).toFixed(1)}g` : ''}`}
                  </Text>
                  <Text variant="micro" color="textOff">
                    {`${item.local_date} · ${new Date(item.logged_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                  </Text>
                </Card>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Logged Workout Modal */}
      <Modal
        visible={workoutModalOpen}
        animationType="slide"
        onRequestClose={() => setWorkoutModalOpen(false)}
      >
        <View style={[styles.modalRoot, { paddingTop: Math.max(space.md, insets.top + 6) }]}>
          <View style={styles.modalHeader}>
            <Pressable
              onPress={() => setWorkoutModalOpen(false)}
              style={styles.modalBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <ChevronLeftIcon size={18} color={colors.textHi} />
            </Pressable>
            <Text variant="titleS" color="textHi">
              Logged Workouts
            </Text>
            <View style={styles.modalSpacer} />
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            {!data.logged_workouts ? (
              <LockedNotice label="Logged Workouts" />
            ) : data.logged_workouts.length === 0 ? (
              <Text variant="body" color="textLo">
                No workouts logged yet.
              </Text>
            ) : (
              data.logged_workouts.map((w) => (
                <Card key={w.id} style={styles.detailItem}>
                  <View style={styles.cardHeader}>
                    <Text variant="label" color="textHi" style={styles.flexOne}>
                      {w.name}
                    </Text>
                    <Text variant="micro" color="textLo" tabular>
                      {`${w.local_date} · ${w.duration_minutes} min`}
                    </Text>
                  </View>
                  {w.exercises.map((ex) => (
                    <View key={ex.id} style={styles.exerciseBlock}>
                      <Text variant="meta" color="apricot">
                        {ex.exercise_name}
                      </Text>
                      {ex.sets.map((s) => (
                        <Text key={s.set_number} variant="micro" color="textMid" tabular>
                          {`Set ${s.set_number}: ${s.weight_kg != null ? `${s.weight_kg} kg` : 'BW'} × ${s.reps ?? 0}${s.is_warmup ? ' (W)' : ''}${s.completed ? ' · done' : ''}`}
                        </Text>
                      ))}
                    </View>
                  ))}
                </Card>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: space.md,
  },
  flexOne: {
    flex: 1,
  },
  card: {
    padding: space.md,
    gap: space.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.md,
  },
  sectionStack: {
    gap: space.sm,
  },
  divider: {
    height: borders.width,
    backgroundColor: colors.hairline,
    marginVertical: space.xs,
  },
  barBlock: {
    gap: 4,
  },
  barTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  barTrack: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: radius.full,
  },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.xs,
  },
  lockedInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dualCards: {
    flexDirection: 'row',
    gap: space.sm,
  },
  actionCard: {
    flex: 1,
    minHeight: 72,
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.md,
    gap: 4,
    justifyContent: 'space-between',
  },
  graphWrap: {
    gap: space.sm,
  },
  weightStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  weightStat: {
    gap: 2,
  },
  trendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.sm,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.sm,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  modalBack: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSpacer: {
    width: layout.minTouchTarget,
  },
  modalContent: {
    padding: layout.screenPaddingX,
    gap: space.sm,
  },
  detailItem: {
    padding: space.md,
    gap: 4,
  },
  exerciseBlock: {
    marginTop: space.xs,
    gap: 2,
  },
});
