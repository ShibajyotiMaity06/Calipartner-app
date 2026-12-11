import React, { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { PRICING_PLANS } from '@calipartner/core';
import {
  Badge,
  Card,
  ChartBarIcon,
  ChatBubbleIcon,
  CheckIcon,
  DumbbellIcon,
  PrimaryButton,
  ScreenTitle,
  SecondaryButton,
  Text,
  UtensilsIcon,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { Companion } from '@/components/companions/Companion';
import { getLocale, t } from '@/i18n';
import type { RoomSummary } from '@/types/rooms';
import { formatShortSquadDate } from './SquadTrialModalsV1';

export interface LockedRoomPausedStateProps {
  room?: RoomSummary | null;
  currentUserId?: string | null;
  members?: Array<{ user_id?: string; nickname?: string | null; username?: string | null }>;
  onKeepRoomGoing: () => void;
  onTransferOwnership?: () => void;
  onTakeOverSquad?: () => void;
  onAskOwnerToResume?: () => Promise<void>;
  onAcceptTransferWithPro?: () => void;
  onDeclineTransfer?: () => Promise<void>;
  onLeaveRoom?: () => void;
}

/**
 * Screens 135 & 136 · Paused Squad View (Owner vs Member + pending ownership transfer).
 */
export function LockedRoomPausedState({
  room,
  currentUserId,
  members,
  onKeepRoomGoing,
  onTransferOwnership,
  onTakeOverSquad,
  onAskOwnerToResume,
  onAcceptTransferWithPro,
  onDeclineTransfer,
  onLeaveRoom,
}: LockedRoomPausedStateProps): React.JSX.Element {
  const [reminded, setReminded] = useState(false);
  const [asking, setAsking] = useState(false);

  const isOwner = Boolean(
    room &&
    (room.role === 'host' ||
      (currentUserId && room.plan_holder_id && room.plan_holder_id === currentUserId)),
  );

  const ownerName = room?.plan_holder_name?.trim() || 'Owner';
  const squadName = room?.name?.trim() || 'Your squad';
  const memberCount = room?.member_count ?? 1;
  const endDate =
    formatShortSquadDate(room?.host_trial_ends_at ?? room?.locked_at ?? room?.created_at) ||
    'today';
  const lapsedFromPlan = room?.host_lapsed_reason === 'pro';
  const isInr = !getLocale().startsWith('en-US');
  const proQuote = isInr ? PRICING_PLANS.pro.inr : PRICING_PLANS.pro.usd;
  const companionId = room?.companion_id ?? 'ember';

  const handleLeaveConfirm = () => {
    const title = t('squadTrialV1.paused.leaveConfirmTitle');
    const body = t('squadTrialV1.paused.leaveConfirmBody');
    const webConfirm =
      typeof globalThis !== 'undefined'
        ? (globalThis as unknown as { confirm?: (msg: string) => boolean }).confirm
        : undefined;
    if (Platform.OS === 'web' && typeof webConfirm === 'function') {
      if (webConfirm(body) && onLeaveRoom) onLeaveRoom();
      return;
    }

    Alert.alert(title, body, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('squadTrialV1.paused.leaveSquad'),
        style: 'destructive',
        onPress: onLeaveRoom,
      },
    ]);
  };

  const handleAskOwner = async () => {
    if (!onAskOwnerToResume || asking || reminded) return;
    setAsking(true);
    try {
      await onAskOwnerToResume();
      setReminded(true);
    } catch {
      /* errors stay non-blocking on gentle nudge */
    } finally {
      setAsking(false);
    }
  };

  const otherNames = (members ?? [])
    .filter((m) => m.user_id !== currentUserId)
    .map((m) => (m.nickname || m.username || '').trim())
    .filter(Boolean);
  const firstMember = otherNames[0] || 'Rahul';
  const secondMember = otherNames[1] || 'Priya';

  const motivationRows = [
    {
      key: 'workout',
      icon: <DumbbellIcon size={16} color={colors.apricot} />,
      text: t('squadTrialV1.paused.motiveWorkout', { name: firstMember }),
    },
    {
      key: 'protein',
      icon: <UtensilsIcon size={16} color={colors.apricot} />,
      text: t('squadTrialV1.paused.motiveProtein', { name: secondMember }),
    },
    {
      key: 'streak',
      icon: <ChartBarIcon size={16} color={colors.apricot} />,
      text: t('squadTrialV1.paused.motiveStreak'),
    },
    {
      key: 'chat',
      icon: <ChatBubbleIcon size={16} color={colors.apricot} />,
      text: t('squadTrialV1.paused.motiveChat'),
    },
  ];

  return (
    <View style={styles.container} testID="screen-locked-room-paused">
      {room?.pending_transfer_to_me ? (
        <Card variant="highlight" style={styles.mbLg} testID="paused-pending-transfer-banner">
          <Text variant="body" color="textHi">
            {t('squadTrialV1.paused.pendingTransferBanner', {
              from: room.pending_transfer_from_name || ownerName,
              name: squadName,
            })}
          </Text>
          <View style={styles.transferBannerBtns}>
            <PrimaryButton
              compact
              compactHeight={44}
              title={t('squadTrialV1.paused.pendingTransferAccept')}
              onPress={onAcceptTransferWithPro ?? onKeepRoomGoing}
              style={styles.flex}
              testID="btn-accept-transfer-pro"
            />
            {onDeclineTransfer ? (
              <SecondaryButton
                size="compact48"
                fullWidth={false}
                title={t('squadTrialV1.paused.pendingTransferDecline')}
                onPress={() => void onDeclineTransfer()}
                testID="btn-decline-transfer"
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      <View style={styles.dormantMascotStage} testID="paused-dormant-mascot">
        <View style={styles.restingMascotOpacity}>
          <Companion
            character={companionId}
            state="idle"
            size={120}
            showPosterOnly
            testID="paused-mascot-companion"
          />
        </View>
        <Badge label={t('squadTrialV1.unpauseSheet.restingBadge')} variant="outlinePro" />
      </View>

      <Card variant="hero" style={styles.heroCard}>
        <ScreenTitle
          title={`${t('squadTrialV1.unpauseSheet.titlePrefix')}${squadName}`}
          accentWord={squadName}
          subtitle={
            isOwner
              ? t(
                  lapsedFromPlan
                    ? 'squadTrialV1.paused.ownerBodyPlan'
                    : 'squadTrialV1.paused.ownerBody',
                  {
                    date: endDate || '',
                    count: memberCount,
                  },
                )
              : t(
                  lapsedFromPlan
                    ? 'squadTrialV1.paused.memberBodyPlan'
                    : 'squadTrialV1.paused.memberBody',
                  { owner: ownerName },
                )
          }
          align="center"
          size="titleM"
          spacingBottom={space.md}
          testID="text-locked-room-title"
        />

        <View style={styles.unpauseChecksWrap}>
          <View style={styles.unpauseCheckRow}>
            <View style={styles.unpauseCheckCircle}>
              <CheckIcon size={12} color={colors.textMid} />
            </View>
            <Text variant="body" color="textHi" style={styles.flex}>
              {t('squadTrialV1.unpauseSheet.point1')}
            </Text>
          </View>
          <View style={[styles.unpauseCheckRow, styles.pausedRowDivider]}>
            <View style={styles.unpauseCheckCircle}>
              <CheckIcon size={12} color={colors.textMid} />
            </View>
            <Text variant="body" color="textHi" style={styles.flex}>
              {t('squadTrialV1.unpauseSheet.point2')}
            </Text>
          </View>
          {!isOwner ? (
            <View style={[styles.unpauseCheckRow, styles.pausedRowDivider]}>
              <View style={styles.unpauseCheckCircle}>
                <CheckIcon size={12} color={colors.textMid} />
              </View>
              <View style={styles.flex}>
                <Text variant="body" color="textHi">
                  {t('squadTrialV1.unpauseSheet.pointHostTitle')}
                </Text>
                <Text variant="meta" color="textLo">
                  {t('squadTrialV1.unpauseSheet.pointHostSub', { owner: ownerName })}
                </Text>
              </View>
            </View>
          ) : null}
        </View>

        <Card variant="inner" style={styles.priceBox}>
          <Text variant="rowTitle" color="textHi">
            {t('squadTrialV1.unpauseSheet.priceCardTitle', { annual: proQuote.annual })}
          </Text>
          <Text variant="meta" color="textLo">
            {t('squadTrialV1.unpauseSheet.priceCardSub', { monthly: proQuote.perMonthAnnual })}
          </Text>
        </Card>

        <View style={styles.actionStack}>
          {isOwner ? (
            <>
              <PrimaryButton
                title={t('squadTrialV1.paused.resumePro')}
                onPress={onKeepRoomGoing}
                testID="btn-resume-with-pro"
              />
              {onTransferOwnership ? (
                <SecondaryButton
                  title={t('squadTrialV1.paused.transferOwnership')}
                  onPress={onTransferOwnership}
                  testID="btn-paused-transfer-ownership"
                />
              ) : null}
            </>
          ) : (
            <>
              <PrimaryButton
                title={t('squadTrialV1.paused.takeOver')}
                onPress={onTakeOverSquad ?? onKeepRoomGoing}
                testID="btn-take-over-squad"
              />
              {onAskOwnerToResume ? (
                <SecondaryButton
                  title={
                    reminded
                      ? t('squadTrialV1.paused.askedOwner', { owner: ownerName })
                      : t('squadTrialV1.paused.askOwner', { owner: ownerName })
                  }
                  disabled={asking || reminded}
                  onPress={() => void handleAskOwner()}
                  testID="btn-ask-owner-resume"
                />
              ) : null}
            </>
          )}

          {onLeaveRoom ? (
            <Pressable
              onPress={handleLeaveConfirm}
              accessibilityRole="button"
              style={styles.leaveLink}
              testID="btn-leave-locked-room"
            >
              <Text variant="label" color="textLo">
                {t('squadTrialV1.paused.leaveSquad')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </Card>

      <Card variant="default" style={styles.pauseListCard} testID="paused-motivation-card">
        {motivationRows.map((item, index) => (
          <View
            key={item.key}
            style={[styles.pausedRow, index > 0 ? styles.pausedRowDivider : null]}
          >
            <View style={styles.lockTile}>{item.icon}</View>
            <View style={styles.flex}>
              <Text variant="body" color="textHi">
                {item.text}
              </Text>
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    paddingVertical: space.sm,
  },
  mbLg: {
    marginBottom: space.lg,
  },
  transferBannerBtns: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.md,
  },
  heroCard: {
    alignItems: 'stretch',
  },
  dormantMascotStage: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    marginBottom: space.md,
  },
  restingMascotOpacity: {
    opacity: 0.45,
  },
  unpauseChecksWrap: {
    marginBottom: space.md,
  },
  unpauseCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  unpauseCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priceBox: {
    marginBottom: space.md,
    gap: space.xs,
  },
  centerBadgeWrap: {
    alignItems: 'center',
    marginBottom: space.md,
  },
  pauseTile: {
    width: 52,
    height: 52,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarCircle: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerInitialText: {
    fontFamily: fonts.bold,
  },
  actionStack: {
    gap: space.sm,
  },
  leaveLink: {
    alignSelf: 'center',
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  pauseListCard: {
    marginTop: space.lg,
    paddingVertical: space.xs,
  },
  pausedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  pausedRowDivider: {
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
  },
  lockTile: {
    width: 40,
    height: 40,
    borderRadius: radius.control,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
