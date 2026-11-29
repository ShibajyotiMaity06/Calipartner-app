import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import type { PartnerFinderVisibility } from '@calipartner/core';
import {
  Card,
  ChevronLeftIcon,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { useTargets } from '@/hooks/useTargets';
import { t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import { loadSocialProfile } from '@/services/friendsService';

export interface DiscoverabilityModalProps {
  visible: boolean;
  onClose: () => void;
  discoverable: boolean;
  onUpdateDiscoverable: (value: boolean) => Promise<void>;
  visibility?: Partial<PartnerFinderVisibility> | null;
  onUpdateVisibility?: (value: PartnerFinderVisibility) => Promise<void>;
}

const DEFAULT_VISIBILITY: PartnerFinderVisibility = {
  age_range: true,
  training_style: true,
  city: true,
  preferred_time: true,
};

interface BlockedUserItem {
  blocked_id: string;
  nickname: string;
  username: string;
}

function formatAgeBand(dateOfBirth?: string | null): string {
  if (!dateOfBirth) return t('visibilityV1.notSet');
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return t('visibilityV1.notSet');
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  if (age < 18) return '18–24';
  if (age <= 24) return '18–24';
  if (age <= 30) return '25–30';
  if (age <= 39) return '31–39';
  if (age <= 49) return '40–49';
  return '50+';
}

function cityFromTimezone(timezone?: string | null): string {
  if (!timezone || !timezone.includes('/')) return t('visibilityV1.notSet');
  const rawCity = timezone.split('/').pop() ?? '';
  const cleaned = rawCity.replace(/_/g, ' ').trim();
  if (!cleaned) return t('visibilityV1.notSet');
  if (cleaned === 'Calcutta') return 'Kolkata';
  return cleaned;
}

function formatTrainingStyle(raw?: string | null, goal?: string | null): string {
  const cleaned = raw?.trim() ?? '';
  if (cleaned && cleaned !== 'cut' && cleaned !== 'bulk' && cleaned !== 'maintain') {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  if (goal === 'bulk') return 'Strength';
  if (goal === 'cut') return 'Gym';
  if (goal === 'maintain') return 'Mixed';
  return t('visibilityV1.notSet');
}

export function DiscoverabilityModal({
  visible,
  onClose,
  discoverable,
  onUpdateDiscoverable,
  visibility: visibilityProp,
  onUpdateVisibility,
}: DiscoverabilityModalProps): React.JSX.Element {
  const { user, profile, updateProfile } = useAuth();
  const { currentGoalProfile } = useTargets();

  const sourceVis = visibilityProp ?? profile?.partner_finder_visibility;
  const initAgeRange = sourceVis?.age_range ?? DEFAULT_VISIBILITY.age_range;
  const initTrainingStyle = sourceVis?.training_style ?? DEFAULT_VISIBILITY.training_style;
  const initCity = sourceVis?.city ?? DEFAULT_VISIBILITY.city;
  const initPreferredTime = sourceVis?.preferred_time ?? DEFAULT_VISIBILITY.preferred_time;

  const [isDiscoverable, setIsDiscoverable] = useState(discoverable);
  const [vis, setVis] = useState<PartnerFinderVisibility>({
    age_range: initAgeRange,
    training_style: initTrainingStyle,
    city: initCity,
    preferred_time: initPreferredTime,
  });
  const [socialTrainingStyle, setSocialTrainingStyle] = useState<string>('');
  const [updatingMaster, setUpdatingMaster] = useState(false);
  const [updatingKey, setUpdatingKey] = useState<keyof PartnerFinderVisibility | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserItem[]>([]);
  const [loadingBlocked, setLoadingBlocked] = useState(false);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  const storageKey = `calipartner_pf_vis_${user?.id ?? 'guest'}`;

  useEffect(() => {
    setIsDiscoverable(discoverable);
  }, [discoverable]);

  useEffect(() => {
    setVis({
      age_range: initAgeRange,
      training_style: initTrainingStyle,
      city: initCity,
      preferred_time: initPreferredTime,
    });
  }, [initAgeRange, initTrainingStyle, initCity, initPreferredTime]);

  const fetchModalData = useCallback(async () => {
    setErrorMessage(null);
    try {
      const storedRaw = await SecureStore.getItemAsync(storageKey).catch(() => null);
      if (storedRaw) {
        const parsed = JSON.parse(storedRaw) as Partial<PartnerFinderVisibility>;
        setVis((prev) => ({
          age_range: typeof parsed.age_range === 'boolean' ? parsed.age_range : prev.age_range,
          training_style:
            typeof parsed.training_style === 'boolean'
              ? parsed.training_style
              : prev.training_style,
          city: typeof parsed.city === 'boolean' ? parsed.city : prev.city,
          preferred_time:
            typeof parsed.preferred_time === 'boolean'
              ? parsed.preferred_time
              : prev.preferred_time,
        }));
      }
    } catch {
      // ignore local storage parse issue
    }

    if (!user?.id) return;

    setLoadingBlocked(true);
    try {
      const client = getSupabase();
      const [blockedRes, db] = await Promise.all([
        client.rpc('get_blocked_room_profiles'),
        getDb().catch(() => null),
      ]);
      if (!blockedRes.error && Array.isArray(blockedRes.data)) {
        setBlockedUsers(blockedRes.data as BlockedUserItem[]);
      }
      if (db) {
        const sp = await loadSocialProfile(db, client, user.id, user.id, true).catch(() => null);
        if (sp?.data?.training_style) {
          setSocialTrainingStyle(sp.data.training_style);
        }
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingBlocked(false);
    }
  }, [storageKey, user?.id]);

  useEffect(() => {
    if (visible) {
      void fetchModalData();
    }
  }, [visible, fetchModalData]);

  const handleToggleMaster = async (val: boolean) => {
    if (updatingMaster) return;
    setErrorMessage(null);
    setUpdatingMaster(true);
    setIsDiscoverable(val);
    try {
      await onUpdateDiscoverable(val);
    } catch {
      setIsDiscoverable(!val);
      setErrorMessage(t('visibilityV1.saveError'));
    } finally {
      setUpdatingMaster(false);
    }
  };

  const handleToggleField = async (key: keyof PartnerFinderVisibility, val: boolean) => {
    if (updatingKey) return;
    setErrorMessage(null);
    const prev = vis;
    const next: PartnerFinderVisibility = { ...vis, [key]: val };
    setVis(next);
    setUpdatingKey(key);
    try {
      await SecureStore.setItemAsync(storageKey, JSON.stringify(next)).catch(() => undefined);
      if (onUpdateVisibility) {
        await onUpdateVisibility(next);
      } else if (user?.id) {
        const res = await updateProfile({ partner_finder_visibility: next });
        if (res.error) throw res.error;
      }
    } catch {
      setVis(prev);
      setErrorMessage(t('visibilityV1.saveError'));
    } finally {
      setUpdatingKey(null);
    }
  };

  const handleUnblock = async (blockedId: string) => {
    if (unblockingId) return;
    setUnblockingId(blockedId);
    try {
      const { error } = await getSupabase().rpc('unblock_user', { p_blocked_id: blockedId });
      if (!error) {
        setBlockedUsers((curr) => curr.filter((u) => u.blocked_id !== blockedId));
      }
    } finally {
      setUnblockingId(null);
    }
  };

  const ageBand = formatAgeBand(profile?.date_of_birth);
  const goalCode = currentGoalProfile?.goal ?? 'cut';
  const trainingLabel = formatTrainingStyle(socialTrainingStyle, goalCode);
  const cityLabel = cityFromTimezone(profile?.timezone);
  const preferredTimeLabel = t('visibilityV1.notSet');

  const goalSummaryLabel =
    goalCode === 'cut'
      ? t('settingsV1.goalsLoseFat')
      : goalCode === 'bulk'
        ? t('settingsV1.goalsBuildMuscle')
        : t('settingsV1.goalsMaintain');

  const displayName = profile?.nickname?.trim() || profile?.username?.trim() || t('youV1.title');
  const displayInitial = displayName.charAt(0).toUpperCase();

  const previewChips: Array<{ key: string; text: string; hidden: boolean }> = [
    {
      key: 'age',
      text: vis.age_range ? ageBand : t('visibilityV1.ageHidden'),
      hidden: !vis.age_range,
    },
    {
      key: 'training',
      text: vis.training_style ? trainingLabel : t('visibilityV1.styleHidden'),
      hidden: !vis.training_style,
    },
    {
      key: 'time',
      text: vis.preferred_time ? preferredTimeLabel : t('visibilityV1.timeHidden'),
      hidden: !vis.preferred_time,
    },
    {
      key: 'city',
      text: vis.city ? cityLabel : t('visibilityV1.cityHidden'),
      hidden: !vis.city,
    },
  ];

  const visibilityRows: Array<{
    key: keyof PartnerFinderVisibility;
    title: string;
    subtitle: string;
    testID: string;
  }> = [
    {
      key: 'age_range',
      title: t('visibilityV1.ageRange'),
      subtitle: ageBand,
      testID: 'switch-vis-age',
    },
    {
      key: 'training_style',
      title: t('visibilityV1.trainingStyle'),
      subtitle: trainingLabel,
      testID: 'switch-vis-training',
    },
    {
      key: 'city',
      title: t('visibilityV1.cityOrRegion'),
      subtitle: cityLabel,
      testID: 'switch-vis-city',
    },
    {
      key: 'preferred_time',
      title: t('visibilityV1.preferredTime'),
      subtitle: preferredTimeLabel,
      testID: 'switch-vis-time',
    },
  ];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        style={styles.root}
        edges={['top', 'left', 'right', 'bottom']}
        testID="modal-discoverability"
      >
        <View style={styles.headerRow}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('squadDesign.back')}
            hitSlop={6}
            style={({ pressed }) => [styles.backBtn, pressed ? styles.pressedBg : null]}
            testID="discoverability-close"
          >
            <ChevronLeftIcon size={20} color={colors.textHi} />
          </Pressable>
          <Text variant="body" color="textHi" style={styles.headerTitle} accessibilityRole="header">
            {t('visibilityV1.title')}
          </Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerWrap}>
            {errorMessage ? (
              <Text variant="meta" color="danger" accessibilityRole="alert">
                {errorMessage}
              </Text>
            ) : null}

            {/* Master toggle */}
            <Card style={styles.masterCard}>
              <View style={styles.rowTextCol}>
                <Text variant="label" color="textHi" style={styles.semiText}>
                  {t('visibilityV1.appearTitle')}
                </Text>
                <Text variant="micro" color="textLo">
                  {t('visibilityV1.appearSub')}
                </Text>
              </View>
              <Switch
                testID="switch-discoverable"
                value={isDiscoverable}
                onValueChange={(v) => void handleToggleMaster(v)}
                disabled={updatingMaster}
                trackColor={{ false: colors.s3, true: colors.apricot }}
                thumbColor={isDiscoverable ? colors.onBrand : colors.textHi}
                accessibilityLabel={t('visibilityV1.appearTitle')}
              />
            </Card>

            {/* What they can see */}
            <View style={styles.sectionBlock}>
              <Text variant="eyebrow" color="textLo" style={styles.sectionEyebrow}>
                {t('visibilityV1.whatTheySeeEyebrow')}
              </Text>
              <Card style={styles.zeroPadCard}>
                {visibilityRows.map((row, idx) => (
                  <View
                    key={row.key}
                    style={[
                      styles.fieldRow,
                      idx < visibilityRows.length - 1 ? styles.rowDivider : null,
                      !isDiscoverable ? styles.dimmedRow : null,
                    ]}
                  >
                    <View style={styles.rowTextCol}>
                      <Text variant="label" color="textHi" style={styles.semiText}>
                        {row.title}
                      </Text>
                      <Text variant="micro" color="textLo">
                        {row.subtitle}
                      </Text>
                    </View>
                    <Switch
                      testID={row.testID}
                      value={vis[row.key]}
                      onValueChange={(v) => void handleToggleField(row.key, v)}
                      disabled={Boolean(updatingKey)}
                      trackColor={{ false: colors.s3, true: colors.apricot }}
                      thumbColor={vis[row.key] ? colors.onBrand : colors.textHi}
                      accessibilityLabel={row.title}
                    />
                  </View>
                ))}
              </Card>
            </View>

            {/* How you appear */}
            <View style={styles.sectionBlock}>
              <Text variant="eyebrow" color="textLo" style={styles.sectionEyebrow}>
                {t('visibilityV1.howYouAppearEyebrow')}
              </Text>
              <Card style={styles.previewCard} testID="visibility-preview-card">
                <View style={styles.previewIdentityRow}>
                  <View style={styles.previewAvatar}>
                    <Text variant="titleS" color="onBrand" style={styles.semiText}>
                      {displayInitial}
                    </Text>
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text variant="label" color="textHi" style={styles.semiText}>
                      {displayName}
                    </Text>
                    <Text variant="micro" color="textLo">
                      {isDiscoverable
                        ? t('visibilityV1.goalFormat', { goal: goalSummaryLabel })
                        : t('visibilityV1.hiddenFromFinder')}
                    </Text>
                  </View>
                </View>

                <View style={styles.chipsRow}>
                  {previewChips.map((chip) => (
                    <View
                      key={chip.key}
                      style={[styles.previewChip, chip.hidden ? styles.previewChipHidden : null]}
                    >
                      <Text variant="micro" color={chip.hidden ? 'textLo' : 'textHi'}>
                        {chip.text}
                      </Text>
                    </View>
                  ))}
                </View>
              </Card>
            </View>

            {/* Blocked users (when present) */}
            {loadingBlocked ? (
              <ActivityIndicator color={colors.apricot} />
            ) : blockedUsers.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo" style={styles.sectionEyebrow}>
                  {t('visibilityV1.blockedEyebrow')}
                </Text>
                <Card style={styles.zeroPadCard}>
                  {blockedUsers.map((bu, idx) => (
                    <View
                      key={bu.blocked_id}
                      style={[
                        styles.fieldRow,
                        idx < blockedUsers.length - 1 ? styles.rowDivider : null,
                      ]}
                    >
                      <View style={styles.rowTextCol}>
                        <Text variant="label" color="textHi" style={styles.semiText}>
                          {bu.nickname || bu.username}
                        </Text>
                        <Text variant="micro" color="textLo">
                          {bu.username}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => void handleUnblock(bu.blocked_id)}
                        disabled={unblockingId === bu.blocked_id}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.unblockBtn,
                          pressed ? styles.pressedBg : null,
                        ]}
                      >
                        <Text variant="micro" color="apricot">
                          {t('visibilityV1.unblock')}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </Card>
              </View>
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fonts.semibold,
    fontSize: 17,
  },
  headerSpacer: {
    width: 44,
    height: 44,
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.xs,
    paddingBottom: space.xxl,
  },
  innerWrap: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: space.lg,
  },
  masterCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  sectionBlock: {
    gap: space.xs + 2,
  },
  sectionEyebrow: {
    paddingHorizontal: 2,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: 56,
    gap: space.md,
  },
  dimmedRow: {
    opacity: 0.6,
  },
  rowDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.s2,
  },
  rowTextCol: {
    flex: 1,
    gap: 2,
  },
  semiText: {
    fontFamily: fonts.semibold,
  },
  previewCard: {
    gap: space.md,
  },
  previewIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  previewAvatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs + 2,
  },
  previewChip: {
    paddingHorizontal: space.sm + 2,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
  },
  previewChipHidden: {
    backgroundColor: colors.bg0,
    borderColor: colors.hairline,
  },
  unblockBtn: {
    minHeight: 36,
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zeroPadCard: {
    paddingVertical: 0,
    paddingHorizontal: 0,
    overflow: 'hidden',
  },
});
