import { Switch } from '@calipartner/ui/v1';
import { useCallback, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { controls, radius, space, Text, useTheme } from '@calipartner/ui';
import { useAuth } from '@/contexts/AuthContext';
import { generateClientUuid } from '@/services/foodService';
import { feedApi, feedMaxBytes, getFeedMediaType, type FeedAudience } from '@/services/feedService';
import { t } from '@/i18n';
import {
  FeedScreen,
  FeedSignIn,
  FeedStatus,
  feedErrorMessage,
  styles,
  useFeedBack,
  useFeedResource,
} from './FeedPrimitives';

const audienceChoices: { id: FeedAudience; label: string; icon: keyof typeof Ionicons.glyphMap }[] =
  [
    { id: 'friends', label: 'Friends', icon: 'people-outline' },
    { id: 'squads', label: 'Squad', icon: 'shield-outline' },
    { id: 'community', label: 'Community', icon: 'globe-outline' },
  ];

export function FeedComposer() {
  const router = useRouter();
  const back = useFeedBack();
  const { user, isLoading } = useAuth();
  return (
    <FeedScreen title={t('feed.newPost')} back={back} testID="screen-feed-create">
      {isLoading ? (
        <FeedStatus loading />
      ) : !user ? (
        <FeedSignIn onSignIn={() => router.push('/auth/sign-in?mode=signin')} />
      ) : (
        <Composer key={user.id} />
      )}
    </FeedScreen>
  );
}

function Composer() {
  const router = useRouter();
  const params = useLocalSearchParams<{ prefill?: string }>();
  const { colors } = useTheme();
  const { data: preferences, loading, error, reload } = useFeedResource(feedApi.preferences);
  const [asset, setAsset] = useState<(ImagePicker.ImagePickerAsset & { mediaType: string }) | null>(
    null,
  );
  const [caption, setCaption] = useState(() =>
    typeof params.prefill === 'string' ? params.prefill : '',
  );
  const [audience, setAudience] = useState<FeedAudience>('friends');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [shareProgress, setShareProgress] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const draft = useRef<string | null>(null);
  const [message, setMessage] = useState('');

  const reset = () => {
    draft.current = null;
    setMessage('');
  };

  const handleSelectedAsset = (selected: ImagePicker.ImagePickerAsset) => {
    const mediaType = getFeedMediaType(
      selected.mimeType || selected.file?.type,
      selected.fileName || selected.file?.name || selected.uri.split('?')[0],
    );
    if (!mediaType) {
      setMessage(t('feed.unsupported'));
      return;
    }
    if ((selected.fileSize ?? selected.file?.size ?? 0) > feedMaxBytes) {
      setMessage(t('feed.tooLarge'));
      return;
    }
    reset();
    setAsset({ ...selected, mediaType });
  };

  const choose = async () => {
    if (saving.current) return;
    setMessage('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.85,
        videoExportPreset: ImagePicker.VideoExportPreset.MediumQuality,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (result.canceled || !result.assets[0]) return;
      handleSelectedAsset(result.assets[0]);
    } catch (err) {
      setMessage(feedErrorMessage(err));
    }
  };

  const takePhoto = async () => {
    if (saving.current) return;
    setMessage('');
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setMessage('Camera permission is required to capture photos or videos.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.85,
        videoExportPreset: ImagePicker.VideoExportPreset.MediumQuality,
      });
      if (result.canceled || !result.assets[0]) return;
      handleSelectedAsset(result.assets[0]);
    } catch (err) {
      setMessage(feedErrorMessage(err));
    }
  };

  const mayPublish = !!asset;

  const publish = useCallback(async () => {
    if (!asset || saving.current) return;
    saving.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (!preferences?.accepted) {
        try {
          await feedApi.accept();
        } catch {
          // ignore
        }
      }
      const retrying = draft.current !== null;
      const id = draft.current ?? (draft.current = generateClientUuid());
      const effectiveDescription = (caption.trim() || 'Photo or video post').slice(0, 240);
      const result = await feedApi.publish({
        id,
        uri: asset.uri,
        file: asset.file,
        mediaType: asset.mediaType,
        caption: caption.trim(),
        description: effectiveDescription,
        audience,
        shareProgress,
        retrying,
      });
      router.dismissTo(('/feed/post/' + result.id) as Href);
    } catch (err) {
      setMessage(feedErrorMessage(err));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }, [asset, audience, caption, preferences?.accepted, router, shareProgress]);

  if (!preferences && (loading || error))
    return <FeedStatus loading={loading} error={error} retry={reload} />;
  if (!preferences) return <FeedSignIn setup onSignIn={() => router.push('/onboarding')} />;

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {/* Dashed Media Box */}
      <View
        style={[
          customStyles.uploadCard,
          {
            backgroundColor: colors.s1,
            borderColor: colors.hairline,
          },
        ]}
      >
        {asset ? (
          <View style={customStyles.previewContainer}>
            {asset.mediaType.startsWith('image/') ? (
              <Image
                source={{ uri: asset.uri }}
                style={customStyles.previewImage}
                resizeMode="cover"
                accessibilityLabel={caption || 'Selected media'}
                accessible
              />
            ) : (
              <View style={[customStyles.videoPlaceholder, { backgroundColor: colors.s3 }]}>
                <Ionicons name="videocam" size={48} color={colors.apricot} />
                <Text variant="label" style={{ color: colors.textHi, marginTop: 8 }}>
                  {asset.fileName || asset.file?.name || t('feed.paused')}
                </Text>
              </View>
            )}
            <View style={customStyles.previewActions}>
              <Pressable
                style={[
                  customStyles.pillButton,
                  { backgroundColor: colors.bg0, borderColor: colors.hairline },
                ]}
                onPress={() => void choose()}
                disabled={busy}
                testID="feed-choose-media"
                accessibilityRole="button"
                accessibilityLabel={t('feed.replaceMedia')}
              >
                <Ionicons name="images-outline" size={16} color={colors.textHi} />
                <Text style={[customStyles.pillText, { color: colors.textHi }]}>
                  {t('feed.replaceMedia')}
                </Text>
              </Pressable>
              <Pressable
                style={[
                  customStyles.pillButton,
                  { backgroundColor: colors.bg0, borderColor: colors.hairline },
                ]}
                onPress={() => {
                  reset();
                  setAsset(null);
                }}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Remove media"
              >
                <Ionicons name="trash-outline" size={16} color={colors.danger} />
                <Text style={[customStyles.pillText, { color: colors.danger }]}>Remove</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={customStyles.uploadEmptyContent}>
            {/* Circle camera icon */}
            <View style={[customStyles.iconCircle, { backgroundColor: colors.apricot }]}>
              <Ionicons name="camera" size={28} color={colors.onBrand} />
            </View>
            <Text style={[customStyles.uploadTitle, { color: colors.textHi }]}>
              Add photo or video
            </Text>
            <Text style={[customStyles.uploadSubtitle, { color: colors.textMid }]}>
              Max 10 MB · JPG, PNG, MP4
            </Text>

            {/* Pill buttons row */}
            <View style={customStyles.pillsRow}>
              <Pressable
                style={[
                  customStyles.pillButton,
                  { backgroundColor: colors.bg0, borderColor: colors.hairline },
                ]}
                onPress={() => void choose()}
                disabled={busy}
                testID="feed-choose-media"
                accessibilityRole="button"
                accessibilityLabel="Gallery"
              >
                <Ionicons name="images-outline" size={18} color={colors.textHi} />
                <Text style={[customStyles.pillText, { color: colors.textHi }]}>Gallery</Text>
              </Pressable>

              <Pressable
                style={[
                  customStyles.pillButton,
                  { backgroundColor: colors.bg0, borderColor: colors.hairline },
                ]}
                onPress={() => void takePhoto()}
                disabled={busy}
                testID="feed-take-photo"
                accessibilityRole="button"
                accessibilityLabel="Camera"
              >
                <Ionicons name="camera-outline" size={18} color={colors.textHi} />
                <Text style={[customStyles.pillText, { color: colors.textHi }]}>Camera</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      {/* Caption Card */}
      <View
        style={[
          customStyles.captionCard,
          {
            backgroundColor: colors.s1,
            borderColor: colors.hairline,
          },
        ]}
      >
        <TextInput
          style={[customStyles.captionInput, { color: colors.textHi }]}
          placeholder="Write a caption..."
          placeholderTextColor={colors.textOff}
          multiline
          value={caption}
          onChangeText={(value) => {
            reset();
            setCaption(value);
          }}
          maxLength={300}
          editable={!busy}
          testID="feed-caption"
        />
        <Text style={[customStyles.counterText, { color: colors.textMid }]}>
          {caption.length}/300
        </Text>
      </View>

      {/* Audience Dropdown */}
      <View style={customStyles.section}>
        <Text variant="label" style={{ color: colors.textMid, marginBottom: 8 }}>
          {t('feed.audience')}
        </Text>
        <Pressable
          style={[
            customStyles.dropdownButton,
            { backgroundColor: colors.s1, borderColor: colors.hairline },
          ]}
          onPress={() => setDropdownOpen(!dropdownOpen)}
          accessibilityRole="button"
          accessibilityLabel={`Audience: ${audienceChoices.find((c) => c.id === audience)?.label}`}
          testID="feed-audience-dropdown"
        >
          <View style={customStyles.dropdownButtonContent}>
            <Ionicons
              name={audienceChoices.find((c) => c.id === audience)?.icon || 'people-outline'}
              size={18}
              color={colors.apricot}
            />
            <Text style={[customStyles.dropdownButtonText, { color: colors.textHi }]}>
              {audienceChoices.find((c) => c.id === audience)?.label}
            </Text>
          </View>
          <Ionicons
            name={dropdownOpen ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.textMid}
          />
        </Pressable>

        {dropdownOpen ? (
          <View
            style={[
              customStyles.dropdownMenu,
              { backgroundColor: colors.s1, borderColor: colors.hairline },
            ]}
          >
            {audienceChoices.map((choice) => (
              <Pressable
                key={choice.id}
                style={[
                  customStyles.dropdownItem,
                  audience === choice.id && { backgroundColor: colors.s2 },
                ]}
                onPress={() => {
                  reset();
                  setAudience(choice.id);
                  setDropdownOpen(false);
                }}
                disabled={busy || (choice.id === 'community' && !preferences.community)}
                testID={`feed-audience-${choice.id}`}
              >
                <View style={customStyles.dropdownButtonContent}>
                  <Ionicons
                    name={choice.icon}
                    size={18}
                    color={audience === choice.id ? colors.apricot : colors.textMid}
                  />
                  <Text
                    style={[
                      customStyles.dropdownItemText,
                      { color: audience === choice.id ? colors.textHi : colors.textMid },
                    ]}
                  >
                    {choice.label}
                  </Text>
                </View>
                {audience === choice.id ? (
                  <Ionicons name="checkmark" size={18} color={colors.apricot} />
                ) : null}
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      {/* Compare Progress Switch */}
      <View style={customStyles.compareCard}>
        <View style={customStyles.rowBetween}>
          <Text variant="label" style={{ color: colors.textHi, flex: 1 }}>
            {t('feed.compareOptIn')}
          </Text>
          <Switch
            value={shareProgress}
            disabled={busy}
            accessibilityLabel={t('feed.compareOptIn')}
            onValueChange={(value) => {
              reset();
              setShareProgress(value);
            }}
            testID="feed-comparison-opt-in"
          />
        </View>
        {shareProgress && (
          <Text variant="bodyS" color={colors.textMid} style={{ marginTop: 4 }}>
            {t('feed.compareHint')}
          </Text>
        )}
      </View>

      {/* Error alert */}
      {!!message && (
        <Text accessibilityRole="alert" color={colors.danger}>
          {message}
        </Text>
      )}

      {/* Bottom Publish Post Button */}
      <Pressable
        style={[
          customStyles.publishBtn,
          {
            backgroundColor: mayPublish && !busy ? colors.apricot : colors.s2,
            opacity: mayPublish && !busy ? 1 : 0.6,
          },
        ]}
        onPress={() => void publish()}
        disabled={busy || !mayPublish}
        testID="feed-publish"
        accessibilityRole="button"
        accessibilityLabel={t('feed.publish')}
      >
        <Text
          style={[
            customStyles.publishBtnText,
            { color: mayPublish && !busy ? colors.onBrand : colors.textMid },
          ]}
        >
          {t(busy ? 'feed.publishing' : 'feed.publish')}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const customStyles = StyleSheet.create({
  uploadCard: {
    width: '100%',
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: space[4],
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadEmptyContent: {
    alignItems: 'center',
    width: '100%',
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[3],
  },
  uploadTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: space[1],
  },
  uploadSubtitle: {
    fontSize: 13,
    marginBottom: space[3],
  },
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space[2],
  },
  pillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.full,
    borderWidth: 1,
    minHeight: controls.touch,
  },
  pillText: {
    fontSize: 14,
    fontWeight: '600',
  },
  previewContainer: {
    width: '100%',
    alignItems: 'center',
    gap: space[2],
  },
  previewImage: {
    width: '100%',
    height: 220,
    borderRadius: radius.control,
  },
  videoPlaceholder: {
    width: '100%',
    height: 180,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewActions: {
    flexDirection: 'row',
    gap: space[2],
  },
  captionCard: {
    width: '100%',
    borderRadius: radius.button,
    borderWidth: 1,
    padding: space[3],
    minHeight: 140,
    justifyContent: 'space-between',
  },
  captionInput: {
    fontSize: 15,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  counterText: {
    fontSize: 12,
    alignSelf: 'flex-end',
  },
  section: {
    width: '100%',
  },
  compareCard: {
    width: '100%',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  publishBtn: {
    width: '100%',
    borderRadius: radius.full,
    paddingVertical: space[3],
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space[2],
    minHeight: 52,
  },
  publishBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
  dropdownButton: {
    borderRadius: radius.button,
    borderWidth: 1,
    paddingHorizontal: space[3],
    paddingVertical: space[3],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: controls.touch,
  },
  dropdownButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  dropdownButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  dropdownMenu: {
    borderRadius: radius.button,
    borderWidth: 1,
    marginTop: space[2],
    overflow: 'hidden',
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[3],
    paddingVertical: space[3],
    minHeight: controls.touch,
  },
  dropdownItemText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
