import { ReelExport } from '@/components/progress/ReelExport';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  ScrollView,
  SafeAreaView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Button, Chip, Text, space, radius, homeLayout, type as typography } from '@calipartner/ui';
import { useTheme } from '@calipartner/ui/theme';
import { ProgressPhotoJourneyModal } from '@/components/progress/ProgressPhotoJourneyModal';
import { ModalNavigation } from '@/components/ModalNavigation';
import { PremiumFeatureModal } from '@/components/subscription/PremiumFeatureModal';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { getDb } from '@/db';
import { generateClientUuid } from '@/services/foodService';
import {
  deleteProgressPhoto,
  getProgressPhotos,
  saveProgressPhoto,
  type ProgressPhoto,
} from '@/services/progressPhotoService';
import { t } from '@/i18n';

export interface ProgressPhotosModalProps {
  visible: boolean;
  onClose: () => void;
  testID?: string;
  embedded?: boolean;
  startDate?: string;
  endDate?: string;
}
import { ProgressPhotosV1Modal } from '@/components/progress/v1/ProgressPhotosV1Modal';

export function ProgressPhotosModal(props: ProgressPhotosModalProps) {
  return (
    <PremiumFeatureModal feature="progress_photos" visible={props.visible} onClose={props.onClose}>
      <ProgressPhotosV1Modal
        visible={props.visible}
        onClose={props.onClose}
        testID={props.testID}
      />
    </PremiumFeatureModal>
  );
}
export function PhotoVault({
  visible,
  onClose,
  testID = 'progress-photos-modal',
  embedded = false,
  startDate,
  endDate,
}: ProgressPhotosModalProps) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const userId = user?.id;
  const { localDate } = useCurrentLocalDate();
  const owner = useRef(user?.id);
  owner.current = user?.id;
  const [rows, setRows] = useState<ProgressPhoto[]>([]);
  const [loadedOwner, setLoadedOwner] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const acting = useRef(false);
  const [error, setError] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [journey, setJourney] = useState(false);
  const [draft, setDraft] = useState<{ id: string; uri: string } | null>(null);
  const [date, setDate] = useState(localDate);
  const [weight, setWeight] = useState('');
  const [notes, setNotes] = useState('');
  const [pose, setPose] = useState<ProgressPhoto['pose']>('front');
  const refresh = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(false);
    try {
      const photos = await getProgressPhotos(await getDb(), userId);
      if (owner.current === userId) {
        setRows(photos);
        setLoadedOwner(userId);
      }
    } catch {
      if (owner.current === userId) setError(true);
    } finally {
      if (owner.current === userId) setLoading(false);
    }
  }, [userId]);
  useEffect(() => {
    setDraft(null);
    setSavedNotice(false);
    setJourney(false);
    if (visible) void refresh();
  }, [visible, refresh]);
  const pick = async (camera: boolean) => {
    if (acting.current) return;
    const pickerOwner = owner.current;
    acting.current = true;
    setBusy(true);
    setError(false);
    setSavedNotice(false);
    try {
      const isWeb = (Platform as { OS?: string } | undefined)?.OS === 'web';
      const permission = camera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error('PERMISSION_REQUIRED');
      const result = await (
        camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync
      )({ mediaTypes: ['images'], quality: 0.75, exif: false, base64: isWeb });
      if (owner.current === pickerOwner && !result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const uri =
          isWeb && asset.base64
            ? `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`
            : asset.uri;
        setDraft({ id: generateClientUuid(), uri });
        setDate(localDate);
      }
    } catch {
      setError(true);
    } finally {
      acting.current = false;
      setBusy(false);
    }
  };
  const save = async () => {
    if (!user || !draft || acting.current) return;
    acting.current = true;
    setBusy(true);
    setError(false);
    setSavedNotice(false);
    try {
      if (
        date > localDate ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date
      )
        throw new Error('INVALID_DATE');
      const parsedWeight = weight.trim() ? Number(weight.trim()) : null;
      if (parsedWeight !== null && (!Number.isFinite(parsedWeight) || parsedWeight <= 0)) {
        throw new Error('INVALID_WEIGHT');
      }
      await saveProgressPhoto(await getDb(), {
        id: draft.id,
        user_id: user.id,
        photo_uri: draft.uri,
        captured_date: date,
        weight_kg: parsedWeight,
        pose,
        notes,
      });
      setDraft(null);
      setNotes('');
      setWeight('');
      setSavedNotice(true);
      await refresh();
    } catch {
      setError(true);
    } finally {
      acting.current = false;
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    if (!user || acting.current) return;
    acting.current = true;
    setBusy(true);
    try {
      await deleteProgressPhoto(await getDb(), user.id, id);
      await refresh();
    } catch {
      setError(true);
    } finally {
      acting.current = false;
      setBusy(false);
    }
  };
  const photos =
    loadedOwner === user?.id
      ? rows.filter(
          (photo) =>
            (!startDate || photo.captured_date >= startDate) &&
            (!endDate || photo.captured_date <= endDate),
        )
      : [];
  const content = (
    <View style={styles.content} testID={testID}>
      <Text variant="title1">{t('trackers.weight.photosTitle')}</Text>
      {loading && <ActivityIndicator accessibilityLabel={t('launch.loading')} />}
      {error && (
        <>
          <Text accessibilityRole="alert">{t('launch.photoError')}</Text>
          <Button
            label={t('common.retry')}
            variant="secondary"
            onPress={() => void refresh()}
            testID="photos-retry"
          />
        </>
      )}
      <View style={styles.actions}>
        <Button
          variant="secondary"
          fullWidth={false}
          label={t('launch.camera')}
          onPress={() => void pick(true)}
          disabled={busy}
          testID="photos-camera"
        />
        <Button
          variant="secondary"
          fullWidth={false}
          label={t('launch.gallery')}
          onPress={() => void pick(false)}
          disabled={busy}
          testID="photos-gallery"
        />
      </View>
      {draft && (
        <View style={styles.content}>
          <Image
            source={{ uri: draft.uri }}
            style={styles.photo}
            resizeMode="contain"
            accessibilityLabel={t('trackers.weight.addPhoto')}
          />
          {(
            [
              { key: 'date', value: date, set: setDate, label: 'launch.date' },
              { key: 'weight', value: weight, set: setWeight, label: 'launch.weight' },
              { key: 'notes', value: notes, set: setNotes, label: 'launch.notes' },
            ] as const
          ).map((field) => (
            <TextInput
              key={field.key}
              value={field.value}
              onChangeText={field.set}
              accessibilityLabel={t(field.label)}
              placeholder={t(field.label)}
              placeholderTextColor={colors.textLo}
              style={[styles.input, { color: colors.textHi, borderColor: colors.hairline }]}
              testID={'photo-' + field.key}
              maxLength={field.key === 'notes' ? 1000 : 12}
            />
          ))}
          <View style={styles.actions}>
            {(['front', 'side', 'back'] as const).map((value) => (
              <Chip
                key={value}
                label={t(`launch.${value}`)}
                selected={pose === value}
                onPress={() => setPose(value)}
                testID={'photo-pose-' + value}
              />
            ))}
          </View>
          <Button
            label={t('launch.savePhoto')}
            onPress={() => void save()}
            disabled={busy}
            testID="photos-save"
          />
        </View>
      )}
      {userId && loadedOwner === userId && (
        <ReelExport key={userId} owner={userId} photos={rows} disabled={loading || busy} />
      )}
      {savedNotice ? (
        <Text
          testID="photos-saved-msg"
          style={{ color: colors.apricot }}
          accessibilityLiveRegion="polite"
        >
          {t('launch.photoSaved')}
        </Text>
      ) : null}
      {!loading && !photos.length && <Text>{t('launch.photoEmpty')}</Text>}
      {photos.length > 0 ? (
        <View style={styles.galleryGrid} testID="photos-vault-grid">
          {photos.map((item) => (
            <View
              key={item.id}
              style={[
                styles.thumbCard,
                { backgroundColor: colors.s1, borderColor: colors.hairline },
              ]}
            >
              {item.photo_uri ? (
                <Image
                  source={{ uri: item.photo_uri }}
                  style={styles.thumbImage}
                  resizeMode="cover"
                  accessibilityLabel={t('launch.photoLabel', { date: item.captured_date })}
                />
              ) : null}
              <View style={styles.thumbMeta}>
                <Text variant="bodyS" color="textHi" tabular>
                  {item.captured_date}
                </Text>
                <Text variant="micro" color="textLo">
                  {t(`launch.${item.pose}`)}
                  {item.weight_kg !== null ? ` · ${item.weight_kg} kg` : ''}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      <Button
        variant="secondary"
        label={t('photoJourney.open')}
        onPress={() => setJourney(true)}
        disabled={loading}
        testID="open-photo-journey"
      />
      {journey && loadedOwner === user?.id && (
        <ProgressPhotoJourneyModal
          photos={rows}
          busy={busy}
          error={error}
          onClose={() => setJourney(false)}
          onDelete={(id) => {
            if (busy) return;
            Alert.alert(t('launch.deletePhoto'), t('launch.confirmDelete'), [
              { text: t('common.cancel'), style: 'cancel' },
              {
                text: t('launch.deletePhoto'),
                style: 'destructive',
                onPress: () => void remove(id),
              },
            ]);
          }}
        />
      )}
    </View>
  );
  return embedded ? (
    content
  ) : (
    <Modal visible={visible} onRequestClose={onClose} animationType="slide">
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg0 }}>
        <View style={styles.navigation}>
          <ModalNavigation onClose={onClose} disabled={busy} closeTestID="photos-close" />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled">{content}</ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  content: { padding: space[4], gap: space[3] },
  navigation: { paddingHorizontal: space[4] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  comparison: { flexDirection: 'row', gap: space[2] },
  side: { flex: 1, minWidth: 0 },
  photo: { width: '100%', aspectRatio: 1 },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[2],
  },
  thumbCard: {
    width: '48%',
    borderRadius: radius.control,
    borderWidth: 1,
    overflow: 'hidden',
  },
  thumbImage: {
    width: '100%',
    height: 140,
  },
  thumbMeta: {
    padding: space[2],
    gap: 2,
  },
  input: {
    borderWidth: 1,
    borderRadius: radius.control,
    padding: space[3],
    minHeight: homeLayout.touchSize,
    fontFamily: typography.body.fontFamily,
  },
  number: { fontVariant: ['tabular-nums'] },
});
