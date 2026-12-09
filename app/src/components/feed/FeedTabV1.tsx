import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter, useScrollToTop, type Href } from 'expo-router';
import { VideoView, useVideoPlayer } from 'expo-video';
import { getTabBarHeight, TAB_BAR_INSET } from '@calipartner/ui';
import {
  ArrowRightIcon,
  Badge,
  Card,
  ChatBubbleIcon,
  ChevronLeftIcon,
  CloseIcon,
  DumbbellIcon,
  FeedImageIcon,
  FlagIcon,
  HeartIcon,
  LinkButton,
  LockIcon,
  MoreDotsIcon,
  PrimaryButton,
  SecondaryButton,
  ShareUploadIcon,
  Sheet,
  SwapIcon,
  Text,
  TrashIcon,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { OfflineRefreshPill } from '@/components/OfflineRefreshPill';
import { useAuth } from '@/contexts/AuthContext';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { t } from '@/i18n';
import { feedPostLink } from '@/services/feedLinks';
import {
  feedApi,
  type FeedComparison,
  type FeedPerson,
  type FeedPost,
} from '@/services/feedService';
import { generateClientUuid } from '@/services/foodService';

const COLLAPSE_DISTANCE = 56;
const REPORT_REASONS = [
  { reason: 'spam', labelKey: 'feedPostV1.menuReasonSpam' },
  { reason: 'harassment', labelKey: 'feedPostV1.menuReasonHarassment' },
  { reason: 'hate', labelKey: 'feedPostV1.menuReasonHate' },
  { reason: 'nudity', labelKey: 'feedPostV1.menuReasonNudity' },
] as const;

const MILESTONE_CELLS = [
  1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1,
];

function personName(person: FeedPerson): string {
  return person.nickname || person.username || t('feed.person');
}

function formatRelativeAgo(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return t('feedV1.nowLabel');
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function audienceLabel(audience: FeedPost['audience']): string {
  if (audience === 'friends') return t('feedPostV1.audienceFriends');
  if (audience === 'community') return t('feedPostV1.audiencePublic');
  return t('feedPostV1.audienceSquad');
}

function formatError(error: unknown): string {
  const map: Record<string, Parameters<typeof t>[0]> = {
    FEED_UNAVAILABLE: 'feed.denied',
    FEED_LIMIT: 'feed.limit',
    RATE_LIMITED: 'feed.limit',
    FEED_PRIVATE_PROFILE: 'feed.privateProfile',
  };
  const code = error instanceof Error ? error.message : '';
  return t(map[code] ?? 'feed.saveError');
}

type ParsedEmbed =
  | {
      kind: 'workout_hero';
      title: string;
      minutes?: string;
      exercises?: string;
      sets?: string;
      isPr: boolean;
    }
  | { kind: 'milestone'; count: string; label: string }
  | { kind: 'compact'; text: string };

function parsePostDescription(description: string, caption: string): ParsedEmbed | null {
  const trimmed = description.trim();
  if (!trimmed) return null;

  const milestoneMatch =
    /(\d+)\s+workouts?\s+logged/i.exec(trimmed) ?? /(\d+)\s+workouts?/i.exec(caption);
  if (
    /milestone/i.test(trimmed) ||
    (/(\d+)\s+workouts?\s+logged/i.test(trimmed) && milestoneMatch)
  ) {
    return {
      kind: 'milestone',
      count: milestoneMatch?.[1] ?? '100',
      label: t('feedV1.workoutsLoggedLabel'),
    };
  }

  const minMatch = /(\d+)\s*(?:min|minutes?)/i.exec(trimmed);
  const exMatch = /(\d+)\s*(?:exercises?|moves?)/i.exec(trimmed);
  const setsMatch = /(\d+)\s*sets?/i.exec(trimmed);
  const firstSegment = trimmed.split(/[·\n]/)[0]?.trim() || trimmed;
  const hasPr = /\bpr\b|personal record/i.test(`${trimmed} ${caption}`);

  if (minMatch && exMatch && setsMatch) {
    return {
      kind: 'workout_hero',
      title:
        /\d/.test(firstSegment) &&
        !/[a-z]{3,}/i.test(firstSegment.replace(/min|sets|exercises/gi, ''))
          ? t('feedPostV1.workoutCompleteEyebrow')
          : firstSegment,
      minutes: minMatch[1],
      exercises: exMatch[1],
      sets: setsMatch[1],
      isPr: hasPr,
    };
  }

  return { kind: 'compact', text: trimmed };
}

function FeedVideoPlayer({
  uri,
  label,
  onError,
}: {
  uri: string;
  label: string;
  onError: () => void;
}) {
  const player = useVideoPlayer(uri, (video) => {
    video.muted = true;
    video.play();
  });

  useFocusEffect(
    useCallback(() => {
      return () => {
        try {
          player.pause();
        } catch {
          // Released safely
        }
      };
    }, [player]),
  );

  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError();
    });
    return () => sub.remove();
  }, [onError, player]);

  return (
    <VideoView
      player={player}
      style={styles.mediaVisual}
      accessibilityLabel={label}
      contentFit="contain"
      nativeControls
      fullscreenOptions={{ enable: true }}
      playsInline
    />
  );
}

function FeedMediaPreview({ post }: { post: FeedPost }) {
  const isVideo = post.media_type.startsWith('video/');
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isVideo);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadMedia = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await feedApi.media(post.id);
      setUrl(res?.url ?? null);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [post.id]);

  useEffect(() => {
    if (!isVideo || playing) {
      void loadMedia();
    }
  }, [isVideo, playing, loadMedia]);

  return (
    <View style={styles.mediaFrame}>
      {failed ? (
        <View style={styles.mediaCenter}>
          <Text variant="meta" color="textLo">
            {t('feed.mediaError')}
          </Text>
          <SecondaryButton
            title={t('common.retry')}
            onPress={() => void loadMedia()}
            testID="feed-media-retry"
          />
        </View>
      ) : isVideo && !playing ? (
        <View style={styles.mediaCenter}>
          <SecondaryButton
            title={t('feed.showVideo')}
            onPress={() => setPlaying(true)}
            testID="feed-video-play"
          />
        </View>
      ) : loading && !url ? (
        <View style={styles.mediaCenter}>
          <ActivityIndicator color={colors.apricot} />
        </View>
      ) : url && isVideo ? (
        <FeedVideoPlayer
          uri={url}
          label={post.description || post.caption}
          onError={() => setFailed(true)}
        />
      ) : url ? (
        <Image
          source={{ uri: url }}
          style={styles.mediaVisual}
          resizeMode="cover"
          accessibilityLabel={post.description || post.caption || t('feedV1.title')}
          onError={() => setFailed(true)}
        />
      ) : null}

      <View style={styles.mediaPillTag}>
        <Text variant="micro" color="textHi">
          {isVideo ? t('feedV1.mediaVideoTag') : t('feedV1.mediaPhotoTag')}
        </Text>
      </View>
    </View>
  );
}

export function FeedTabV1(): React.JSX.Element {
  const router = useRouter();
  const { user, profile, isLoading } = useAuth();
  const { isOnline } = useNetworkStatus();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();

  const [shared, setShared] = useState(false);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paging, setPaging] = useState(false);
  const [reachedEnd, setReachedEnd] = useState(false);
  const [headerWidth, setHeaderWidth] = useState(360);
  const [titleWidth, setTitleWidth] = useState(72);

  const [menuPost, setMenuPost] = useState<FeedPost | null>(null);
  const [menuMode, setMenuMode] = useState<'root' | 'confirmDelete' | 'report'>('root');
  const [menuNotice, setMenuNotice] = useState<string | null>(null);
  const [menuBusy, setMenuBusy] = useState(false);
  const [hiddenPostIds, setHiddenPostIds] = useState<string[]>([]);

  const [comparePost, setComparePost] = useState<FeedPost | null>(null);
  const [compareData, setCompareData] = useState<FeedComparison | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  const [likeBusyMap, setLikeBusyMap] = useState<Record<string, boolean>>({});

  const seqRef = useRef(0);
  const pageInFlight = useRef(false);
  const reportUuidRef = useRef<string | null>(null);
  const listRef = useRef<FlatList<FeedPost>>(null);
  useScrollToTop(listRef);

  const scrollY = useRef(new Animated.Value(0)).current;
  const AnimatedFlatList = useMemo(
    () => (Animated?.FlatList ?? FlatList) as unknown as typeof FlatList<FeedPost>,
    [],
  );

  const loadFeed = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    const req = ++seqRef.current;
    setLoading(true);
    setError(null);
    setReachedEnd(false);
    try {
      const rows = await feedApi.list({ shared });
      if (seqRef.current === req) {
        setPosts(rows);
        setReachedEnd(rows.length < 15);
      }
    } catch (err) {
      if (seqRef.current === req) {
        setError(formatError(err));
      }
    } finally {
      if (seqRef.current === req) {
        setLoading(false);
      }
    }
  }, [shared, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadFeed();
      return () => {
        seqRef.current += 1;
      };
    }, [loadFeed]),
  );

  const loadMore = async () => {
    if (pageInFlight.current || loading || reachedEnd || posts.length === 0) return;
    pageInFlight.current = true;
    const req = seqRef.current;
    setPaging(true);
    try {
      const next = await feedApi.list({ shared, before: posts[posts.length - 1] });
      if (req !== seqRef.current) return;
      setPosts((prev) => [...prev, ...next]);
      setReachedEnd(next.length < 15);
    } catch {
      // keep existing posts visible
    } finally {
      pageInFlight.current = false;
      setPaging(false);
    }
  };

  const toggleLike = async (post: FeedPost) => {
    if (likeBusyMap[post.id]) return;
    setLikeBusyMap((prev) => ({ ...prev, [post.id]: true }));
    try {
      const updated = await feedApi.like(post.id, !post.liked);
      if (updated?.id === post.id) {
        setPosts((prev) =>
          prev.map((item) =>
            item.id === post.id ? { ...item, liked: updated.liked, likes: updated.likes } : item,
          ),
        );
      }
    } catch {
      // non-fatal
    } finally {
      setLikeBusyMap((prev) => ({ ...prev, [post.id]: false }));
    }
  };

  const openMenuFor = (post: FeedPost) => {
    setMenuPost(post);
    setMenuMode('root');
    setMenuNotice(null);
    reportUuidRef.current = null;
  };

  const openCompare = async (post: FeedPost) => {
    setComparePost(post);
    setCompareData(null);
    setCompareError(null);
    setCompareLoading(true);
    try {
      const res = await feedApi.compare(post.id);
      if (res.status === 'locked') {
        setComparePost(null);
        router.push('/paywall' as Href);
        return;
      }
      setCompareData(res);
    } catch (err) {
      setCompareError(formatError(err));
    } finally {
      setCompareLoading(false);
    }
  };

  const handleCopyLink = async () => {
    if (!menuPost) return;
    await Clipboard.setStringAsync(feedPostLink(menuPost.id)).catch(() => undefined);
    setMenuNotice(t('feedPostV1.menuCopied'));
  };

  const handleDeletePost = async () => {
    if (!menuPost || menuBusy) return;
    setMenuBusy(true);
    try {
      await feedApi.remove(menuPost.id);
      const removedId = menuPost.id;
      setMenuPost(null);
      setPosts((prev) => prev.filter((item) => item.id !== removedId));
    } catch (err) {
      setMenuNotice(formatError(err));
    } finally {
      setMenuBusy(false);
    }
  };

  const handleMuteAuthor = async () => {
    if (!menuPost || !user?.id || menuBusy) return;
    setMenuBusy(true);
    try {
      await feedApi.block(user.id, menuPost.author.id);
      const mutedAuthor = menuPost.author.id;
      setMenuPost(null);
      setPosts((prev) => prev.filter((item) => item.author.id !== mutedAuthor));
    } catch (err) {
      setMenuNotice(formatError(err));
    } finally {
      setMenuBusy(false);
    }
  };

  const handleReportReason = async (reason: string) => {
    if (!menuPost || menuBusy) return;
    setMenuBusy(true);
    try {
      const id = reportUuidRef.current ?? (reportUuidRef.current = generateClientUuid());
      await feedApi.report(menuPost.id, id, reason);
      setMenuNotice(t('feedPostV1.menuReported'));
      setMenuMode('root');
    } catch (err) {
      setMenuNotice(formatError(err));
    } finally {
      setMenuBusy(false);
    }
  };

  const sharePostLink = async (post: FeedPost) => {
    const link = feedPostLink(post.id);
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(link).catch(() => undefined);
      return;
    }
    await Share.share({
      message: `${post.caption || personName(post.author)} ${link}`.trim(),
      url: link,
    }).catch(() => undefined);
  };

  const visiblePosts = useMemo(
    () => posts.filter((item) => !hiddenPostIds.includes(item.id)),
    [posts, hiddenPostIds],
  );

  // Smooth scroll-linked header interpolation (51 · Feed -> 52 · Feed, scrolled)
  const innerWidth = Math.max(220, headerWidth - layout.screenPaddingX * 2);
  const compactSegmentWidth = Math.min(244, Math.max(168, innerWidth - 96));
  const compactSegmentLeft = Math.max(84, innerWidth - compactSegmentWidth);

  const headerHeight = scrollY.interpolate({
    inputRange: [0, COLLAPSE_DISTANCE],
    outputRange: [106, 56],
    extrapolate: 'clamp',
  });
  const titleTop = scrollY.interpolate({
    inputRange: [0, COLLAPSE_DISTANCE],
    outputRange: [4, 11],
    extrapolate: 'clamp',
  });
  const titleScale = scrollY.interpolate({
    inputRange: [0, COLLAPSE_DISTANCE],
    outputRange: [1, 0.78],
    extrapolate: 'clamp',
  });
  const titleTranslateX = scrollY.interpolate({
    inputRange: [0, COLLAPSE_DISTANCE],
    outputRange: [0, -((1 - 0.78) * titleWidth) / 2],
    extrapolate: 'clamp',
  });
  const segTop = scrollY.interpolate({
    inputRange: [0, COLLAPSE_DISTANCE],
    outputRange: [52, 8],
    extrapolate: 'clamp',
  });
  const segLeft = scrollY.interpolate({
    inputRange: [0, COLLAPSE_DISTANCE],
    outputRange: [0, compactSegmentLeft],
    extrapolate: 'clamp',
  });
  const segWidth = scrollY.interpolate({
    inputRange: [0, COLLAPSE_DISTANCE],
    outputRange: [innerWidth, compactSegmentWidth],
    extrapolate: 'clamp',
  });
  const borderOpacity = scrollY.interpolate({
    inputRange: [0, 32, COLLAPSE_DISTANCE],
    outputRange: [0, 0, 1],
    extrapolate: 'clamp',
  });

  const userInitial = (
    profile?.nickname?.slice(0, 1) ||
    profile?.username?.slice(0, 1) ||
    user?.email?.slice(0, 1) ||
    'Y'
  ).toUpperCase();

  const handleScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: false,
      }),
    [scrollY],
  );

  const menuAuthorName = menuPost ? personName(menuPost.author) : '';
  const menuIsOwner = Boolean(menuPost && user?.id && menuPost.author.id === user.id);

  if (isLoading) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]} testID="screen-feed">
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.apricot} />
        </View>
      </View>
    );
  }

  if (!user) {
    return (
      <View
        style={[styles.root, styles.signedOutPad, { paddingTop: insets.top + space.lg }]}
        testID="screen-feed"
      >
        <Text variant="displayL" color="textHi" accessibilityRole="header">
          {t('feedV1.title')}
        </Text>
        <Card variant="hero" style={styles.signInCard}>
          <Text variant="titleS" color="textHi">
            {t('feed.signInTitle')}
          </Text>
          <Text variant="body" color="textMid">
            {t('feed.signInBody')}
          </Text>
          <PrimaryButton
            title={t('feed.signIn')}
            showArrow
            onPress={() => router.push('/auth/sign-in?mode=signin')}
            testID="feed-sign-in"
          />
        </Card>
      </View>
    );
  }

  const ListComp = AnimatedFlatList as typeof FlatList<FeedPost>;

  return (
    <View
      style={[styles.root, { paddingTop: insets.top }]}
      onLayout={(e) => setHeaderWidth(e.nativeEvent.layout.width)}
      testID="screen-feed"
    >
      {/* Animated Sticky Header: 51 (stacked Feed + full tabs) -> 52 (inline Feed + compact tabs) */}
      <Animated.View
        style={[styles.stickyHeader, { height: headerHeight }]}
        testID="feed-animated-header"
      >
        <View style={styles.headerCanvas}>
          <Animated.View
            onLayout={(e) => setTitleWidth(e.nativeEvent.layout.width || 72)}
            style={[
              styles.titleAnimatedWrap,
              {
                top: titleTop,
                transform: [{ translateX: titleTranslateX }, { scale: titleScale }],
              },
            ]}
          >
            <Text variant="displayL" color="textHi" accessibilityRole="header" testID="feed-title">
              {t('feedV1.title')}
            </Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.segmentedAnimatedWrap,
              {
                top: segTop,
                left: segLeft,
                width: segWidth,
              },
            ]}
          >
            <Pressable
              onPress={() => setShared(false)}
              accessibilityRole="tab"
              accessibilityState={{ selected: !shared }}
              style={[styles.segTab, !shared ? styles.segTabActive : null]}
              testID="feed-all"
            >
              <Text variant="label" color={!shared ? 'textHi' : 'textLo'} numberOfLines={1}>
                {t('feedV1.allTab')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setShared(true)}
              accessibilityRole="tab"
              accessibilityState={{ selected: shared }}
              style={[styles.segTab, shared ? styles.segTabActive : null]}
              testID="feed-shared"
            >
              <Text variant="label" color={shared ? 'textHi' : 'textLo'} numberOfLines={1}>
                {t('feedV1.sharedTab')}
              </Text>
            </Pressable>
          </Animated.View>
        </View>
        <Animated.View style={[styles.headerDivider, { opacity: borderOpacity }]} />
      </Animated.View>

      <ListComp
        ref={listRef}
        testID="feed-post-list"
        data={visiblePosts}
        keyExtractor={(post) => post.id}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        refreshing={loading && visiblePosts.length > 0}
        onRefresh={() => void loadFeed()}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: getTabBarHeight(fontScale) + TAB_BAR_INSET + insets.bottom + space.lg },
        ]}
        ListHeaderComponent={
          <Pressable
            onPress={() => router.push('/feed/create' as Href)}
            accessibilityRole="button"
            accessibilityLabel={t('feedV1.shareMediaLabel')}
            style={({ pressed }) => [styles.shareRow, pressed ? styles.pressedBg : null]}
            testID="feed-share-win-prompt"
          >
            <View style={styles.shareAvatar}>
              <Text variant="label" color="onBrand">
                {userInitial}
              </Text>
            </View>
            <Text variant="body" color="textLo" style={styles.flexOne}>
              {t('feedV1.sharePrompt')}
            </Text>
            <FeedImageIcon size={20} color={colors.textMid} />
          </Pressable>
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={colors.apricot} />
            </View>
          ) : error ? (
            <Card style={styles.statusCard}>
              {isOnline === false ? (
                <OfflineRefreshPill testID="feed-offline-pill" />
              ) : (
                <>
                  <Text variant="body" color="danger" accessibilityRole="alert">
                    {error}
                  </Text>
                  <SecondaryButton
                    title={t('common.retry')}
                    onPress={() => void loadFeed()}
                    testID="feed-retry"
                  />
                </>
              )}
            </Card>
          ) : (
            <Card style={styles.statusCard}>
              <Text variant="body" color="textMid">
                {shared ? t('feedV1.emptyShared') : t('feedV1.emptyAll')}
              </Text>
            </Card>
          )
        }
        ListFooterComponent={
          !reachedEnd && visiblePosts.length >= 15 ? (
            <View style={styles.footerWrap}>
              <SecondaryButton
                title={t('feedV1.loadMore')}
                disabled={paging || loading}
                onPress={() => void loadMore()}
                testID="feed-load-more"
              />
            </View>
          ) : null
        }
        renderItem={({ item: post }) => {
          const isOwner = post.author.id === user.id;
          const name = personName(post.author);
          const initial = (name.slice(0, 1) || 'U').toUpperCase();
          const handle = post.author.username || name.toLowerCase().replace(/\s+/g, '');
          const embed = !post.media_type
            ? parsePostDescription(post.description, post.caption)
            : null;

          return (
            <View style={styles.postCard} testID="feed-post">
              <View style={styles.postHeaderRow}>
                <Pressable
                  onPress={() => router.push(`/feed/post/${post.id}` as Href)}
                  accessibilityRole="button"
                  style={styles.authorIdentity}
                  testID="feed-open-profile"
                >
                  <View
                    style={[
                      styles.postAvatar,
                      isOwner ? styles.postAvatarOwn : styles.postAvatarPeer,
                    ]}
                  >
                    <Text variant="label" color={isOwner ? 'onBrand' : 'textHi'}>
                      {initial}
                    </Text>
                  </View>
                  <View style={styles.flexOne}>
                    <View style={styles.nameRow}>
                      <Text variant="rowTitle" color="textHi">
                        {name}
                      </Text>
                      {isOwner ? (
                        <Text variant="rowTitle" color="textLo">
                          {` · ${t('feedPostV1.youBadge')}`}
                        </Text>
                      ) : null}
                    </View>
                    <Text variant="meta" color="textLo" numberOfLines={1}>
                      {`@${handle} · ${formatRelativeAgo(post.published_at)} · ${audienceLabel(post.audience)}`}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => openMenuFor(post)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('feedPostV1.moreLabel')}
                  style={styles.iconTouchBtn}
                  testID="feed-post-options"
                >
                  <MoreDotsIcon size={18} color={colors.textLo} />
                </Pressable>
              </View>

              {post.caption ? (
                <Pressable
                  onPress={() => router.push(`/feed/post/${post.id}` as Href)}
                  accessibilityRole="button"
                >
                  <Text variant="bodyL" color="textHi">
                    {post.caption}
                  </Text>
                </Pressable>
              ) : null}

              {post.media_type ? (
                <FeedMediaPreview post={post} />
              ) : embed?.kind === 'workout_hero' ? (
                <Card variant="inner" style={styles.workoutHeroEmbed}>
                  <View style={styles.embedTopRow}>
                    <Text variant="eyebrow" color="textLo">
                      {t('feedPostV1.workoutCompleteEyebrow')}
                    </Text>
                    {embed.isPr ? (
                      <Badge variant="pro" label={t('feedV1.newPrBadge')} mini />
                    ) : null}
                  </View>
                  <Text variant="title" color="textHi">
                    {embed.title}
                  </Text>
                  <View style={styles.metricsRow}>
                    <View style={styles.metricCol}>
                      <Text variant="numM" color="textHi" tabular>
                        {embed.minutes}
                      </Text>
                      <Text variant="meta" color="textLo">
                        {t('feedV1.minutesLabel')}
                      </Text>
                    </View>
                    <View style={styles.metricCol}>
                      <Text variant="numM" color="textHi" tabular>
                        {embed.exercises}
                      </Text>
                      <Text variant="meta" color="textLo">
                        {t('feedV1.exercisesLabel')}
                      </Text>
                    </View>
                    <View style={styles.metricCol}>
                      <Text variant="numM" color="textHi" tabular>
                        {embed.sets}
                      </Text>
                      <Text variant="meta" color="textLo">
                        {t('feedV1.setsLabel')}
                      </Text>
                    </View>
                  </View>
                </Card>
              ) : embed?.kind === 'milestone' ? (
                <Card variant="inner" style={styles.milestoneEmbed}>
                  <View style={styles.flexOne}>
                    <Text variant="eyebrow" color="textLo">
                      {t('feedV1.milestoneEyebrow')}
                    </Text>
                    <Text variant="displayL" color="textHi" tabular>
                      {embed.count}
                    </Text>
                    <Text variant="meta" color="textLo">
                      {embed.label}
                    </Text>
                  </View>
                  <View style={styles.milestoneGrid}>
                    {MILESTONE_CELLS.map((on, idx) => (
                      <View
                        key={idx}
                        style={[styles.milestoneCell, on ? styles.milestoneCellOn : null]}
                      />
                    ))}
                  </View>
                </Card>
              ) : embed?.kind === 'compact' ? (
                <View style={styles.compactPill}>
                  <DumbbellIcon size={14} color={colors.textMid} />
                  <Text variant="meta" color="textHi" style={styles.flexOne} numberOfLines={1}>
                    {embed.text}
                  </Text>
                </View>
              ) : null}

              <View style={styles.postFooter}>
                <View style={styles.footerLeft}>
                  <Pressable
                    onPress={() => void toggleLike(post)}
                    disabled={Boolean(likeBusyMap[post.id])}
                    accessibilityRole="button"
                    accessibilityLabel={t('feedPostV1.likeLabel')}
                    style={styles.footerAction}
                    testID="feed-like"
                  >
                    <HeartIcon
                      size={18}
                      filled={post.liked}
                      color={post.liked ? colors.apricot : colors.textMid}
                    />
                    <Text variant="meta" tabular color={post.liked ? 'apricot' : 'textMid'}>
                      {String(post.likes)}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => router.push(`/feed/post/${post.id}` as Href)}
                    accessibilityRole="button"
                    accessibilityLabel={t('feed.comments')}
                    style={styles.footerAction}
                    testID="feed-comments"
                  >
                    <ChatBubbleIcon size={18} color={colors.textMid} />
                    <Text variant="meta" tabular color="textMid">
                      {String(post.comments)}
                    </Text>
                  </Pressable>

                  {!isOwner ? (
                    <Pressable
                      onPress={() => void openCompare(post)}
                      accessibilityRole="button"
                      accessibilityLabel={t('feed.compare')}
                      style={styles.footerAction}
                      testID="feed-compare"
                    >
                      <SwapIcon size={16} color={colors.textMid} />
                    </Pressable>
                  ) : null}
                </View>

                <Pressable
                  onPress={() => void sharePostLink(post)}
                  accessibilityRole="button"
                  accessibilityLabel={t('feed.share')}
                  style={styles.footerAction}
                  testID="feed-share"
                >
                  <ShareUploadIcon size={18} color={colors.textMid} />
                </Pressable>
              </View>
            </View>
          );
        }}
      />

      {/* 129 · Post menu sheet */}
      <Sheet
        visible={Boolean(menuPost)}
        onClose={() => setMenuPost(null)}
        accessibilityLabel={t('feedPostV1.moreLabel')}
        testID="feed-post-menu-sheet"
      >
        {menuPost ? (
          <View style={styles.menuSheetRoot}>
            <View style={styles.menuHeaderRow}>
              <View style={styles.menuAvatar}>
                <Text variant="rowTitle" color={menuIsOwner ? 'onBrand' : 'textHi'}>
                  {(menuAuthorName.slice(0, 1) || 'U').toUpperCase()}
                </Text>
              </View>
              <View style={styles.flexOne}>
                <Text variant="rowTitle" color="textHi">
                  {menuIsOwner
                    ? t('feedPostV1.menuYourPost')
                    : t('feedPostV1.menuAuthorsPost', { name: menuAuthorName })}
                </Text>
                <Text variant="meta" color="textLo">
                  {t('feedPostV1.menuMeta', {
                    time: formatRelativeAgo(menuPost.published_at),
                    audience: audienceLabel(menuPost.audience),
                  })}
                </Text>
              </View>
            </View>

            {menuNotice ? (
              <Text variant="meta" color="apricot">
                {menuNotice}
              </Text>
            ) : null}

            {menuMode === 'confirmDelete' ? (
              <View style={styles.menuActionsList}>
                <Text variant="body" color="textHi">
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
                    <Text variant="rowTitle" color="textHi">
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
                  <Text variant="rowTitle" color="textHi">
                    {t('feedPostV1.menuCopyLink')}
                  </Text>
                </Pressable>

                {menuIsOwner ? (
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
                    <Text variant="rowTitle" color="danger">
                      {t('feedPostV1.menuDeletePost')}
                    </Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable
                      onPress={() => void handleMuteAuthor()}
                      disabled={menuBusy}
                      accessibilityRole="button"
                      accessibilityLabel={t('feedPostV1.menuMuteAuthor', { name: menuAuthorName })}
                      testID="feed-post-menu-mute"
                      style={styles.menuRow}
                    >
                      <View style={styles.menuIconTile}>
                        <CloseIcon size={18} color={colors.textHi} />
                      </View>
                      <Text variant="rowTitle" color="textHi">
                        {t('feedPostV1.menuMuteAuthor', { name: menuAuthorName })}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        setHiddenPostIds((prev) => [...prev, menuPost.id]);
                        setMenuPost(null);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={t('feedPostV1.menuHidePost')}
                      testID="feed-post-menu-hide"
                      style={styles.menuRow}
                    >
                      <View style={styles.menuIconTile}>
                        <CloseIcon size={18} color={colors.textHi} />
                      </View>
                      <Text variant="rowTitle" color="textHi">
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
                      <Text variant="rowTitle" color="danger">
                        {t('feedPostV1.menuReportPost')}
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>
            )}
          </View>
        ) : null}
      </Sheet>

      {/* Compare sheet */}
      <Sheet
        visible={Boolean(comparePost)}
        onClose={() => setComparePost(null)}
        accessibilityLabel={t('feed.compare')}
        testID="feed-sheet-compare"
      >
        <View style={styles.menuSheetRoot}>
          <View style={styles.compareHeader}>
            <Pressable
              onPress={() => setComparePost(null)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              style={styles.iconTouchBtn}
            >
              <ChevronLeftIcon size={18} color={colors.textHi} />
            </Pressable>
            <Text variant="rowTitle" color="textHi">
              {t('feed.compare')}
            </Text>
            <View style={styles.iconSpacer} />
          </View>

          {compareLoading ? (
            <ActivityIndicator color={colors.apricot} />
          ) : compareError ? (
            <Text variant="meta" color="danger">
              {compareError}
            </Text>
          ) : compareData?.status === 'ready' && comparePost ? (
            <View style={styles.compareGrid}>
              {[
                { label: t('feed.you'), value: compareData.you, accent: true },
                { label: personName(comparePost.author), value: compareData.author, accent: false },
              ].map((entry) => (
                <Card key={entry.label} variant="inner" style={styles.compareCardCol}>
                  <Text variant="meta" color={entry.accent ? 'apricot' : 'textMid'}>
                    {entry.label}
                  </Text>
                  {entry.value == null ? (
                    <LockIcon size={18} color={colors.textLo} />
                  ) : (
                    <Text variant="numL" color="textHi" tabular>
                      {`${Math.round(entry.value)}%`}
                    </Text>
                  )}
                </Card>
              ))}
            </View>
          ) : (
            <Text variant="meta" color="textLo">
              {t('feed.compareHidden')}
            </Text>
          )}
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  flexOne: {
    flex: 1,
  },
  centerBox: {
    paddingVertical: space.xxxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signedOutPad: {
    paddingHorizontal: layout.screenPaddingX,
    gap: space.lg,
  },
  signInCard: {
    gap: space.md,
  },
  stickyHeader: {
    backgroundColor: colors.bg0,
    overflow: 'hidden',
  },
  headerCanvas: {
    flex: 1,
    marginHorizontal: layout.screenPaddingX,
    position: 'relative',
  },
  titleAnimatedWrap: {
    position: 'absolute',
    left: 0,
  },
  segmentedAnimatedWrap: {
    position: 'absolute',
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
  },
  segTab: {
    flex: 1,
    height: '100%',
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  segTabActive: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
  },
  headerDivider: {
    height: borders.width,
    backgroundColor: colors.hairline,
  },
  listContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.md,
    gap: space.xs,
  },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: 58,
  },
  shareAvatar: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  statusCard: {
    gap: space.md,
  },
  footerWrap: {
    paddingTop: space.sm,
  },
  postCard: {
    paddingVertical: space.lg,
    gap: space.md,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  postHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  authorIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  postAvatar: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postAvatarOwn: {
    backgroundColor: colors.apricot,
  },
  postAvatarPeer: {
    backgroundColor: colors.s3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconTouchBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSpacer: {
    width: layout.minTouchTarget,
  },
  mediaFrame: {
    width: '100%',
    height: 196,
    borderRadius: radius.control,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    overflow: 'hidden',
    position: 'relative',
  },
  mediaVisual: {
    width: '100%',
    height: '100%',
  },
  mediaCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.md,
  },
  mediaPillTag: {
    position: 'absolute',
    left: space.sm,
    bottom: space.sm,
    backgroundColor: colors.s1,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  workoutHeroEmbed: {
    padding: space.lg,
    gap: space.sm,
  },
  embedTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: space.lg,
    marginTop: space.xs,
  },
  metricCol: {
    flex: 1,
    gap: space.xs,
  },
  milestoneEmbed: {
    padding: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  milestoneGrid: {
    width: 112,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
  },
  milestoneCell: {
    width: 10,
    height: 10,
    borderRadius: radius.tick,
    backgroundColor: colors.s3,
  },
  milestoneCellOn: {
    backgroundColor: colors.apricot,
  },
  compactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    alignSelf: 'flex-start',
    backgroundColor: colors.s2,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  postFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.xs,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  footerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: layout.minTouchTarget,
    minWidth: layout.minTouchTarget,
  },
  menuSheetRoot: {
    paddingHorizontal: layout.sheetPaddingX,
    paddingBottom: space.xl,
    gap: space.md,
  },
  menuHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingBottom: space.sm,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  menuAvatar: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuActionsList: {
    gap: space.sm,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 48,
  },
  menuIconTile: {
    width: 36,
    height: 36,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compareHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  compareGrid: {
    flexDirection: 'row',
    gap: space.md,
  },
  compareCardCol: {
    flex: 1,
    alignItems: 'center',
    gap: space.xs,
    padding: space.lg,
  },
});
