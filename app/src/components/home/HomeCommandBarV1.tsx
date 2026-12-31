import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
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
  MAX_APP_COMMAND_CHARS,
  MAX_VOICE_CLIP_BYTES,
  MAX_VOICE_RECORD_SECONDS,
  detectBackToTodayCommand,
  detectLogCodeword,
  type AppCommandAction,
} from '@calipartner/core';
import {
  Badge,
  ChevronRightIcon,
  MicIcon,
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
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useSubscription } from '@/hooks/useSubscription';
import { t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import {
  acceptAiProcessingConsent,
  type SupabaseFunctionsClient,
} from '@/services/aiFoodPhotoService';
import { AppCommandServiceError, runAppCommand } from '@/services/appCommandService';
import {
  QuickNoteServiceError,
  bytesToBase64,
  readAudioUriAsBase64,
  transcribeVoiceNote,
} from '@/services/quickNoteService';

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

interface AudioReadyPayload {
  base64: string;
  mimeType: string;
  filename: string;
}

interface MicButtonProps {
  disabled: boolean;
  onBeforeStart: () => boolean;
  onRecordingChange: (recording: boolean, elapsedSec: number) => void;
  onAudioReady: (payload: AudioReadyPayload) => void;
  onError: (msg: string, needsSettings?: boolean) => void;
}

function NativeMicButton({
  disabled,
  onBeforeStart,
  onRecordingChange,
  onAudioReady,
  onError,
}: MicButtonProps): React.JSX.Element {
  const recorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const [recording, setRecording] = useState(false);
  const elapsedRef = useRef(0);
  const stoppingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearTimer();
      try {
        if (recorder.isRecording) void Promise.resolve(recorder.stop()).catch(() => {});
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
    elapsedRef.current = 0;
    onRecordingChange(false, 0);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      const uri = recorder.uri;
      if (!uri) {
        onError(t('homeV1.commandMicError'));
        return;
      }
      const { base64, sizeBytes } = await readAudioUriAsBase64(uri);
      if (sizeBytes < 256 || sizeBytes > MAX_VOICE_CLIP_BYTES) {
        onError(t('homeV1.commandMicError'));
        return;
      }
      onAudioReady({ base64, mimeType: 'audio/mp4', filename: 'command.m4a' });
    } catch {
      onError(t('homeV1.commandMicError'));
    } finally {
      stoppingRef.current = false;
    }
  }, [onAudioReady, onError, onRecordingChange, recorder, recording]);

  const startRecording = async () => {
    if (disabled || recording) return;
    if (!onBeforeStart()) return;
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
        onError(t('homeV1.commandMicDenied'), !canAskAgain);
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      elapsedRef.current = 0;
      setRecording(true);
      onRecordingChange(true, 0);
      timerRef.current = setInterval(() => {
        elapsedRef.current += 1;
        onRecordingChange(true, elapsedRef.current);
        if (elapsedRef.current >= MAX_VOICE_RECORD_SECONDS) {
          void stopRecording();
        }
      }, 1000);
    } catch {
      setRecording(false);
      onRecordingChange(false, 0);
      onError(t('homeV1.commandMicError'));
    }
  };

  return (
    <Pressable
      onPress={() => void (recording ? stopRecording() : startRecording())}
      disabled={disabled && !recording}
      accessibilityRole="button"
      accessibilityLabel={t(recording ? 'homeV1.commandStopLabel' : 'homeV1.commandMicLabel')}
      style={({ pressed }) => [
        styles.actionCircle,
        recording ? styles.actionCircleActive : styles.actionCircleIdle,
        pressed ? styles.actionCirclePressed : null,
        disabled && !recording ? styles.disabledOpacity : null,
      ]}
      testID="home-command-mic-btn"
    >
      {recording ? (
        <StopSquareIcon size={16} color={colors.onBrand} />
      ) : (
        <MicIcon size={19} color={colors.onBrand} />
      )}
    </Pressable>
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

function WebMicButton({
  disabled,
  onBeforeStart,
  onRecordingChange,
  onAudioReady,
  onError,
}: MicButtonProps): React.JSX.Element {
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<WebMediaRecorderLike | null>(null);
  const chunksRef = useRef<WebBlobLike[]>([]);
  const streamRef = useRef<WebMediaStreamLike | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = useRef(0);

  const cleanup = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    elapsedRef.current = 0;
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
      onRecordingChange(false, 0);
    }
  }, [onRecordingChange]);

  const startRecording = async () => {
    if (disabled || recording) return;
    if (!onBeforeStart()) return;
    try {
      const webGlobals = globalThis as unknown as WebGlobalsLike;
      const getUserMedia = webGlobals.navigator?.mediaDevices?.getUserMedia;
      const MediaRecorderCtor = webGlobals.MediaRecorder;
      const BlobCtor = webGlobals.Blob;
      if (!getUserMedia || !MediaRecorderCtor || !BlobCtor) {
        onError(t('homeV1.commandMicError'));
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
        onRecordingChange(false, 0);
        void blob
          .arrayBuffer()
          .then((buf) => {
            if (buf.byteLength < 256 || buf.byteLength > MAX_VOICE_CLIP_BYTES) {
              onError(t('homeV1.commandMicError'));
              return;
            }
            const ext = mimeType.includes('mp4') ? 'm4a' : 'webm';
            onAudioReady({
              base64: bytesToBase64(new Uint8Array(buf)),
              mimeType,
              filename: `command.${ext}`,
            });
          })
          .catch(() => onError(t('homeV1.commandMicError')));
      };
      mr.start();
      elapsedRef.current = 0;
      setRecording(true);
      onRecordingChange(true, 0);
      timerRef.current = setInterval(() => {
        elapsedRef.current += 1;
        onRecordingChange(true, elapsedRef.current);
        if (elapsedRef.current >= MAX_VOICE_RECORD_SECONDS) {
          stopRecording();
        }
      }, 1000);
    } catch {
      cleanup();
      setRecording(false);
      onRecordingChange(false, 0);
      onError(t('homeV1.commandMicDenied'));
    }
  };

  return (
    <Pressable
      onPress={() => void (recording ? stopRecording() : startRecording())}
      disabled={disabled && !recording}
      accessibilityRole="button"
      accessibilityLabel={t(recording ? 'homeV1.commandStopLabel' : 'homeV1.commandMicLabel')}
      style={({ pressed }) => [
        styles.actionCircle,
        recording ? styles.actionCircleActive : styles.actionCircleIdle,
        pressed ? styles.actionCirclePressed : null,
        disabled && !recording ? styles.disabledOpacity : null,
      ]}
      testID="home-command-mic-btn"
    >
      {recording ? (
        <StopSquareIcon size={16} color={colors.onBrand} />
      ) : (
        <MicIcon size={19} color={colors.onBrand} />
      )}
    </Pressable>
  );
}

export interface HomeCommandBarV1Props {
  todayDate: string;
  onOpenQuickNote: (prefillText: string) => void;
  onExecuteCommand: (command: AppCommandAction, label: string) => void;
}

export function HomeCommandBarV1({
  todayDate,
  onOpenQuickNote,
  onExecuteCommand,
}: HomeCommandBarV1Props): React.JSX.Element {
  const { user, profile } = useAuth();
  const { currentTier, hasActiveAccess, isTrial, loading: planLoading } = useSubscription();
  const { isOnline } = useNetworkStatus();

  const [text, setText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [running, setRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [micNeedsSettings, setMicNeedsSettings] = useState(false);
  const [hintMessage, setHintMessage] = useState<string | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const pendingActionRef = useRef<(() => Promise<void>) | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isPro = currentTier === 'pro' && hasActiveAccess && !isTrial;
  const busy = transcribing || running;
  const timezone = profile?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, []);

  const flashStatus = useCallback((msg: string) => {
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    setErrorMessage(null);
    setHintMessage(null);
    setStatusMessage(msg);
    statusTimerRef.current = setTimeout(() => {
      setStatusMessage(null);
    }, 3500);
  }, []);

  const handleAiError = useCallback(
    (err: unknown, fallbackKey: Parameters<typeof t>[0], retry: () => Promise<void>) => {
      const code =
        err instanceof AppCommandServiceError || err instanceof QuickNoteServiceError
          ? err.code
          : null;
      if (code === 'CONSENT_REQUIRED') {
        pendingActionRef.current = retry;
        setConsentOpen(true);
        return;
      }
      if (code && ['UPGRADE_REQUIRED', 'PRO_REQUIRED', 'PREMIUM_REQUIRED'].includes(code)) {
        setPlansOpen(true);
        return;
      }
      if (code === 'MONTHLY_LIMIT_REACHED' || code === 'DAILY_LIMIT_REACHED') {
        setErrorMessage(t('homeV1.commandLimit'));
        return;
      }
      if (code === 'NETWORK_UNAVAILABLE') {
        setErrorMessage(t('homeV1.commandOffline'));
        return;
      }
      setErrorMessage(t(fallbackKey));
    },
    [],
  );

  const processInput = useCallback(
    async (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;

      setErrorMessage(null);
      setHintMessage(null);
      setStatusMessage(null);

      // Explicit "log ..." codeword routes straight into the editable Quick Note notepad.
      const logMatch = detectLogCodeword(clean);
      if (logMatch.isLog) {
        setText('');
        onOpenQuickNote(logMatch.strippedText);
        return;
      }

      // Deterministic fast-path for "come back to today" / "go to today" (never opens workouts).
      const backToday = detectBackToTodayCommand(clean, todayDate);
      if (backToday) {
        setText('');
        flashStatus(t('homeV1.commandOpened', { label: backToday.label }));
        onExecuteCommand(backToday.command, backToday.label);
        return;
      }

      if (planLoading) return;
      if (!isPro) {
        setPlansOpen(true);
        return;
      }
      if (isOnline === false) {
        setErrorMessage(t('homeV1.commandOffline'));
        return;
      }

      setRunning(true);
      const execute = async () => {
        const result = await runAppCommand(getSupabase() as unknown as SupabaseFunctionsClient, {
          text: clean,
          todayDate,
          timezone,
        });
        if (result.command.action === 'log_note') {
          setText('');
          onOpenQuickNote(result.command.note_text);
          return;
        }
        if (result.command.action === 'unknown') {
          setHintMessage(result.command.reason);
          return;
        }
        setText('');
        flashStatus(t('homeV1.commandOpened', { label: result.label }));
        onExecuteCommand(result.command, result.label);
      };

      try {
        await execute();
      } catch (err) {
        handleAiError(err, 'homeV1.commandError', async () => {
          setRunning(true);
          try {
            await execute();
          } finally {
            setRunning(false);
          }
        });
      } finally {
        setRunning(false);
      }
    },
    [
      flashStatus,
      handleAiError,
      isOnline,
      isPro,
      onExecuteCommand,
      onOpenQuickNote,
      planLoading,
      timezone,
      todayDate,
    ],
  );

  const handleBeforeMicStart = useCallback(() => {
    if (planLoading) return false;
    if (!isPro) {
      setPlansOpen(true);
      return false;
    }
    if (isOnline === false) {
      setErrorMessage(t('homeV1.commandOffline'));
      return false;
    }
    setErrorMessage(null);
    setHintMessage(null);
    return true;
  }, [isOnline, isPro, planLoading]);

  const handleAudioReady = useCallback(
    async (payload: AudioReadyPayload) => {
      setTranscribing(true);
      setErrorMessage(null);
      setHintMessage(null);
      const transcribe = async () => {
        const spoken = await transcribeVoiceNote(
          getSupabase() as unknown as SupabaseFunctionsClient,
          {
            audioBase64: payload.base64,
            mimeType: payload.mimeType,
            filename: payload.filename,
          },
        );
        if (!spoken) {
          setErrorMessage(t('homeV1.commandTranscribeError'));
          return;
        }
        setText(spoken);
        await processInput(spoken);
      };
      try {
        await transcribe();
      } catch (err) {
        handleAiError(err, 'homeV1.commandTranscribeError', async () => {
          setTranscribing(true);
          try {
            await transcribe();
          } finally {
            setTranscribing(false);
          }
        });
      } finally {
        setTranscribing(false);
      }
    },
    [handleAiError, processInput],
  );

  const MicButton = Platform.OS === 'web' ? WebMicButton : NativeMicButton;
  const hasTypedText = text.trim().length > 0;

  return (
    <View style={styles.wrapper} testID="home-command-bar">
      <View style={[styles.bar, isRecording ? styles.barRecording : null]}>
        <TextInput
          value={text}
          onChangeText={(val) => {
            setText(val);
            if (errorMessage) setErrorMessage(null);
            if (hintMessage) setHintMessage(null);
          }}
          maxLength={MAX_APP_COMMAND_CHARS}
          editable={!busy && !isRecording}
          placeholder={t('homeV1.commandPlaceholder')}
          placeholderTextColor={colors.textLo}
          returnKeyType="send"
          onSubmitEditing={() => void processInput(text)}
          style={styles.input}
          accessibilityLabel={t('homeV1.commandPlaceholder')}
          testID="home-command-input"
        />

        {!isPro && !isRecording && !hasTypedText ? (
          <Badge variant="pro" label={t('onboardingV1.paywallColPro')} mini />
        ) : null}

        {busy ? (
          <View style={styles.spinnerWrap} testID="home-command-loading">
            <ActivityIndicator size="small" color={colors.apricot} />
          </View>
        ) : hasTypedText && !isRecording ? (
          <Pressable
            onPress={() => void processInput(text)}
            accessibilityRole="button"
            accessibilityLabel={t('homeV1.commandRunLabel')}
            style={({ pressed }) => [
              styles.actionCircle,
              styles.actionCircleIdle,
              pressed ? styles.actionCirclePressed : null,
            ]}
            testID="home-command-send-btn"
          >
            <ChevronRightIcon size={20} color={colors.onBrand} />
          </Pressable>
        ) : (
          <MicButton
            disabled={busy}
            onBeforeStart={handleBeforeMicStart}
            onRecordingChange={(rec, sec) => {
              setIsRecording(rec);
              setElapsedSec(sec);
            }}
            onAudioReady={(payload) => void handleAudioReady(payload)}
            onError={(msg, needsSettings) => {
              setErrorMessage(msg);
              setMicNeedsSettings(Boolean(needsSettings));
            }}
          />
        )}
      </View>

      {isRecording ? (
        <Text
          variant="micro"
          color="apricot"
          tabular
          style={styles.helperText}
          testID="home-command-status"
        >
          {t('homeV1.commandListening', { time: formatTimer(elapsedSec) })}
        </Text>
      ) : transcribing ? (
        <Text
          variant="micro"
          color="textMid"
          style={styles.helperText}
          testID="home-command-status"
        >
          {t('homeV1.commandTranscribing')}
        </Text>
      ) : running ? (
        <Text
          variant="micro"
          color="textMid"
          style={styles.helperText}
          testID="home-command-status"
        >
          {t('homeV1.commandRunning')}
        </Text>
      ) : errorMessage ? (
        <View style={styles.errorRow}>
          <Text
            variant="micro"
            color="danger"
            accessibilityRole="alert"
            style={[styles.helperText, styles.flexOne]}
            testID="home-command-error"
          >
            {errorMessage}
          </Text>
          {micNeedsSettings && Platform.OS !== 'web' ? (
            <Pressable
              onPress={() => void Linking.openSettings()}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('homeV1.commandOpenSettings')}
              testID="home-command-open-settings"
            >
              <Text variant="micro" color="apricot">
                {t('homeV1.commandOpenSettings')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : hintMessage ? (
        <Text variant="micro" color="textMid" style={styles.helperText} testID="home-command-hint">
          {hintMessage}
        </Text>
      ) : statusMessage ? (
        <Text
          variant="micro"
          color="apricot"
          style={styles.helperText}
          testID="home-command-status"
        >
          {statusMessage}
        </Text>
      ) : (
        <Text variant="micro" color="textLo" style={styles.helperText} testID="home-command-hint">
          {t('homeV1.commandHint')}
        </Text>
      )}

      {consentOpen && user?.id ? (
        <AiConsentSheet
          visible
          mode="text"
          onDecline={() => {
            pendingActionRef.current = null;
            setConsentOpen(false);
          }}
          onAccept={async () => {
            try {
              await acceptAiProcessingConsent(getSupabase() as unknown as SupabaseFunctionsClient);
              setConsentOpen(false);
              const action = pendingActionRef.current;
              pendingActionRef.current = null;
              if (action) await action();
            } catch {
              setConsentOpen(false);
              pendingActionRef.current = null;
              setErrorMessage(t('quickNoteV1.saveError'));
            }
          }}
        />
      ) : null}

      {plansOpen && !isPro ? (
        <PaywallModal
          visible
          preselectedTier="pro"
          context="coach"
          onClose={() => setPlansOpen(false)}
          onSuccess={() => setPlansOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: space.xs,
  },
  bar: {
    minHeight: 54,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    paddingLeft: space.md,
    paddingRight: space.xs + 2,
    paddingVertical: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  barRecording: {
    borderColor: colors.apricot,
  },
  input: {
    flex: 1,
    minHeight: layout.minTouchTarget,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textHi,
    paddingVertical: space.xs,
  },
  actionCircle: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCircleIdle: {
    backgroundColor: colors.apricot,
  },
  actionCircleActive: {
    backgroundColor: colors.apricotPressed,
  },
  actionCirclePressed: {
    backgroundColor: colors.apricotPressed,
  },
  spinnerWrap: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledOpacity: {
    opacity: 0.5,
  },
  helperText: {
    paddingHorizontal: space.xs,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  flexOne: {
    flex: 1,
  },
});
