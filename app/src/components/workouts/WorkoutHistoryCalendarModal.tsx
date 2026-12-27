import { SafeAreaView } from 'react-native-safe-area-context';
import { visualPrimitives } from '@calipartner/ui/tokens';
import {
  DumbbellIcon,
  borders as v1Borders,
  colors as v1Colors,
  fonts as v1Fonts,
  radius as v1Radius,
  space as v1Space,
} from '@calipartner/ui/v1';
import { Button } from '@calipartner/ui';
import { SegmentedControl } from '@calipartner/ui';
import { NavigationIcon } from '@calipartner/ui';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Text } from '@calipartner/ui';
import { Ionicons } from '@expo/vector-icons';
import type { Workout, WorkoutWithDetails } from '@calipartner/core';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { getLocale, t } from '@/i18n';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { useWorkoutCalendar } from '@/hooks/useWorkoutCalendar';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { getWorkoutById, getWorkoutsForDate, getWorkoutsHistory } from '@/services/workoutService';
import { WorkoutDetailModal } from './WorkoutDetailModal';

function formatFriendlyWorkoutDate(isoDate: string, todayDate: string): string {
  if (isoDate === todayDate) return t('homeV1.todayLabel');
  const todayMs = Date.parse(`${todayDate}T12:00:00Z`);
  const itemMs = Date.parse(`${isoDate}T12:00:00Z`);
  if (Number.isFinite(todayMs) && Number.isFinite(itemMs)) {
    const diff = Math.round((todayMs - itemMs) / 86_400_000);
    if (diff === 1) return 'Yesterday';
  }
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat(getLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(d);
}

function formatMonthGroupTitle(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate.slice(0, 7);
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

interface WorkoutHistoryCalendarModalProps {
  visible: boolean;
  onClose: () => void;
  onWorkoutSelected?: (workout: WorkoutWithDetails) => void;
  initialDate?: string;
  testID?: string;
}

export function WorkoutHistoryCalendarModal({
  visible,
  onClose,
  onWorkoutSelected,
  initialDate,
  testID = 'workout-history-modal',
}: WorkoutHistoryCalendarModalProps) {
  const { user } = useAuth();
  const { localDate: todayDate } = useCurrentLocalDate();
  const userId = user?.id ?? 'guest-user';
  const validInitialDate =
    typeof initialDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)
      ? initialDate
      : undefined;

  const [activeTab, setActiveTab] = useState<'list' | 'calendar'>(
    validInitialDate ? 'calendar' : 'list',
  );

  // History list state
  const [historyLimit, setHistoryLimit] = useState(10);
  const [historyItems, setHistoryItems] = useState<Workout[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Calendar state
  const { localDate } = useCurrentLocalDate();
  const [currentMonthDate, setCurrentMonthDate] = useState(
    () => new Date(`${(validInitialDate ?? localDate).slice(0, 7)}-01T12:00:00Z`),
  );
  const year = currentMonthDate.getUTCFullYear();
  const month = currentMonthDate.getUTCMonth();
  const workouts = useWorkoutCalendar(visible && activeTab === 'calendar', year, month);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(
    validInitialDate ?? null,
  );
  const [dateWorkouts, setDateWorkouts] = useState<WorkoutWithDetails[]>([]);
  const [dateLoading, setDateLoading] = useState(false);

  // Detail Modal state
  const [selectedWorkoutDetail, setSelectedWorkoutDetail] = useState<WorkoutWithDetails | null>(
    null,
  );
  useBrowserModalBack(visible, onClose);

  // Load history list
  const loadHistory = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const db = await getDb();
      const list = await getWorkoutsHistory(db, userId, historyLimit + 1, 0);
      setHistoryItems(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [userId, historyLimit]);

  // Load workouts for selected calendar date
  const loadDateWorkouts = useCallback(
    async (dateStr: string) => {
      try {
        setDateLoading(true);
        const db = await getDb();
        const items = await getWorkoutsForDate(db, userId, dateStr);
        setDateWorkouts(items);
      } catch {
        setDateWorkouts([]);
      } finally {
        setDateLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    if (visible && validInitialDate) {
      setActiveTab('calendar');
      setCurrentMonthDate(new Date(`${validInitialDate.slice(0, 7)}-01T12:00:00Z`));
      setSelectedCalendarDate(validInitialDate);
    }
  }, [visible, validInitialDate]);

  useEffect(() => {
    if (visible) {
      void loadHistory();
    }
  }, [visible, loadHistory]);

  useEffect(() => {
    if (selectedCalendarDate) {
      void loadDateWorkouts(selectedCalendarDate);
    }
  }, [selectedCalendarDate, loadDateWorkouts]);

  const handleOpenDetail = async (workoutId: string) => {
    const db = await getDb();
    const full = await getWorkoutById(db, workoutId);
    if (full) {
      setSelectedWorkoutDetail(full);
      if (onWorkoutSelected) onWorkoutSelected(full);
    }
  };

  const handleMonthShift = (delta: number) => {
    setCurrentMonthDate(new Date(Date.UTC(year, month + delta, 1, 12)));
  };

  // Build calendar matrix
  const renderCalendar = () => {
    const firstDayOfWeek = new Date(Date.UTC(year, month, 1)).getUTCDay(); // 0 = Sun
    // Shift so Mon = 0, Sun = 6
    const startOffset = (firstDayOfWeek + 6) % 7;
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    const cells: Array<{ dayNum?: number; dateStr?: string }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({});
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(
        2,
        '0',
      )}`;
      cells.push({ dayNum: day, dateStr });
    }

    const monthName = currentMonthDate.toLocaleString(getLocale(), {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    });

    return (
      <View style={styles.calendarContainer}>
        {/* Month Selector */}
        <View style={styles.monthHeaderRow}>
          <Button
            variant="tertiary"
            fullWidth={false}
            label={t('calendar.previousMonth')}
            iconOnly
            icon={<NavigationIcon action="back" />}
            testID={`${testID}-btn-prev-month`}
            onPress={() => handleMonthShift(-1)}
            style={styles.monthShiftBtn}
            accessibilityRole="button"
          />
          <Text style={[styles.monthHeaderText, { color: v1Colors.textHi }]}>{monthName}</Text>
          <Button
            variant="tertiary"
            fullWidth={false}
            label={t('calendar.nextMonth')}
            iconOnly
            icon={<Ionicons name="chevron-forward" size={20} color={v1Colors.textHi} />}
            testID={`${testID}-btn-next-month`}
            onPress={() => handleMonthShift(1)}
            style={styles.monthShiftBtn}
            accessibilityRole="button"
          />
        </View>

        {/* Days of Week Row */}
        <View style={styles.daysOfWeekRow}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((dw) => (
            <Text key={dw} style={[styles.dayOfWeekText, { color: v1Colors.textLo }]}>
              {dw}
            </Text>
          ))}
        </View>

        {workouts.loading && <ActivityIndicator accessibilityLabel={t('common.loading')} />}
        {workouts.error && (
          <Button variant="tertiary" label={t('calendar.workoutsRetry')} onPress={workouts.retry} />
        )}
        {/* Days Grid */}
        <View style={styles.gridWrap}>
          {cells.map((cell, idx) => {
            if (!cell.dayNum || !cell.dateStr) {
              return <View key={`blank-${idx}`} style={styles.gridCell} />;
            }

            const count = workouts.counts[cell.dateStr] ?? 0;
            const dateLabel = new Intl.DateTimeFormat(getLocale(), {
              dateStyle: 'full',
              timeZone: 'UTC',
            }).format(new Date(cell.dateStr));
            const isSelected = selectedCalendarDate === cell.dateStr;

            return (
              <TouchableOpacity
                key={cell.dateStr}
                testID={`cal-day-${cell.dateStr}`}
                style={[
                  styles.gridCell,
                  isSelected && {
                    backgroundColor: v1Colors.s2,
                    borderColor: v1Colors.apricot,
                    borderWidth: 1.5,
                  },
                ]}
                onPress={() => setSelectedCalendarDate(cell.dateStr!)}
                accessibilityRole="button"
                accessibilityLabel={
                  count ? t('calendar.workoutLogged', { date: dateLabel }) : dateLabel
                }
                accessibilityState={{ selected: isSelected }}
              >
                <Text
                  style={[
                    styles.cellDayNum,
                    { color: isSelected ? v1Colors.apricot : v1Colors.textHi },
                  ]}
                >
                  {cell.dayNum}
                </Text>
                {count > 0 && (
                  <View
                    testID={`workout-dot-${cell.dateStr}`}
                    style={[styles.workoutDot, { backgroundColor: v1Colors.apricot }]}
                  />
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Workouts for selected day */}
        {selectedCalendarDate && (
          <View style={styles.dateWorkoutsSection}>
            <Text style={[styles.sectionHeading, { color: v1Colors.textLo }]}>
              {formatFriendlyWorkoutDate(selectedCalendarDate, todayDate)}
            </Text>

            {dateLoading ? (
              <ActivityIndicator size="small" color={v1Colors.apricot} />
            ) : dateWorkouts.length === 0 ? (
              <Text style={[styles.emptyDateText, { color: v1Colors.textLo }]}>
                {t('workouts.history.noWorkoutsOnDate', {
                  date: selectedCalendarDate,
                })}
              </Text>
            ) : (
              dateWorkouts.map((w) => (
                <TouchableOpacity
                  key={w.id}
                  testID={`date-workout-item-${w.id}`}
                  style={styles.historyItemCard}
                  onPress={() => handleOpenDetail(w.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${w.name || w.type}, ${w.duration_minutes} minutes`}
                >
                  <View style={styles.itemIconTile}>
                    <DumbbellIcon size={18} color={v1Colors.apricot} />
                  </View>
                  <View style={styles.itemMain}>
                    <Text style={styles.itemName}>
                      {w.name || t(`workouts.types.${w.type}` as const)}
                    </Text>
                    <Text style={styles.itemSub}>
                      {t(`workouts.types.${w.type}` as const)} · {w.exercises.length} exercises
                    </Text>
                  </View>
                  <View style={styles.itemRightCol}>
                    <View style={styles.durationPill}>
                      <Text style={styles.durationPillText}>{w.duration_minutes} min</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={v1Colors.textLo} />
                  </View>
                </TouchableOpacity>
              ))
            )}
          </View>
        )}
      </View>
    );
  };

  const shown = useMemo(() => historyItems.slice(0, historyLimit), [historyItems, historyLimit]);
  const monthCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of shown) {
      const m = item.local_date.slice(0, 7);
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
    return counts;
  }, [shown]);

  const totalHistoryMinutes = useMemo(
    () => shown.reduce((sum, item) => sum + Math.max(0, item.duration_minutes ?? 0), 0),
    [shown],
  );

  const renderHistoryItem = ({ item, index }: { item: Workout; index: number }) => {
    const prev = index > 0 ? historyItems[index - 1] : null;
    const monthKey = item.local_date.slice(0, 7);
    const showMonthHeader = !prev || prev.local_date.slice(0, 7) !== monthKey;
    const countInMonth = monthCounts.get(monthKey) ?? 1;
    const effortLabel = item.effort_rating
      ? t('progressExtras.effort', { value: item.effort_rating })
      : '';

    return (
      <View style={styles.historyGroupWrap}>
        {showMonthHeader ? (
          <View style={styles.monthGroupHeader}>
            <Text style={styles.monthGroupTitle}>{formatMonthGroupTitle(item.local_date)}</Text>
            <Text style={styles.monthGroupCount}>
              {t(countInMonth === 1 ? 'progressExtras.oneWorkout' : 'progressExtras.workouts', {
                count: countInMonth,
              })}
            </Text>
          </View>
        ) : null}

        <TouchableOpacity
          testID={`history-workout-item-${item.id}`}
          style={styles.historyItemCard}
          onPress={() => handleOpenDetail(item.id)}
          accessibilityRole="button"
          accessibilityLabel={`${item.name || item.type}, ${item.local_date}`}
        >
          <View style={styles.itemIconTile}>
            <DumbbellIcon size={18} color={v1Colors.apricot} />
          </View>

          <View style={styles.itemMain}>
            <Text style={styles.itemName}>
              {item.name || t(`workouts.types.${item.type}` as const)}
            </Text>
            <Text style={styles.itemSub}>
              {formatFriendlyWorkoutDate(item.local_date, todayDate)} ·{' '}
              {t(`workouts.types.${item.type}` as const)}
              {effortLabel ? ` · ${effortLabel}` : ''}
            </Text>
          </View>

          <View style={styles.itemRightCol}>
            <View style={styles.durationPill}>
              <Text style={styles.durationPillText}>{item.duration_minutes} min</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={v1Colors.textLo} />
          </View>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <>
      <Modal
        testID={testID}
        visible={visible && !selectedWorkoutDetail}
        animationType="slide"
        transparent={false}
        onRequestClose={onClose}
      >
        <SafeAreaView style={[styles.screen, { backgroundColor: v1Colors.bg0 }]}>
          {/* Header */}
          <View
            style={[
              styles.header,
              { backgroundColor: v1Colors.s1, borderBottomColor: v1Colors.hairline },
            ]}
          >
            <Button
              variant="tertiary"
              fullWidth={false}
              label={t('common.back')}
              iconOnly
              icon={<NavigationIcon action="back" />}
              testID={`${testID}-btn-close`}
              onPress={onClose}
              style={styles.headerBtn}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
            />
            <Text style={[styles.headerTitle, { color: v1Colors.textHi }]}>
              {t('workouts.history.title')}
            </Text>
          </View>

          <SegmentedControl
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'list', label: t('workouts.history.tabList'), testID: 'tab-history-list' },
              {
                value: 'calendar',
                label: t('workouts.history.tabCalendar'),
                testID: 'tab-calendar-view',
              },
            ]}
            testID="workout-history-tabs"
          />

          {/* Content Body */}
          {activeTab === 'calendar' ? (
            <FlatList
              data={['calendar']}
              keyExtractor={(i) => i}
              renderItem={() => renderCalendar()}
              contentContainerStyle={{ paddingBottom: 40 }}
            />
          ) : loading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={v1Colors.apricot} />
              <Text style={[styles.stateText, { color: v1Colors.textLo }]}>
                {t('common.loading')}
              </Text>
            </View>
          ) : error ? (
            <View style={styles.centerState}>
              <Ionicons name="alert-circle-outline" size={36} color={v1Colors.danger} />
              <Text style={[styles.stateText, { color: v1Colors.danger }]}>{error}</Text>
              <Button
                variant="secondary"
                fullWidth={false}
                label={t('common.retry')}
                testID={`${testID}-btn-retry`}
                style={[styles.retryBtn, { backgroundColor: v1Colors.apricot }]}
                onPress={loadHistory}
              />
            </View>
          ) : historyItems.length === 0 ? (
            <View style={styles.centerState}>
              <Ionicons name="calendar-outline" size={44} color={v1Colors.textLo} />
              <Text style={[styles.emptyText, { color: v1Colors.textLo }]}>
                {t('workouts.history.noHistory')}
              </Text>
            </View>
          ) : (
            <FlatList
              testID={`${testID}-list`}
              data={shown}
              ListFooterComponent={
                historyItems.length > historyLimit ? (
                  <Button
                    variant="secondary"
                    label={t('progressExtras.more')}
                    onPress={() => setHistoryLimit((n) => n + 10)}
                    testID="history-more"
                  />
                ) : null
              }
              keyExtractor={(item) => item.id}
              renderItem={renderHistoryItem}
              ListHeaderComponent={
                <View style={styles.summaryStrip}>
                  <View style={styles.summaryTile}>
                    <Text style={styles.summaryVal}>{shown.length}</Text>
                    <Text style={styles.summaryLabel}>{t('progressExtras.shown')}</Text>
                  </View>
                  <View style={styles.summaryTile}>
                    <Text style={styles.summaryVal}>
                      {totalHistoryMinutes >= 60
                        ? `${(totalHistoryMinutes / 60).toFixed(1)} h`
                        : `${totalHistoryMinutes} m`}
                    </Text>
                    <Text style={styles.summaryLabel}>{t('progressExtras.trained')}</Text>
                  </View>
                </View>
              }
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            />
          )}
        </SafeAreaView>
      </Modal>

      {/* Workout Detail Modal */}
      {selectedWorkoutDetail && (
        <WorkoutDetailModal
          visible={Boolean(selectedWorkoutDetail)}
          workout={selectedWorkoutDetail}
          onClose={() => {
            setSelectedWorkoutDetail(null);
            void loadHistory();
          }}
          onDeleted={() => {
            setSelectedWorkoutDetail(null);
            void loadHistory();
          }}
          onUpdated={(up) => {
            setSelectedWorkoutDetail(up);
            void loadHistory();
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: v1Space.lg,
    paddingTop: v1Space.xs,
    paddingBottom: v1Space.sm,
    borderBottomWidth: v1Borders.width,
  },
  headerBtn: {
    padding: v1Space.xs,
  },
  headerTitle: {
    flex: 1,
    marginLeft: v1Space.sm,
    fontFamily: v1Fonts.display,
    fontSize: 22,
    lineHeight: 28,
  },
  tabSelectorWrap: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  tabText: {
    fontFamily: v1Fonts.medium,
    fontSize: 14,
  },
  summaryStrip: {
    flexDirection: 'row',
    gap: v1Space.sm,
    marginBottom: v1Space.sm,
  },
  summaryTile: {
    flex: 1,
    backgroundColor: v1Colors.s1,
    borderRadius: v1Radius.card,
    borderWidth: v1Borders.width,
    borderColor: v1Colors.hairline,
    paddingVertical: v1Space.md,
    paddingHorizontal: v1Space.lg,
    gap: 2,
  },
  summaryVal: {
    fontFamily: v1Fonts.display,
    fontSize: 24,
    lineHeight: 28,
    color: v1Colors.textHi,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    fontFamily: v1Fonts.medium,
    fontSize: 12,
    color: v1Colors.textLo,
  },
  listContent: {
    padding: v1Space.lg,
    gap: v1Space.sm,
    paddingBottom: 40,
  },
  historyGroupWrap: {
    gap: v1Space.xs,
  },
  monthGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: v1Space.md,
    paddingBottom: v1Space.xs,
    paddingHorizontal: 2,
  },
  monthGroupTitle: {
    fontFamily: v1Fonts.bold,
    fontSize: 13,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: v1Colors.textLo,
  },
  monthGroupCount: {
    fontFamily: v1Fonts.medium,
    fontSize: 12,
    color: v1Colors.textLo,
    fontVariant: ['tabular-nums'],
  },
  historyItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: v1Space.md,
    padding: v1Space.lg,
    backgroundColor: v1Colors.s1,
    borderRadius: v1Radius.card,
    borderWidth: v1Borders.width,
    borderColor: v1Colors.hairline,
  },
  itemIconTile: {
    width: 44,
    height: 44,
    borderRadius: v1Radius.iconTile,
    backgroundColor: v1Colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemMain: {
    flex: 1,
    gap: 3,
  },
  itemName: {
    fontFamily: v1Fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: v1Colors.textHi,
  },
  itemSub: {
    fontFamily: v1Fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: v1Colors.textLo,
  },
  itemRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: v1Space.xs,
  },
  durationPill: {
    backgroundColor: v1Colors.s2,
    borderRadius: v1Radius.chip,
    borderWidth: v1Borders.width,
    borderColor: v1Colors.hairline,
    paddingHorizontal: v1Space.sm,
    paddingVertical: 4,
  },
  durationPillText: {
    fontFamily: v1Fonts.semibold,
    fontSize: 12,
    color: v1Colors.textHi,
    fontVariant: ['tabular-nums'],
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: v1Space.xl,
    gap: v1Space.sm,
  },
  stateText: {
    fontFamily: v1Fonts.medium,
    fontSize: 14,
  },
  emptyText: {
    fontFamily: v1Fonts.medium,
    fontSize: 14,
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: v1Space.md,
    paddingVertical: 8,
    borderRadius: v1Radius.chip,
  },
  calendarContainer: {
    padding: v1Space.lg,
    gap: v1Space.md,
  },
  monthHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: v1Space.xs,
  },
  monthShiftBtn: {
    padding: 6,
  },
  monthHeaderText: {
    fontFamily: v1Fonts.bold,
    fontSize: 16,
  },
  daysOfWeekRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingBottom: 4,
  },
  dayOfWeekText: {
    width: 36,
    textAlign: 'center',
    fontFamily: v1Fonts.semibold,
    fontSize: 12,
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  gridCell: {
    width: `${100 / 7}%`,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: v1Radius.checkbox,
  },
  cellDayNum: {
    fontFamily: v1Fonts.semibold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  workoutDot: {
    width: 5,
    height: 5,
    borderRadius: visualPrimitives.radii[2.5],
    marginTop: 2,
  },
  dateWorkoutsSection: {
    marginTop: v1Space.sm,
    gap: v1Space.sm,
  },
  sectionHeading: {
    fontFamily: v1Fonts.bold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  emptyDateText: {
    fontFamily: v1Fonts.regular,
    fontSize: 13,
    paddingVertical: v1Space.sm,
  },
});
