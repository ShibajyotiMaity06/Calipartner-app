import { MemberSheet } from '@/components/friends/MemberControls';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  MoreDotsIcon,
  type as typography,
  ScreenWrapper,
  Text,
  layout,
  borders,
  colors,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { t } from '@/i18n';
import {
  listDirectMessages,
  markDirectThreadRead,
  sendDirectMessage,
  type DirectThreadDetail,
} from '@/services/directMessageService';

function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export interface DirectMessageThreadV1ScreenProps {
  threadId: string;
}

export function DirectMessageThreadV1Screen({
  threadId,
}: DirectMessageThreadV1ScreenProps): React.JSX.Element {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  return <Thread key={userId + ':' + threadId} userId={userId} threadId={threadId} />;
}

function Thread({ threadId, userId }: DirectMessageThreadV1ScreenProps & { userId: string }) {
  const router = useRouter();
  const scrollRef = useRef<ScrollView | null>(null);

  const [detail, setDetail] = useState<DirectThreadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listDirectMessages(threadId);
      setDetail(data);
      void markDirectThreadRead(threadId).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setLoading(false);
    }
  }, [threadId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSend = async () => {
    const trimmed = draft.trim();
    if (!detail || !trimmed || sending) return;
    setSending(true);
    setError(null);
    try {
      const created = await sendDirectMessage(threadId, trimmed);
      setDraft('');
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.some((m) => m.id === created.id)
                ? prev.messages
                : [...prev.messages, created],
            }
          : prev,
      );
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setSending(false);
    }
  };

  const partnerName =
    detail?.partner.nickname || detail?.partner.username || t('homeRefresh.friend');
  const partnerInitial = partnerName.slice(0, 1).toUpperCase() || 'P';

  return (
    <ScreenWrapper testID="direct-message-thread-v1">
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/chat'))}
            accessibilityRole="button"
            accessibilityLabel={t('partnerFinderV1.backLabel')}
            testID="dm-back"
            style={styles.circleBtn}
          >
            <ChevronLeftIcon size={20} color={colors.textHi} />
          </Pressable>

          <Pressable
            style={styles.headerIdentity}
            accessibilityRole="button"
            accessibilityLabel={t('friendSharing.options', { name: partnerName })}
            testID="dm-profile"
            disabled={!detail}
            onPress={() => setShowProfile(true)}
          >
            <View style={styles.headerAvatar}>
              <Text variant="rowTitle" color={colors.textHi}>
                {partnerInitial}
              </Text>
            </View>
            <View style={styles.flex}>
              <Text variant="rowTitle" color={colors.textHi}>
                {partnerName}
              </Text>
              <Text variant="meta" color={colors.textLo}>
                {detail ? '@' + detail.partner.username : ''}
              </Text>
            </View>
          </Pressable>

          <Pressable
            disabled={!detail}
            onPress={() => setShowProfile(true)}
            accessibilityRole="button"
            accessibilityLabel={t('messagesV1.moreLabel')}
            testID="dm-more"
            style={styles.circleBtn}
          >
            <MoreDotsIcon size={18} color={colors.textHi} />
          </Pressable>
        </View>

        {showProfile && detail && (
          <MemberSheet
            id={detail.partner.id}
            name={partnerName}
            onClose={() => setShowProfile(false)}
            onBlocked={() => {
              setShowProfile(false);
              router.replace('/(tabs)/chat');
            }}
          />
        )}
        {loading && !detail ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.apricot} />
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.messagesScroll}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          >
            <Text
              variant="meta"
              color={colors.textLo}
              style={[styles.matchBanner, styles.centerText]}
            >
              {detail?.matched_via === 'partner_finder'
                ? t('messagesV1.matchedViaFinder')
                : t('messagesV1.matchedDirect')}
            </Text>

            {error ? (
              <View>
                <Text
                  variant="meta"
                  accessibilityRole="alert"
                  color={colors.danger}
                  style={styles.centerText}
                >
                  {t('common.errorBody')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('common.retry')}
                  onPress={() => void load()}
                  testID="dm-retry"
                  style={styles.retry}
                >
                  <Text variant="buttonM">{t('common.retry')}</Text>
                </Pressable>
              </View>
            ) : null}

            {(detail?.messages ?? []).map((msg) => {
              const isMine = msg.sender_id === userId;
              const timeStr = formatClock(msg.created_at);
              if (isMine) {
                return (
                  <View key={msg.id} style={styles.outgoingWrap}>
                    <View style={styles.outgoingBubble}>
                      <Text variant="body" color={colors.onBrand}>
                        {msg.body}
                      </Text>
                    </View>
                    {timeStr ? (
                      <Text variant="micro" color={colors.textLo} style={styles.outgoingTime}>
                        {timeStr}
                      </Text>
                    ) : null}
                  </View>
                );
              }
              return (
                <View key={msg.id} style={styles.incomingRow}>
                  <View style={styles.incomingAvatar}>
                    <Text variant="micro" color={colors.textHi}>
                      {partnerInitial}
                    </Text>
                  </View>
                  <View style={styles.incomingCol}>
                    <Text variant="meta" color={colors.textLo}>
                      {partnerName}
                      {timeStr ? ` · ${timeStr}` : ''}
                    </Text>
                    <View style={styles.incomingBubble}>
                      <Text variant="body" color={colors.textHi}>
                        {msg.body}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}

        <View style={styles.composerWrap}>
          <View style={styles.composerBar}>
            <TextInput
              editable={Boolean(detail) && !sending}
              value={draft}
              onChangeText={setDraft}
              placeholder={t('messagesV1.messagePlaceholder', { name: partnerName })}
              placeholderTextColor={colors.textLo}
              accessibilityLabel={t('messagesV1.messagePlaceholder', { name: partnerName })}
              testID="dm-composer-input"
              style={styles.composerInput}
              returnKeyType="send"
              onSubmitEditing={() => void handleSend()}
            />
            <Pressable
              onPress={() => void handleSend()}
              disabled={!detail || sending || !draft.trim()}
              accessibilityRole="button"
              accessibilityLabel={t('messagesV1.sendLabel')}
              testID="dm-send-button"
              style={[styles.sendBtn, (!draft.trim() || sending) && styles.sendBtnDisabled]}
            >
              <ArrowRightIcon size={18} color={colors.onBrand} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    minHeight: layout.navRowHeight,
  },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesScroll: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.md,
  },
  matchBanner: {
    paddingVertical: space.sm,
  },
  centerText: {
    textAlign: 'center',
  },
  incomingRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    maxWidth: '85%',
  },
  incomingAvatar: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  incomingCol: {
    gap: space.xs,
    flexShrink: 1,
  },
  incomingBubble: {
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  outgoingWrap: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
    maxWidth: '82%',
    gap: space.xs,
  },
  outgoingBubble: {
    backgroundColor: colors.apricot,
    borderRadius: radius.card,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  outgoingTime: {
    paddingRight: space.xs,
  },
  composerWrap: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.full,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    minHeight: 52,
    gap: space.sm,
  },
  retry: { minHeight: layout.navRowHeight, justifyContent: 'center', alignItems: 'center' },
  composerInput: {
    ...typography.body,
    flex: 1,
    color: colors.textHi,
    paddingVertical: space.sm,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
});
