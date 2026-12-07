import { visualPrimitives } from '@calipartner/ui/tokens';
import { Button } from '@calipartner/ui';
import { SegmentedControl } from '@calipartner/ui';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@calipartner/ui';
import { FriendRequests } from '@/components/friends/FriendRequests';
import { Ionicons } from '@expo/vector-icons';
import { t } from '@/i18n';
import { fontSize, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import type { PendingOwnershipTransfer, RoomRequestWithDetails } from '@/types/rooms';

interface RequestsInboxModalProps {
  visible: boolean;
  incoming: RoomRequestWithDetails[];
  outgoing: RoomRequestWithDetails[];
  incomingTransfers?: PendingOwnershipTransfer[];
  outgoingTransfers?: PendingOwnershipTransfer[];
  onClose: () => void;
  onRespond: (requestId: string, accept: boolean) => Promise<unknown>;
  onCancel: (requestId: string) => Promise<unknown>;
  onAcceptTransfer?: (roomId: string) => Promise<unknown> | void;
  onDeclineTransfer?: (roomId: string) => Promise<unknown>;
  onOpenPaywall?: () => void;
}

export function RequestsInboxModal({
  visible,
  incoming,
  outgoing,
  incomingTransfers = [],
  outgoingTransfers = [],
  onClose,
  onRespond,
  onCancel,
  onAcceptTransfer,
  onDeclineTransfer,
  onOpenPaywall,
}: RequestsInboxModalProps) {
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState<'incoming' | 'outgoing'>('incoming');
  const [actingId, setActingId] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{
    requestId: string;
    message: string;
    showUpgrade: boolean;
  } | null>(null);

  const handleRespond = async (item: RoomRequestWithDetails, accept: boolean) => {
    setActingId(item.id);
    setErrorState(null);
    try {
      await onRespond(item.id, accept);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
      if (msg.includes('PLAN_REQUIRED')) {
        setErrorState({
          requestId: item.id,
          message: t('rooms.inboxModal.planRequiredMessage'),
          showUpgrade: true,
        });
        if (onOpenPaywall) {
          onOpenPaywall();
        }
      } else if (msg.includes('ROOM_FULL')) {
        const isHost = item.type === 'join_request';
        setErrorState({
          requestId: item.id,
          message: isHost ? t('rooms.roomFull.hostNotice') : t('rooms.roomFull.memberNotice'),
          showUpgrade: isHost,
        });
      } else {
        setErrorState({
          requestId: item.id,
          message: t('common.errorBody'),
          showUpgrade: false,
        });
      }
    } finally {
      setActingId(null);
    }
  };

  const handleCancel = async (requestId: string) => {
    setActingId(requestId);
    setErrorState(null);
    try {
      await onCancel(requestId);
    } catch {
      setErrorState({ requestId, message: t('common.errorBody'), showUpgrade: false });
    } finally {
      setActingId(null);
    }
  };

  const calculateDaysRemaining = (expiresAt: string) => {
    const diffMs = new Date(expiresAt).getTime() - Date.now();
    return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalSheet, { backgroundColor: colors.surface }]}>
          {/* Header */}
          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: colors.text }]}>
              {t('rooms.inboxModal.title')}
            </Text>
            <Button
              variant="tertiary"
              fullWidth={false}
              label={t('setup.close')}
              iconOnly
              icon={<Ionicons name="close" size={18} color={colors.text} />}
              onPress={onClose}
              style={[styles.closeButton, { backgroundColor: colors.surfaceAlt }]}
              accessibilityRole="button"
              accessibilityLabel={t('setup.close')}
              testID="btn-close-inbox-modal"
            />
          </View>

          {/* Segmented Control */}
          <SegmentedControl
            value={activeTab}
            onChange={setActiveTab}
            options={['incoming', 'outgoing'].map((value) => ({
              value: value as 'incoming' | 'outgoing',
              label: t(
                value === 'incoming'
                  ? 'rooms.inboxModal.incomingTab'
                  : 'rooms.inboxModal.outgoingTab',
              ),
              testID: `tab-inbox-${value}`,
            }))}
            testID="inbox-tabs"
          />
          {/* List Content */}
          <ScrollView style={styles.listContainer} keyboardShouldPersistTaps="handled">
            {visible ? (
              <FriendRequests
                tab={activeTab}
                hideEmpty={
                  (activeTab === 'incoming'
                    ? incoming.length + incomingTransfers.length
                    : outgoing.length + outgoingTransfers.length) > 0
                }
              />
            ) : null}

            {activeTab === 'incoming' &&
              incomingTransfers.map((transfer) => {
                const isActing = actingId === transfer.id;
                return (
                  <View
                    key={`transfer-in-${transfer.id}`}
                    style={[
                      styles.card,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.accent },
                    ]}
                    testID={`card-incoming-transfer-${transfer.id}`}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.cardTextGroup}>
                        <View style={[styles.typeChip, { backgroundColor: colors.surface }]}>
                          <Text style={[styles.typeChipText, { color: colors.accent }]}>
                            {t('rooms.inboxModal.typeOwnershipTransfer')}
                          </Text>
                        </View>
                        <Text style={[styles.cardTitle, { color: colors.text }]}>
                          {t('rooms.inboxModal.ownershipIncomingCard', {
                            room: transfer.room_name,
                          })}
                        </Text>
                        <Text style={[styles.cardSubtitle, { color: colors.textMuted }]}>
                          {t('requestIdentity.from', { name: transfer.from_name })}
                        </Text>
                        <Text style={[styles.cardSubtitle, { color: colors.textMuted }]}>
                          {t('rooms.inboxModal.ownershipIncomingNote')}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.actionRow}>
                      {onDeclineTransfer ? (
                        <Button
                          variant="secondary"
                          fullWidth={false}
                          label={t('squadTrialV1.paused.pendingTransferDecline')}
                          onPress={async () => {
                            setActingId(transfer.id);
                            setErrorState(null);
                            try {
                              await onDeclineTransfer(transfer.room_id);
                            } catch {
                              setErrorState({
                                requestId: transfer.id,
                                message: t('common.errorBody'),
                                showUpgrade: false,
                              });
                            } finally {
                              setActingId(null);
                            }
                          }}
                          disabled={actingId !== null}
                          style={[
                            styles.actionBtn,
                            styles.declineBtn,
                            { backgroundColor: colors.surface },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel={t('requestIdentity.decline', {
                            name: transfer.from_name,
                          })}
                          testID={`btn-decline-transfer-inbox-${transfer.id}`}
                        />
                      ) : null}

                      <Pressable
                        onPress={async () => {
                          setActingId(transfer.id);
                          setErrorState(null);
                          try {
                            await (onAcceptTransfer ?? onOpenPaywall)?.(transfer.room_id);
                            onClose();
                          } catch {
                            setErrorState({
                              requestId: transfer.id,
                              message: t('common.errorBody'),
                              showUpgrade: false,
                            });
                          } finally {
                            setActingId(null);
                          }
                        }}
                        disabled={actingId !== null}
                        style={[
                          styles.actionBtn,
                          styles.acceptBtn,
                          { backgroundColor: colors.accent },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={t('squadTrialV1.paused.pendingTransferAccept')}
                        testID={`btn-accept-transfer-inbox-${transfer.id}`}
                      >
                        {isActing ? (
                          <ActivityIndicator size="small" color={colors.onAccent} />
                        ) : (
                          <Text style={[styles.actionBtnText, { color: colors.onAccent }]}>
                            {t('squadTrialV1.paused.pendingTransferAccept')}
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                );
              })}

            {activeTab === 'outgoing' &&
              outgoingTransfers.map((transfer) => (
                <View
                  key={`transfer-out-${transfer.id}`}
                  style={[
                    styles.card,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                  testID={`card-outgoing-transfer-${transfer.id}`}
                >
                  <View style={styles.cardHeader}>
                    <View style={styles.cardTextGroup}>
                      <View style={[styles.typeChip, { backgroundColor: colors.surface }]}>
                        <Text style={[styles.typeChipText, { color: colors.accent }]}>
                          {t('rooms.inboxModal.typeOwnershipTransfer')}
                        </Text>
                      </View>
                      <Text style={[styles.cardTitle, { color: colors.text }]}>
                        {t('rooms.inboxModal.ownershipOutgoingCard', {
                          room: transfer.room_name,
                        })}
                      </Text>
                      <Text style={[styles.cardSubtitle, { color: colors.textMuted }]}>
                        {t('rooms.inboxModal.ownershipOutgoingNote', {
                          name: transfer.to_name,
                        })}
                      </Text>
                    </View>
                    <View style={[styles.statusPill, { backgroundColor: colors.surface }]}>
                      <Text style={[styles.statusPillText, { color: colors.textMuted }]}>
                        {t('rooms.inboxModal.statusPending')}
                      </Text>
                    </View>
                  </View>
                </View>
              ))}

            {activeTab === 'incoming' ? (
              incoming.length === 0 ? null : (
                <FlatList
                  scrollEnabled={false}
                  data={incoming}
                  keyExtractor={(item) => item.id}
                  renderItem={({ item }) => {
                    const days = calculateDaysRemaining(item.expires_at);
                    const isActing = actingId === item.id;
                    const fromName =
                      item.sender_profile?.nickname?.trim() ||
                      (item.sender_profile?.username
                        ? `@${item.sender_profile.username}`
                        : t('requestIdentity.unavailable'));
                    const typeLabel =
                      item.type === 'invitation'
                        ? t('rooms.inboxModal.typeRoomInvitation')
                        : item.type === 'join_request'
                          ? t('rooms.inboxModal.typeJoinRequest')
                          : item.type === 'partner_request'
                            ? t('rooms.inboxModal.typePartnerRequest')
                            : t('rooms.inboxModal.typeSharedMeal');

                    return (
                      <View
                        style={[
                          styles.card,
                          { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                        ]}
                      >
                        <View style={styles.cardHeader}>
                          <View style={styles.cardTextGroup}>
                            <View style={[styles.typeChip, { backgroundColor: colors.surface }]}>
                              <Text style={[styles.typeChipText, { color: colors.accent }]}>
                                {typeLabel}
                              </Text>
                            </View>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                              {item.type === 'invitation'
                                ? t('rooms.inboxModal.invitationCard', {
                                    room: item.room_name ?? 'Room',
                                  })
                                : t('rooms.inboxModal.joinRequestCard', {
                                    room: item.room_name ?? 'Room',
                                  })}
                            </Text>
                            <Text style={[styles.cardSubtitle, { color: colors.textMuted }]}>
                              {t('requestIdentity.from', { name: fromName })}
                            </Text>
                          </View>
                          <Text style={[styles.expiryText, { color: colors.textMuted }]}>
                            {t('rooms.inboxModal.expiresIn', { days })}
                          </Text>
                        </View>

                        <View style={styles.actionRow}>
                          <Button
                            variant="secondary"
                            fullWidth={false}
                            label={t('rooms.inboxModal.declineBtn')}
                            onPress={() => handleRespond(item, false)}
                            disabled={actingId !== null}
                            style={[
                              styles.actionBtn,
                              styles.declineBtn,
                              { backgroundColor: colors.surface },
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={t('requestIdentity.decline', { name: fromName })}
                            testID={`btn-decline-req-${item.id}`}
                          />

                          <Pressable
                            onPress={() => handleRespond(item, true)}
                            disabled={actingId !== null}
                            style={[
                              styles.actionBtn,
                              styles.acceptBtn,
                              { backgroundColor: colors.accent },
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={t('requestIdentity.accept', { name: fromName })}
                            testID={`btn-accept-req-${item.id}`}
                          >
                            {isActing ? (
                              <ActivityIndicator size="small" color={colors.onAccent} />
                            ) : (
                              <Text style={[styles.actionBtnText, { color: colors.onAccent }]}>
                                {t('rooms.inboxModal.acceptBtn')}
                              </Text>
                            )}
                          </Pressable>
                        </View>

                        {errorState?.requestId === item.id && (
                          <View
                            style={[
                              styles.errorBox,
                              { backgroundColor: colors.surface, borderColor: colors.danger },
                            ]}
                            testID={`box-req-error-${item.id}`}
                          >
                            <Ionicons name="alert-circle" size={16} color={colors.danger} />
                            <Text style={[styles.errorMsgText, { color: colors.danger }]}>
                              {errorState.message}
                            </Text>
                            {errorState.showUpgrade && onOpenPaywall && (
                              <Button
                                variant="secondary"
                                fullWidth={false}
                                label={
                                  errorState.message.includes('Plus or Pro')
                                    ? t('rooms.inboxModal.upgradeToAcceptBtn')
                                    : t('rooms.roomFull.upgradeBtn')
                                }
                                onPress={onOpenPaywall}
                                style={[styles.upgradeBtnMini, { backgroundColor: colors.accent }]}
                                accessibilityRole="button"
                                accessibilityLabel={
                                  errorState.message.includes('Plus or Pro')
                                    ? t('rooms.inboxModal.upgradeToAcceptBtn')
                                    : t('rooms.roomFull.upgradeBtn')
                                }
                                testID={`btn-inbox-room-full-upgrade-${item.id}`}
                              />
                            )}
                          </View>
                        )}
                      </View>
                    );
                  }}
                />
              )
            ) : outgoing.length === 0 ? null : (
              <FlatList
                data={outgoing}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => {
                  const isActing = actingId === item.id;
                  const toName =
                    item.recipient_profile?.nickname?.trim() ||
                    (item.recipient_profile?.username
                      ? `@${item.recipient_profile.username}`
                      : (item.room_name ?? t('requestIdentity.unavailable')));
                  const typeLabel =
                    item.type === 'invitation'
                      ? t('rooms.inboxModal.typeRoomInvitation')
                      : item.type === 'join_request'
                        ? t('rooms.inboxModal.typeJoinRequest')
                        : item.type === 'partner_request'
                          ? t('rooms.inboxModal.typePartnerRequest')
                          : t('rooms.inboxModal.typeSharedMeal');

                  const statusLabel =
                    item.status === 'pending'
                      ? t('rooms.inboxModal.statusPending')
                      : item.status === 'accepted'
                        ? t('rooms.inboxModal.statusAccepted')
                        : item.status === 'expired'
                          ? t('rooms.inboxModal.statusExpired')
                          : item.status === 'cancelled'
                            ? t('rooms.inboxModal.statusCancelled')
                            : t('rooms.inboxModal.statusNotAccepted');

                  return (
                    <View
                      style={[
                        styles.card,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.cardHeader}>
                        <View style={styles.cardTextGroup}>
                          <View style={[styles.typeChip, { backgroundColor: colors.surface }]}>
                            <Text style={[styles.typeChipText, { color: colors.accent }]}>
                              {typeLabel}
                            </Text>
                          </View>
                          <Text style={[styles.cardTitle, { color: colors.text }]}>
                            {item.type === 'invitation'
                              ? t('rooms.inboxModal.invitationCard', {
                                  room: item.room_name ?? 'Room',
                                })
                              : t('rooms.inboxModal.joinRequestCard', {
                                  room: item.room_name ?? 'Room',
                                })}
                          </Text>
                          <Text style={[styles.cardSubtitle, { color: colors.textMuted }]}>
                            {t('requestIdentity.to', { name: toName })}
                          </Text>
                        </View>
                        <View style={[styles.statusPill, { backgroundColor: colors.surface }]}>
                          <Text style={[styles.statusPillText, { color: colors.textMuted }]}>
                            {statusLabel}
                          </Text>
                        </View>
                      </View>

                      {item.status === 'pending' && (
                        <Button
                          variant="cancel"
                          label={t('rooms.inboxModal.cancelBtn')}
                          onPress={() => handleCancel(item.id)}
                          disabled={actingId !== null}
                          loading={isActing}
                          testID={`btn-cancel-req-${item.id}`}
                        />
                      )}
                      {errorState?.requestId === item.id && (
                        <Text accessibilityRole="alert" color={colors.danger}>
                          {errorState.message}
                        </Text>
                      )}
                    </View>
                  );
                }}
              />
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.md,
    maxHeight: '85%',
    minHeight: 450,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: fontSize.md + 2,
    fontWeight: '700',
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: visualPrimitives.radii[16],
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 3,
    marginBottom: spacing.md,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  tabActive: {
    elevation: visualPrimitives.effects[2],
    shadowColor: visualPrimitives.colors.black,
    shadowOpacity: 0.05,
    shadowRadius: visualPrimitives.effects[2],
  },
  tabText: {
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  tabTextActive: {
    fontWeight: '700',
  },
  listContainer: {
    flex: 1,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  emptyText: {
    fontSize: fontSize.xs + 1,
    textAlign: 'center',
  },
  card: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  cardTextGroup: {
    flex: 1,
  },
  cardTitle: {
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  expiryText: {
    fontSize: 10,
    fontStyle: 'italic',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineBtn: {},
  acceptBtn: {},
  actionBtnText: {
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  errorBox: {
    marginTop: spacing.xs + 2,
    padding: spacing.xs + 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: 4,
  },
  errorMsgText: {
    fontSize: fontSize.xs,
    fontWeight: '500',
  },
  upgradeBtnMini: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
    marginTop: 4,
  },
  upgradeBtnMiniText: {
    color: visualPrimitives.colors.white,
    fontSize: fontSize.xs - 1,
    fontWeight: '700',
  },
  limitNoticeRow: {
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.xs + 2,
  },
  limitNoticeText: {
    fontSize: 11,
    lineHeight: 15,
  },
  typeChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    marginBottom: 4,
  },
  typeChipText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
});
