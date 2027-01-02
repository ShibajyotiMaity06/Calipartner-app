import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  Card,
  DropletIcon,
  DumbbellIcon,
  FlameIcon,
  LockIcon,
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
import { formatShortDateLabel, type SquadMatrixMember } from '@/services/squadRedesignService';

const LABEL_COL_W = 104;
const MEMBER_COL_W = 84;

function formatLiters(ml: number): string {
  const l = ml / 1000;
  return l >= 10 ? `${Math.round(l)} L` : `${l.toFixed(1)} L`;
}

function shortMemberName(m: SquadMatrixMember): string {
  if (m.is_self) return 'You';
  const raw = m.display_name || m.username || 'Member';
  const first = raw.trim().split(/\s+/)[0] ?? raw;
  return first.length > 9 ? `${first.slice(0, 8)}…` : first;
}

export interface SquadActivityMatrixCardProps {
  localDate: string;
  members: SquadMatrixMember[];
  onPressDate: () => void;
  onPressMember: (member: SquadMatrixMember) => void;
  testID?: string;
}

export function SquadActivityMatrixCard({
  localDate,
  members,
  onPressDate,
  onPressMember,
  testID = 'squad-activity-matrix',
}: SquadActivityMatrixCardProps) {
  return (
    <Card style={styles.card} testID={testID}>
      <View style={styles.header}>
        <Text variant="titleS" color="textHi" style={styles.title}>
          Today’s Activity
        </Text>
        <Pressable
          onPress={onPressDate}
          style={styles.datePill}
          accessibilityRole="button"
          accessibilityLabel={`Select date. Currently ${formatShortDateLabel(localDate)}`}
          testID="btn-squad-matrix-date"
        >
          <Text variant="micro" color="textMid" tabular>
            {formatShortDateLabel(localDate)}
          </Text>
        </Pressable>
      </View>

      {members.length === 0 ? (
        <Text variant="meta" color="textLo">
          No squad activity recorded yet.
        </Text>
      ) : (
        <View style={styles.matrixWrap}>
          {/* Fixed left category column */}
          <View style={styles.labelCol}>
            <View style={styles.memberHeaderSpacer} />
            <View style={styles.catCell}>
              <PulseIcon size={16} color={colors.apricot} />
              <Text variant="meta" color="textHi" style={styles.catLabel}>
                Steps
              </Text>
            </View>
            <View style={[styles.catCell, styles.rowBorder]}>
              <DumbbellIcon size={16} color={colors.apricot} />
              <Text variant="meta" color="textHi" style={styles.catLabel}>
                Workout
              </Text>
            </View>
            <View style={[styles.catCell, styles.rowBorder]}>
              <FlameIcon size={16} color={colors.apricot} />
              <Text variant="meta" color="textHi" style={styles.catLabel}>
                Calories
              </Text>
            </View>
            <View style={[styles.catCellTall, styles.rowBorder]}>
              <UtensilsIcon size={16} color={colors.apricot} />
              <Text variant="meta" color="textHi" style={styles.catLabel}>
                Macros (g)
              </Text>
            </View>
            <View style={[styles.catCell, styles.rowBorder]}>
              <DropletIcon size={16} color={colors.apricot} />
              <Text variant="meta" color="textHi" style={styles.catLabel}>
                Water
              </Text>
            </View>
          </View>

          {/* Horizontally scrollable member columns */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.memberColsRow}>
              {members.map((m) => {
                const initial = (m.display_name || m.username || '?').slice(0, 1).toUpperCase();
                return (
                  <Pressable
                    key={m.user_id}
                    onPress={() => onPressMember(m)}
                    style={styles.memberCol}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${m.is_self ? 'your' : m.display_name} profile`}
                    testID={`squad-matrix-member-${m.user_id}`}
                  >
                    {/* Header: Avatar + Name */}
                    <View style={styles.memberHeaderCell}>
                      <View style={[styles.avatar, m.is_self ? styles.avatarSelf : null]}>
                        <Text
                          variant="label"
                          color={m.is_self ? 'onBrand' : 'textHi'}
                          style={styles.avatarText}
                        >
                          {initial}
                        </Text>
                      </View>
                      <Text
                        variant="micro"
                        color={m.is_self ? 'apricot' : 'textMid'}
                        numberOfLines={1}
                        style={styles.memberName}
                      >
                        {shortMemberName(m)}
                      </Text>
                    </View>

                    {/* Steps */}
                    <View style={styles.valCell}>
                      {m.steps ? (
                        <Text variant="meta" color="textHi" tabular style={styles.valMain}>
                          {m.steps.value.toLocaleString()}
                        </Text>
                      ) : (
                        <LockIcon size={14} color={colors.textLo} />
                      )}
                    </View>

                    {/* Workout (variations completed / total — never duration) */}
                    <View style={[styles.valCell, styles.rowBorder]}>
                      {m.workout ? (
                        <Text variant="meta" color="textHi" tabular style={styles.valMain}>
                          {m.workout.total > 0
                            ? `${m.workout.completed} / ${m.workout.total}`
                            : `${m.workout.completed}`}
                        </Text>
                      ) : (
                        <LockIcon size={14} color={colors.textLo} />
                      )}
                    </View>

                    {/* Calories */}
                    <View style={[styles.valCell, styles.rowBorder]}>
                      {m.nutrition ? (
                        <Text variant="meta" color="textHi" tabular style={styles.valMain}>
                          {Math.round(m.nutrition.calories).toLocaleString()}
                        </Text>
                      ) : (
                        <LockIcon size={14} color={colors.textLo} />
                      )}
                    </View>

                    {/* Macros (g) */}
                    <View style={[styles.valCellTall, styles.rowBorder]}>
                      {m.nutrition ? (
                        <View style={styles.macroStack}>
                          <Text variant="micro" color="textMid" tabular>
                            {`P ${Math.round(m.nutrition.protein)}`}
                          </Text>
                          <Text variant="micro" color="textMid" tabular>
                            {`C ${Math.round(m.nutrition.carbs)}`}
                          </Text>
                          <Text variant="micro" color="textMid" tabular>
                            {`F ${Math.round(m.nutrition.fat)}`}
                          </Text>
                        </View>
                      ) : (
                        <LockIcon size={14} color={colors.textLo} />
                      )}
                    </View>

                    {/* Water */}
                    <View style={[styles.valCell, styles.rowBorder]}>
                      {m.water ? (
                        <Text variant="meta" color="textHi" tabular style={styles.valMain}>
                          {formatLiters(m.water.ml)}
                        </Text>
                      ) : (
                        <LockIcon size={14} color={colors.textLo} />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: space.md,
    gap: space.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    marginBottom: space.xs,
  },
  title: {
    fontFamily: fonts.bold,
  },
  datePill: {
    paddingHorizontal: space.sm,
    paddingVertical: 6,
    minHeight: 34,
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  matrixWrap: {
    flexDirection: 'row',
  },
  labelCol: {
    width: LABEL_COL_W,
  },
  memberColsRow: {
    flexDirection: 'row',
  },
  memberCol: {
    width: MEMBER_COL_W,
    alignItems: 'center',
  },
  memberHeaderSpacer: {
    height: 60,
  },
  memberHeaderCell: {
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSelf: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  avatarText: {
    fontFamily: fonts.bold,
  },
  memberName: {
    fontFamily: fonts.semibold,
  },
  catCell: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingRight: space.xs,
  },
  catCellTall: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingRight: space.xs,
  },
  catLabel: {
    fontFamily: fonts.semibold,
  },
  valCell: {
    width: MEMBER_COL_W,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valCellTall: {
    width: MEMBER_COL_W,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valMain: {
    fontFamily: fonts.semibold,
    textAlign: 'center',
  },
  macroStack: {
    alignItems: 'center',
    gap: 1,
  },
  rowBorder: {
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
  },
});

export const SQUAD_MATRIX_MIN_TOUCH = layout.minTouchTarget;
