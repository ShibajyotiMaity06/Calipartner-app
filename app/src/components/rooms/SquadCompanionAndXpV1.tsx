import React, { useEffect, useRef, useState } from 'react';
import * as RN from 'react-native';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Rect, Text as SvgText } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  COMPANION_CATALOG,
  COMPANION_IDS,
  calculateSquadLevelProgress,
  formatCompanionPrice,
  getCompanionDefinition,
  getNewGearForLevel,
  isCompanionUnlocked,
  type CompanionId,
  type CompanionState,
} from '@calipartner/core';
import {
  AvatarRing,
  Badge,
  Card,
  CheckIcon,
  CloseIcon,
  IconButton,
  LockIcon,
  PrimaryButton,
  ProgressBar,
  ScreenTitle,
  SecondaryButton,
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
import { useCompanion } from '@/hooks/useCompanion';
import { useSubscription } from '@/hooks/useSubscription';
import { escapeXml, shareSvgMarkupAsPng, shareSvgRefAsPng } from '@/services/shareCard';
import {
  fetchGlobalSquadLeaderboard,
  fetchSquadCharacterState,
  setRoomCompanion,
  type GlobalSquadLeaderboardEntry,
  type SquadCharacterState,
} from '@/services/companionService';
import { getLocale, t } from '@/i18n';

export {
  PickSquadCharacterSectionV1,
  type PickSquadCharacterSectionV1Props,
} from './PickSquadCharacterSectionV1';

export interface SquadCharacterCardV1Props {
  companionId: CompanionId;
  companionName?: string | null;
  companionState?: CompanionState;
  xpTotal: number;
  level: number;
  streakDays: number;
  onPress: () => void;
}

export function SquadCharacterCardV1({
  companionId,
  companionName,
  companionState = 'idle',
  xpTotal,
  level,
  streakDays,
  onPress,
}: SquadCharacterCardV1Props): React.JSX.Element {
  const def = getCompanionDefinition(companionId);
  const progress = calculateSquadLevelProgress(xpTotal);
  const displayName = companionName?.trim() || def.name;
  const resolvedLevel = level || progress.level;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${displayName} ${t('companionsV1.squadLevelLabel', { level: resolvedLevel })}`}
      style={({ pressed }) => [styles.heroMascotWrap, pressed ? styles.heroMascotPressed : null]}
      testID="squad-character-summary-card"
    >
      <Companion
        character={def.id}
        state={companionState}
        size={136}
        priority={9}
        testID="squad-hero-mascot"
      />
      <View style={styles.heroInfoBlock}>
        <View style={styles.heroTitleRow}>
          <Text variant="titleS" color="textHi">
            {displayName}
          </Text>
          <Badge
            label={t('companionsV1.squadLevelLabel', { level: resolvedLevel })}
            variant="pro"
          />
          {streakDays > 0 ? (
            <Badge
              label={t('companionsV1.squadStreakLabel', { days: streakDays })}
              variant="outlinePro"
            />
          ) : null}
        </View>
        <View style={styles.heroXpTrackWrap}>
          <View style={styles.xpLabelRow}>
            <Text variant="meta" color="textLo" tabular>
              {t('companionsV1.squadXpProgress', {
                current: progress.xpInLevel,
                total: 100,
              })}
            </Text>
            <Text variant="meta" color="textLo" tabular>
              {t('companionsV1.switchSquadCharLabel')}
            </Text>
          </View>
          <ProgressBar progress={progress.progressRatio} />
        </View>
      </View>
    </Pressable>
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

  const { unlockedCompanions, purchaseCompanion, refreshCompanions } = useCompanion();
  const { currentTier, hasActiveAccess, isTrial } = useSubscription();
  const isPro = currentTier === 'pro' && hasActiveAccess && !isTrial;
  const [buyingId, setBuyingId] = useState<CompanionId | null>(null);
  const loc = getLocale().toLowerCase();
  const isInr =
    loc.startsWith('en-in') ||
    loc.startsWith('hi') ||
    (() => {
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
        return tz.includes('Kolkata') || tz.includes('Calcutta');
      } catch {
        return false;
      }
    })();
  const displayCurrency: 'INR' | 'USD' = isInr ? 'INR' : 'USD';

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
    if (!state?.is_host || switchingId || buyingId || nextId === state.companion_id) return;
    const unlocked = isCompanionUnlocked(nextId, unlockedCompanions);
    if (!unlocked && nextId !== 'ember') {
      setBuyingId(nextId);
      setSwitchBanner(null);
      try {
        const status = await purchaseCompanion(nextId, isPro);
        if (status !== 'paid') {
          if (status === 'redirected') {
            setSwitchBanner(t('companionsV1.purchaseRedirected'));
          } else if (status === 'cancelled') {
            setSwitchBanner(t('companionsV1.purchaseCancelled'));
          }
          return;
        }
        await refreshCompanions().catch(() => {});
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
        setBuyingId(null);
      }
      return;
    }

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

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={state?.companion_name ?? t('companionsV1.squadCharTitle')}
      testID="squad-character-detail-sheet"
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetScroll}>
        <View style={styles.sheetHeader}>
          <View style={styles.flex}>
            <Text variant="eyebrow" color="textLo">
              {state?.room_name ?? t('companionsV1.squadCharTitle')}
            </Text>
            <Text variant="titleM" color="textHi">
              {state?.companion_name ?? t('companionsV1.squadCharTitle')}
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
            <View style={styles.stageCard} testID="squad-char-stage">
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
                    const unlocked = isCompanionUnlocked(id, unlockedCompanions);
                    const priceText = formatCompanionPrice(id, displayCurrency);
                    return (
                      <Pressable
                        key={id}
                        disabled={Boolean(switchingId || buyingId)}
                        onPress={() => void handleHostSwitch(id)}
                        accessibilityRole="button"
                        accessibilityLabel={unlocked ? def.name : `${def.name} ${priceText}`}
                        style={[styles.switchCharBtn, active ? styles.switchCharActive : null]}
                        testID={`host-select-char-${id}`}
                      >
                        <Companion character={id} state="idle" size={44} showPosterOnly />
                        <Text variant="label" color={active ? 'apricot' : 'textHi'}>
                          {def.name}
                        </Text>
                        {active ? (
                          <CheckIcon size={14} color={colors.apricot} />
                        ) : !unlocked ? (
                          <View style={styles.unlockPriceRow}>
                            <LockIcon size={11} color={colors.textLo} />
                            <Text variant="micro" color="apricot">
                              {buyingId === id ? '…' : priceText}
                            </Text>
                          </View>
                        ) : null}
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
  const { reduceMotion } = useCompanion();
  const companionDef = getCompanionDefinition(companionId);
  const unlockedGear = getNewGearForLevel(level);
  const svgRef = useRef<Svg>(null);
  const [sharingCard, setSharingCard] = useState(false);
  const [shareError, setShareError] = useState(false);
  const AnimatedApi = Object.prototype.hasOwnProperty.call(RN, 'Animated')
    ? RN.Animated
    : undefined;
  const pulse = useRef(AnimatedApi?.Value ? new AnimatedApi.Value(1) : null).current;

  useEffect(() => {
    if (!visible) return;
    setShareError(false);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [visible]);

  useEffect(() => {
    if (!visible || reduceMotion || !AnimatedApi || !pulse) {
      pulse?.setValue?.(1);
      return;
    }
    const loop = AnimatedApi.loop(
      AnimatedApi.sequence([
        AnimatedApi.timing(pulse, { toValue: 1.07, duration: 650, useNativeDriver: true }),
        AnimatedApi.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [visible, reduceMotion, AnimatedApi, pulse]);

  const storyW = 1080;
  const storyH = 1920;
  const cx = storyW / 2;
  const gearBlock = unlockedGear
    ? `<rect x="200" y="1320" width="680" height="170" rx="34" fill="${colors.s2}" stroke="${colors.hairlineLit}" stroke-width="2"/>` +
      `<text x="${cx}" y="1384" text-anchor="middle" font-size="24" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="5" fill="${colors.apricot}">${escapeXml(t('companionsV1.squadLevelUpNewGear'))}</text>` +
      `<text x="${cx}" y="1444" text-anchor="middle" font-size="44" font-family="${fonts.display}, Georgia, serif" fill="${colors.textHi}">${escapeXml(unlockedGear.name)}</text>`
    : '';

  const buildStorySvg = () => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${storyW}" height="${storyH}" viewBox="0 0 ${storyW} ${storyH}">
  <rect width="${storyW}" height="${storyH}" fill="${colors.bg0}"/>
  <rect x="44" y="44" width="${storyW - 88}" height="${storyH - 88}" rx="64" fill="none" stroke="${colors.hairline}" stroke-width="3"/>
  <circle cx="${cx}" cy="760" r="320" fill="none" stroke="${colors.apricot}" stroke-width="2" stroke-opacity="0.14"/>
  <circle cx="${cx}" cy="760" r="240" fill="none" stroke="${colors.apricot}" stroke-width="3" stroke-opacity="0.24"/>
  <circle cx="${cx}" cy="760" r="185" fill="${colors.s2}" stroke="${colors.apricot}" stroke-width="10"/>
  <text x="${cx}" y="300" text-anchor="middle" font-size="34" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="8" fill="${colors.apricot}">${escapeXml(t('shareMoments.levelUpCardEyebrow'))}</text>
  <text x="${cx}" y="790" text-anchor="middle" font-size="136" font-family="${fonts.display}, Georgia, serif" fill="${colors.apricot}">${level}</text>
  <text x="${cx}" y="860" text-anchor="middle" font-size="28" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="6" fill="${colors.textLo}">LEVEL</text>
  <text x="${cx}" y="1090" text-anchor="middle" font-size="68" font-family="${fonts.display}, Georgia, serif" fill="${colors.textHi}">${escapeXml(`${companionName} · ${companionDef.species}`)}</text>
  <text x="${cx}" y="1175" text-anchor="middle" font-size="40" font-family="${fonts.medium}, sans-serif" fill="${colors.textMid}">${escapeXml(t('companionsV1.squadLevelUpSub', { squad: squadName }))}</text>
  ${gearBlock}
  <text x="${cx}" y="1720" text-anchor="middle" font-size="38" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="6" fill="${colors.apricot}">CALIPARTNER</text>
</svg>`;

  const handleShareStoryCard = async () => {
    if (sharingCard) return;
    setSharingCard(true);
    setShareError(false);
    const fallback = `${companionName} grew to Level ${level} with ${squadName}${unlockedGear ? ` · Unlocked ${unlockedGear.name}` : ''} — CaliPartner`;
    try {
      const fileName = `calipartner-${companionId}-level-${level}.png`;
      if (Platform.OS === 'web') {
        await shareSvgMarkupAsPng(
          buildStorySvg(),
          storyW,
          storyH,
          fileName,
          `${companionName} Level ${level}`,
          fallback,
        );
      } else {
        await shareSvgRefAsPng(svgRef, fileName, `${companionName} Level ${level}`, fallback);
      }
    } catch {
      setShareError(true);
    } finally {
      setSharingCard(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.levelUpOverlay} testID="modal-squad-level-up">
        {/* Offscreen crisp 9:16 Story SVG for native PNG export */}
        <View pointerEvents="none" style={styles.offscreenSvgWrap}>
          <Svg ref={svgRef} width={270} height={480} viewBox={`0 0 ${storyW} ${storyH}`}>
            <Rect width={storyW} height={storyH} fill={colors.bg0} />
            <Rect
              x={44}
              y={44}
              width={storyW - 88}
              height={storyH - 88}
              rx={64}
              fill="none"
              stroke={colors.hairline}
              strokeWidth={3}
            />
            <Circle
              cx={cx}
              cy={760}
              r={320}
              fill="none"
              stroke={colors.apricot}
              strokeWidth={2}
              strokeOpacity={0.14}
            />
            <Circle
              cx={cx}
              cy={760}
              r={240}
              fill="none"
              stroke={colors.apricot}
              strokeWidth={3}
              strokeOpacity={0.24}
            />
            <Circle
              cx={cx}
              cy={760}
              r={185}
              fill={colors.s2}
              stroke={colors.apricot}
              strokeWidth={10}
            />
            <SvgText
              x={cx}
              y={300}
              textAnchor="middle"
              fontSize={34}
              fontFamily={fonts.bold}
              letterSpacing={8}
              fill={colors.apricot}
            >
              {t('shareMoments.levelUpCardEyebrow')}
            </SvgText>
            <SvgText
              x={cx}
              y={790}
              textAnchor="middle"
              fontSize={136}
              fontFamily={fonts.display}
              fill={colors.apricot}
            >
              {String(level)}
            </SvgText>
            <SvgText
              x={cx}
              y={860}
              textAnchor="middle"
              fontSize={28}
              fontFamily={fonts.bold}
              letterSpacing={6}
              fill={colors.textLo}
            >
              LEVEL
            </SvgText>
            <SvgText
              x={cx}
              y={1090}
              textAnchor="middle"
              fontSize={68}
              fontFamily={fonts.display}
              fill={colors.textHi}
            >
              {`${companionName} · ${companionDef.species}`}
            </SvgText>
            <SvgText
              x={cx}
              y={1175}
              textAnchor="middle"
              fontSize={40}
              fontFamily={fonts.medium}
              fill={colors.textMid}
            >
              {t('companionsV1.squadLevelUpSub', { squad: squadName })}
            </SvgText>
            {unlockedGear ? (
              <>
                <Rect
                  x={200}
                  y={1320}
                  width={680}
                  height={170}
                  rx={34}
                  fill={colors.s2}
                  stroke={colors.hairlineLit}
                  strokeWidth={2}
                />
                <SvgText
                  x={cx}
                  y={1384}
                  textAnchor="middle"
                  fontSize={24}
                  fontFamily={fonts.bold}
                  letterSpacing={5}
                  fill={colors.apricot}
                >
                  {t('companionsV1.squadLevelUpNewGear')}
                </SvgText>
                <SvgText
                  x={cx}
                  y={1444}
                  textAnchor="middle"
                  fontSize={44}
                  fontFamily={fonts.display}
                  fill={colors.textHi}
                >
                  {unlockedGear.name}
                </SvgText>
              </>
            ) : null}
            <SvgText
              x={cx}
              y={1720}
              textAnchor="middle"
              fontSize={38}
              fontFamily={fonts.bold}
              letterSpacing={6}
              fill={colors.apricot}
            >
              CALIPARTNER
            </SvgText>
          </Svg>
        </View>

        <View style={styles.levelUpCenter}>
          <View style={styles.levelUpHaloOuter}>
            <View style={styles.levelUpHaloInner}>
              {AnimatedApi?.View && pulse ? (
                <AnimatedApi.View
                  style={[styles.levelUpRing, { transform: [{ scale: pulse }] }]}
                  testID="level-up-animated-ring"
                >
                  <Companion character={companionId} state="run" size={116} priority={10} />
                </AnimatedApi.View>
              ) : (
                <View style={styles.levelUpRing}>
                  <Companion character={companionId} state="run" size={116} priority={10} />
                </View>
              )}
            </View>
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

          {shareError ? (
            <Text variant="meta" color="danger" accessibilityRole="alert" style={styles.mtSm}>
              {t('shareMoments.shareError')}
            </Text>
          ) : null}

          <View style={styles.levelUpActions}>
            <PrimaryButton
              title={t('companionsV1.squadLevelUpShare')}
              onPress={onShareWithSquad}
              testID="btn-level-up-share"
            />
            <SecondaryButton
              title={sharingCard ? t('shareMoments.sharing') : t('shareMoments.shareStoryCard')}
              disabled={sharingCard}
              onPress={() => void handleShareStoryCard()}
              testID="btn-level-up-share-card"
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
  offscreenSvgWrap: {
    position: 'absolute',
    width: 270,
    height: 480,
    opacity: 0.01,
    left: 0,
    top: 0,
  },
  levelUpHaloOuter: {
    width: 204,
    height: 204,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.apricotGlowHigh,
    backgroundColor: colors.apricotGlowSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelUpHaloInner: {
    width: 168,
    height: 168,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.apricotHalo,
    backgroundColor: colors.apricotGlowLow,
    alignItems: 'center',
    justifyContent: 'center',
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
  heroMascotWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.md,
    gap: space.sm,
  },
  heroMascotPressed: {
    opacity: 0.88,
  },
  heroInfoBlock: {
    width: '100%',
    alignItems: 'center',
    gap: space.xs,
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: space.xs,
  },
  heroXpTrackWrap: {
    width: '100%',
    gap: space.xs,
  },
  unlockPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
});

export { fonts };
