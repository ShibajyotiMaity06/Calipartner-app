import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PRICING_PLANS,
  evaluateTrialDayProgress,
  type CompanionId,
  type RoomMemberSnapshot,
  type SocialProfile,
} from '@calipartner/core';
import {
  AvatarRing,
  Badge,
  Card,
  CheckIcon,
  ChevronLeftIcon,
  CloseIcon,
  IconButton,
  PrimaryButton,
  ProgressBar,
  Radio,
  ScreenTitle,
  SecondaryButton,
  Sheet,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { PickSquadCharacterSectionV1 } from './PickSquadCharacterSectionV1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { getLocale, t } from '@/i18n';
import type { RoomSummary } from '@/types/rooms';

export function formatShortSquadDate(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(getLocale() || 'en-US', {
      day: 'numeric',
      month: 'short',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function getProQuoteStrings(): { monthlyAnnual: string; annualTotal: string } {
  const isInr = !getLocale().startsWith('en-US');
  const plan = isInr ? PRICING_PLANS.pro.inr : PRICING_PLANS.pro.usd;
  return {
    monthlyAnnual: plan.perMonthAnnual,
    annualTotal: plan.annual,
  };
}

export interface CreateSquadSheetV1Props {
  visible: boolean;
  isPlusOrPro: boolean;
  onClose: () => void;
  friends?: SocialProfile[];
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  onFindFriend?: () => void;
  onStartTrialSquad?: (
    name: string,
    friendIds?: string[],
    companionId?: CompanionId,
  ) => Promise<unknown>;
  onCreateSquad: (name: string, friendIds: string[], companionId?: CompanionId) => Promise<unknown>;
  onOpenPaywall: () => void;
  onJoinSquad: () => void;
}

/**
 * Screen 131 · Create a squad: Choose Free 7-day trial (no card) vs Go Pro,
 * or enter squad name when creating a trial or Pro squad.
 */
export function CreateSquadSheetV1({
  visible,
  isPlusOrPro,
  onClose,
  friends = [],
  loading = false,
  error = false,
  onRetry,
  onFindFriend,
  onStartTrialSquad,
  onCreateSquad,
  onOpenPaywall,
  onJoinSquad,
}: CreateSquadSheetV1Props): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const [choice, setChoice] = useState<'trial' | 'pro'>('trial');
  const [step, setStep] = useState<'choose' | 'name'>(isPlusOrPro ? 'name' : 'choose');
  const [name, setName] = useState('');
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [companionId, setCompanionId] = useState<CompanionId>('ember');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setStep(isPlusOrPro ? 'name' : 'choose');
    setChoice(isPlusOrPro ? 'pro' : 'trial');
    setErrorText(null);
    setBusy(false);
  }, [visible, isPlusOrPro]);

  const quote = getProQuoteStrings();

  const handlePrimaryChoice = () => {
    setErrorText(null);
    if (choice === 'pro' && !isPlusOrPro) {
      onOpenPaywall();
      return;
    }
    setStep('name');
  };

  const toggleFriend = (id: string) => {
    setSelectedFriends((curr) =>
      curr.includes(id) ? curr.filter((item) => item !== id) : [...curr, id],
    );
  };

  const handleCreate = async () => {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorText(t('squadTrialV1.createSheet.nameError'));
      return;
    }
    setBusy(true);
    setErrorText(null);
    try {
      const activeIds = selectedFriends.filter((id) => friends.some((friend) => friend.id === id));
      const friendIds = activeIds.length > 0 ? activeIds : undefined;
      if (!isPlusOrPro && choice === 'trial' && onStartTrialSquad) {
        if (companionId !== 'ember') {
          await onStartTrialSquad(trimmed, friendIds, companionId);
        } else {
          await onStartTrialSquad(trimmed, friendIds);
        }
      } else if (companionId !== 'ember') {
        await onCreateSquad(trimmed, activeIds, companionId);
      } else {
        await onCreateSquad(trimmed, activeIds);
      }
      setName('');
      setSelectedFriends([]);
      setCompanionId('ember');
      onClose();
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
      setErrorText(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('squadTrialV1.createSheet.title')}
      testID="squad-connect-modal"
    >
      <ScrollView keyboardShouldPersistTaps="handled">
        {step === 'choose' ? (
          <View style={styles.sheetStack} testID="create-squad-choice-step">
            <View style={styles.sheetHeaderRow}>
              <View style={styles.flex}>
                <Text variant="titleM" color="textHi">
                  {t('squadTrialV1.createSheet.title')}
                </Text>
                <Text variant="body" color="textLo" style={styles.mtXs}>
                  {t('squadTrialV1.createSheet.subtitle')}
                </Text>
              </View>
              <IconButton
                icon={<CloseIcon size={18} color={colors.textHi} />}
                accessibilityLabel={t('squadTrialV1.createSheet.closeLabel')}
                onPress={onClose}
                testID="close-create-squad"
              />
            </View>

            <Card
              variant={choice === 'trial' ? 'highlight' : 'default'}
              onPress={() => {
                setChoice('trial');
                setErrorText(null);
              }}
              accessibilityLabel={t('squadTrialV1.createSheet.trialTitle')}
              testID="option-trial-squad"
            >
              <View style={styles.optionHeader}>
                <Text variant="titleS" color="textHi" style={styles.boldLabel}>
                  {t('squadTrialV1.createSheet.trialTitle')}
                </Text>
                <Badge label={t('squadTrialV1.createSheet.trialBadge')} variant="pro" />
              </View>
              <View style={styles.checkList}>
                <CheckItem text={t('squadTrialV1.createSheet.trialPoint1')} />
                <CheckItem text={t('squadTrialV1.createSheet.trialPoint2')} />
                <CheckItem text={t('squadTrialV1.createSheet.trialPoint3')} />
              </View>
              <View style={styles.cardDivider} />
              <Text variant="meta" color="textLo">
                {t('squadTrialV1.createSheet.trialFootnote')}
              </Text>
            </Card>

            <Card
              variant={choice === 'pro' ? 'highlight' : 'default'}
              onPress={() => {
                setChoice('pro');
                setErrorText(null);
              }}
              accessibilityLabel={t('squadTrialV1.createSheet.proTitle')}
              testID="option-pro-squad"
            >
              <View style={styles.optionHeader}>
                <Text variant="titleS" color="textHi" style={styles.boldLabel}>
                  {t('squadTrialV1.createSheet.proTitle')}
                </Text>
                <Text variant="meta" color="textLo" tabular>
                  {`${quote.monthlyAnnual} · ${quote.annualTotal}`}
                </Text>
              </View>
              <View style={styles.checkList}>
                <CheckItem text={t('squadTrialV1.createSheet.proPoint1')} />
                <CheckItem text={t('squadTrialV1.createSheet.proPoint2')} />
              </View>
            </Card>

            <PrimaryButton
              title={
                choice === 'trial'
                  ? t('squadTrialV1.createSheet.ctaTrial')
                  : t('squadTrialV1.createSheet.ctaPro')
              }
              onPress={handlePrimaryChoice}
              testID="btn-create-squad-continue"
            />

            <Pressable
              onPress={() => {
                onClose();
                onJoinSquad();
              }}
              accessibilityRole="button"
              style={styles.centerLinkBtn}
              testID="btn-have-code-footer"
            >
              <Text variant="label" color="textLo">
                {t('squadTrialV1.createSheet.footerHasCode')}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.sheetStack} testID="create-squad-name-step">
            <View style={styles.sheetHeaderRow}>
              {!isPlusOrPro ? (
                <IconButton
                  icon={<ChevronLeftIcon size={18} color={colors.textHi} />}
                  accessibilityLabel={t('squadTrialV1.createSheet.backLabel')}
                  onPress={() => setStep('choose')}
                  testID="btn-create-squad-back"
                />
              ) : null}
              <View style={styles.flex}>
                <Text variant="titleM" color="textHi">
                  {t('squadTrialV1.createSheet.step2Title')}
                </Text>
                <Text variant="meta" color="textLo" style={styles.mtXs}>
                  {choice === 'trial' && !isPlusOrPro
                    ? t('squadTrialV1.createSheet.step2TrialNote')
                    : t('squadTrialV1.createSheet.step2ProNote')}
                </Text>
              </View>
              <IconButton
                icon={<CloseIcon size={18} color={colors.textHi} />}
                accessibilityLabel={t('squadTrialV1.createSheet.closeLabel')}
                onPress={onClose}
                testID="close-create-squad"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text variant="label" color="textMid">
                {t('squadTrialV1.createSheet.squadNameLabel')}
              </Text>
              <TextInput
                value={name}
                onChangeText={(val) => {
                  setName(val);
                  setErrorText(null);
                }}
                placeholder={t('squadTrialV1.createSheet.squadNamePlaceholder')}
                placeholderTextColor={colors.textOff}
                style={styles.nameInput}
                testID="input-squad-name"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text variant="label" color="textMid">
                {t('squadTrialV1.createSheet.inviteFriendsLabel')}
              </Text>
              {error ? (
                <>
                  <Text variant="body" color="danger" accessibilityRole="alert">
                    {t('friends.genericError')}
                  </Text>
                  {onRetry && (
                    <SecondaryButton
                      title={t('friends.retry')}
                      onPress={onRetry}
                      testID="squad-retry-friends"
                    />
                  )}
                </>
              ) : loading && !friends.length ? (
                <Text testID="squad-friends-loading" variant="body" color="textMid">
                  {t('common.loading')}
                </Text>
              ) : !friends.length ? (
                <>
                  <Text variant="body" color="textMid">
                    {t('friends.friendsEmpty')}
                  </Text>
                  {onFindFriend && (
                    <SecondaryButton
                      title={t('friends.search')}
                      onPress={onFindFriend}
                      testID="squad-find-friends"
                    />
                  )}
                </>
              ) : null}
              <View style={styles.friendChipRow}>
                {friends.map((friend) => {
                  const selected = selectedFriends.includes(friend.id);
                  return (
                    <Pressable
                      key={friend.id}
                      onPress={() => toggleFriend(friend.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={friend.nickname + ' @' + friend.username}
                      disabled={busy}
                      style={[styles.friendChip, selected ? styles.friendChipSelected : null]}
                      testID={`friend-chip-${friend.id}`}
                    >
                      {selected && <CheckIcon size={16} color={colors.onBrand} />}
                      <Text
                        variant="label"
                        style={styles.friendName}
                        color={selected ? 'onBrand' : 'textHi'}
                      >
                        {friend.nickname || friend.username}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <PickSquadCharacterSectionV1 value={companionId} onChange={setCompanionId} />

            {errorText ? (
              <Text variant="meta" color="danger" accessibilityRole="alert">
                {errorText}
              </Text>
            ) : null}

            <PrimaryButton
              title={
                choice === 'trial' && !isPlusOrPro
                  ? t('squadTrialV1.createSheet.createTrialAction')
                  : t('squadTrialV1.createSheet.createProAction')
              }
              loading={busy}
              onPress={() => void handleCreate()}
              testID="btn-submit-create-squad"
            />
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

/**
 * Screen 133 · Trial banner card rendered at the top of Squad Today.
 */
export function SquadTrialCardV1({
  room,
  isOwner,
  onGoPro,
  onTransfer,
}: {
  room: RoomSummary;
  isOwner: boolean;
  onGoPro: () => void;
  onTransfer: () => void;
}): React.JSX.Element | null {
  const progress = evaluateTrialDayProgress(room.host_trial_started_at, room.host_trial_ends_at);
  if (!room.host_on_trial || !progress) return null;

  const pauseDate = formatShortSquadDate(room.host_trial_ends_at);
  const daysText =
    progress.daysRemaining === 1
      ? t('squadTrialV1.trialCard.daysLeftOne')
      : t('squadTrialV1.trialCard.daysLeft', { count: progress.daysRemaining });

  return (
    <Card variant="highlight" testID="squad-trial-card">
      <View style={styles.trialTopRow}>
        <Text variant="eyebrow" color="apricot">
          {t('squadTrialV1.trialCard.eyebrow')}
        </Text>
        <Text variant="meta" color="textLo" tabular>
          {t('squadTrialV1.trialCard.dayOfSeven', {
            day: progress.dayNumber,
            total: progress.totalDays,
          })}
        </Text>
      </View>

      <View style={styles.daysNumberRow}>
        <Text variant="title" color="textHi" tabular style={styles.trialDaysNum}>
          {daysText}
        </Text>
        <Text variant="body" color="textLo">
          {` ${t('squadTrialV1.trialCard.leftUnit')}`}
        </Text>
      </View>

      <ProgressBar
        progress={progress.progressRatio}
        style={styles.mtSm}
        accessibilityLabel={t('squadTrialV1.trialCard.dayOfSeven', {
          day: progress.dayNumber,
          total: progress.totalDays,
        })}
      />

      <Text variant="meta" color="textMid" style={styles.mtMd}>
        {isOwner
          ? t('squadTrialV1.trialCard.pausesOn', { date: pauseDate })
          : t('squadTrialV1.trialCard.memberNote', {
              owner: room.plan_holder_name || 'Owner',
              date: pauseDate,
            })}
      </Text>

      {isOwner ? (
        <View style={styles.trialActionsRow}>
          <PrimaryButton
            compact
            compactHeight={44}
            title={t('squadTrialV1.trialCard.keepPro')}
            onPress={onGoPro}
            style={styles.flex}
            testID="btn-trial-keep-pro"
          />
          <Pressable
            onPress={onTransfer}
            accessibilityRole="button"
            style={styles.transferInlineBtn}
            testID="btn-trial-transfer"
          >
            <Text variant="buttonM" color="textHi">
              {t('squadTrialV1.trialCard.transfer')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </Card>
  );
}

/**
 * Screen 134 · Day 6–7 trial ending reminder sheet on app open.
 */
export function TrialEndingSheetV1({
  visible,
  roomName,
  memberCount,
  endsAtIso,
  daysRemaining,
  isOwner,
  onGoPro,
  onTransfer,
  onRemindTomorrow,
  onClose,
}: {
  visible: boolean;
  roomName: string;
  memberCount: number;
  endsAtIso?: string | null;
  daysRemaining: number;
  isOwner: boolean;
  onGoPro: () => void;
  onTransfer: () => void;
  onRemindTomorrow: () => void;
  onClose: () => void;
}): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const pauseDate = formatShortSquadDate(endsAtIso);
  const isToday = daysRemaining <= 1;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('squadTrialV1.endingSheet.badge')}
      testID="sheet-trial-ending"
    >
      <View style={styles.sheetStack}>
        <View style={styles.sheetHeaderRow}>
          <Badge label={t('squadTrialV1.endingSheet.badge')} variant="pro" />
          <IconButton
            icon={<CloseIcon size={18} color={colors.textHi} />}
            accessibilityLabel={t('squadTrialV1.createSheet.closeLabel')}
            onPress={onClose}
            testID="btn-close-trial-ending"
          />
        </View>

        <ScreenTitle
          title={
            isToday
              ? `${t('squadTrialV1.endingSheet.titleTodayPrefix')}${t('squadTrialV1.endingSheet.titleTodayAccent')}`
              : `${t('squadTrialV1.endingSheet.titleTomorrowPrefix')}${t('squadTrialV1.endingSheet.titleTomorrowAccent')}`
          }
          accentWord={
            isToday
              ? t('squadTrialV1.endingSheet.titleTodayAccent')
              : t('squadTrialV1.endingSheet.titleTomorrowAccent')
          }
          subtitle={t('squadTrialV1.endingSheet.body', {
            name: roomName,
            date: pauseDate,
            count: memberCount,
          })}
          spacingBottom={space.xs}
        />

        <Card variant="inner">
          <Text variant="meta" color="textMid">
            {t('squadTrialV1.endingSheet.reassurance')}
          </Text>
        </Card>

        <PrimaryButton
          title={t('squadTrialV1.endingSheet.ctaPro')}
          onPress={onGoPro}
          testID="btn-ending-go-pro"
        />

        {isOwner ? (
          <SecondaryButton
            title={t('squadTrialV1.endingSheet.ctaTransfer')}
            onPress={onTransfer}
            testID="btn-ending-transfer"
          />
        ) : null}

        <Pressable
          onPress={onRemindTomorrow}
          accessibilityRole="button"
          style={styles.centerLinkBtn}
          testID="btn-ending-remind-tomorrow"
        >
          <Text variant="label" color="textLo">
            {t('squadTrialV1.endingSheet.remindTomorrow')}
          </Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

/**
 * Screen 137 · Transfer ownership modal with member radio list.
 */
export function TransferOwnershipModalV1({
  visible,
  roomName,
  members,
  currentUserId,
  onClose,
  onSendRequest,
}: {
  visible: boolean;
  roomName: string;
  members: RoomMemberSnapshot[];
  currentUserId: string;
  onClose: () => void;
  onSendRequest: (targetUserId: string) => Promise<unknown>;
}): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const insets = useSafeAreaInsets();

  const candidates = useMemo(
    () => members.filter((member) => member.user_id !== currentUserId),
    [members, currentUserId],
  );
  const [selectedId, setSelectedId] = useState<string | null>(candidates[0]?.user_id ?? null);
  const [sending, setSending] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sentToName, setSentToName] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setSelectedId(candidates[0]?.user_id ?? null);
    setErrorText(null);
    setSentToName(null);
    setSending(false);
  }, [visible, candidates]);

  const selectedMember = candidates.find((m) => m.user_id === selectedId) ?? candidates[0] ?? null;

  const handleSubmit = async () => {
    if (!selectedMember) return;
    setSending(true);
    setErrorText(null);
    try {
      await onSendRequest(selectedMember.user_id);
      setSentToName(selectedMember.nickname || selectedMember.username);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
      setErrorText(msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      testID="modal-transfer-ownership"
    >
      <View
        style={[
          styles.fullScreenRoot,
          {
            paddingTop: Math.max(space.md, insets.top),
            paddingBottom: Math.max(space.lg, insets.bottom),
          },
        ]}
      >
        <View style={styles.fullScreenHeader}>
          <IconButton
            icon={<ChevronLeftIcon size={18} color={colors.textHi} />}
            accessibilityLabel={t('squadTrialV1.transferModal.backLabel')}
            onPress={onClose}
            testID="btn-transfer-back"
          />
          <Text variant="titleS" color="textHi" style={styles.boldLabel}>
            {t('squadTrialV1.transferModal.header')}
          </Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView contentContainerStyle={styles.fullScreenScroll}>
          {sentToName ? (
            <View style={styles.sentSuccessWrap} testID="transfer-sent-confirmation">
              <View style={styles.sentCheckBadge}>
                <CheckIcon size={24} color={colors.apricot} strokeWidth={2.5} />
              </View>
              <ScreenTitle
                eyebrow={roomName.toUpperCase()}
                title={`Request sent to ${sentToName}`}
                accentWord={sentToName}
                subtitle={t('squadTrialV1.transferModal.sentBody', { name: sentToName })}
                align="center"
                size="titleM"
                spacingBottom={space.sm}
              />
            </View>
          ) : (
            <>
              <ScreenTitle
                eyebrow={roomName.toUpperCase()}
                title={`${t('squadTrialV1.transferModal.titlePrefix')}${t('squadTrialV1.transferModal.titleAccent')}`}
                accentWord={t('squadTrialV1.transferModal.titleAccent')}
                subtitle={t('squadTrialV1.transferModal.subtitle')}
              />

              {candidates.length === 0 ? (
                <Text variant="body" color="textMid">
                  {t('squadTrialV1.transferModal.emptyMembers')}
                </Text>
              ) : (
                <Card variant="default" style={styles.memberPickerCard}>
                  {candidates.map((member, index) => {
                    const isSelected = selectedMember?.user_id === member.user_id;
                    const displayName = member.nickname || member.username || 'Member';
                    return (
                      <Pressable
                        key={member.user_id}
                        onPress={() => setSelectedId(member.user_id)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: isSelected }}
                        style={[
                          styles.memberRadioRow,
                          index > 0 ? styles.memberRadioDivider : null,
                        ]}
                        testID={`transfer-member-${member.user_id}`}
                      >
                        <AvatarRing
                          size={44}
                          progress={isSelected ? 1 : 0.45}
                          initial={displayName}
                          isSelf={isSelected}
                        />
                        <View style={styles.flex}>
                          <Text variant="rowTitle" color="textHi">
                            {displayName}
                          </Text>
                          <Text variant="meta" color="textLo">
                            {t('squadTrialV1.transferModal.activeRecently')}
                          </Text>
                        </View>
                        <Radio
                          selected={isSelected}
                          onSelect={() => setSelectedId(member.user_id)}
                        />
                      </Pressable>
                    );
                  })}
                </Card>
              )}

              {selectedMember ? (
                <Text variant="meta" color="textLo" style={styles.quietNote}>
                  {t('squadTrialV1.transferModal.note', {
                    name: selectedMember.nickname || selectedMember.username,
                  })}
                </Text>
              ) : null}
            </>
          )}

          {errorText ? (
            <Text variant="meta" color="danger" accessibilityRole="alert">
              {errorText}
            </Text>
          ) : null}
        </ScrollView>

        <View style={styles.footerPad}>
          {sentToName ? (
            <PrimaryButton
              title={t('squadTrialV1.transferModal.done')}
              onPress={onClose}
              testID="btn-transfer-done"
            />
          ) : (
            <PrimaryButton
              title={
                sending
                  ? t('squadTrialV1.transferModal.sending')
                  : t('squadTrialV1.transferModal.sendRequest', {
                      name: selectedMember?.nickname || selectedMember?.username || '',
                    })
              }
              disabled={!selectedMember || sending}
              loading={sending}
              onPress={() => void handleSubmit()}
              testID="btn-send-transfer-request"
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

/**
 * Screen 138 · Take over a paused squad with Pro.
 */
export function TakeOverSquadSheetV1({
  visible,
  squadName,
  onClose,
  onGoProAndTakeOver,
}: {
  visible: boolean;
  squadName: string;
  onClose: () => void;
  onGoProAndTakeOver: () => void;
}): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const quote = getProQuoteStrings();

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={`${t('squadTrialV1.takeOverSheet.titlePrefix')}${squadName}`}
      testID="sheet-take-over-squad"
    >
      <View style={styles.sheetStack}>
        <View style={styles.sheetHeaderRow}>
          <View style={styles.flex}>
            <ScreenTitle
              title={`${t('squadTrialV1.takeOverSheet.titlePrefix')}${squadName}`}
              accentWord={squadName}
              subtitle={t('squadTrialV1.takeOverSheet.subtitle')}
              size="titleM"
              spacingBottom={space.xs}
            />
          </View>
          <IconButton
            icon={<CloseIcon size={18} color={colors.textHi} />}
            accessibilityLabel={t('squadTrialV1.createSheet.closeLabel')}
            onPress={onClose}
            testID="btn-close-take-over"
          />
        </View>

        <View style={styles.checkList}>
          <CheckItem text={t('squadTrialV1.unpauseSheet.point1')} />
          <CheckItem text={t('squadTrialV1.unpauseSheet.point2')} />
          <CheckItem text={t('squadTrialV1.unpauseSheet.pointHostTitle')} />
        </View>

        <Card variant="inner">
          <Text variant="rowTitle" color="textHi">
            {t('squadTrialV1.takeOverSheet.annualTitle')}
          </Text>
          <Text variant="meta" color="textMid" tabular style={styles.mtXs}>
            {t('squadTrialV1.takeOverSheet.annualPrice', {
              price: quote.annualTotal,
              monthly: quote.monthlyAnnual,
            })}
          </Text>
        </Card>

        <PrimaryButton
          title={t('squadTrialV1.takeOverSheet.cta')}
          onPress={onGoProAndTakeOver}
          testID="btn-confirm-take-over"
        />

        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          style={styles.centerLinkBtn}
          testID="btn-take-over-not-now"
        >
          <Text variant="label" color="textLo">
            {t('squadTrialV1.takeOverSheet.notNow')}
          </Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

/**
 * Screenshot 3 · Screen 166: Invite needs the 7-day trial (or Pro if already used)
 * shown when a user on a Free solo room attempts to invite friends.
 */
export function InviteNeedsTrialSheetV1({
  visible,
  roomName,
  level = 1,
  companionId = 'ember',
  trialEligible = true,
  loading = false,
  onStartTrial,
  onGoPro,
  onClose,
}: {
  visible: boolean;
  roomName: string;
  level?: number;
  companionId?: CompanionId;
  trialEligible?: boolean;
  loading?: boolean;
  onStartTrial: () => void;
  onGoPro: () => void;
  onClose: () => void;
}): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const resolvedCompanion = companionId || 'ember';

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={`${t('squadTrialV1.inviteGate.titlePrefix')}${t('squadTrialV1.inviteGate.titleAccent')}`}
      testID="sheet-invite-needs-trial"
    >
      <View style={styles.sheetStack}>
        <View style={styles.inviteGateHeaderMeta}>
          <Text variant="rowTitle" color="textLo" numberOfLines={1} style={styles.flex}>
            {roomName}
          </Text>
          <Badge
            label={t('squadTrialV1.inviteGate.levelPill', { level })}
            variant="outlinePro"
            testID={`invite-gate-level-${resolvedCompanion}`}
          />
        </View>

        <ScreenTitle
          title={`${t('squadTrialV1.inviteGate.titlePrefix')}${t('squadTrialV1.inviteGate.titleAccent')}`}
          accentWord={t('squadTrialV1.inviteGate.titleAccent')}
          subtitle={t('squadTrialV1.inviteGate.body')}
          size="titleM"
          spacingBottom={space.xs}
        />

        <PrimaryButton
          title={
            trialEligible
              ? t('squadTrialV1.inviteGate.startTrialCta')
              : t('squadTrialV1.inviteGate.goProCta')
          }
          loading={loading}
          onPress={trialEligible ? onStartTrial : onGoPro}
          testID="btn-invite-gate-primary"
        />

        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          style={styles.centerLinkBtn}
          testID="btn-invite-gate-not-now"
        >
          <Text variant="label" color="textLo">
            {t('squadTrialV1.inviteGate.notNow')}
          </Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

function CheckItem({ text }: { text: string }): React.JSX.Element {
  return (
    <View style={styles.checkItemRow}>
      <View style={styles.checkCircle}>
        <CheckIcon size={14} color={colors.apricot} />
      </View>
      <Text variant="body" color="textMid" style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  sheetStack: {
    gap: space.md,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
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
  optionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  boldLabel: {
    fontFamily: fonts.bold,
  },
  checkList: {
    marginTop: space.md,
    gap: space.sm,
  },
  checkItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardDivider: {
    height: borders.width,
    backgroundColor: colors.hairline,
    marginVertical: space.md,
  },
  centerLinkBtn: {
    alignSelf: 'center',
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  fieldGroup: {
    gap: space.sm,
  },
  nameInput: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    borderRadius: radius.input,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.textHi,
  },
  friendChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  friendName: { flexShrink: 1 },
  friendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    maxWidth: '100%',
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    backgroundColor: colors.s2,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
  },
  friendChipSelected: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  trialTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  daysNumberRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: space.xs,
  },
  trialDaysNum: {
    fontFamily: fonts.display,
  },
  trialActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.md,
  },
  transferInlineBtn: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: space.md,
    justifyContent: 'center',
  },
  fullScreenRoot: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  fullScreenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
  },
  headerSpacer: {
    width: layout.minTouchTarget,
  },
  fullScreenScroll: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.md,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  memberPickerCard: {
    paddingVertical: space.xs,
  },
  memberRadioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  memberRadioDivider: {
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
  },
  quietNote: {
    paddingHorizontal: space.xs,
    lineHeight: 20,
  },
  sentSuccessWrap: {
    alignItems: 'center',
    paddingVertical: space.xxl,
    gap: space.md,
  },
  sentCheckBadge: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerPad: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.md,
  },
  inviteGateHeaderMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
});
