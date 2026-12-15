import { ReelExport } from '@/components/progress/ReelExport';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Circle, Path } from 'react-native-svg';
import { progressPhotoDelta, selectJourneyPhotos } from '@calipartner/core';
import {
  Card,
  ChevronLeftIcon,
  ChevronRightIcon,
  Chip,
  CloseIcon,
  LockIcon,
  PlusIcon,
  PrimaryButton,
  ScreenWrapper,
  ShareUploadIcon,
  Text,
  borders,
  colors,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { t } from '@/i18n';
import {
  deleteProgressPhoto,
  getProgressPhotos,
  saveProgressPhoto,
  type ProgressPhoto,
} from '@/services/progressPhotoService';
import { generateClientUuid } from '@/services/foodService';

type ProgressPose = 'front' | 'side';
type PhotoViewMode = 'gallery' | 'capture' | 'compare';

function formatShortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export interface ProgressPhotosV1ModalProps {
  visible: boolean;
  onClose: () => void;
  testID?: string;
}

export function ProgressPhotosV1Modal({
  visible,
  onClose,
  testID = 'progress-photos-v1-modal',
}: ProgressPhotosV1ModalProps): React.JSX.Element {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const ownerRef = useRef(userId);
  ownerRef.current = userId;

  const [mode, setMode] = useState<PhotoViewMode>('gallery');
  const [poseFilter, setPoseFilter] = useState<ProgressPose>('front');
  const [capturePose, setCapturePose] = useState<ProgressPose>('front');
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [splitPercent, setSplitPercent] = useState(50);

  const { localDate: localToday } = useCurrentLocalDate();

  const refresh = useCallback(async () => {
    if (!userId) {
      setPhotos([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const db = await getDb();
      const rows = await getProgressPhotos(db, userId);
      if (ownerRef.current === userId) setPhotos(rows);
    } catch {
      if (ownerRef.current === userId) setErrorMsg(t('common.errorBody'));
    } finally {
      if (ownerRef.current === userId) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (visible) {
      setMode('gallery');
      setPhotos([]);
      void refresh();
    }
  }, [refresh, visible]);

  const filteredPhotos = useMemo(
    () => photos.filter((p) => p.pose === poseFilter),
    [photos, poseFilter],
  );

  const comparePair = useMemo((): readonly [ProgressPhoto, ProgressPhoto] | null => {
    const source = filteredPhotos.length >= 2 ? filteredPhotos : photos;
    const sorted = selectJourneyPhotos(source, 'all');
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    return first && last && sorted.length >= 2 ? ([first, last] as const) : null;
  }, [filteredPhotos, photos]);

  const compareDelta = useMemo(() => {
    if (!comparePair) return null;
    return progressPhotoDelta(comparePair[0], comparePair[1]);
  }, [comparePair]);

  const handleCapture = async (useCamera: boolean) => {
    if (!userId || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const isWeb = (Platform as { OS?: string } | undefined)?.OS === 'web';
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg(
          useCamera ? t('photosV1.cameraPermissionDenied') : t('photosV1.libraryPermissionDenied'),
        );
        return;
      }
      const res = await (
        useCamera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync
      )({
        mediaTypes: ['images'],
        quality: 0.8,
        exif: false,
        base64: isWeb,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const photoUri =
        isWeb && asset.base64
          ? `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`
          : asset.uri;
      const db = await getDb();
      await saveProgressPhoto(db, {
        id: generateClientUuid(),
        user_id: userId,
        photo_uri: photoUri,
        captured_date: localToday,
        weight_kg: null,
        pose: capturePose,
        notes: '',
      });
      setPoseFilter(capturePose);
      setMode('gallery');
      await refresh();
    } catch {
      setErrorMsg(t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!userId || busy) return;
    setBusy(true);
    try {
      const db = await getDb();
      await deleteProgressPhoto(db, userId, id);
      await refresh();
    } catch {
      setErrorMsg(t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  const handleShareCompare = async () => {
    if (!comparePair) return;
    const [before, after] = comparePair;
    const weeks = compareDelta ? Math.max(1, Math.round(compareDelta.days / 7)) : 1;
    const summary =
      compareDelta && compareDelta.weightKg !== null
        ? t('photosV1.deltaSummary', {
            delta: `${compareDelta.weightKg > 0 ? '+' : ''}${compareDelta.weightKg.toFixed(1)}`,
            weeks,
          })
        : t('photosV1.deltaSteady', { weeks });
    await Share.share({
      message: `${formatShortDate(before.captured_date)} → ${formatShortDate(after.captured_date)}: ${summary}`,
    }).catch(() => undefined);
  };

  const renderCaptureView = () => (
    <ScreenWrapper testID="photos-capture-v1">
      <View style={styles.captureRoot}>
        <View style={styles.captureHeader}>
          <Pressable
            onPress={() => setMode('gallery')}
            accessibilityRole="button"
            accessibilityLabel={t('photosV1.closeCaptureLabel')}
            testID="photos-capture-close"
            style={styles.circleBtn}
          >
            <CloseIcon size={18} color={colors.textHi} />
          </Pressable>
          <View style={styles.poseRow}>
            <Chip
              label={t('photosV1.poseFront')}
              selected={capturePose === 'front'}
              onPress={() => setCapturePose('front')}
              testID="photos-capture-pose-front"
            />
            <Chip
              label={t('photosV1.poseSide')}
              selected={capturePose === 'side'}
              onPress={() => setCapturePose('side')}
              testID="photos-capture-pose-side"
            />
          </View>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.silhouetteFrame}>
          <Svg width={200} height={320} viewBox="0 0 200 320" fill="none">
            <Circle
              cx={100}
              cy={52}
              r={26}
              stroke={colors.hairlineLit}
              strokeWidth={1.5}
              strokeDasharray="6 6"
            />
            <Path
              d="M52 124 C52 94, 148 94, 148 124 L138 220 L128 308 L106 308 L102 222 L98 222 L94 308 L72 308 L62 220 Z"
              stroke={colors.hairlineLit}
              strokeWidth={1.5}
              strokeDasharray="6 6"
            />
          </Svg>

          <View style={styles.privacyPill}>
            <LockIcon size={14} color={colors.apricot} />
            <Text variant="meta" color={colors.textHi}>
              {t('photosV1.privacyPill')}
            </Text>
          </View>
        </View>

        {errorMsg ? (
          <Text variant="meta" color={colors.danger} style={styles.centerText}>
            {errorMsg}
          </Text>
        ) : null}

        <View style={styles.captureControls}>
          <Pressable
            onPress={() => void handleCapture(false)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t('photosV1.chooseFromLibrary')}
            testID="photos-choose-library"
            style={styles.libraryBtn}
          >
            <Text variant="meta" color={colors.textHi}>
              {t('photosV1.chooseFromLibrary')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => void handleCapture(true)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t('photosV1.shutterLabel')}
            testID="photos-shutter"
            style={styles.shutterOuter}
          >
            <View style={styles.shutterInner} />
          </Pressable>

          <View style={styles.librarySpacer} />
        </View>
      </View>
    </ScreenWrapper>
  );

  const renderCompareView = () => {
    if (!comparePair) {
      return (
        <ScreenWrapper testID="photos-compare-v1">
          <View style={styles.header}>
            <Pressable
              onPress={() => setMode('gallery')}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.backLabel')}
              testID="photos-compare-back"
              style={styles.circleBtn}
            >
              <ChevronLeftIcon size={20} color={colors.textHi} />
            </Pressable>
            <Text variant="rowTitle" color={colors.textHi}>
              {t('photosV1.compareTitle')}
            </Text>
            <View style={styles.headerSpacer} />
          </View>
          <View style={styles.centerState}>
            <Card>
              <Text variant="body" color={colors.textMid} style={styles.centerText}>
                {t('photosV1.needTwoPhotos')}
              </Text>
            </Card>
          </View>
        </ScreenWrapper>
      );
    }

    const [before, after] = comparePair;
    const weeks = compareDelta ? Math.max(1, Math.round(compareDelta.days / 7)) : 1;
    const deltaHeadline =
      compareDelta && compareDelta.weightKg !== null
        ? t('photosV1.deltaSummary', {
            delta: `${compareDelta.weightKg > 0 ? '+' : ''}${compareDelta.weightKg.toFixed(1)}`,
            weeks,
          })
        : t('photosV1.deltaSteady', { weeks });

    return (
      <ScreenWrapper testID="photos-compare-v1">
        <View style={styles.header}>
          <Pressable
            onPress={() => setMode('gallery')}
            accessibilityRole="button"
            accessibilityLabel={t('partnerFinderV1.backLabel')}
            testID="photos-compare-back"
            style={styles.circleBtn}
          >
            <ChevronLeftIcon size={20} color={colors.textHi} />
          </Pressable>
          <Text variant="rowTitle" color={colors.textHi}>
            {t('photosV1.compareTitle')}
          </Text>
          <Pressable
            onPress={() => void handleShareCompare()}
            accessibilityRole="button"
            accessibilityLabel={t('photosV1.shareLabel')}
            testID="photos-compare-share"
            style={styles.circleBtn}
          >
            <ShareUploadIcon size={18} color={colors.textHi} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.compareScroll}>
          <View style={styles.splitStage}>
            <View style={styles.splitColumns}>
              <View style={[styles.splitPane, { flex: splitPercent }]}>
                <Image
                  source={{ uri: before.photo_uri }}
                  style={styles.splitImage}
                  accessibilityLabel={t('photosV1.beforeLabel')}
                />
                <View style={styles.dateBadge}>
                  <Text variant="micro" tabular color={colors.textHi}>
                    {formatShortDate(before.captured_date)}
                    {before.weight_kg !== null ? ` · ${before.weight_kg} kg` : ''}
                  </Text>
                </View>
              </View>
              <View style={styles.dividerLine} />
              <View style={[styles.splitPane, { flex: 100 - splitPercent }]}>
                <Image
                  source={{ uri: after.photo_uri }}
                  style={styles.splitImage}
                  accessibilityLabel={t('photosV1.afterLabel')}
                />
                <View style={[styles.dateBadge, styles.dateBadgeRight]}>
                  <Text variant="micro" tabular color={colors.textHi}>
                    {formatShortDate(after.captured_date)}
                    {after.weight_kg !== null ? ` · ${after.weight_kg} kg` : ''}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.splitStepperRow}>
              <Pressable
                onPress={() => setSplitPercent((p) => Math.max(25, p - 15))}
                accessibilityRole="button"
                accessibilityLabel={t('photosV1.moveDividerLeft')}
                testID="photos-compare-left"
                style={styles.circleBtn}
              >
                <ChevronLeftIcon size={18} color={colors.textHi} />
              </Pressable>
              <Pressable
                onPress={() => setSplitPercent((p) => Math.min(75, p + 15))}
                accessibilityRole="button"
                accessibilityLabel={t('photosV1.moveDividerRight')}
                testID="photos-compare-right"
                style={styles.circleBtn}
              >
                <ChevronRightIcon size={18} color={colors.textHi} />
              </Pressable>
            </View>
          </View>

          <Card style={styles.deltaCard}>
            <Text variant="titleM" tabular color={colors.textHi} style={styles.centerText}>
              {deltaHeadline}
            </Text>
          </Card>

          <PrimaryButton
            title={t('photosV1.shareComparisonCta')}
            onPress={() => void handleShareCompare()}
            testID="photos-compare-cta"
          />
        </ScrollView>
      </ScreenWrapper>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} testID={testID}>
      {mode === 'capture' ? (
        renderCaptureView()
      ) : mode === 'compare' ? (
        renderCompareView()
      ) : (
        <ScreenWrapper testID="photos-gallery-v1">
          <View style={styles.header}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.backLabel')}
              testID="photos-gallery-back"
              style={styles.circleBtn}
            >
              <ChevronLeftIcon size={20} color={colors.textHi} />
            </Pressable>
            <Text variant="rowTitle" color={colors.textHi}>
              {t('photosV1.title')}
            </Text>
            <Pressable
              onPress={() => {
                setCapturePose(poseFilter);
                setMode('capture');
              }}
              accessibilityRole="button"
              accessibilityLabel={t('photosV1.addPhotoLabel')}
              testID="photos-gallery-add"
              style={styles.circleBtn}
            >
              <PlusIcon size={20} color={colors.textHi} />
            </Pressable>
          </View>

          <View style={styles.filterRow}>
            <View style={styles.poseRow}>
              <Chip
                label={t('photosV1.poseFront')}
                selected={poseFilter === 'front'}
                onPress={() => setPoseFilter('front')}
                testID="photos-filter-front"
              />
              <Chip
                label={t('photosV1.poseSide')}
                selected={poseFilter === 'side'}
                onPress={() => setPoseFilter('side')}
                testID="photos-filter-side"
              />
            </View>

            <Pressable
              onPress={() => {
                if (photos.length >= 2) {
                  setMode('compare');
                } else {
                  setErrorMsg(t('photosV1.needTwoPhotos'));
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={t('photosV1.compareTwo')}
              testID="photos-open-compare"
              style={styles.compareLink}
            >
              <Text variant="meta" color={colors.apricot}>
                {t('photosV1.compareTwo')} ›
              </Text>
            </Pressable>
          </View>

          {errorMsg ? (
            <View style={styles.errorRow}>
              <Text variant="meta" color={colors.danger}>
                {errorMsg}
              </Text>
            </View>
          ) : null}

          {userId && photos.every((p) => p.user_id === userId) && (
            <ReelExport key={userId} owner={userId} photos={photos} disabled={loading || busy} />
          )}
          {loading ? (
            <View style={styles.centerState}>
              <ActivityIndicator color={colors.apricot} />
            </View>
          ) : filteredPhotos.length === 0 ? (
            <View style={styles.centerState}>
              <Card style={styles.emptyCard}>
                <Text variant="titleS" color={colors.textHi} style={styles.centerText}>
                  {t('photosV1.emptyTitle')}
                </Text>
                <Text variant="body" color={colors.textMid} style={styles.centerText}>
                  {t('photosV1.emptyBody')}
                </Text>
                <PrimaryButton
                  title={t('photosV1.takePhoto')}
                  onPress={() => {
                    setCapturePose(poseFilter);
                    setMode('capture');
                  }}
                  testID="photos-empty-add"
                />
              </Card>
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.gridScroll}>
              <View style={styles.grid}>
                {filteredPhotos.map((photo) => (
                  <View key={photo.id} style={styles.gridItem}>
                    <Image
                      source={{ uri: photo.photo_uri }}
                      style={styles.gridImage}
                      accessibilityLabel={formatShortDate(photo.captured_date)}
                    />
                    <View style={styles.gridDatePill}>
                      <Text variant="micro" tabular color={colors.textHi}>
                        {formatShortDate(photo.captured_date)}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void handleDelete(photo.id)}
                      accessibilityRole="button"
                      accessibilityLabel={t('photosV1.deletePhoto')}
                      testID={`photos-delete-${photo.id}`}
                      style={styles.deleteBadge}
                    >
                      <CloseIcon size={12} color={colors.textHi} />
                    </Pressable>
                  </View>
                ))}
              </View>
            </ScrollView>
          )}
        </ScreenWrapper>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  headerSpacer: {
    width: 44,
    height: 44,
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
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  poseRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  compareLink: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
  errorRow: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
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
  gridScroll: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xxl,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
  },
  gridItem: {
    width: '47%',
    aspectRatio: 0.78,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  gridImage: {
    width: '100%',
    height: '100%',
  },
  gridDatePill: {
    position: 'absolute',
    left: space.sm,
    bottom: space.sm,
    backgroundColor: colors.bg0,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    borderRadius: radius.full,
  },
  deleteBadge: {
    position: 'absolute',
    top: space.xs,
    right: space.xs,
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.bg0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureRoot: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: space.xxl,
  },
  captureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  silhouetteFrame: {
    flex: 1,
    marginHorizontal: space.lg,
    borderRadius: radius.hero,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.lg,
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.bg0,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.full,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  captureControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
  },
  libraryBtn: {
    minHeight: 44,
    paddingHorizontal: space.sm,
    justifyContent: 'center',
  },
  librarySpacer: {
    width: 96,
  },
  shutterOuter: {
    width: 72,
    height: 72,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
  },
  compareScroll: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xxl,
    gap: space.lg,
  },
  splitStage: {
    gap: space.md,
  },
  splitColumns: {
    flexDirection: 'row',
    height: 360,
    borderRadius: radius.hero,
    overflow: 'hidden',
    borderWidth: borders.width,
    borderColor: colors.hairline,
    backgroundColor: colors.s1,
  },
  splitPane: {
    height: '100%',
    overflow: 'hidden',
  },
  splitImage: {
    width: '100%',
    height: '100%',
  },
  dividerLine: {
    width: 2,
    height: '100%',
    backgroundColor: colors.apricot,
  },
  dateBadge: {
    position: 'absolute',
    left: space.sm,
    bottom: space.sm,
    backgroundColor: colors.bg0,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    borderRadius: radius.full,
  },
  dateBadgeRight: {
    left: undefined,
    right: space.sm,
  },
  splitStepperRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.lg,
  },
  deltaCard: {
    paddingVertical: space.lg,
  },
  centerText: {
    textAlign: 'center',
  },
});
