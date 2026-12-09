import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Badge,
  Card,
  CheckIcon,
  ChevronLeftIcon,
  IconButton,
  PrimaryButton,
  ScreenTitle,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';
import type { RoomCodeLookupPreview } from '@/types/rooms';
import { AvatarCluster } from './SquadUiHelpers';

interface JoinByCodeModalProps {
  visible: boolean;
  onClose: () => void;
  onJoinByCode: (code: string) => Promise<unknown>;
  onLookupCode?: (code: string) => Promise<RoomCodeLookupPreview>;
  onTakeOverPausedCode?: (code: string, squadName?: string) => void;
  onOpenExistingRoom?: (roomId: string) => void;
  onStartOwn?: () => void;
}

/**
 * Screen 132 · Join a squad by invite code with live squad preview.
 * Free users join active rooms for free; paused codes clearly offer Pro ownership takeover.
 */
export function JoinByCodeModal({
  visible,
  onClose,
  onJoinByCode,
  onLookupCode,
  onTakeOverPausedCode,
  onOpenExistingRoom,
  onStartOwn,
}: JoinByCodeModalProps) {
  useBrowserModalBack(visible, onClose);
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [preview, setPreview] = useState<RoomCodeLookupPreview | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setCode('');
      setPreview(null);
      setErrorMsg(null);
      setLookupLoading(false);
      setLoading(false);
    }
  }, [visible]);

  useEffect(() => {
    const trimmed = code.trim().toUpperCase();
    if (!visible || !onLookupCode || trimmed.length < 4) {
      setPreview(null);
      setLookupLoading(false);
      return;
    }

    let cancelled = false;
    setLookupLoading(true);
    const timer = setTimeout(() => {
      void onLookupCode(trimmed)
        .then((res) => {
          if (!cancelled) {
            setPreview(res);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPreview(null);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLookupLoading(false);
          }
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, visible, onLookupCode]);

  const handleSubmit = async () => {
    const trimmed = code.trim().toUpperCase();
    if (trimmed.length < 4) {
      setErrorMsg(t('rooms.joinModal.errorCodeLength'));
      return;
    }

    if (preview?.found && preview.is_frozen && onTakeOverPausedCode) {
      onTakeOverPausedCode(trimmed, preview.name);
      return;
    }

    if (preview?.found && preview.is_member && preview.room_id && onOpenExistingRoom) {
      onOpenExistingRoom(preview.room_id);
      onClose();
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      await onJoinByCode(trimmed);
      setCode('');
      onClose();
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
      if (msg.includes('MAX_ROOMS_REACHED')) {
        setErrorMsg(t('rooms.joinModal.errorMaxRooms'));
      } else if (msg.includes('ROOM_FULL')) {
        setErrorMsg(t('rooms.roomFull.memberNotice'));
      } else if (msg.includes('ROOM_LOCKED')) {
        if (onTakeOverPausedCode) {
          onTakeOverPausedCode(trimmed, preview?.name);
        } else {
          setErrorMsg(t('squadTrialV1.joinCode.pausedNotice'));
        }
      } else if (msg.includes('ROOM_NOT_FOUND')) {
        setErrorMsg(t('squadTrialV1.joinCode.notFound'));
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const trimmedCode = code.trim().toUpperCase();
  const isPausedPreview = Boolean(preview?.found && preview.is_frozen);
  const memberLabel =
    preview?.member_count === 1
      ? t('squadTrialV1.joinCode.memberCountOne')
      : t('squadTrialV1.joinCode.memberCount', { count: preview?.member_count ?? 1 });

  const ctaTitle = isPausedPreview
    ? t('squadTrialV1.joinCode.takeOverCta')
    : preview?.found && preview.is_member && preview.name
      ? t('squadTrialV1.joinCode.openSquadCta', { name: preview.name })
      : preview?.found && preview.name
        ? t('squadTrialV1.joinCode.joinCta', { name: preview.name })
        : t('rooms.joinModal.submitBtn');

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      testID="modal-join-by-code"
    >
      <View
        style={[
          styles.root,
          {
            paddingTop: Math.max(space.md, insets.top),
            paddingBottom: Math.max(space.lg, insets.bottom),
          },
        ]}
      >
        <View style={styles.topBar}>
          <IconButton
            icon={<ChevronLeftIcon size={18} color={colors.textHi} />}
            accessibilityLabel={t('squadTrialV1.joinCode.backLabel')}
            onPress={onClose}
            testID="btn-close-join-modal"
          />
          <Text variant="titleS" color="textHi" style={styles.boldText}>
            {t('squadTrialV1.joinCode.header')}
          </Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView contentContainerStyle={styles.scrollBody} keyboardShouldPersistTaps="handled">
          <ScreenTitle
            title={`${t('squadTrialV1.joinCode.titlePrefix')}${t('squadTrialV1.joinCode.titleAccent')}`}
            accentWord={t('squadTrialV1.joinCode.titleAccent')}
            subtitle={t('squadTrialV1.joinCode.subtitle')}
            spacingBottom={space.xl}
          />

          <TextInput
            value={code}
            onChangeText={(txt) => {
              setCode(txt.toUpperCase());
              setErrorMsg(null);
            }}
            placeholder={t('squadTrialV1.joinCode.inputPlaceholder')}
            placeholderTextColor={colors.textOff}
            accessibilityLabel={t('squadTrialV1.joinCode.inputLabel')}
            style={[styles.codeInput, trimmedCode.length >= 4 ? styles.codeInputActive : null]}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={16}
            testID="input-join-code"
          />

          {lookupLoading ? (
            <View style={styles.statusRow}>
              <ActivityIndicator size="small" color={colors.apricot} />
              <Text variant="meta" color="textLo">
                {t('squadTrialV1.joinCode.searching')}
              </Text>
            </View>
          ) : null}

          {preview?.found ? (
            <View style={styles.previewWrap} testID="join-code-preview-card">
              <View style={styles.foundHeaderRow}>
                <View style={styles.foundBadgeDot}>
                  <CheckIcon size={12} color={colors.onBrand} />
                </View>
                <Text variant="label" color="apricot">
                  {t('squadTrialV1.joinCode.found')}
                </Text>
              </View>

              <Card variant="default" style={styles.previewCard}>
                <AvatarCluster size={28} />
                <View style={styles.flex}>
                  <Text variant="rowTitle" color="textHi">
                    {preview.name}
                  </Text>
                  <Text variant="meta" color="textLo" style={styles.mtXs}>
                    {preview.owner_name
                      ? `${memberLabel} · ${t('squadTrialV1.joinCode.ownerLabel', { name: preview.owner_name })}`
                      : memberLabel}
                  </Text>
                </View>
                <Badge
                  label={
                    isPausedPreview
                      ? t('squadTrialV1.joinCode.statusPaused')
                      : t('squadTrialV1.joinCode.statusActive')
                  }
                  variant="outlinePro"
                />
              </Card>
            </View>
          ) : preview && !preview.found && trimmedCode.length >= 4 && !lookupLoading ? (
            <Text variant="meta" color="textLo" style={styles.centerText}>
              {t('squadTrialV1.joinCode.notFound')}
            </Text>
          ) : null}

          {isPausedPreview ? (
            <Card variant="inner" style={styles.mtMd} testID="join-code-paused-notice">
              <Text variant="body" color="textMid">
                {t('squadTrialV1.joinCode.pausedNotice')}
              </Text>
            </Card>
          ) : (
            <View style={styles.reassuranceList}>
              <View style={styles.reassuranceRow}>
                <View style={styles.checkOutline}>
                  <CheckIcon size={13} color={colors.apricot} />
                </View>
                <Text variant="body" color="textMid" style={styles.flex}>
                  {t('squadTrialV1.joinCode.freePoint1')}
                </Text>
              </View>
              <View style={styles.reassuranceRow}>
                <View style={styles.checkOutline}>
                  <CheckIcon size={13} color={colors.apricot} />
                </View>
                <Text variant="body" color="textMid" style={styles.flex}>
                  {t('squadTrialV1.joinCode.freePoint2')}
                </Text>
              </View>
            </View>
          )}

          {errorMsg ? (
            <Text variant="meta" color="danger" accessibilityRole="alert" style={styles.mtMd}>
              {errorMsg}
            </Text>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            title={ctaTitle}
            loading={loading}
            disabled={
              loading || trimmedCode.length < 4 || (preview?.found === false && !lookupLoading)
            }
            onPress={() => void handleSubmit()}
            testID="btn-submit-join-code"
          />

          {preview?.found && !isPausedPreview && !preview.is_member ? (
            <Text variant="meta" color="textLo" style={styles.noCardHint}>
              {t('squadTrialV1.inviteLanding.noCardNote')}
            </Text>
          ) : null}

          {onStartOwn ? (
            <Pressable
              onPress={() => {
                onClose();
                onStartOwn();
              }}
              accessibilityRole="button"
              style={styles.footerLinkBtn}
              testID="btn-join-start-own"
            >
              <Text variant="meta" color="textLo">
                {t('squadTrialV1.joinCode.footerPrefix')}
                <Text variant="meta" color="apricot" style={styles.boldText}>
                  {t('squadTrialV1.joinCode.footerLink')}
                </Text>
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
  },
  headerSpacer: {
    width: layout.minTouchTarget,
  },
  boldText: {
    fontFamily: fonts.bold,
  },
  scrollBody: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.md,
    paddingBottom: space.xxl,
  },
  codeInput: {
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    borderRadius: radius.card,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: 2.5,
    color: colors.textHi,
  },
  codeInputActive: {
    borderWidth: borders.selectedWidth,
    borderColor: colors.apricot,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    marginTop: space.md,
  },
  previewWrap: {
    marginTop: space.lg,
    gap: space.sm,
  },
  foundHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  foundBadgeDot: {
    width: 18,
    height: 18,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  mtXs: {
    marginTop: space.xs,
  },
  mtMd: {
    marginTop: space.md,
  },
  centerText: {
    textAlign: 'center',
    marginTop: space.md,
  },
  noCardHint: {
    textAlign: 'center',
    marginTop: space.sm,
  },
  inviteLandingBox: {
    alignItems: 'center',
    paddingVertical: space.md,
  },
  inviteChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.sm,
    marginTop: space.sm,
  },
  reassuranceList: {
    marginTop: space.xl,
    gap: space.md,
  },
  reassuranceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  checkOutline: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingHorizontal: layout.screenPaddingX,
    gap: space.md,
  },
  footerLinkBtn: {
    alignSelf: 'center',
    minHeight: layout.minTouchTarget,
    justifyContent: 'center',
  },
});
