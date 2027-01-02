import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PrimaryButton,
  SecondaryButton,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface SquadCalendarPickerModalProps {
  visible: boolean;
  selectedDate: string; // YYYY-MM-DD
  onSelectDate: (date: string) => void;
  onClose: () => void;
  testID?: string;
}

function parseYmd(ymd: string): { year: number; month: number; day: number } {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  }
  return { year: y, month: m - 1, day: d };
}

function toYmd(year: number, monthZeroIdx: number, day: number): string {
  const m = String(monthZeroIdx + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function SquadCalendarPickerModal({
  visible,
  selectedDate,
  onSelectDate,
  onClose,
  testID = 'squad-calendar-modal',
}: SquadCalendarPickerModalProps) {
  const initial = parseYmd(selectedDate);
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const [draftDate, setDraftDate] = useState(selectedDate);

  useEffect(() => {
    if (!visible) return;
    const p = parseYmd(selectedDate);
    setViewYear(p.year);
    setViewMonth(p.month);
    setDraftDate(selectedDate);
  }, [visible, selectedDate]);

  const monthLabel = useMemo(() => {
    return new Date(Date.UTC(viewYear, viewMonth, 15)).toLocaleDateString('en-US', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  const cells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const out: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(d);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(dt.getUTCFullYear());
    setViewMonth(dt.getUTCMonth());
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      testID={testID}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close calendar"
        />
        <View style={styles.card}>
          <View style={styles.monthHeader}>
            <Pressable
              onPress={() => shiftMonth(-1)}
              style={styles.navBtn}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              testID="calendar-prev-month"
            >
              <ChevronLeftIcon size={18} color={colors.textHi} />
            </Pressable>
            <Text variant="titleS" color="textHi" style={styles.monthTitle}>
              {monthLabel}
            </Text>
            <Pressable
              onPress={() => shiftMonth(1)}
              style={styles.navBtn}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              testID="calendar-next-month"
            >
              <ChevronRightIcon size={18} color={colors.textHi} />
            </Pressable>
          </View>

          <View style={styles.weekRow}>
            {WEEKDAYS.map((wd) => (
              <Text key={wd} variant="micro" color="textLo" style={styles.weekCell}>
                {wd}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map((day, idx) => {
              if (day === null) return <View key={`e-${idx}`} style={styles.dayCell} />;
              const ymd = toYmd(viewYear, viewMonth, day);
              const selected = ymd === draftDate;
              return (
                <Pressable
                  key={ymd}
                  onPress={() => {
                    setDraftDate(ymd);
                    onSelectDate(ymd);
                    onClose();
                  }}
                  style={[styles.dayCell, selected ? styles.daySelected : null]}
                  accessibilityRole="button"
                  accessibilityLabel={ymd}
                  accessibilityState={{ selected }}
                  testID={`calendar-day-${ymd}`}
                >
                  <Text
                    variant="meta"
                    color={selected ? 'onBrand' : 'textHi'}
                    tabular
                    style={selected ? styles.dayTextSelected : undefined}
                  >
                    {String(day)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.actions}>
            <View style={styles.actionBtn}>
              <SecondaryButton title="Cancel" onPress={onClose} testID="calendar-cancel" />
            </View>
            <View style={styles.actionBtn}>
              <PrimaryButton
                title="Select"
                onPress={() => {
                  onSelectDate(draftDate);
                  onClose();
                }}
                testID="calendar-confirm"
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: layout.screenPaddingX,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    padding: space.lg,
    gap: space.md,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  monthTitle: {
    fontFamily: fonts.bold,
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekCell: {
    flex: 1,
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  daySelected: {
    backgroundColor: colors.apricot,
  },
  dayTextSelected: {
    fontFamily: fonts.bold,
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.xs,
  },
  actionBtn: {
    flex: 1,
  },
});
