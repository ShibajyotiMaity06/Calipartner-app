import { MemberSheet } from '../MemberControls';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  DEFAULT_PARTNER_FILTERS,
  filterAndRankPartners,
  goalBadgeLabel,
  preferredTimeLabel,
  type PartnerCandidate,
  type PartnerFinderFilters,
} from '@calipartner/core';
import {
  ArrowRightIcon,
  AvatarRing,
  Badge,
  Card,
  CheckCircleIcon,
  ChevronLeftIcon,
  Chip,
  CloseIcon,
  HeartIcon,
  LockIcon,
  IconButton,
  MoreDotsIcon,
  PrimaryButton,
  ScreenWrapper,
  Segmented,
  SlidersIcon,
  Text,
  borders,
  colors,
  radius,
  space,
} from '@calipartner/ui/v1';
import { OfflineRefreshPill } from '@/components/OfflineRefreshPill';
import { useAuth } from '@/contexts/AuthContext';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { t } from '@/i18n';
import {
  browsePartnerFinder,
  likePartnerCandidate,
  passPartnerCandidate,
} from '@/services/partnerFinderService';
import { PartnerFiltersSheetV1 } from './PartnerFiltersSheetV1';
import { PartnerMatchV1Modal } from './PartnerMatchV1Modal';
import { SquadBrowseViewV1 } from './SquadBrowseV1';

export interface PartnerFinderV1ScreenProps {
  onBack?: () => void;
  initialTab?: 'people' | 'squads';
}

export function PartnerFinderV1Screen({
  onBack,
  initialTab = 'people',
}: PartnerFinderV1ScreenProps): React.JSX.Element {
  const router = useRouter();
  const { user } = useAuth();
  const { isOnline } = useNetworkStatus();
  const userId = user?.id ?? '';

  const [finderTab, setFinderTab] = useState<'people' | 'squads'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [viewerName, setViewerName] = useState('You');
  const [candidates, setCandidates] = useState<PartnerCandidate[]>([]);
  const [filters, setFilters] = useState<PartnerFinderFilters>(DEFAULT_PARTNER_FILTERS);
  const [draftFilters, setDraftFilters] = useState<PartnerFinderFilters>(DEFAULT_PARTNER_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState<PartnerCandidate | null>(null);
  const [matchState, setMatchState] = useState<{
    partnerName: string;
    threadId: string | null;
  } | null>(null);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/today');
    }
  };

  const loadCandidates = useCallback(
    async (activeFilters: PartnerFinderFilters) => {
      if (!userId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await browsePartnerFinder(userId, activeFilters);
        setViewerName(res.viewerName);
        setLocked(res.locked);
        setCandidates(res.candidates);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('common.errorBody'));
      } finally {
        setLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    void loadCandidates(filters);
  }, [filters, loadCandidates]);

  const previewMatchesCount = useMemo(
    () => filterAndRankPartners(candidates, draftFilters).length,
    [candidates, draftFilters],
  );

  const current = candidates[0] ?? null;

  const filterSummaryText = useMemo(() => {
    const city = current?.city ?? null;
    if (filters.distanceKm !== null && city) {
      return t('partnerFinderV1.withinDistance', { km: filters.distanceKm, city });
    }
    if (filters.distanceKm !== null) {
      return t('partnerFinderV1.withinDistanceNoCity', { km: filters.distanceKm });
    }
    if (city) {
      return t('partnerFinderV1.anyDistance', { city });
    }
    return t('partnerFinderV1.anyDistanceNoCity');
  }, [current?.city, filters.distanceKm]);

  const handlePass = async () => {
    if (!current || busy) return;
    setBusy(true);
    setStatusNotice(null);
    const targetId = current.id;
    try {
      await passPartnerCandidate(targetId);
      setCandidates((prev) => prev.filter((item) => item.id !== targetId));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  const handleLike = async () => {
    if (!current || busy) return;
    setBusy(true);
    setError(null);
    setStatusNotice(null);
    const target = current;
    try {
      const res = await likePartnerCandidate(userId, target.id);
      setCandidates((prev) => prev.filter((item) => item.id !== target.id));
      if (res.matched) {
        setMatchState({ partnerName: target.nickname, threadId: res.threadId });
      } else {
        setStatusNotice(t('partnerFinderV1.requestSent'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  const renderHeader = (showFilterButton: boolean) => (
    <View style={styles.header}>
      <Pressable
        onPress={handleBack}
        accessibilityRole="button"
        accessibilityLabel={t('partnerFinderV1.backLabel')}
        testID="partner-finder-back"
        style={styles.circleBtn}
      >
        <ChevronLeftIcon size={20} color={colors.textHi} />
      </Pressable>
      <Text variant="rowTitle" color={colors.textHi}>
        {t('partnerFinderV1.title')}
      </Text>
      {showFilterButton ? (
        <Pressable
          onPress={() => {
            setDraftFilters(filters);
            setFiltersOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={t('partnerFinderV1.filtersLabel')}
          testID="partner-finder-open-filters"
          style={styles.circleBtn}
        >
          <SlidersIcon size={18} color={colors.textHi} />
        </Pressable>
      ) : (
        <View style={styles.headerSpacer} />
      )}
    </View>
  );

  const renderModeTabs = () => (
    <View style={styles.modeTabWrap}>
      <Segmented
        options={[
          { value: 'people', label: t('companionsV1.finderTabPeople') },
          { value: 'connections', label: t('community.friends') },
          { value: 'squads', label: t('companionsV1.finderTabSquads') },
        ]}
        value={finderTab}
        onChange={(next) =>
          next === 'connections'
            ? router.push('/friends?tab=connections' as never)
            : setFinderTab(next as 'people' | 'squads')
        }
        testID="partner-finder-mode-tabs"
      />
    </View>
  );

  if (finderTab === 'squads') {
    return (
      <ScreenWrapper>
        <View style={styles.screenRoot}>
          {renderHeader(false)}
          {renderModeTabs()}
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.squadBrowseScroll}
          >
            <SquadBrowseViewV1 />
          </ScrollView>
        </View>
      </ScreenWrapper>
    );
  }

  if (loading) {
    return (
      <ScreenWrapper>
        {renderHeader(false)}
        {renderModeTabs()}
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.apricot} />
        </View>
      </ScreenWrapper>
    );
  }

  if (locked) {
    return (
      <ScreenWrapper>
        <View style={styles.screenRoot}>
          {renderHeader(false)}
          {renderModeTabs()}
          <ScrollView contentContainerStyle={styles.lockedScroll}>
            <Card variant="hero" style={styles.lockedCard}>
              <View style={styles.lockCircle}>
                <LockIcon size={22} color={colors.apricot} />
              </View>
              <Badge label={t('partnerFinderV1.proBadge')} variant="pro" />
              <Text variant="displayL" color={colors.textHi} style={styles.centerText}>
                {t('partnerFinderV1.lockedHeadlinePrefix')}
                <Text variant="displayL" italic color={colors.apricot}>
                  {t('partnerFinderV1.lockedHeadlineAccent')}
                </Text>
              </Text>
              <Text variant="body" color={colors.textMid} style={styles.centerText}>
                {t('partnerFinderV1.lockedSubtitle')}
              </Text>
            </Card>

            <View style={styles.bullets}>
              {[
                t('partnerFinderV1.lockedBullet1'),
                t('partnerFinderV1.lockedBullet2'),
                t('partnerFinderV1.lockedBullet3'),
              ].map((line) => (
                <View key={line} style={styles.bulletRow}>
                  <CheckCircleIcon size={18} color={colors.apricot} />
                  <Text variant="body" color={colors.textHi} style={styles.bulletText}>
                    {line}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>

          <View style={styles.lockedFooter}>
            <PrimaryButton
              title={t('partnerFinderV1.unlockWithPro')}
              icon={<ArrowRightIcon size={18} color={colors.onBrand} />}
              onPress={() => router.push('/paywall')}
              testID="partner-finder-unlock-pro"
            />
            <Pressable
              onPress={handleBack}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.notNow')}
              testID="partner-finder-not-now"
              style={styles.notNowBtn}
            >
              <Text variant="body" color={colors.textMid}>
                {t('partnerFinderV1.notNow')}
              </Text>
            </Pressable>
          </View>
        </View>
      </ScreenWrapper>
    );
  }

  const timeLabel = preferredTimeLabel(current?.preferred_time ?? null);
  const locationParts = [
    current?.distance_km !== null && current?.distance_km !== undefined
      ? t('partnerFinderV1.kmAway', { km: current.distance_km })
      : null,
    current?.city ?? null,
  ].filter(Boolean);

  return (
    <ScreenWrapper>
      <View style={styles.screenRoot}>
        {renderHeader(true)}
        {renderModeTabs()}

        <View style={styles.filterBar}>
          <Chip label={filterSummaryText} small testID="partner-finder-filter-chip" />
          <Pressable
            onPress={() => {
              setDraftFilters(filters);
              setFiltersOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={t('partnerFinderV1.changeFilters')}
            testID="partner-finder-change-filters"
            style={styles.changeFiltersBtn}
          >
            <Text variant="meta" color={colors.apricot}>
              {t('partnerFinderV1.changeFilters')}
            </Text>
          </Pressable>
        </View>

        {isOnline === false ? (
          <View style={styles.noticeRow}>
            <OfflineRefreshPill testID="friends-offline-pill" />
          </View>
        ) : error ? (
          <View style={styles.noticeRow}>
            <Text variant="meta" color={colors.danger}>
              {error}
            </Text>
          </View>
        ) : null}

        {statusNotice ? (
          <View style={styles.noticeRow}>
            <Text variant="meta" color={colors.apricot}>
              {statusNotice}
            </Text>
          </View>
        ) : null}

        {current ? (
          <ScrollView contentContainerStyle={styles.browseScroll}>
            <Card variant="hero" style={styles.profileCard} testID="partner-finder-profile-card">
              <View style={{ alignSelf: 'flex-end' }}>
                <IconButton
                  icon={<MoreDotsIcon color={colors.textHi} />}
                  accessibilityLabel={t('friendSharing.options', { name: current.nickname })}
                  onPress={() => setProfile(current)}
                  testID="partner-profile-more"
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('friendSharing.options', { name: current.nickname })}
                onPress={() => setProfile(current)}
                testID="partner-profile-open"
                style={styles.identityCenter}
              >
                <AvatarRing
                  initial={current.nickname.slice(0, 1).toUpperCase() || 'P'}
                  size={84}
                  progress={0.75}
                />
                <Text variant="titleM" color={colors.textHi} style={styles.nameHeadline}>
                  {current.age ? `${current.nickname}, ${current.age}` : current.nickname}
                </Text>
                {locationParts.length > 0 ? (
                  <Text variant="meta" color={colors.textMid}>
                    {locationParts.join(' · ')}
                  </Text>
                ) : null}
              </Pressable>
              <View style={styles.badgeChipsRow}>
                <Chip label={goalBadgeLabel(current.goal)} small />
                {current.training_style ? <Chip label={current.training_style} small /> : null}
                {timeLabel ? <Chip label={timeLabel} small /> : null}
              </View>

              {current.bio ? (
                <View style={styles.detailSection}>
                  <Text variant="eyebrow" color={colors.textLo}>
                    {t('partnerFinderV1.aboutSection')}
                  </Text>
                  <Text variant="body" color={colors.textHi}>
                    {current.bio}
                  </Text>
                </View>
              ) : null}

              {current.interests.length > 0 ? (
                <View style={styles.detailSection}>
                  <Text variant="eyebrow" color={colors.textLo}>
                    {t('partnerFinderV1.interestsSection')}
                  </Text>
                  <View style={styles.tagWrap}>
                    {current.interests.map((item) => (
                      <Chip key={item} label={item} small />
                    ))}
                  </View>
                </View>
              ) : null}

              {current.languages.length > 0 ? (
                <View style={styles.detailSection}>
                  <Text variant="eyebrow" color={colors.textLo}>
                    {t('partnerFinderV1.languagesSection')}
                  </Text>
                  <View style={styles.tagWrap}>
                    {current.languages.map((lang) => (
                      <Chip key={lang} label={lang} small />
                    ))}
                  </View>
                </View>
              ) : null}

              {current.schedule_text ? (
                <View style={styles.detailSection}>
                  <Text variant="eyebrow" color={colors.textLo}>
                    {t('partnerFinderV1.scheduleSection')}
                  </Text>
                  <Text variant="body" color={colors.textHi}>
                    {current.schedule_text}
                  </Text>
                </View>
              ) : null}
            </Card>
          </ScrollView>
        ) : (
          <View style={styles.centerState}>
            <Card style={styles.emptyCard}>
              <Text variant="titleS" color={colors.textHi} style={styles.centerText}>
                {t('partnerFinderV1.emptyTitle')}
              </Text>
              <Text variant="body" color={colors.textMid} style={styles.centerText}>
                {t('partnerFinderV1.emptyBody')}
              </Text>
              <PrimaryButton
                title={t('partnerFinderV1.resetFilters')}
                onPress={() => setFilters(DEFAULT_PARTNER_FILTERS)}
                testID="partner-finder-reset-filters"
              />
            </Card>
          </View>
        )}

        {current ? (
          <View style={styles.actionRow}>
            <Pressable
              onPress={() => void handlePass()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.passAction')}
              testID="partner-finder-pass"
              style={styles.passBtn}
            >
              <CloseIcon size={24} color={colors.textHi} />
            </Pressable>
            <Pressable
              onPress={() => void handleLike()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.likeAction')}
              testID="partner-finder-like"
              style={styles.likeBtn}
            >
              <HeartIcon size={24} color={colors.onBrand} />
            </Pressable>
          </View>
        ) : null}
      </View>

      {profile && (
        <MemberSheet
          id={profile.id}
          name={profile.nickname}
          onClose={() => setProfile(null)}
          onBlocked={() => {
            setCandidates((items) => items.filter((item) => item.id !== profile.id));
            setProfile(null);
          }}
        />
      )}
      <PartnerFiltersSheetV1
        visible={filtersOpen}
        filters={draftFilters}
        matchCount={previewMatchesCount}
        onChange={setDraftFilters}
        onApply={() => {
          setFilters(draftFilters);
          setFiltersOpen(false);
        }}
        onClose={() => setFiltersOpen(false)}
      />

      <PartnerMatchV1Modal
        visible={matchState !== null}
        viewerName={viewerName}
        partnerName={matchState?.partnerName ?? ''}
        onSendMessage={() => {
          const threadId = matchState?.threadId;
          setMatchState(null);
          if (threadId) {
            router.push(`/messages/${threadId}` as never);
          } else {
            router.push('/(tabs)/chat');
          }
        }}
        onKeepBrowsing={() => setMatchState(null)}
      />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
  },
  modeTabWrap: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  squadBrowseScroll: {
    paddingBottom: space.xl,
  },
  centerText: {
    textAlign: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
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
  headerSpacer: {
    width: 44,
    height: 44,
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  changeFiltersBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  noticeRow: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  browseScroll: {
    paddingHorizontal: space.lg,
    paddingBottom: space.lg,
  },
  profileCard: {
    gap: space.lg,
  },
  identityCenter: {
    alignItems: 'center',
    gap: space.sm,
  },
  nameHeadline: {
    marginTop: space.xs,
  },
  badgeChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.sm,
    marginTop: space.xs,
  },
  detailSection: {
    gap: space.sm,
  },
  tagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xl,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  passBtn: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likeBtn: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  emptyCard: {
    gap: space.md,
    alignItems: 'center',
  },
  lockedScroll: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.xl,
  },
  lockedCard: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xxl,
  },
  lockCircle: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bullets: {
    gap: space.md,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  bulletText: {
    flex: 1,
  },
  lockedFooter: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xl,
    gap: space.sm,
    alignItems: 'center',
  },
  notNowBtn: {
    minHeight: 44,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
