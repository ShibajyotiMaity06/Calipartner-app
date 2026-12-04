import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  calculateSquadLevelProgress,
  getNewMilestoneForLevel,
  getSquadMilestonesForLevel,
} from '@calipartner/core';
import {
  AvatarRing,
  Badge,
  Card,
  CloseIcon,
  IconButton,
  PrimaryButton,
  ProgressBar,
  ScreenTitle,
  Segmented,
  Sheet,
  Text,
  TrophyIcon,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import {
  fetchGlobalSquadLeaderboard,
  fetchSquadXpState,
  type GlobalSquadLeaderboardEntry,
  type SquadXpState,
} from '@/services/squadXpAndBrowseService';
import { t } from '@/i18n';

export interface SquadXpCardV1Props {
  squadName: string;
  xpTotal: number;
  level: number;
  streakDays: number;
  onPress: () => void;
}

export function SquadXpCardV1({
  squadName,
  xpTotal,
  level,
  streakDays,
  onPress,
}: SquadXpCardV1Props): React.JSX.Element {
  const progress = calculateSquadLevelProgress(xpTotal);

  return (
    <Card
      variant="default"
      onPress={onPress}
      accessibilityLabel={`${squadName} ${t('squadXpV1.squadLevelLabel', { level: level || progress.level })}`}
      testID="squad-xp-summary-card"
    >
      <View style={styles.summaryRow}>
        <View style={styles.trophyTile}>
          <TrophyIcon size={24} color={colors.apricot} />
        </View>
        <View style={styles.summaryBody}>
          <View style={styles.summaryTopRow}>
            <Text variant="rowTitle" color="textHi">
              {t('squadXpV1.squadXpTitle')}
            </Text>
            <Badge
              label={t('squadXpV1.squadLevelLabel', { level: level || progress.level })}
              variant="pro"
            />
          </View>
          <View style={styles.summaryMetaRow}>
            <Text variant="meta" color="textLo" tabular>
              {t('squadXpV1.squadXpProgress', {
                current: progress.xpInLevel,
                total: 100,
              })}
            </Text>
            {streakDays > 0 ? (
              <Text variant="meta" color="apricot" tabular>
                {t('squadXpV1.squadStreakLabel', { days: streakDays })}
              </Text>
            ) : null}
          </View>
          <ProgressBar progress={progress.progressRatio} />
        </View>
      </View>
    </Card>
  );
}

export interface SquadXpDetailSheetV1Props {
  visible: boolean;
  roomId: string;
  onClose: () => void;
}

export function SquadXpDetailSheetV1({
  visible,
  roomId,
  onClose,
}: SquadXpDetailSheetV1Props): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const [tab, setTab] = useState<'squad' | 'global'>('squad');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<SquadXpState | null>(null);
  const [globalBoard, setGlobalBoard] = useState<GlobalSquadLeaderboardEntry[]>([]);

  useEffect(() => {
    if (!visible || !roomId) return;
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      fetchSquadXpState(roomId),
      fetchGlobalSquadLeaderboard(25).catch(() => [] as GlobalSquadLeaderboardEntry[]),
    ])
      .then(([squadData, lbData]) => {
        if (!active) return;
        setState(squadData);
        setGlobalBoard(lbData);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : t('common.errorBody'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [visible, roomId]);

  const progress = calculateSquadLevelProgress(state?.xp_total ?? 0);
  const milestones = getSquadMilestonesForLevel(state?.level ?? progress.level);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('squadXpV1.squadXpTitle')}
      testID="squad-xp-detail-sheet"
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetScroll}>
        <View style={styles.sheetHeader}>
          <View style={styles.flex}>
            <Text variant="eyebrow" color="textLo">
              {state?.room_name ?? t('squadXpV1.squadXpTitle')}
            </Text>
            <Text variant="titleM" color="textHi">
              {t('squadXpV1.squadXpTitle')}
            </Text>
          </View>
          <IconButton
            icon={<CloseIcon size={18} color={colors.textHi} />}
            inSheet
            accessibilityLabel={t('common.cancel')}
            onPress={onClose}
            testID="close-squad-xp-sheet"
          />
        </View>

        <Segmented
          options={[
            { value: 'squad', label: t('squadXpV1.squadXpTitle') },
            { value: 'global', label: t('squadXpV1.globalLeaderboardTab') },
          ]}
          value={tab}
          onChange={(val) => setTab(val as 'squad' | 'global')}
          testID="squad-xp-sheet-tabs"
        />

        {loading ? (
          <View style={styles.centerBox}>
            <Text variant="body" color="textLo">
              {t('common.loading')}
            </Text>
          </View>
        ) : error ? (
          <Card variant="inner">
            <Text variant="body" color="textMid">
              {error}
            </Text>
          </Card>
        ) : tab === 'squad' && state ? (
          <View style={styles.sectionStack}>
            <Card variant="inner" style={styles.stageCard} testID="squad-xp-stage">
              <View style={styles.stageIconCircle}>
                <TrophyIcon size={32} color={colors.apricot} />
              </View>
              <View style={styles.badgeRow}>
                <Badge
                  label={t('squadXpV1.squadLevelLabel', { level: state.level })}
                  variant="pro"
                />
                <Badge
                  label={t('squadXpV1.squadStreakLabel', { days: state.squad_streak_days })}
                  variant="outlinePro"
                />
              </View>
              <View style={styles.xpBarBlock}>
                <View style={styles.xpLabelRow}>
                  <Text variant="meta" color="textMid" tabular>
                    {t('squadXpV1.squadXpProgress', {
                      current: progress.xpInLevel,
                      total: 100,
                    })}
                  </Text>
                  <Text variant="meta" color="textLo" tabular>
                    {t('squadXpV1.squadXpToNext', {
                      remaining: progress.xpToNextLevel,
                      next: state.level + 1,
                    })}
                  </Text>
                </View>
                <ProgressBar progress={progress.progressRatio} />
              </View>
              <Text variant="meta" color="textLo" style={styles.rulesNote}>
                {t('squadXpV1.squadXpRulesNote')}
              </Text>
            </Card>

            <View style={styles.subSection}>
              <Text variant="eyebrow" color="textLo">
                {t('squadXpV1.squadMilestonesEyebrow')}
              </Text>
              <View style={styles.gearRow}>
                {milestones.map((item) => (
                  <Card
                    key={item.id}
                    variant={item.unlocked ? 'highlight' : 'default'}
                    style={styles.gearChip}
                  >
                    <Text variant="label" color={item.unlocked ? 'apricot' : 'textLo'}>
                      {item.name}
                    </Text>
                    <Text variant="meta" color="textLo" tabular>
                      {`L${item.level}`}
                    </Text>
                  </Card>
                ))}
              </View>
            </View>

            <View style={styles.subSection} testID="squad-weekly-xp-leaderboard">
              <Text variant="eyebrow" color="textLo">
                {t('squadXpV1.squadWeeklyXpEyebrow')}
              </Text>
              {state.member_xp_leaderboard.map((member, index) => (
                <Card
                  key={member.user_id}
                  variant={member.is_self ? 'highlight' : 'default'}
                  style={styles.memberRowCard}
                >
                  <View style={styles.memberRow}>
                    <Text variant="label" color="textLo" tabular style={styles.rankText}>
                      {`${index + 1}`}
                    </Text>
                    <AvatarRing
                      initial={member.nickname.trim().slice(0, 1).toUpperCase() || 'M'}
                      size={36}
                      progress={0.75}
                      isSelf={member.is_self}
                    />
                    <View style={styles.flex}>
                      <Text variant="rowTitle" color="textHi">
                        {member.is_self ? `${member.nickname} (You)` : member.nickname}
                      </Text>
                      <Text variant="meta" color="textLo" tabular>
                        {t('squadXpV1.squadXpTotalMember', { total: member.xp_total })}
                      </Text>
                    </View>
                    <Text variant="numS" color="apricot" tabular>
                      {`+${member.xp_week} XP`}
                    </Text>
                  </View>
                </Card>
              ))}
            </View>
          </View>
        ) : (
          <View style={styles.subSection} testID="global-squad-xp-leaderboard">
            <Text variant="meta" color="textLo">
              {t('squadXpV1.globalLeaderboardSub')}
            </Text>
            {globalBoard.map((squad, idx) => (
              <Card
                key={squad.room_id}
                variant={squad.is_my_squad ? 'highlight' : 'default'}
                style={styles.memberRowCard}
              >
                <View style={styles.memberRow}>
                  <Text variant="label" color="textLo" tabular style={styles.rankText}>
                    {`${idx + 1}`}
                  </Text>
                  <AvatarRing
                    initial={squad.room_name.trim().slice(0, 1).toUpperCase() || 'S'}
                    size={36}
                    progress={Math.min(1, (squad.xp_total % 100) / 100)}
                    isSelf={squad.is_my_squad}
                  />
                  <View style={styles.flex}>
                    <Text variant="rowTitle" color="textHi">
                      {squad.room_name}
                    </Text>
                    <Text variant="meta" color="textLo" tabular>
                      {t('squadXpV1.globalLeaderboardMembers', {
                        level: squad.level,
                        count: squad.member_count,
                      })}
                    </Text>
                  </View>
                  <Text variant="numS" color="apricot" tabular>
                    {`${squad.xp_total} XP`}
                  </Text>
                </View>
              </Card>
            ))}
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

export interface SquadLevelUpModalV1Props {
  visible: boolean;
  squadName: string;
  level: number;
  onShareWithSquad: () => void;
  onClose: () => void;
}

export function SquadLevelUpModalV1({
  visible,
  squadName,
  level,
  onShareWithSquad,
  onClose,
}: SquadLevelUpModalV1Props): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const unlockedMilestone = getNewMilestoneForLevel(level);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.levelUpOverlay} testID="modal-squad-level-up">
        <View style={styles.levelUpCenter}>
          <View style={styles.levelUpRing}>
            <TrophyIcon size={44} color={colors.apricot} />
          </View>

          <Text variant="eyebrow" color="apricot" style={styles.mtMd}>
            {t('squadXpV1.squadLevelUpEyebrow')}
          </Text>

          <View style={styles.levelUpHeadlineWrap}>
            <ScreenTitle
              title={`${t('squadXpV1.squadLevelUpHeadline', { squad: squadName })}${t('squadXpV1.squadLevelUpAccent', { level })}`}
              accentWord={t('squadXpV1.squadLevelUpAccent', { level })}
              subtitle={t('squadXpV1.squadLevelUpSub')}
            />
          </View>

          {unlockedMilestone ? (
            <Card variant="default" style={styles.newGearCard}>
              <View style={styles.newGearRow}>
                <View style={styles.gearIconBox}>
                  <TrophyIcon size={18} color={colors.apricot} />
                </View>
                <View style={styles.flex}>
                  <Text variant="eyebrow" color="textLo">
                    {t('squadXpV1.squadLevelUpNewMilestone')}
                  </Text>
                  <Text variant="titleS" color="textHi">
                    {unlockedMilestone.name}
                  </Text>
                </View>
              </View>
            </Card>
          ) : null}

          <View style={styles.levelUpActions}>
            <PrimaryButton
              title={t('squadXpV1.squadLevelUpShare')}
              onPress={onShareWithSquad}
              testID="btn-level-up-share"
            />
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={styles.closeTextBtn}
              testID="btn-level-up-close"
            >
              <Text variant="label" color="textLo">
                {t('squadXpV1.squadLevelUpClose')}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  trophyTile: {
    width: 48,
    height: 48,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryBody: {
    flex: 1,
    gap: space.xs,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  summaryMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetScroll: {
    gap: space.md,
    paddingBottom: space.xl,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
  },
  centerBox: {
    paddingVertical: space.xl,
    alignItems: 'center',
  },
  sectionStack: {
    gap: space.md,
  },
  stageCard: {
    alignItems: 'center',
    paddingVertical: space.md,
    gap: space.xs,
  },
  stageIconCircle: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    gap: space.xs,
    marginTop: space.xs,
  },
  xpBarBlock: {
    width: '100%',
    gap: space.xs,
    marginTop: space.sm,
  },
  xpLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rulesNote: {
    textAlign: 'center',
    marginTop: space.xs,
  },
  subSection: {
    gap: space.xs,
  },
  gearRow: {
    flexDirection: 'row',
    gap: space.xs,
    flexWrap: 'wrap',
  },
  gearChip: {
    paddingVertical: space.xs,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    minWidth: 72,
  },
  memberRowCard: {
    paddingVertical: space.sm,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  rankText: {
    width: 18,
    textAlign: 'center',
  },
  levelUpOverlay: {
    flex: 1,
    backgroundColor: colors.bg0,
    justifyContent: 'center',
    paddingHorizontal: layout.screenPaddingX,
  },
  levelUpCenter: {
    alignItems: 'center',
    gap: space.xs,
  },
  levelUpRing: {
    width: 108,
    height: 108,
    borderRadius: radius.full,
    borderWidth: 3,
    borderColor: colors.apricot,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelUpHeadlineWrap: {
    alignItems: 'center',
  },
  newGearCard: {
    width: '100%',
    marginTop: space.md,
  },
  newGearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  gearIconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelUpActions: {
    width: '100%',
    gap: space.sm,
    marginTop: space.xl,
  },
  closeTextBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
  mtMd: {
    marginTop: space.md,
  },
});
