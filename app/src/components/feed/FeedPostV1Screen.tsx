import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import {
  ArrowRightIcon,
  Card,
  ChatBubbleIcon,
  ChevronLeftIcon,
  CloseIcon,
  FlagIcon,
  HeartIcon,
  LinkButton,
  MoreDotsIcon,
  PrimaryButton,
  ScreenWrapper,
  Sheet,
  Text,
  TrashIcon,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';
import { feedPostLink } from '@/services/feedLinks';
import {
  feedApi,
  type FeedComment,
  type FeedPost,
  type FeedPreferences,
} from '@/services/feedService';
import { generateClientUuid } from '@/services/foodService';

function useSafeBottomInset(): number {
  try {
    return useSafeAreaInsets().bottom;
  } catch {
    return 0;
  }
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'Now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function audienceLabel(audience: FeedPost['audience']): string {
  if (audience === 'friends') return t('feedPostV1.audienceFriends');
  if (audience === 'community') return t('feedPostV1.audiencePublic');
  return t('feedPostV1.audienceSquad');
}

const REPORT_REASONS = [
  { reason: 'spam', labelKey: 'feedPostV1.menuReasonSpam' },
  { reason: 'harassment', labelKey: 'feedPostV1.menuReasonHarassment' },
  { reason: 'hate', labelKey: 'feedPostV1.menuReasonHate' },
  { reason: 'nudity', labelKey: 'feedPostV1.menuReasonNudity' },
] as const;

export interface FeedPostV1ScreenProps {
  post: FeedPost;
  owner: string;
  onChanged: () => void;
}

export function FeedPostV1Screen({
  post: initialPost,
  owner,
  onChanged,
}: FeedPostV1ScreenProps): React.JSX.Element {
  const router = useRouter();
  const bottomInset = useSafeBottomInset();
  const [post, setPost] = useState<FeedPost>(initialPost);
  const [comments, setComments] = useState<FeedComment[]>([]);
  const [prefs, setPrefs] = useState<FeedPreferences | null>(null);
  const [loadingComments, setLoadingComments] = useState(true);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [acceptedRules, setAcceptedRules] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuMode, setMenuMode] = useState<'root' | 'confirmDelete' | 'report'>('root');
  const [menuNotice, setMenuNotice] = useState<string | null>(null);
  const [menuBusy, setMenuBusy] = useState(false);
  const mutationRef = useRef<string | null>(null);
  const reportUuidRef = useRef<string | null>(null);

  useEffect(() => {
    setPost(initialPost);
  }, [initialPost]);

  const loadComments = useCallback(async () => {
    setLoadingComments(true);
    setErrorMsg(null);
    try {
      const [rows, p] = await Promise.all([feedApi.comments(post.id), feedApi.preferences()]);
      setComments(rows);
      setPrefs(p);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setLoadingComments(false);
    }
  }, [post.id]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  useEffect(() => {
    let active = true;
    if (!post.media_type) {
      setMediaUrl(null);
      return;
    }
    void feedApi
      .media(post.id)
      .then((res) => {
        if (active && res?.url) setMediaUrl(res.url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [post.id, post.media_type]);

  const toggleLike = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await feedApi.like(post.id, !post.liked);
      setPost(updated);
      onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  const handleSendComment = async () => {
    const trimmed = body.trim();
    if (!trimmed || busy) return;
    if (prefs && !prefs.accepted && !acceptedRules) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (prefs && !prefs.accepted) {
        const ok = await feedApi.accept();
        if (!ok) throw new Error('FEED_UNCONFIRMED');
      }
      const id = mutationRef.current ?? (mutationRef.current = generateClientUuid());
      await feedApi.comment(post.id, id, trimmed);
      setBody('');
      mutationRef.current = null;
      await loadComments();
      onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  const authorName = post.author.nickname ?? 'Member';
  const authorHandle = post.author.username ?? 'member';
  const authorInitial = authorName.slice(0, 1).toUpperCase() || 'U';
  const isOwner = post.author.id === owner;
  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/feed' as never);
    }
  };

  const openMenu = () => {
    setMenuMode('root');
    setMenuNotice(null);
    reportUuidRef.current = null;
    setMenuOpen(true);
  };

  const handleCopyLink = async () => {
    await Clipboard.setStringAsync(feedPostLink(post.id)).catch(() => undefined);
    setMenuNotice(t('feedPostV1.menuCopied'));
  };

  const handleDeletePost = async () => {
    if (menuBusy) return;
    setMenuBusy(true);
    try {
      await feedApi.remove(post.id);
      setMenuOpen(false);
      onChanged();
      goBack();
    } catch (err) {
      setMenuNotice(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setMenuBusy(false);
    }
  };

  const handleMuteAuthor = async () => {
    if (menuBusy) return;
    setMenuBusy(true);
    try {
      await feedApi.block(owner, post.author.id);
      setMenuOpen(false);
      onChanged();
      goBack();
    } catch (err) {
      setMenuNotice(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setMenuBusy(false);
    }
  };

  const handleReportReason = async (reason: string) => {
    if (menuBusy) return;
    setMenuBusy(true);
    try {
      const id = reportUuidRef.current ?? (reportUuidRef.current = generateClientUuid());
      const ok = await feedApi.report(post.id, id, reason);
      if (!ok) throw new Error('FEED_UNCONFIRMED');
      setMenuNotice(t('feedPostV1.menuReported'));
      setMenuMode('root');
    } catch (err) {
      setMenuNotice(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setMenuBusy(false);
    }
  };

  return (
    <ScreenWrapper padded={false} testID="feed-post-v1-screen">
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable
            onPress={goBack}
            accessibilityRole="button"
            accessibilityLabel={t('partnerFinderV1.backLabel')}
            testID="feed-post-back"
            style={styles.circleBtn}
          >
            <ChevronLeftIcon size={20} color={colors.textHi} />
          </Pressable>
          <Text variant="rowTitle" color={colors.textHi}>
            {t('feedPostV1.title')}
          </Text>
          <Pressable
            onPress={openMenu}
            accessibilityRole="button"
            accessibilityLabel={t('feedPostV1.moreLabel')}
            testID="feed-post-more"
            style={styles.circleBtn}
          >
            <MoreDotsIcon size={18} color={colors.textHi} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.postCard}>
            <View style={styles.authorRow}>
              <View style={styles.authorAvatar}>
                <Text variant="rowTitle" color={colors.onBrand}>
                  {authorInitial}
                </Text>
              </View>
              <View style={styles.authorInfo}>
                <View style={styles.nameLine}>
                  <Text variant="rowTitle" color={colors.textHi}>
                    {authorName}
                  </Text>
                  {isOwner ? (
                    <Text variant="meta" color={colors.textLo}>
                      · {t('feedPostV1.youBadge')}
                    </Text>
                  ) : null}
                </View>
                <Text variant="meta" color={colors.textLo}>
                  @{authorHandle} · {formatRelativeTime(post.published_at)} ·{' '}
                  {audienceLabel(post.audience)}
                </Text>
              </View>
            </View>

            {post.caption ? (
              <Text variant="bodyL" color={colors.textHi}>
                {post.caption}
              </Text>
            ) : null}

            {mediaUrl ? (
              <Image
                source={{ uri: mediaUrl }}
                style={styles.mediaImage}
                accessibilityLabel={post.caption || t('feedPostV1.title')}
              />
            ) : null}

            {post.description ? (
              <Card variant="inner" style={styles.embedCard}>
                <Text variant="eyebrow" color={colors.apricot}>
                  {t('feedPostV1.workoutCompleteEyebrow')}
                </Text>
                <Text variant="body" color={colors.textMid}>
                  {post.description}
                </Text>
              </Card>
            ) : null}

            <View style={styles.statsRow}>
              <Pressable
                onPress={() => void toggleLike()}
                accessibilityRole="button"
                accessibilityLabel={t('feedPostV1.likeLabel')}
                testID="feed-post-like"
                style={styles.statBtn}
              >
                <HeartIcon size={18} color={post.liked ? colors.apricot : colors.textMid} />
                <Text variant="meta" tabular color={post.liked ? colors.apricot : colors.textMid}>
                  {post.likes}
                </Text>
              </Pressable>
              <View style={styles.statBtn}>
                <ChatBubbleIcon size={18} color={colors.textMid} />
                <Text variant="meta" tabular color={colors.textMid}>
                  {comments.length || post.comments}
                </Text>
              </View>
            </View>
          </View>

          <Text variant="eyebrow" color={colors.textLo} style={styles.commentsHeader}>
            {t('feedPostV1.commentsCount', { count: comments.length })}
          </Text>

          {errorMsg ? (
            <Text variant="meta" color={colors.danger}>
              {errorMsg}
            </Text>
          ) : null}

          {loadingComments && comments.length === 0 ? (
            <View style={styles.centerLoader}>
              <ActivityIndicator color={colors.apricot} />
            </View>
          ) : comments.length === 0 ? (
            <Text variant="meta" color={colors.textLo} style={styles.emptyCommentsText}>
              {t('feedPostV1.noComments')}
            </Text>
          ) : (
            <Card style={styles.commentsCard}>
              {comments.map((comment, idx) => {
                const cName = comment.author.nickname ?? 'Member';
                const cInitial = cName.slice(0, 1).toUpperCase() || 'U';
                return (
                  <View
                    key={comment.id}
                    style={[styles.commentRow, idx > 0 && styles.commentDivider]}
                  >
                    <View style={styles.commentAvatar}>
                      <Text variant="micro" color={colors.textHi}>
                        {cInitial}
                      </Text>
                    </View>
                    <View style={styles.commentBody}>
                      <View style={styles.commentMeta}>
                        <Text variant="meta" color={colors.textHi}>
                          {cName}
                        </Text>
                        <Text variant="micro" color={colors.textLo}>
                          {formatRelativeTime(comment.created_at)}
                        </Text>
                      </View>
                      <Text variant="body" color={colors.textMid}>
                        {comment.body}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </Card>
          )}

          {prefs && !prefs.accepted ? (
            <Pressable
              onPress={() => setAcceptedRules((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: acceptedRules }}
              testID="feed-post-accept-rules"
              style={styles.acceptRow}
            >
              <Text variant="meta" color={acceptedRules ? colors.apricot : colors.textMid}>
                {acceptedRules ? '✓ ' : ''}
                {t('feed.accept')}
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.composerWrap,
            { paddingBottom: Math.max(space.md, bottomInset + space.sm) },
          ]}
        >
          <View style={styles.composerBar}>
            <TextInput
              value={body}
              onChangeText={(val) => {
                mutationRef.current = null;
                setBody(val);
              }}
              placeholder={t('feedPostV1.addCommentPlaceholder')}
              placeholderTextColor={colors.textLo}
              accessibilityLabel={t('feedPostV1.addCommentPlaceholder')}
              testID="feed-comment-input"
              style={styles.composerInput}
              returnKeyType="send"
              onSubmitEditing={() => void handleSendComment()}
            />
            <Pressable
              onPress={() => void handleSendComment()}
              disabled={
                busy || !body.trim() || (Boolean(prefs && !prefs.accepted) && !acceptedRules)
              }
              accessibilityRole="button"
              accessibilityLabel={t('feedPostV1.sendCommentLabel')}
              testID="feed-comment-send"
              style={[styles.sendBtn, (busy || !body.trim()) && styles.sendBtnDisabled]}
            >
              <ArrowRightIcon size={18} color={colors.onBrand} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* 129 · Post menu sheet */}
      <Sheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        accessibilityLabel={t('feedPostV1.moreLabel')}
        testID="feed-post-menu-sheet"
      >
        <View style={styles.menuSheetRoot}>
          <View style={styles.menuHeaderRow}>
            <View style={styles.menuAvatar}>
              <Text variant="rowTitle" color={isOwner ? colors.onBrand : colors.textHi}>
                {authorInitial}
              </Text>
            </View>
            <View style={styles.authorInfo}>
              <Text variant="rowTitle" color={colors.textHi}>
                {isOwner
                  ? t('feedPostV1.menuYourPost')
                  : t('feedPostV1.menuAuthorsPost', { name: authorName })}
              </Text>
              <Text variant="meta" color={colors.textLo}>
                {t('feedPostV1.menuMeta', {
                  time: formatRelativeTime(post.published_at),
                  audience: audienceLabel(post.audience),
                })}
              </Text>
            </View>
          </View>

          {menuNotice ? (
            <Text variant="meta" color={colors.apricot}>
              {menuNotice}
            </Text>
          ) : null}

          {menuMode === 'confirmDelete' ? (
            <View style={styles.menuActionsList}>
              <Text variant="body" color={colors.textHi}>
                {t('feedPostV1.menuConfirmDelete')}
              </Text>
              <PrimaryButton
                title={t('feedPostV1.menuDeletePost')}
                onPress={() => void handleDeletePost()}
                loading={menuBusy}
                testID="feed-post-menu-confirm-delete"
              />
              <LinkButton
                title={t('common.cancel')}
                onPress={() => setMenuMode('root')}
                testID="feed-post-menu-cancel-delete"
              />
            </View>
          ) : menuMode === 'report' ? (
            <View style={styles.menuActionsList}>
              {REPORT_REASONS.map(({ reason, labelKey }) => (
                <Pressable
                  key={reason}
                  onPress={() => void handleReportReason(reason)}
                  disabled={menuBusy}
                  accessibilityRole="button"
                  testID={`feed-post-menu-report-${reason}`}
                  style={styles.menuRow}
                >
                  <View style={styles.menuIconTile}>
                    <FlagIcon size={18} color={colors.danger} />
                  </View>
                  <Text variant="rowTitle" color={colors.textHi}>
                    {t(labelKey)}
                  </Text>
                </Pressable>
              ))}
              <LinkButton
                title={t('common.cancel')}
                onPress={() => setMenuMode('root')}
                testID="feed-post-menu-cancel-report"
              />
            </View>
          ) : (
            <View style={styles.menuActionsList}>
              <Pressable
                onPress={() => void handleCopyLink()}
                accessibilityRole="button"
                accessibilityLabel={t('feedPostV1.menuCopyLink')}
                testID="feed-post-menu-copy"
                style={styles.menuRow}
              >
                <View style={styles.menuIconTile}>
                  <ArrowRightIcon size={16} color={colors.textHi} />
                </View>
                <Text variant="rowTitle" color={colors.textHi}>
                  {t('feedPostV1.menuCopyLink')}
                </Text>
              </Pressable>

              {isOwner ? (
                <Pressable
                  onPress={() => setMenuMode('confirmDelete')}
                  accessibilityRole="button"
                  accessibilityLabel={t('feedPostV1.menuDeletePost')}
                  testID="feed-post-menu-delete"
                  style={styles.menuRow}
                >
                  <View style={styles.menuIconTile}>
                    <TrashIcon size={18} color={colors.danger} />
                  </View>
                  <Text variant="rowTitle" color={colors.danger}>
                    {t('feedPostV1.menuDeletePost')}
                  </Text>
                </Pressable>
              ) : (
                <>
                  <Pressable
                    onPress={() => void handleMuteAuthor()}
                    disabled={menuBusy}
                    accessibilityRole="button"
                    accessibilityLabel={t('feedPostV1.menuMuteAuthor', { name: authorName })}
                    testID="feed-post-menu-mute"
                    style={styles.menuRow}
                  >
                    <View style={styles.menuIconTile}>
                      <CloseIcon size={18} color={colors.textHi} />
                    </View>
                    <Text variant="rowTitle" color={colors.textHi}>
                      {t('feedPostV1.menuMuteAuthor', { name: authorName })}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      setMenuOpen(false);
                      goBack();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('feedPostV1.menuHidePost')}
                    testID="feed-post-menu-hide"
                    style={styles.menuRow}
                  >
                    <View style={styles.menuIconTile}>
                      <CloseIcon size={18} color={colors.textHi} />
                    </View>
                    <Text variant="rowTitle" color={colors.textHi}>
                      {t('feedPostV1.menuHidePost')}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setMenuMode('report')}
                    accessibilityRole="button"
                    accessibilityLabel={t('feedPostV1.menuReportPost')}
                    testID="feed-post-menu-report"
                    style={styles.menuRow}
                  >
                    <View style={styles.menuIconTile}>
                      <FlagIcon size={18} color={colors.danger} />
                    </View>
                    <Text variant="rowTitle" color={colors.danger}>
                      {t('feedPostV1.menuReportPost')}
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          )}

          <Text variant="micro" color={colors.textLo}>
            {isOwner ? t('feedPostV1.menuOwnNote') : t('feedPostV1.menuOtherNote')}
          </Text>
        </View>
      </Sheet>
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
    paddingHorizontal: layout.screenPaddingX,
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
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  postCard: {
    gap: space.md,
    paddingBottom: space.md,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  authorAvatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorInfo: {
    flex: 1,
    gap: space.xs,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  mediaImage: {
    width: '100%',
    height: 260,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
  },
  embedCard: {
    gap: space.xs,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingTop: space.xs,
  },
  statBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: 44,
    paddingRight: space.sm,
  },
  commentsHeader: {
    marginTop: space.sm,
  },
  emptyCommentsText: {
    paddingVertical: space.xs,
  },
  centerLoader: {
    paddingVertical: space.xl,
    alignItems: 'center',
  },
  commentsCard: {
    paddingVertical: space.xs,
  },
  commentRow: {
    flexDirection: 'row',
    gap: space.md,
    paddingVertical: space.md,
  },
  commentDivider: {
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
  },
  commentAvatar: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentBody: {
    flex: 1,
    gap: space.xs,
  },
  commentMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  acceptRow: {
    minHeight: 44,
    justifyContent: 'center',
  },
  composerWrap: {
    backgroundColor: colors.bg0,
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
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
  composerInput: {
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
  menuSheetRoot: {
    paddingBottom: space.xl,
    gap: space.lg,
  },
  menuHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  menuAvatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuActionsList: {
    gap: space.xs,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingVertical: space.xs,
  },
  menuIconTile: {
    width: 40,
    height: 40,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
