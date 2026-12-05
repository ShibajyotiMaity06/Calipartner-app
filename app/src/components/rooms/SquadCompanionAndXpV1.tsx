import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  COMPANION_CATALOG,
  COMPANION_IDS,
  calculateSquadLevelProgress,
  getCompanionDefinition,
  getNewGearForLevel,
  getSquadGearForLevel,
  type CompanionId,
} from '@calipartner/core';
import {
  AvatarRing,
  Badge,
  Card,
  CheckIcon,
  CloseIcon,
  IconButton,
  PrimaryButton,
  ProgressBar,
  ScreenTitle,
  Segmented,
  Sheet,
  Text,
  TrophyIcon,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { Companion } from '@/components/companions/Companion';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import {
  fetchGlobalSquadLeaderboard,
  fetchSquadCharacterState,
  setRoomCompanion,
  type GlobalSquadLeaderboardEntry,
  type SquadCharacterState,
} from '@/services/companionService';
import { t } from '@/i18n';

export {
  PickSquadCharacterSectionV1,
  type PickSquadCharacterSectionV1Props,
} from './PickSquadCharacterSectionV1';

export interface SquadCharacterCardV1Props {
  companionId: CompanionId;
  companionName?: string | null;
  xpTotal: number;
  level: number;
  streakDays: number;
  onPress: () => void;
}

export function SquadCharacterCardV1({
  companionId,
  companionName,
  xpTotal,
  level,
  streakDays,
  onPress,
}: SquadCharacterCardV1Props): React.JSX.Element {
  const def = getCompanionDefinition(companionId);
  const progress = calculateSquadLevelProgress(xpTotal);
  const displayName = companionName?.trim() || def.name;

  return (
    <Card
      variant="default"
      onPress={onPress}
      accessibilityLabel={`${displayName} ${t('companionsV1.squadLevelLabel', { level: level || progress.level })}`}
      testID="squad-character-summary-card"
    >
      <View style={styles.summaryRow}>
        <Companion character={def.id} state="steps" size={56} showPosterOnly />
        <View style={styles.summaryBody}>
          <View style={styles.summaryTopRow}>
            <Text variant="rowTitle" color="textHi">
              {displayName}
            </Text>
            <Badge
              label={t('companionsV1.squadLevelLabel', { level: level || progress.level })}
              variant="pro"
            />
          </View>
          <View style={styles.summaryMetaRow}>
            <Text variant="meta" color="textLo" tabular>
              {t('companionsV1.squadXpProgress', {
                current: progress.xpInLevel,
                total: 100,
              })}
            </Text>
            {streakDays > 0 ? (
              <Text variant="meta" color="apricot" tabular>
                {t('companionsV1.squadStreakLabel', { days: streakDays })}
              </Text>
            ) : null}
          </View>
          <ProgressBar progress={progress.progressRatio} />
        </View>
      </View>
    </Card>
  );
}

export interface SquadCharacterDetailSheetV1Props {
  visible: boolean;
  roomId: string;
  onClose: () => void;
  onCompanionSwitched?: () => void;
}

/**
 * Screen 146 + Global Squad XP Leaderboard:
 * Shows squad character level, XP bar, gear milestones, host character switch,
 * THIS WEEK'S XP member breakdown, and public/user squad XP leaderboard.
 */
export function SquadCharacterDetailSheetV1({
  visible,
  roomId,
  onClose,
  onCompanionSwitched,
}: SquadCharacterDetailSheetV1Props): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const [tab, setTab] = useState<'squad' | 'global'>('squad');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<SquadCharacterState | null>(null);
  const [globalBoard, setGlobalBoard] = useState<GlobalSquadLeaderboardEntry[]>([]);
  const [switchingId, setSwitchingId] = useState<CompanionId | null>(null);
  const [switchBanner, setSwitchBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !roomId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setSwitchBanner(null);

    Promise.all([
      fetchSquadCharacterState(roomId),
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

  const handleHostSwitch = async (nextId: CompanionId) => {
    if (!state?.is_host || switchingId || nextId === state.companion_id) return;
    setSwitchingId(nextId);
    setSwitchBanner(null);
    try {
      const updated = await setRoomCompanion(roomId, nextId);
      setState((prev) =>
        prev
          ? {
              ...prev,
              companion_id: updated.companion_id,
              companion_name: updated.companion_name,
            }
          : prev,
      );
      setSwitchBanner(t('companionsV1.squadCharSwitched'));
      onCompanionSwitched?.();
    } catch (err) {
      setSwitchBanner(err instanceof Error ? err.message : t('companionsV1.saveError'));
    } finally {
      setSwitchingId(null);
    }
  };

  const progress = calculateSquadLevelProgress(state?.xp_total ?? 0);
  const gearList = getSquadGearForLevel(state?.level ?? progress.level);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('companionsV1.squadCharTitle')}
      testID="squad-character-detail-sheet"
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetScroll}>
        <View style={styles.sheetHeader}>
          <View style={styles.flex}>
            <Text variant="eyebrow" color="textLo">
              {state?.room_name ?? t('companionsV1.squadCharTitle')}
            </Text>
            <Text variant="titleM" color="textHi">
              {t('companionsV1.squadCharTitle')}
            </Text>
          </View>
          <IconButton
            icon={<CloseIcon size={18} color={colors.textHi} />}
            inSheet
            accessibilityLabel={t('common.cancel')}
            onPress={onClose}
            testID="close-squad-character-sheet"
          />
        </View>

        <Segmented
          options={[
            { value: 'squad', label: t('companionsV1.squadCharTitle') },
            { value: 'global', label: t('companionsV1.globalLeaderboardTab') },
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
            <Card variant="inner" style={styles.stageCard} testID="squad-char-stage">
              <Companion character={state.companion_id} state="steps" size={104} priority={9} />
              <Text variant="titleM" color="textHi" style={styles.mtSm}>
                {state.companion_name}
              </Text>
              <View style={styles.badgeRow}>
                <Badge
                  label={t('companionsV1.squadLevelLabel', { level: state.level })}
                  variant="pro"
                />
                <Badge
                  label={t('companionsV1.squadStreakLabel', { days: state.squad_streak_days })}
                  variant="outlinePro"
                />
              </View>
              <View style={styles.xpBarBlock}>
                <View style={styles.xpLabelRow}>
                  <Text variant="meta" color="textMid" tabular>
                    {t('companionsV1.squadXpProgress', {
                      current: progress.xpInLevel,
                      total: 100,
                    })}
                  </Text>
                  <Text variant="meta" color="textLo" tabular>
                    {t('companionsV1.squadXpToNext', {
                      remaining: progress.xpToNextLevel,
                      next: state.level + 1,
                    })}
                  </Text>
                </View>
                <ProgressBar progress={progress.progressRatio} />
              </View>
              <Text variant="meta" color="textLo" style={styles.rulesNote}>
                {t('companionsV1.squadXpRulesNote')}
              </Text>
            </Card>

            {/* Unlocked gear milestones */}
            <View style={styles.subSection}>
              <Text variant="eyebrow" color="textLo">
                {t('companionsV1.squadGearEyebrow')}
              </Text>
              <View style={styles.gearRow}>
                {gearList.map((gear) => (
                  <Card
                    key={gear.id}
                    variant={gear.unlocked ? 'highlight' : 'default'}
                    style={styles.gearChip}
                  >
                    <Text variant="label" color={gear.unlocked ? 'apricot' : 'textLo'}>
                      {gear.name}
                    </Text>
                    <Text variant="meta" color="textLo" tabular>
                      {`L${gear.level}`}
                    </Text>
                  </Card>
                ))}
              </View>
            </View>

            {/* Host-only switch squad character */}
            {state.is_host ? (
              <View style={styles.subSection} testID="host-switch-squad-character">
                <Text variant="eyebrow" color="textLo">
                  {t('companionsV1.switchSquadCharLabel')}
                </Text>
                {switchBanner ? (
                  <Text variant="meta" color="apricot">
                    {switchBanner}
                  </Text>
                ) : null}
                <View style={styles.switchCharsRow}>
                  {COMPANION_IDS.map((id) => {
                    const def = COMPANION_CATALOG[id];
                    const active = state.companion_id === id;
                    return (
                      <Pressable
                        key={id}
                        disabled={Boolean(switchingId)}
                        onPress={() => void handleHostSwitch(id)}
                        accessibilityRole="button"
                        accessibilityLabel={def.name}
                        style={[styles.switchCharBtn, active ? styles.switchCharActive : null]}
                        testID={`host-select-char-${id}`}
                      >
                        <Companion character={id} state="idle" size={44} showPosterOnly />
                        <Text variant="label" color={active ? 'apricot' : 'textHi'}>
                          {def.name}
                        </Text>
                        {active ? <CheckIcon size={14} color={colors.apricot} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* THIS WEEK'S XP member breakdown */}
            <View style={styles.subSection} testID="squad-weekly-xp-leaderboard">
              <Text variant="eyebrow" color="textLo">
                {t('companionsV1.squadWeeklyXpEyebrow')}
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
                        {t('companionsV1.squadXpTotalMember', { total: member.xp_total })}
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
              {t('companionsV1.globalLeaderboardSub')}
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
                  <Companion character={squad.companion_id} state="idle" size={40} showPosterOnly />
                  <View style={styles.flex}>
                    <Text variant="rowTitle" color="textHi">
                      {squad.room_name}
                    </Text>
                    <Text variant="meta" color="textLo" tabular>
                      {t('companionsV1.globalLeaderboardMembers', {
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
  companionId: CompanionId;
  companionName: string;
  squadName: string;
  level: number;
  onShareWithSquad: () => void;
  onClose: () => void;
}

/**
 * Screen 148: Squad Level Up celebration modal ("Bean grew to Level 4").
 */
export function SquadLevelUpModalV1({
  visible,
  companionId,
  companionName,
  squadName,
  level,
  onShareWithSquad,
  onClose,
}: SquadLevelUpModalV1Props): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const unlockedGear = getNewGearForLevel(level);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.levelUpOverlay} testID="modal-squad-level-up">
        <View style={styles.levelUpCenter}>
          <View style={styles.levelUpRing}>
            <Companion character={companionId} state="steps" size={112} priority={10} />
          </View>

          <Text variant="eyebrow" color="apricot" style={styles.mtMd}>
            {t('companionsV1.squadLevelUpEyebrow')}
          </Text>

          <View style={styles.levelUpHeadlineWrap}>
            <ScreenTitle
              title={`${t('companionsV1.squadLevelUpHeadline', { name: companionName })}${t('companionsV1.squadLevelUpAccent', { level })}`}
              accentWord={t('companionsV1.squadLevelUpAccent', { level })}
              subtitle={t('companionsV1.squadLevelUpSub', { squad: squadName })}
            />
          </View>

          {unlockedGear ? (
            <Card variant="default" style={styles.newGearCard}>
              <View style={styles.newGearRow}>
                <View style={styles.gearIconBox}>
                  <TrophyIcon size={18} color={colors.apricot} />
                </View>
                <View style={styles.flex}>
                  <Text variant="eyebrow" color="textLo">
                    {t('companionsV1.squadLevelUpNewGear')}
                  </Text>
                  <Text variant="titleS" color="textHi">
                    {unlockedGear.name}
                  </Text>
                </View>
              </View>
            </Card>
          ) : null}

          <View style={styles.levelUpActions}>
            <PrimaryButton
              title={t('companionsV1.squadLevelUpShare')}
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
                {t('companionsV1.squadLevelUpClose')}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pickBlock: {
    gap: space.xs,
    marginTop: space.xs,
  },
  pickList: {
    gap: space.xs,
    marginTop: space.xs,
  },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  pickTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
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
  switchCharsRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  switchCharBtn: {
    flex: 1,
    minHeight: 88,
    backgroundColor: colors.s2,
    borderRadius: radius.optionCard,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xs,
    gap: space.xs,
  },
  switchCharActive: {
    borderColor: colors.apricot,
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
    width: 132,
    height: 132,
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
  mtXs: {
    marginTop: space.xs,
  },
  mtSm: {
    marginTop: space.sm,
  },
  mtMd: {
    marginTop: space.md,
  },
});

export { fonts };
