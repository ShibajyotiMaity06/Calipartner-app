import React, { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type AppCommandAction,
  type InsightFocus,
  evaluateTrialDayProgress,
  foodFromEntrySnapshot,
  getLocalDateString,
  getMealSectionForTime,
  type FoodEntry,
  type MealSection,
  type SoftPromptVariant,
} from '@calipartner/core';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  Text as V1Text,
  borders as v1Borders,
  colors as v1Colors,
  layout as v1Layout,
  radius as v1Radius,
  space as v1Space,
} from '@calipartner/ui/v1';
import { CaloriesDetailSheet } from '@/components/diary/CaloriesDetailSheet';
import { CopyMealModal } from '@/components/diary/CopyMealModal';
import { DatePickerSheet } from '@/components/diary/DatePickerSheet';
import { FoodLogModal } from '@/components/diary/FoodLogModal';
import { MealDetailSheet } from '@/components/diary/MealDetailSheet';
import { QuantityModal } from '@/components/diary/QuantityModal';
import { QuickNoteModal } from '@/components/diary/QuickNoteModal';
import { RepeatYesterdayMeals } from '@/components/diary/RepeatYesterdayMeals';
import { CoachLockedSheetV1 } from '@/components/coach/CoachLockedSheetV1';
import { CommandInsightModalV1 } from '@/components/home/CommandInsightModalV1';
import { HomeCommandBarV1 } from '@/components/home/HomeCommandBarV1';
import { HomeSoftPromptCardV1 } from '@/components/home/SoftPromptV1';
import { SearchEverythingModal } from '@/components/home/SearchEverythingModal';
import { WorkoutHubModal } from '@/components/workouts/WorkoutHubModal';
import type { WorkoutV1InitialScreen } from '@/components/workouts/v1/WorkoutV1Container';
import { PaywallModal } from '@/components/rooms/PaywallModal';
import { TrialEndingSheetV1 } from '@/components/rooms/SquadTrialModalsV1';
import { getSupabase } from '@/lib/supabase';
import {
  dismissTrialEndingUntilTomorrow,
  evaluateUserSoftPrompt,
  hasDismissedTrialEndingToday,
  recordSoftPromptDismissed,
} from '@/services/softPromptService';
import {
  TodayDayCardV1,
  TodayHeaderV1,
  TodayMealRowV1,
  TodaySquadCardV1,
  TodayStickyBarV1,
  TodayWorkoutCardV1,
} from '@/components/home/TodayV1Components';
import { MonthlyPlanCheckIn } from '@/components/profile/MonthlyPlanCheckIn';
import { TrackingPreferencesSheet } from '@/components/rooms/TrackingPreferencesSheet';
import { CustomWaterModal } from '@/components/trackers/CustomWaterModal';
import { TrackerTargetsPromptModal } from '@/components/trackers/TrackerTargetsPromptModal';
import { WaterAlarmModal } from '@/components/trackers/WaterAlarmModal';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
// CaliCash hidden from UI for now (keep code commented out)
// import { useCaliCash } from '@/hooks/useCaliCash';
import { useDiary } from '@/hooks/useDiary';
import { useDeleteEntry, useEditEntry } from '@/hooks/useFoodEntries';
import { useRooms } from '@/hooks/useRooms';
import { useSteps } from '@/hooks/useSteps';
import { useSubscription } from '@/hooks/useSubscription';
import { useTargets } from '@/hooks/useTargets';
import { useTrackingPreferences } from '@/hooks/useTrackingPreferences';
import { useWater } from '@/hooks/useWater';
import { useWorkouts } from '@/hooks/useWorkouts';
import { t } from '@/i18n';
import { diaryEvents } from '@/services/diaryEvents';

const MEAL_SECTIONS: MealSection[] = ['breakfast', 'lunch', 'dinner', 'snacks'];
const STICKY_SCROLL_THRESHOLD = 200;

function formatMealsDatePill(isoDate: string, isToday: boolean): string {
  if (isToday) return t('homeV1.todayLabel');
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(parsed);
  const day = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(parsed);
  const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(parsed);
  return `${weekday}, ${day} ${month}`;
}

export default function TodayScreen() {
  const router = useRouter();
  const { workoutProgram } = useLocalSearchParams<{ workoutProgram?: string }>();
  const linkedProgram =
    typeof workoutProgram === 'string' && /^[a-z0-9-]{1,80}$/.test(workoutProgram)
      ? workoutProgram
      : undefined;
  const insets = useSafeAreaInsets();
  const tracking = useTrackingPreferences();
  const [editingTracking, setEditingTracking] = useState(false);
  const [targetPrompt, setTargetPrompt] = useState<{ steps: boolean; water: boolean } | null>(null);
  const { user, profile } = useAuth();
  // CaliCash hidden from UI for now (keep code commented out)
  // const { totalBalance: coinBalance } = useCaliCash();
  const { currentTier, hasActiveAccess, isTrial } = useSubscription();
  const {
    currentGoalProfile,
    loading: targetsLoading,
    error: targetsError,
    refresh: refreshTargets,
    updateDailyGoals,
  } = useTargets();
  const {
    rooms,
    loading: roomsLoading,
    error: roomsError,
    refresh: refreshRooms,
  } = useRooms(user?.id);

  const todayDate = getLocalDateString(
    new Date(),
    profile?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  const [selectedDate, setSelectedDate] = useState(todayDate);

  const { daySummary, loading: diaryLoading, error: diaryError, refresh } = useDiary(selectedDate);
  const { editEntry } = useEditEntry();
  const { deleteEntry } = useDeleteEntry();

  const {
    steps,
    goalSteps,
    permissionStatus: stepsPermissionStatus,
    loading: stepsLoading,
    error: stepsError,
    refresh: refreshSteps,
  } = useSteps(selectedDate);
  const water = useWater(selectedDate);
  const workouts = useWorkouts(selectedDate);
  const refreshWater = water.refresh;
  const refreshWorkouts = workouts.refresh;

  const [pullRefreshing, setPullRefreshing] = useState(false);

  const handlePullRefresh = useCallback(
    async (isPullGesture = false) => {
      if (isPullGesture) setPullRefreshing(true);
      try {
        await Promise.all([
          refresh(),
          refreshSteps(),
          refreshRooms(),
          refreshWater(),
          refreshWorkouts(),
        ]);
      } finally {
        if (isPullGesture) setPullRefreshing(false);
      }
    },
    [refresh, refreshSteps, refreshRooms, refreshWater, refreshWorkouts],
  );

  useEffect(() => {
    return diaryEvents.subscribe(() => {
      void handlePullRefresh();
    });
  }, [handlePullRefresh]);

  const [activeLogSection, setActiveLogSection] = useState<MealSection | null>(null);
  const [inspectingSection, setInspectingSection] = useState<MealSection | null>(null);
  const [showCaloriesDetail, setShowCaloriesDetail] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showWaterModal, setShowWaterModal] = useState(false);
  const [showWaterAlarmModal, setShowWaterAlarmModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FoodEntry | null>(null);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [coachLockedOpen, setCoachLockedOpen] = useState(false);
  const [coachPaywallOpen, setCoachPaywallOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchWorkoutOpen, setSearchWorkoutOpen] = useState(false);
  const [commandWorkoutOptions, setCommandWorkoutOptions] = useState<{
    initialScreen?: WorkoutV1InitialScreen;
    initialHistoryDate?: string;
  }>({});
  const [commandQuickNoteText, setCommandQuickNoteText] = useState<string | null>(null);
  const [insightState, setInsightState] = useState<{
    startDate: string;
    endDate: string;
    focus: InsightFocus;
  } | null>(null);
  const [copyModalState, setCopyModalState] = useState<{
    visible: boolean;
    mode: 'meal' | 'day';
    section?: MealSection;
  }>({ visible: false, mode: 'day' });

  const handleShiftDate = (days: number) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().slice(0, 10));
  };

  const isToday = selectedDate === todayDate;
  const [now, setNow] = useState(() => new Date());
  const currentSuggestedMeal = getMealSectionForTime(now, profile?.timezone);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(new Date());
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, []);

  const [guestName, setGuestName] = useState<string | null>(null);
  useEffect(() => {
    async function loadGuestName() {
      try {
        const db = await getDb();
        const row = await db.getFirstAsync<{ payload: string }>(
          `SELECT payload FROM guest_entries WHERE id = 'guest_profile' LIMIT 1`,
        );
        if (row?.payload) {
          const parsed = JSON.parse(row.payload);
          if (parsed.nickname) setGuestName(parsed.nickname);
        }
      } catch {
        // ignore
      }
    }
    if (!profile?.nickname) {
      void loadGuestName();
    }
  }, [profile?.nickname]);

  const targetCalories = currentGoalProfile?.daily_calorie_target ?? null;
  const targetProtein = currentGoalProfile?.protein_grams ?? null;
  const effectiveGoalSteps = currentGoalProfile?.step_goal ?? goalSteps;

  const [homeVisible, setHomeVisible] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setHomeVisible(true);
      setNow(new Date());
      void refreshRooms();
      return () => setHomeVisible(false);
    }, [refreshRooms]),
  );

  const userName = profile?.nickname || guestName || profile?.username || t('homeRefresh.friend');
  const isPro = currentTier === 'pro' && hasActiveAccess && !isTrial;
  const caloriesLeft = targetCalories != null ? targetCalories - daySummary.totals.calories : null;
  const localMealsCount = Object.values(daySummary.sections).reduce(
    (sum, section) => sum + section.entries.length,
    0,
  );
  const hasActiveSquad = rooms.some((room) => room.state === 'active');
  const hostedTrialRoom = rooms.find((room) => room.role === 'host' && room.host_on_trial);
  const hostedTrialProgress = hostedTrialRoom
    ? evaluateTrialDayProgress(
        hostedTrialRoom.host_trial_started_at,
        hostedTrialRoom.host_trial_ends_at,
      )
    : null;

  const [softPromptVariant, setSoftPromptVariant] = useState<SoftPromptVariant | null>(null);
  const [showTrialEndingSheet, setShowTrialEndingSheet] = useState(false);

  useEffect(() => {
    if (!homeVisible || !user?.id) return;
    let cancelled = false;
    void evaluateUserSoftPrompt({
      client: getSupabase(),
      userId: user.id,
      isOnTrial: isTrial,
      isPaidProOrPlus: hasActiveAccess && !isTrial,
      hasActiveSquad,
      localMealsCount,
    }).then(({ variant }) => {
      if (!cancelled) {
        setSoftPromptVariant(variant);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [homeVisible, user?.id, isTrial, hasActiveAccess, hasActiveSquad, localMealsCount]);

  useEffect(() => {
    if (
      !homeVisible ||
      !user?.id ||
      !hostedTrialRoom ||
      !hostedTrialProgress?.shouldPromptEndingSoon
    ) {
      setShowTrialEndingSheet(false);
      return;
    }
    let cancelled = false;
    void hasDismissedTrialEndingToday(user.id, hostedTrialRoom.id).then((dismissed) => {
      if (!cancelled && !dismissed) {
        setShowTrialEndingSheet(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [homeVisible, user?.id, hostedTrialRoom, hostedTrialProgress?.shouldPromptEndingSoon]);

  const handleExecuteCommand = useCallback(
    (command: AppCommandAction) => {
      switch (command.action) {
        case 'show_insight':
          setInsightState({
            startDate: command.start_date,
            endDate: command.end_date,
            focus: command.focus,
          });
          return;
        case 'open_workouts':
          setCommandWorkoutOptions({
            initialScreen: command.date
              ? 'history'
              : command.view === 'today'
                ? 'start'
                : (command.view ?? 'start'),
            initialHistoryDate: command.date,
          });
          setSearchWorkoutOpen(true);
          return;
        case 'open_diary':
          setSelectedDate(command.date ?? todayDate);
          if (command.meal_section) setInspectingSection(command.meal_section);
          return;
        case 'open_progress': {
          const qp = new URLSearchParams();
          if (command.tab) qp.set('tab', command.tab);
          if (command.range) qp.set('range', command.range);
          const qs = qp.toString();
          router.push((qs ? `/(tabs)/progress?${qs}` : '/(tabs)/progress') as Href);
          return;
        }
        case 'open_squad':
          router.push((command.tab ? `/(tabs)/room?tab=${command.tab}` : '/(tabs)/room') as Href);
          return;
        case 'open_chat':
          router.push((command.tab ? `/(tabs)/chat?tab=${command.tab}` : '/(tabs)/chat') as Href);
          return;
        case 'open_coach':
          if (isPro) router.push('/coach' as Href);
          else setCoachLockedOpen(true);
          return;
        case 'ask_coach':
          if (isPro) {
            router.push({ pathname: '/coach', params: { prompt: command.prompt } } as Href);
          } else {
            setCoachLockedOpen(true);
          }
          return;
        case 'open_profile':
          router.push('/(tabs)/me' as Href);
          return;
        case 'open_settings':
          router.push('/settings' as Href);
          return;
        case 'open_water':
          setShowWaterModal(true);
          return;
        case 'open_weight':
          router.push('/(tabs)/progress?tab=weight' as Href);
          return;
        case 'open_recipes':
          router.push('/recipes' as Href);
          return;
        case 'open_weekly_plan':
          router.push('/weekly-plan' as Href);
          return;
        case 'open_paywall':
          router.push('/paywall' as Href);
          return;
        case 'open_log_sheet':
          router.push('/(tabs)/log' as Href);
          return;
        case 'open_search':
          setSearchOpen(true);
          return;
        case 'log_note':
          setCommandQuickNoteText(command.note_text);
          return;
        case 'unknown':
          return;
      }
    },
    [isPro, router, todayDate],
  );

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y >= STICKY_SCROLL_THRESHOLD;
    setScrolledPastHero((prev) => (prev === next ? prev : next));
  };

  return (
    <View style={styles.rootContainer}>
      {editingTracking && (
        <TrackingPreferencesSheet
          enabled={tracking.enabled}
          onClose={() => setEditingTracking(false)}
          onSave={async (nextEnabled) => {
            const addedSteps = !tracking.enabled.steps && nextEnabled.steps;
            const addedWater = !tracking.enabled.water && nextEnabled.water;
            await tracking.save(nextEnabled);
            if (addedSteps || addedWater) {
              setTargetPrompt({ steps: addedSteps, water: addedWater });
            }
          }}
        />
      )}

      {targetPrompt ? (
        <TrackerTargetsPromptModal
          visible
          showSteps={targetPrompt.steps}
          showWater={targetPrompt.water}
          initialStepGoal={currentGoalProfile?.step_goal ?? 8000}
          initialWaterMlGoal={currentGoalProfile?.water_ml_goal ?? 2500}
          onSave={async (nextSteps, nextWater) => {
            await updateDailyGoals(
              targetPrompt.steps ? nextSteps : (currentGoalProfile?.step_goal ?? 8000),
              targetPrompt.water ? nextWater : (currentGoalProfile?.water_ml_goal ?? 2500),
            );
            await refreshTargets();
          }}
          onClose={() => setTargetPrompt(null)}
        />
      ) : null}

      {scrolledPastHero ? (
        <View style={[styles.stickyOverlay, { paddingTop: insets.top }]}>
          <TodayStickyBarV1
            selectedDate={selectedDate}
            isToday={isToday}
            caloriesLeft={caloriesLeft}
            onPrevDay={() => handleShiftDate(-1)}
            onNextDay={() => handleShiftDate(1)}
            onOpenDatePicker={() => setShowDatePicker(true)}
            onOpenCaloriesDetail={() => setShowCaloriesDetail(true)}
          />
        </View>
      ) : null}

      <ScrollView
        testID="screen-today"
        style={styles.rootScroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + v1Space.md,
            paddingBottom: v1Space.max * 3 + insets.bottom,
          },
        ]}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={() => void handlePullRefresh(true)}
            tintColor={v1Colors.apricot}
          />
        }
      >
        <MonthlyPlanCheckIn />

        <TodayHeaderV1
          selectedDate={selectedDate}
          userName={userName}
          isPro={isPro}
          // CaliCash hidden from UI for now
          // coinBalance={coinBalance}
          onSearchPress={() => setSearchOpen(true)}
          onUpgradePress={() => router.push((isPro ? '/(tabs)/me' : '/paywall') as Href)}
          onProfilePress={() => router.push('/(tabs)/me' as Href)}
        />

        {softPromptVariant ? (
          <HomeSoftPromptCardV1
            variant={softPromptVariant}
            onStartTrial={() =>
              router.push({
                pathname: '/(tabs)/room',
                params: { action: 'create', returnTo: 'home' },
              } as Href)
            }
            onHaveCode={() =>
              router.push({
                pathname: '/(tabs)/room',
                params: { action: 'join', returnTo: 'home' },
              } as Href)
            }
            onDismiss={() => {
              const dismissed = softPromptVariant;
              setSoftPromptVariant(null);
              if (user?.id) {
                void recordSoftPromptDismissed(user.id, dismissed);
              }
            }}
          />
        ) : null}

        <HomeCommandBarV1
          todayDate={todayDate}
          onOpenQuickNote={(prefill) => setCommandQuickNoteText(prefill)}
          onExecuteCommand={(command) => handleExecuteCommand(command)}
        />

        <TodayDayCardV1
          eatenCalories={daySummary.totals.calories}
          targetCalories={targetCalories}
          protein={{ value: daySummary.totals.protein, target: targetProtein }}
          carbs={{
            value: daySummary.totals.carbs,
            target: currentGoalProfile?.carb_grams ?? null,
          }}
          fat={{ value: daySummary.totals.fat, target: currentGoalProfile?.fat_grams ?? null }}
          steps={{
            value: steps,
            target: effectiveGoalSteps,
            loading: stepsLoading,
            error: Boolean(stepsError),
          }}
          stepsLocked={Platform.OS === 'web' || stepsPermissionStatus === 'unavailable'}
          water={{
            valueMl: water.totalMl,
            targetMl: currentGoalProfile?.water_ml_goal ?? null,
            loading: water.loading,
            error: water.error,
          }}
          trackingEnabled={tracking.enabled}
          loading={diaryLoading || targetsLoading || tracking.loading}
          error={Boolean(diaryError || targetsError || tracking.error)}
          errorMessage={
            diaryError === 'FOOD_ENERGY_UNAVAILABLE' ? t('fixNovember.energyMissing') : undefined
          }
          onRetry={() => {
            void refresh();
            void refreshTargets();
            void tracking.refresh();
            void refreshSteps();
            void refreshWater();
            void refreshWorkouts();
          }}
          onOpenDetail={() => setShowCaloriesDetail(true)}
          onEditTracking={
            tracking.loading || tracking.error ? undefined : () => setEditingTracking(true)
          }
          onQuickAddWater={() => water.addWater(250)}
          onOpenWater={() => setShowWaterModal(true)}
        />

        <TodaySquadCardV1
          rooms={rooms}
          loading={roomsLoading}
          error={roomsError}
          visible={homeVisible}
          onRetry={() => void refreshRooms()}
        />

        <View style={styles.mealsSectionBlock}>
          <View style={styles.mealsHeaderRow}>
            <V1Text variant="titleM" color="textHi">
              {t('homeV1.mealsHeading')}
            </V1Text>

            <View style={styles.mealsDateCluster}>
              <Pressable
                onPress={() => handleShiftDate(-1)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('diary.previousDay')}
                style={({ pressed }) => [
                  styles.dateArrowBtn,
                  pressed ? styles.pressedSurface : null,
                ]}
                testID="btn-prev-day"
              >
                <ChevronLeftIcon size={15} color={v1Colors.textMid} />
              </Pressable>

              <Pressable
                onPress={() => setShowDatePicker(true)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Selected date ${selectedDate}`}
                style={({ pressed }) => [
                  styles.dateCenterBtn,
                  pressed ? styles.pressedSurface : null,
                ]}
                testID="btn-open-date-picker"
              >
                <V1Text variant="label" color="textHi">
                  {formatMealsDatePill(selectedDate, isToday)}
                </V1Text>
              </Pressable>

              <Pressable
                onPress={() => handleShiftDate(1)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('diary.nextDay')}
                style={({ pressed }) => [
                  styles.dateArrowBtn,
                  pressed ? styles.pressedSurface : null,
                ]}
                testID="btn-next-day"
              >
                <ChevronRightIcon size={15} color={v1Colors.textMid} />
              </Pressable>
            </View>
          </View>

          <View style={styles.mealsContainer} testID="meals-section">
            {MEAL_SECTIONS.map((sec) => (
              <TodayMealRowV1
                key={sec}
                section={sec}
                summary={daySummary.sections[sec]}
                suggested={currentSuggestedMeal === sec}
                onPress={() => setInspectingSection(sec)}
                onAdd={() => setActiveLogSection(sec)}
              />
            ))}
            <RepeatYesterdayMeals
              key={selectedDate}
              localDate={selectedDate}
              variant="v1"
              remainingCalories={caloriesLeft}
            />
          </View>
        </View>

        {isToday && !workouts.loading && !workouts.error ? (
          <TodayWorkoutCardV1
            localDate={todayDate}
            hasWorkout={workouts.workouts.length > 0}
            onSaved={() => void refreshWorkouts()}
          />
        ) : null}
      </ScrollView>

      {activeLogSection ? (
        <FoodLogModal
          visible={Boolean(activeLogSection)}
          defaultSection={activeLogSection}
          localDate={selectedDate}
          onClose={() => setActiveLogSection(null)}
          onLogged={() => {
            void refresh();
          }}
        />
      ) : null}

      <CustomWaterModal
        visible={showWaterModal}
        totalMl={water.totalMl}
        goalMl={currentGoalProfile?.water_ml_goal ?? water.goalMl}
        logs={water.logs}
        onClose={() => {
          setShowWaterModal(false);
          void refreshWater();
        }}
        onSave={async (amountMl) => {
          await water.addWater(amountMl);
        }}
        onUndo={async () => {
          await water.undoLast();
        }}
        onOpenReminders={() => {
          setShowWaterModal(false);
          setShowWaterAlarmModal(true);
        }}
      />

      <WaterAlarmModal
        visible={showWaterAlarmModal}
        onClose={() => {
          setShowWaterAlarmModal(false);
          void refreshWater();
        }}
        selectedDate={selectedDate}
      />

      <DatePickerSheet
        visible={showDatePicker}
        selectedDate={selectedDate}
        onSelectDate={(date) => {
          setSelectedDate(date);
          setShowDatePicker(false);
        }}
        onClose={() => setShowDatePicker(false)}
      />

      <CaloriesDetailSheet
        visible={showCaloriesDetail}
        eatenCalories={daySummary.totals.calories}
        targetCalories={targetCalories}
        proteinGrams={daySummary.totals.protein}
        carbGrams={daySummary.totals.carbs}
        fatGrams={daySummary.totals.fat}
        fiberGrams={daySummary.totals.fiber}
        sugarGrams={daySummary.totals.sugar}
        sodiumMg={daySummary.totals.sodium_mg}
        entries={Object.values(daySummary.sections).flatMap((section) => section.entries)}
        targetProtein={targetProtein}
        targetCarbs={currentGoalProfile?.carb_grams ?? null}
        targetFat={currentGoalProfile?.fat_grams ?? null}
        onClose={() => setShowCaloriesDetail(false)}
      />

      {inspectingSection ? (
        <MealDetailSheet
          visible={Boolean(inspectingSection)}
          section={inspectingSection}
          summary={daySummary.sections[inspectingSection]}
          onClose={() => setInspectingSection(null)}
          onAddFood={() => {
            const sec = inspectingSection;
            setInspectingSection(null);
            setActiveLogSection(sec);
          }}
          onEditEntry={(entry) => {
            setInspectingSection(null);
            setEditingEntry(entry);
          }}
          onDeleteEntry={async (id) => {
            await deleteEntry(id);
            void refresh();
          }}
          onCopyMeal={(s) => setCopyModalState({ visible: true, mode: 'meal', section: s })}
        />
      ) : null}

      {editingEntry ? (
        <QuantityModal
          visible={Boolean(editingEntry)}
          food={foodFromEntrySnapshot(editingEntry)}
          initialEntry={editingEntry}
          defaultSection={editingEntry.meal_section}
          macroTargets={{
            protein: targetProtein,
            carbs: currentGoalProfile?.carb_grams ?? null,
            fat: currentGoalProfile?.fat_grams ?? null,
          }}
          onClose={() => setEditingEntry(null)}
          onSave={async (data) => {
            const saved = await editEntry(
              editingEntry.id,
              {
                quantity: data.quantity,
                unit: data.unit,
                meal_section: data.mealSection,
                ...data.nutrientOverrides,
              },
              data.food,
            );
            if (!saved) throw new Error(t('common.errorBody'));
            setEditingEntry(null);
            void refresh();
          }}
        />
      ) : null}

      <CopyMealModal
        visible={copyModalState.visible}
        mode={copyModalState.mode}
        sourceSection={copyModalState.section}
        sourceDate={selectedDate}
        onClose={() => setCopyModalState({ visible: false, mode: 'day' })}
        onSuccess={() => {
          setCopyModalState({ visible: false, mode: 'day' });
          void refresh();
        }}
      />

      <CoachLockedSheetV1
        visible={coachLockedOpen}
        onClose={() => setCoachLockedOpen(false)}
        onSeeAllPlans={() => setCoachPaywallOpen(true)}
        onUnlocked={() => {
          setCoachLockedOpen(false);
          router.push('/coach' as Href);
        }}
      />

      <SearchEverythingModal
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        isPro={isPro}
        onLogWater={async () => {
          await water.addWater(250);
          await refreshWater();
        }}
        onOpenWorkouts={() => setSearchWorkoutOpen(true)}
        onOpenCoach={() => {
          if (isPro) {
            router.push('/coach' as Href);
          } else {
            setCoachLockedOpen(true);
          }
        }}
        onOpenFoodSearch={() => setActiveLogSection(currentSuggestedMeal)}
      />

      {searchWorkoutOpen || linkedProgram ? (
        <WorkoutHubModal
          visible
          initialProgramId={linkedProgram}
          initialScreen={commandWorkoutOptions.initialScreen}
          initialHistoryDate={commandWorkoutOptions.initialHistoryDate}
          defaultDate={commandWorkoutOptions.initialHistoryDate ?? selectedDate}
          onClose={() => {
            if (linkedProgram) router.setParams({ workoutProgram: '' });
            setCommandWorkoutOptions({});
            setSearchWorkoutOpen(false);
            void refreshWorkouts();
          }}
          onSaved={() => {
            void refreshWorkouts();
          }}
        />
      ) : null}

      {commandQuickNoteText !== null ? (
        <QuickNoteModal
          visible
          defaultSection={currentSuggestedMeal}
          localDate={selectedDate}
          initialText={commandQuickNoteText}
          onClose={() => setCommandQuickNoteText(null)}
          onLogged={() => {
            void handlePullRefresh();
          }}
        />
      ) : null}

      {insightState ? (
        <CommandInsightModalV1
          visible
          startDate={insightState.startDate}
          endDate={insightState.endDate}
          todayDate={todayDate}
          focus={insightState.focus}
          targets={{
            calories: targetCalories,
            protein: targetProtein,
            carbs: currentGoalProfile?.carb_grams ?? null,
            fat: currentGoalProfile?.fat_grams ?? null,
            waterMl: currentGoalProfile?.water_ml_goal ?? null,
            steps: effectiveGoalSteps ?? null,
          }}
          onClose={() => setInsightState(null)}
          onJumpToHomeDate={(isoDate) => setSelectedDate(isoDate)}
          onOpenWorkoutsDate={(isoDate) => {
            setCommandWorkoutOptions({ initialScreen: 'history', initialHistoryDate: isoDate });
            setSearchWorkoutOpen(true);
          }}
          onAskCoach={(prompt) => {
            if (isPro) {
              router.push({ pathname: '/coach', params: { prompt } } as Href);
            } else {
              setCoachLockedOpen(true);
            }
          }}
        />
      ) : null}

      <PaywallModal
        visible={coachPaywallOpen && !isPro}
        preselectedTier="pro"
        context="coach"
        onClose={() => setCoachPaywallOpen(false)}
        onSuccess={() => {
          setCoachPaywallOpen(false);
          router.push('/coach' as Href);
        }}
      />

      {showTrialEndingSheet && hostedTrialRoom && hostedTrialProgress ? (
        <TrialEndingSheetV1
          visible
          roomName={hostedTrialRoom.name}
          memberCount={hostedTrialRoom.member_count}
          endsAtIso={hostedTrialProgress.endsAtIso}
          daysRemaining={hostedTrialProgress.daysRemaining}
          isOwner
          onGoPro={() => {
            setShowTrialEndingSheet(false);
            router.push('/paywall' as Href);
          }}
          onTransfer={() => {
            setShowTrialEndingSheet(false);
            router.push(`/(tabs)/room?room=${encodeURIComponent(hostedTrialRoom.id)}` as Href);
          }}
          onRemindTomorrow={() => {
            if (user?.id) {
              void dismissTrialEndingUntilTomorrow(user.id, hostedTrialRoom.id);
            }
            setShowTrialEndingSheet(false);
          }}
          onClose={() => setShowTrialEndingSheet(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: v1Colors.bg0,
  },
  rootScroll: {
    flex: 1,
    backgroundColor: v1Colors.bg0,
  },
  scrollContent: {
    paddingHorizontal: v1Layout.screenPaddingX,
    gap: v1Space.lg,
  },
  stickyOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    backgroundColor: v1Colors.bg0,
  },
  mealsSectionBlock: {
    gap: v1Space.md,
  },
  mealsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: v1Space.md,
  },
  mealsDateCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: v1Space.xs,
  },
  dateArrowBtn: {
    width: 34,
    height: 34,
    borderRadius: v1Radius.full,
    backgroundColor: v1Colors.s1,
    borderWidth: v1Borders.width,
    borderColor: v1Colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCenterBtn: {
    minHeight: 34,
    paddingHorizontal: v1Space.sm,
    justifyContent: 'center',
  },
  pressedSurface: {
    backgroundColor: v1Colors.s2,
  },
  loadingBox: {
    padding: v1Space.lg,
    alignItems: 'center',
  },
  mealsContainer: {
    gap: v1Space.sm + 2,
  },
});
