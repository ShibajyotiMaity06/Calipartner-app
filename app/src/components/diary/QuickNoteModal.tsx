import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AudioQuality,
  IOSOutputFormat,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import {
  MAX_QUICK_NOTE_CHARS,
  MAX_VOICE_CLIP_BYTES,
  MAX_VOICE_RECORD_SECONDS,
  type MealSection,
  type QuickNoteItem,
} from '@calipartner/core';
import {
  CheckIcon,
  CloseIcon,
  IconButton,
  MicIcon,
  PrimaryButton,
  SecondaryButton,
  StopSquareIcon,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { AiConsentSheet } from '@/components/food_photo';
import { PaywallModal } from '@/components/rooms/PaywallModal';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useSubscription } from '@/hooks/useSubscription';
import { t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import type { SupabaseFunctionsClient } from '@/services/aiFoodPhotoService';
import { acceptAiProcessingConsent } from '@/services/aiFoodPhotoService';
import {
  QuickNoteServiceError,
  bytesToBase64,
  parseQuickNote,
  readAudioUriAsBase64,
  saveQuickNoteItems,
  transcribeVoiceNote,
} from '@/services/quickNoteService';

const MEAL_SECTIONS: readonly MealSection[] = ['breakfast', 'lunch', 'dinner', 'snacks'];

const VOICE_RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 48000,
  android: {
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
  },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 48000,
  },
};

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function summarizeItem(item: QuickNoteItem): { title: string; meta: string; tag: string } {
  if (item.kind === 'food') {
    return {
      title: item.name,
      meta: `${item.quantity} ${item.unit} · ${t('quickNoteV1.kcalSummary', { kcal: item.calories })}`,
      tag: t('quickNoteV1.kindFood'),
    };
  }
  if (item.kind === 'workout') {
    const firstSet = item.sets[0];
    const uniform = item.sets.every(
      (s) => s.reps === firstSet?.reps && s.weight_kg === firstSet?.weight_kg,
    );
    const meta =
      uniform && firstSet
        ? firstSet.weight_kg > 0
          ? t('quickNoteV1.setsSummary', {
              sets: item.sets.length,
              reps: firstSet.reps,
              weight: firstSet.weight_kg,
            })
          : t('quickNoteV1.setsBodyweight', {
              sets: item.sets.length,
              reps: firstSet.reps,
            })
        : item.sets
            .map((s) => (s.weight_kg > 0 ? `${s.reps}@${s.weight_kg}kg` : `${s.reps}`))
            .join(', ');
    return {
      title: item.exercise_name,
      meta,
      tag: t('quickNoteV1.kindWorkout'),
    };
  }
  if (item.kind === 'cardio') {
    return {
      title: item.activity,
      meta:
        item.distance_km != null
          ? t('quickNoteV1.durationDistance', {
              minutes: item.duration_minutes,
              distance: item.distance_km.toFixed(1),
            })
          : t('quickNoteV1.durationOnly', { minutes: item.duration_minutes }),
      tag: t('quickNoteV1.kindCardio'),
    };
  }
  if (item.kind === 'weight') {
    return {
      title: t('quickNoteV1.kindWeight'),
      meta: t('quickNoteV1.kgSummary', { kg: item.weight_kg.toFixed(1) }),
      tag: t('quickNoteV1.kindWeight'),
    };
  }
  return {
    title: t('quickNoteV1.kindWater'),
    meta: t('quickNoteV1.mlSummary', { ml: item.amount_ml }),
    tag: t('quickNoteV1.kindWater'),
  };
}

interface MicControlsProps {
  disabled: boolean;
  onRecordingStateChange: (recording: boolean) => void;
  onAudioReady: (payload: { base64: string; mimeType: string; filename: string }) => void;
  onStatusError: (message: string) => void;
}

function NativeMicControls({
  disabled,
  onRecordingStateChange,
  onAudioReady,
  onStatusError,
}: MicControlsProps): React.JSX.Element {
  const recorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const stoppingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const promptedOnOpenRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    if (promptedOnOpenRef.current) return;
    promptedOnOpenRef.current = true;
    void (async () => {
      try {
        const perm = await getRecordingPermissionsAsync();
        if (!perm.granted && perm.canAskAgain) {
          await requestRecordingPermissionsAsync();
        }
      } catch {
        // Non-fatal; user can still type or retry on mic tap.
      }
    })();
    return () => {
      clearTimer();
      try {
        if (recorder.isRecording) void recorder.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [recorder]);

  const stopRecording = useCallback(async () => {
    if (stoppingRef.current || !recording) return;
    stoppingRef.current = true;
    clearTimer();
    setRecording(false);
    onRecordingStateChange(false);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      const uri = recorder.uri;
      if (!uri) {
        onStatusError(t('quickNoteV1.micError'));
        return;
      }
      const { base64, sizeBytes } = await readAudioUriAsBase64(uri);
      if (sizeBytes < 256 || sizeBytes > MAX_VOICE_CLIP_BYTES) {
        onStatusError(t('quickNoteV1.micError'));
        return;
      }
      onAudioReady({ base64, mimeType: 'audio/mp4', filename: 'note.m4a' });
    } catch {
      onStatusError(t('quickNoteV1.micError'));
    } finally {
      stoppingRef.current = false;
      setElapsed(0);
    }
  }, [onAudioReady, onRecordingStateChange, onStatusError, recorder, recording]);

  useEffect(() => {
    if (recording && elapsed >= MAX_VOICE_RECORD_SECONDS) {
      void stopRecording();
    }
  }, [elapsed, recording, stopRecording]);

  const startRecording = async () => {
    if (disabled || recording) return;
    try {
      let granted = false;
      let canAskAgain = true;
      const existing = await getRecordingPermissionsAsync().catch(() => null);
      if (existing?.granted) {
        granted = true;
      } else {
        if (Platform.OS === 'android') {
          const androidPerm = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          ).catch(() => null);
          if (androidPerm === PermissionsAndroid.RESULTS.GRANTED) {
            granted = true;
          } else if (androidPerm === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
            canAskAgain = false;
          }
        }
        if (!granted) {
          const perm = await requestRecordingPermissionsAsync().catch(() => null);
          granted = Boolean(perm?.granted);
          if (perm && perm.canAskAgain === false) canAskAgain = false;
        }
      }
      if (!granted) {
        onStatusError(t('quickNoteV1.micDenied'));
        if (!canAskAgain && Platform.OS !== 'web') {
          void Linking.openSettings();
        }
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setElapsed(0);
      setRecording(true);
      onRecordingStateChange(true);
      timerRef.current = setInterval(() => {
        setElapsed((prev) => prev + 1);
      }, 1000);
    } catch {
      setRecording(false);
      onRecordingStateChange(false);
      onStatusError(t('quickNoteV1.micError'));
    }
  };

  return (
    <View style={styles.micBlock}>
      <Pressable
        onPress={() => void (recording ? stopRecording() : startRecording())}
        disabled={disabled && !recording}
        accessibilityRole="button"
        accessibilityLabel={t(recording ? 'quickNoteV1.tapToStop' : 'quickNoteV1.tapToTalk')}
        style={({ pressed }) => [
          styles.micButton,
          recording ? styles.micButtonActive : styles.micButtonIdle,
          pressed ? styles.pressed : null,
          disabled && !recording ? styles.disabledOpacity : null,
        ]}
        testID="quick-note-mic-btn"
      >
        {recording ? (
          <StopSquareIcon size={22} color={colors.onBrand} />
        ) : (
          <MicIcon size={24} color={colors.textHi} />
        )}
      </Pressable>
      <Text variant="meta" color={recording ? 'apricot' : 'textLo'} tabular>
        {recording
          ? `${formatTimer(elapsed)} / ${formatTimer(MAX_VOICE_RECORD_SECONDS)}`
          : t('quickNoteV1.tapToTalk')}
      </Text>
    </View>
  );
}

interface WebAudioTrack {
  stop: () => void;
}
interface WebMediaStreamLike {
  getTracks: () => WebAudioTrack[];
}
interface WebBlobLike {
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}
interface WebMediaRecorderLike {
  mimeType: string;
  ondataavailable: ((ev: { data?: WebBlobLike }) => void) | null;
  onstop: (() => void) | null;
  start: () => void;
  stop: () => void;
}
interface WebGlobalsLike {
  navigator?: {
    mediaDevices?: {
      getUserMedia?: (constraints: { audio: boolean }) => Promise<WebMediaStreamLike>;
    };
  };
  MediaRecorder?: new (stream: WebMediaStreamLike) => WebMediaRecorderLike;
  Blob?: new (parts: WebBlobLike[], opts: { type: string }) => WebBlobLike;
}

function WebMicControls({
  disabled,
  onRecordingStateChange,
  onAudioReady,
  onStatusError,
}: MicControlsProps): React.JSX.Element {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorderRef = useRef<WebMediaRecorderLike | null>(null);
  const chunksRef = useRef<WebBlobLike[]>([]);
  const streamRef = useRef<WebMediaStreamLike | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanup = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  };

  useEffect(() => () => cleanup(), []);

  const stopRecording = useCallback(() => {
    if (!recorderRef.current) return;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      recorderRef.current.stop();
    } catch {
      cleanup();
      setRecording(false);
      onRecordingStateChange(false);
    }
  }, [onRecordingStateChange]);

  useEffect(() => {
    if (recording && elapsed >= MAX_VOICE_RECORD_SECONDS) {
      stopRecording();
    }
  }, [elapsed, recording, stopRecording]);

  const startRecording = async () => {
    if (disabled || recording) return;
    try {
      const webGlobals = globalThis as unknown as WebGlobalsLike;
      const getUserMedia = webGlobals.navigator?.mediaDevices?.getUserMedia;
      const MediaRecorderCtor = webGlobals.MediaRecorder;
      const BlobCtor = webGlobals.Blob;
      if (!getUserMedia || !MediaRecorderCtor || !BlobCtor) {
        onStatusError(t('quickNoteV1.micError'));
        return;
      }
      const stream = await getUserMedia.call(webGlobals.navigator?.mediaDevices, { audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mr = new MediaRecorderCtor(stream);
      recorderRef.current = mr;
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        const mimeType = mr.mimeType || 'audio/webm';
        const blob = new BlobCtor(chunksRef.current, { type: mimeType });
        cleanup();
        setRecording(false);
        setElapsed(0);
        onRecordingStateChange(false);
        void blob
          .arrayBuffer()
          .then((buf) => {
            if (buf.byteLength < 256 || buf.byteLength > MAX_VOICE_CLIP_BYTES) {
              onStatusError(t('quickNoteV1.micError'));
              return;
            }
            const ext = mimeType.includes('mp4') ? 'm4a' : 'webm';
            onAudioReady({
              base64: bytesToBase64(new Uint8Array(buf)),
              mimeType,
              filename: `note.${ext}`,
            });
          })
          .catch(() => onStatusError(t('quickNoteV1.micError')));
      };
      mr.start();
      setElapsed(0);
      setRecording(true);
      onRecordingStateChange(true);
      timerRef.current = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    } catch {
      cleanup();
      setRecording(false);
      onRecordingStateChange(false);
      onStatusError(t('quickNoteV1.micDenied'));
    }
  };

  return (
    <View style={styles.micBlock}>
      <Pressable
        onPress={() => void (recording ? stopRecording() : startRecording())}
        disabled={disabled && !recording}
        accessibilityRole="button"
        accessibilityLabel={t(recording ? 'quickNoteV1.tapToStop' : 'quickNoteV1.tapToTalk')}
        style={({ pressed }) => [
          styles.micButton,
          recording ? styles.micButtonActive : styles.micButtonIdle,
          pressed ? styles.pressed : null,
          disabled && !recording ? styles.disabledOpacity : null,
        ]}
        testID="quick-note-mic-btn"
      >
        {recording ? (
          <StopSquareIcon size={22} color={colors.onBrand} />
        ) : (
          <MicIcon size={24} color={colors.textHi} />
        )}
      </Pressable>
      <Text variant="meta" color={recording ? 'apricot' : 'textLo'} tabular>
        {recording
          ? `${formatTimer(elapsed)} / ${formatTimer(MAX_VOICE_RECORD_SECONDS)}`
          : t('quickNoteV1.tapToTalk')}
      </Text>
    </View>
  );
}

export interface QuickNoteModalProps {
  visible: boolean;
  defaultSection: MealSection;
  localDate: string;
  initialText?: string;
  onClose: () => void;
  onLogged?: () => void;
}

export function QuickNoteModal({
  visible,
  defaultSection,
  localDate,
  initialText,
  onClose,
  onLogged,
}: QuickNoteModalProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  useBrowserModalBack(visible, onClose);
  const { user, profile } = useAuth();
  const { currentTier, hasActiveAccess, isTrial, loading: planLoading } = useSubscription();
  const { isOnline } = useNetworkStatus();

  const [note, setNote] = useState('');
  const [mealSection, setMealSection] = useState<MealSection>(defaultSection);
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedItems, setParsedItems] = useState<QuickNoteItem[] | null>(null);
  const [excludedIds, setExcludedIds] = useState<Record<string, boolean>>({});
  const [consentOpen, setConsentOpen] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const pendingActionRef = useRef<(() => Promise<void>) | null>(null);

  const isPro = currentTier === 'pro' && hasActiveAccess && !isTrial;
  const units = profile?.units === 'imperial' ? 'imperial' : 'metric';
  const busy = transcribing || parsing || saving;

  useEffect(() => {
    setMealSection(defaultSection);
  }, [defaultSection]);

  useEffect(() => {
    if (visible && initialText?.trim()) {
      setNote(initialText.trim());
      setParsedItems(null);
      setExcludedIds({});
      setError(null);
    }
  }, [visible, initialText]);

  const handleAiError = useCallback(
    (err: unknown, fallbackKey: string, retry: () => Promise<void>) => {
      if (err instanceof QuickNoteServiceError) {
        if (err.code === 'CONSENT_REQUIRED') {
          pendingActionRef.current = retry;
          setConsentOpen(true);
          return;
        }
        if (['UPGRADE_REQUIRED', 'PRO_REQUIRED', 'PREMIUM_REQUIRED'].includes(err.code)) {
          setPlansOpen(true);
          return;
        }
        if (err.code === 'MONTHLY_LIMIT_REACHED' || err.code === 'DAILY_LIMIT_REACHED') {
          setError(t('quickNoteV1.limitError'));
          return;
        }
        if (err.code === 'NETWORK_UNAVAILABLE') {
          setError(t('quickNoteV1.offlineError'));
          return;
        }
      }
      setError(t(fallbackKey as Parameters<typeof t>[0]));
    },
    [],
  );

  const handleAudioReady = useCallback(
    async (payload: { base64: string; mimeType: string; filename: string }) => {
      if (planLoading) return;
      if (!isPro) {
        setPlansOpen(true);
        return;
      }
      if (isOnline === false) {
        setError(t('quickNoteV1.offlineError'));
        return;
      }
      setTranscribing(true);
      setError(null);
      const run = async () => {
        const text = await transcribeVoiceNote(
          getSupabase() as unknown as SupabaseFunctionsClient,
          {
            audioBase64: payload.base64,
            mimeType: payload.mimeType,
            filename: payload.filename,
          },
        );
        if (text) {
          setNote((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text));
        }
      };
      try {
        await run();
      } catch (err) {
        handleAiError(err, 'quickNoteV1.transcribeError', async () => {
          setTranscribing(true);
          try {
            await run();
          } finally {
            setTranscribing(false);
          }
        });
      } finally {
        setTranscribing(false);
      }
    },
    [handleAiError, isOnline, isPro, planLoading],
  );

  const handleParse = async () => {
    const clean = note.trim();
    if (!clean || busy || planLoading) return;
    if (!isPro) {
      setPlansOpen(true);
      return;
    }
    if (isOnline === false) {
      setError(t('quickNoteV1.offlineError'));
      return;
    }
    setParsing(true);
    setError(null);
    const run = async () => {
      const res = await parseQuickNote(getSupabase() as unknown as SupabaseFunctionsClient, {
        text: clean,
        mealSection,
        localDate,
        units,
      });
      if (res.items.length === 0) {
        setError(t('quickNoteV1.nothingFound'));
        return;
      }
      setExcludedIds({});
      setParsedItems(res.items);
    };
    try {
      await run();
    } catch (err) {
      handleAiError(err, 'quickNoteV1.parseError', async () => {
        setParsing(true);
        try {
          await run();
        } finally {
          setParsing(false);
        }
      });
    } finally {
      setParsing(false);
    }
  };

  const selectedItems = (parsedItems ?? []).filter((item) => !excludedIds[item.id]);
  const hasFoodItems = (parsedItems ?? []).some((item) => item.kind === 'food');

  const handleSave = async () => {
    if (!user?.id || selectedItems.length === 0 || saving) return;
    if (isOnline === false) {
      setError(t('quickNoteV1.offlineError'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveQuickNoteItems(await getDb(), {
        userId: user.id,
        localDate,
        items: selectedItems,
        foodSectionOverride: hasFoodItems ? mealSection : undefined,
      });
      setParsedItems(null);
      setNote('');
      onLogged?.();
      onClose();
    } catch (err) {
      if (err instanceof QuickNoteServiceError && err.code === 'NETWORK_UNAVAILABLE') {
        setError(t('quickNoteV1.offlineError'));
      } else {
        setError(t('quickNoteV1.saveError'));
      }
    } finally {
      setSaving(false);
    }
  };

  const MicComponent = Platform.OS === 'web' ? WebMicControls : NativeMicControls;

  return (
    <Modal
      visible={visible}
      onRequestClose={onClose}
      animationType="slide"
      presentationStyle="pageSheet"
    >
      <View
        style={[
          styles.root,
          {
            paddingTop: insets.top + layout.topContentOffset,
            paddingBottom: Math.max(layout.ctaBottomMin, insets.bottom + space.md),
          },
        ]}
        testID="quick-note-modal"
      >
        <View style={styles.topRow}>
          <Text variant="titleM" color="textHi">
            {parsedItems ? t('quickNoteV1.reviewTitle') : t('quickNoteV1.title')}
          </Text>
          <IconButton
            icon={<CloseIcon size={18} color={colors.textHi} />}
            onPress={onClose}
            accessibilityLabel={t('homeRefresh.close')}
            testID="quick-note-close"
          />
        </View>

        {!parsedItems ? (
          <>
            <ScrollView
              style={styles.flexOne}
              contentContainerStyle={styles.notepadWrap}
              keyboardShouldPersistTaps="handled"
            >
              <TextInput
                multiline
                value={note}
                onChangeText={(val) => {
                  setNote(val);
                  if (error) setError(null);
                }}
                maxLength={MAX_QUICK_NOTE_CHARS}
                editable={!saving && !parsing}
                placeholder={t('quickNoteV1.placeholder')}
                placeholderTextColor={colors.textLo}
                style={styles.notepad}
                accessibilityLabel={t('quickNoteV1.title')}
                testID="quick-note-input"
              />

              {transcribing ? (
                <View style={styles.statusRow} testID="quick-note-transcribing">
                  <ActivityIndicator size="small" color={colors.apricot} />
                  <Text variant="meta" color="textMid">
                    {t('quickNoteV1.transcribing')}
                  </Text>
                </View>
              ) : null}

              {error ? (
                <Text
                  variant="meta"
                  color="danger"
                  accessibilityRole="alert"
                  testID="quick-note-error"
                >
                  {error}
                </Text>
              ) : null}
            </ScrollView>

            <View style={styles.bottomDock}>
              <MicComponent
                disabled={busy}
                onRecordingStateChange={setIsRecording}
                onAudioReady={(payload) => void handleAudioReady(payload)}
                onStatusError={(msg) => setError(msg)}
              />

              <PrimaryButton
                title={parsing ? t('quickNoteV1.parsing') : t('quickNoteV1.logCta')}
                loading={parsing}
                disabled={busy || isRecording || planLoading || !note.trim()}
                onPress={() => void handleParse()}
                testID="quick-note-log-btn"
              />
            </View>
          </>
        ) : (
          <>
            <ScrollView style={styles.flexOne} contentContainerStyle={styles.reviewWrap}>
              {hasFoodItems ? (
                <View style={styles.mealRow}>
                  {MEAL_SECTIONS.map((sec) => {
                    const selected = sec === mealSection;
                    return (
                      <Pressable
                        key={sec}
                        onPress={() => setMealSection(sec)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        style={[
                          styles.mealPill,
                          selected ? styles.mealPillSelected : styles.mealPillDefault,
                        ]}
                        testID={`quick-note-meal-${sec}`}
                      >
                        <Text variant="meta" color={selected ? 'onBrand' : 'textMid'}>
                          {t(`diary.sections.${sec}` as Parameters<typeof t>[0])}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              <View style={styles.itemList}>
                {parsedItems.map((item) => {
                  const summary = summarizeItem(item);
                  const checked = !excludedIds[item.id];
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() =>
                        setExcludedIds((prev) => ({
                          ...prev,
                          [item.id]: !prev[item.id],
                        }))
                      }
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      style={[styles.itemRow, !checked ? styles.itemRowExcluded : null]}
                      testID={`quick-note-item-${item.id}`}
                    >
                      <View
                        style={[
                          styles.checkBox,
                          checked ? styles.checkBoxSelected : styles.checkBoxDefault,
                        ]}
                      >
                        {checked ? (
                          <CheckIcon size={13} color={colors.onBrand} strokeWidth={2.6} />
                        ) : null}
                      </View>
                      <View style={styles.flexOne}>
                        <Text variant="rowTitle" color="textHi">
                          {summary.title}
                        </Text>
                        <Text variant="meta" color="textLo" tabular>
                          {summary.meta}
                        </Text>
                      </View>
                      <Text variant="micro" color="textLo">
                        {summary.tag}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {hasFoodItems ? (
                <Text variant="micro" color="textLo">
                  {t('quickNoteV1.estimateNote')}
                </Text>
              ) : null}

              {error ? (
                <Text
                  variant="meta"
                  color="danger"
                  accessibilityRole="alert"
                  testID="quick-note-review-error"
                >
                  {error}
                </Text>
              ) : null}
            </ScrollView>

            <View style={styles.reviewActions}>
              <View style={styles.flexOne}>
                <SecondaryButton
                  title={t('quickNoteV1.editCta')}
                  disabled={saving}
                  onPress={() => {
                    setError(null);
                    setParsedItems(null);
                  }}
                  testID="quick-note-edit-btn"
                />
              </View>
              <View style={styles.flexOne}>
                <PrimaryButton
                  title={saving ? t('quickNoteV1.saving') : t('quickNoteV1.saveCta')}
                  loading={saving}
                  disabled={saving || selectedItems.length === 0}
                  onPress={() => void handleSave()}
                  testID="quick-note-save-btn"
                />
              </View>
            </View>
          </>
        )}

        <AiConsentSheet
          visible={consentOpen}
          mode="note"
          loading={busy}
          onDecline={() => {
            pendingActionRef.current = null;
            setConsentOpen(false);
          }}
          onAccept={async () => {
            try {
              await acceptAiProcessingConsent(getSupabase() as unknown as SupabaseFunctionsClient);
              setConsentOpen(false);
              const retry = pendingActionRef.current;
              pendingActionRef.current = null;
              if (retry) await retry();
            } catch {
              setError(t('quickNoteV1.parseError'));
            }
          }}
        />
        <PaywallModal visible={plansOpen} onClose={() => setPlansOpen(false)} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
    paddingHorizontal: layout.screenPaddingX,
  },
  flexOne: {
    flex: 1,
  },
  topRow: {
    minHeight: layout.navRowHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.md,
  },
  notepadWrap: {
    flexGrow: 1,
    gap: space.md,
  },
  notepad: {
    flex: 1,
    minHeight: 240,
    padding: space.lg,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    backgroundColor: colors.s1,
    color: colors.textHi,
    fontFamily: fonts.regular,
    fontSize: 17,
    lineHeight: 26,
    textAlignVertical: 'top',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  bottomDock: {
    paddingTop: space.lg,
    gap: space.lg,
  },
  micBlock: {
    alignItems: 'center',
    gap: space.sm,
  },
  micButton: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micButtonIdle: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
  },
  micButtonActive: {
    backgroundColor: colors.apricot,
  },
  pressed: {
    opacity: 0.85,
  },
  disabledOpacity: {
    opacity: 0.45,
  },
  reviewWrap: {
    gap: space.md,
    paddingBottom: space.lg,
  },
  mealRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  mealPill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealPillDefault: {
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  mealPillSelected: {
    backgroundColor: colors.apricot,
  },
  itemList: {
    gap: space.sm,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.optionCard,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  itemRowExcluded: {
    opacity: 0.5,
  },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: radius.tick + 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxDefault: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
  },
  checkBoxSelected: {
    backgroundColor: colors.apricot,
  },
  reviewActions: {
    flexDirection: 'row',
    gap: space.md,
    paddingTop: space.md,
  },
});
