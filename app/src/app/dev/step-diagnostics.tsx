import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Linking,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import { Pedometer } from 'expo-sensors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getLocalDayBounds } from '@calipartner/core';
import {
  ChevronLeftIcon,
  PrimaryButton,
  SecondaryButton,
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
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { useSteps } from '@/hooks/useSteps';
import { getSupabase } from '@/lib/supabase';
import { getActivityDay } from '@/services/activityService';

type ListenerState = 'idle' | 'registering' | 'registered' | 'denied' | 'unavailable' | 'error';

interface DiagnosticSnapshot {
  checkedAt: string;
  platform: string;
  osVersion: string;
  localDate: string;
  timeZone: string;
  dayStartUtc: string;
  dayEndUtc: string;
  authUserId: string;
  profileUserId: string;
  authMatchesProfile: string;
  stepCounterAvailable: string;
  stepDetectorAvailable: string;
  activityRecognitionRuntime: string;
  pedometerPermission: string;
  healthConnectDisabledFlag: string;
  healthConnectRequestedFlag: string;
  healthConnectSdkStatus: string;
  healthConnectInit: string;
  healthConnectPermissions: string;
  healthConnectAggregate: string;
  healthConnectRecords: string;
  sqliteRow: string;
  supabaseRow: string;
  supabaseError: string;
  errors: string[];
}

function sdkStatusLabel(code: number): string {
  switch (code) {
    case 1:
      return '1 (SDK_UNAVAILABLE — not installed)';
    case 2:
      return '2 (SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED)';
    case 3:
      return '3 (SDK_AVAILABLE)';
    default:
      return String(code);
  }
}

function errMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function DiagRow({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <View style={styles.row}>
      <Text variant="micro" color="textLo" style={styles.rowLabel}>
        {label}
      </Text>
      <Text
        variant="meta"
        color={alert ? 'danger' : 'textHi'}
        selectable
        style={styles.rowValue}
      >
        {value}
      </Text>
    </View>
  );
}

export default function StepDiagnosticsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { localDate, timeZone } = useCurrentLocalDate();
  const stepsHook = useSteps(localDate);

  const [snapshot, setSnapshot] = useState<DiagnosticSnapshot | null>(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  const [listenerState, setListenerState] = useState<ListenerState>('idle');
  const [listenerError, setListenerError] = useState<string | null>(null);
  const [rawSensorValue, setRawSensorValue] = useState<number | null>(null);
  const [eventCount, setEventCount] = useState(0);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<string>('Not run yet');
  const [syncError, setSyncError] = useState<string | null>(null);

  const subRef = useRef<{ remove: () => void } | null>(null);

  const stopListener = useCallback(() => {
    subRef.current?.remove();
    subRef.current = null;
    setListenerState('idle');
  }, []);

  const startListener = useCallback(async () => {
    stopListener();
    setListenerError(null);
    if (Platform.OS === 'web') {
      setListenerState('unavailable');
      return;
    }
    setListenerState('registering');
    try {
      const avail = await Pedometer.isAvailableAsync();
      if (!avail) {
        setListenerState('unavailable');
        setListenerError('Pedometer.isAvailableAsync() returned false');
        return;
      }
      const perm = await Pedometer.getPermissionsAsync();
      if (!perm.granted) {
        setListenerState('denied');
        setListenerError(`Pedometer permission not granted (status=${perm.status})`);
        return;
      }
      const sub = Pedometer.watchStepCount(({ steps }) => {
        setRawSensorValue(steps);
        setEventCount((c) => c + 1);
        setLastEventAt(new Date().toISOString());
      });
      subRef.current = sub;
      setListenerState('registered');
    } catch (e) {
      setListenerState('error');
      setListenerError(errMsg(e));
    }
  }, [stopListener]);

  const runDiagnostics = useCallback(async () => {
    setRunning(true);
    setCopied(false);
    const errors: string[] = [];

    let dayStartUtc = 'n/a';
    let dayEndUtc = 'n/a';
    try {
      const bounds = getLocalDayBounds(localDate, timeZone);
      dayStartUtc = bounds.start.toISOString();
      dayEndUtc = bounds.end.toISOString();
    } catch (e) {
      errors.push(`dayBounds: ${errMsg(e)}`);
    }

    let stepCounterAvailable = 'web (unavailable)';
    const stepDetectorAvailable =
      'Not exposed by expo-sensors (PedometerModule.kt hardcodes Sensor.TYPE_STEP_COUNTER)';
    let activityRecognitionRuntime = 'n/a';
    let pedometerPermission = 'n/a';

    if (Platform.OS !== 'web') {
      try {
        const avail = await Pedometer.isAvailableAsync();
        stepCounterAvailable = String(avail);
      } catch (e) {
        stepCounterAvailable = `ERROR: ${errMsg(e)}`;
        errors.push(`Pedometer.isAvailableAsync: ${errMsg(e)}`);
      }

      if (Platform.OS === 'android') {
        try {
          const api = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version);
          if (api >= 29) {
            const granted = await PermissionsAndroid.check(
              PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
            );
            activityRecognitionRuntime = `API ${api}: ${granted ? 'GRANTED' : 'NOT GRANTED'}`;
          } else {
            activityRecognitionRuntime = `API ${api}: not required below API 29`;
          }
        } catch (e) {
          activityRecognitionRuntime = `ERROR: ${errMsg(e)}`;
          errors.push(`PermissionsAndroid.check: ${errMsg(e)}`);
        }
      }

      try {
        const perm = await Pedometer.getPermissionsAsync();
        pedometerPermission = `granted=${perm.granted}, status=${perm.status}, canAskAgain=${perm.canAskAgain}`;
      } catch (e) {
        pedometerPermission = `ERROR: ${errMsg(e)}`;
        errors.push(`Pedometer.getPermissionsAsync: ${errMsg(e)}`);
      }
    }

    let healthConnectDisabledFlag = 'n/a';
    let healthConnectRequestedFlag = 'n/a';
    let healthConnectSdkStatus = Platform.OS === 'android' ? 'checking' : 'iOS / web';
    let healthConnectInit = Platform.OS === 'android' ? 'checking' : 'iOS / web';
    let healthConnectPermissions = Platform.OS === 'android' ? 'checking' : 'iOS / web';
    let healthConnectAggregate = Platform.OS === 'android' ? 'checking' : 'iOS / web';
    let healthConnectRecords = Platform.OS === 'android' ? 'checking' : 'iOS / web';

    if (Platform.OS !== 'web') {
      healthConnectDisabledFlag = String(
        await SecureStore.getItemAsync('calipartner_health_steps_disabled_v1').catch(() => 'err'),
      );
      healthConnectRequestedFlag = String(
        await SecureStore.getItemAsync('calipartner_health_steps_requested_v1').catch(() => 'err'),
      );
    }

    if (Platform.OS === 'android') {
      try {
        const health = await import('react-native-health-connect');
        const sdk = await health.getSdkStatus();
        healthConnectSdkStatus = sdkStatusLabel(sdk);
        try {
          const ok = await health.initialize();
          healthConnectInit = String(ok);
          if (ok) {
            try {
              const perms = await health.getGrantedPermissions();
              healthConnectPermissions =
                perms.length > 0
                  ? perms
                      .map((p) => ('recordType' in p ? `${p.accessType}:${p.recordType}` : String(p)))
                      .join(', ')
                  : 'NONE GRANTED (0 permissions)';
              const hasStepsRead = perms.some(
                (p) => 'recordType' in p && p.recordType === 'Steps' && p.accessType === 'read',
              );
              if (hasStepsRead && dayStartUtc !== 'n/a') {
                const timeRangeFilter = {
                  operator: 'between' as const,
                  startTime: dayStartUtc,
                  endTime: new Date().toISOString(),
                };
                try {
                  const agg = await health.aggregateRecord({
                    recordType: 'Steps',
                    timeRangeFilter,
                  });
                  healthConnectAggregate = `COUNT_TOTAL=${String(agg.COUNT_TOTAL)}, dataOrigins=${JSON.stringify(agg.dataOrigins ?? [])}`;
                } catch (e) {
                  healthConnectAggregate = `ERROR: ${errMsg(e)}`;
                  errors.push(`HC.aggregateRecord: ${errMsg(e)}`);
                }
                try {
                  const recs = await health.readRecords('Steps', { timeRangeFilter });
                  const latest = recs.records.at(-1);
                  healthConnectRecords = latest
                    ? `count=${recs.records.length}, latest=${latest.count} (${latest.metadata?.dataOrigin ?? 'unknown'})`
                    : `count=0 (no step records in Health Connect for ${localDate})`;
                } catch (e) {
                  healthConnectRecords = `ERROR: ${errMsg(e)}`;
                  errors.push(`HC.readRecords: ${errMsg(e)}`);
                }
              } else {
                healthConnectAggregate = 'skipped (read:Steps not granted)';
                healthConnectRecords = 'skipped (read:Steps not granted)';
              }
            } catch (e) {
              healthConnectPermissions = `ERROR: ${errMsg(e)}`;
              errors.push(`HC.getGrantedPermissions: ${errMsg(e)}`);
            }
          } else {
            healthConnectPermissions = 'skipped (init=false)';
            healthConnectAggregate = 'skipped (init=false)';
            healthConnectRecords = 'skipped (init=false)';
          }
        } catch (e) {
          healthConnectInit = `ERROR: ${errMsg(e)}`;
          healthConnectPermissions = 'skipped';
          healthConnectAggregate = 'skipped';
          healthConnectRecords = 'skipped';
          errors.push(`HC.initialize: ${errMsg(e)}`);
        }
      } catch (e) {
        healthConnectSdkStatus = `ERROR: ${errMsg(e)}`;
        healthConnectInit = 'skipped';
        healthConnectPermissions = 'skipped';
        healthConnectAggregate = 'skipped';
        healthConnectRecords = 'skipped';
        errors.push(`HC import/status: ${errMsg(e)}`);
      }
    }

    let authUserId = 'null';
    let supabaseRow = 'n/a';
    let supabaseError = 'none';
    try {
      const supabase = getSupabase();
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr) {
        supabaseError = `auth.getUser: ${authErr.message}`;
        errors.push(supabaseError);
      } else {
        authUserId = authData.user?.id ?? 'null';
        if (authData.user?.id) {
          const { data: row, error: rowErr } = await supabase
            .from('activity_days')
            .select('id,user_id,local_date,steps,distance_m,source,updated_at')
            .eq('user_id', authData.user.id)
            .eq('local_date', localDate)
            .maybeSingle();
          if (rowErr) {
            supabaseError = `select activity_days: ${rowErr.message}`;
            errors.push(supabaseError);
          } else {
            supabaseRow = row ? JSON.stringify(row) : `no row for ${localDate}`;
          }
        }
      }
    } catch (e) {
      supabaseError = errMsg(e);
      errors.push(`Supabase: ${supabaseError}`);
    }

    let sqliteRow = 'n/a';
    try {
      const targetUser = user?.id ?? 'guest-user';
      const db = await getDb();
      const local = await getActivityDay(db, targetUser, localDate);
      sqliteRow = local
        ? `steps=${local.steps}, source=${local.source}, updated=${local.updated_at}`
        : `no local row for ${localDate}`;
    } catch (e) {
      sqliteRow = `ERROR: ${errMsg(e)}`;
      errors.push(`SQLite: ${errMsg(e)}`);
    }

    setSnapshot({
      checkedAt: new Date().toISOString(),
      platform: Platform.OS,
      osVersion: String(Platform.Version),
      localDate,
      timeZone,
      dayStartUtc,
      dayEndUtc,
      authUserId,
      profileUserId: profile?.id ?? 'null',
      authMatchesProfile:
        authUserId !== 'null' && profile?.id ? String(authUserId === profile.id) : 'n/a',
      stepCounterAvailable,
      stepDetectorAvailable,
      activityRecognitionRuntime,
      pedometerPermission,
      healthConnectDisabledFlag,
      healthConnectRequestedFlag,
      healthConnectSdkStatus,
      healthConnectInit,
      healthConnectPermissions,
      healthConnectAggregate,
      healthConnectRecords,
      sqliteRow,
      supabaseRow,
      supabaseError,
      errors,
    });
    setRunning(false);
  }, [localDate, timeZone, user?.id, profile?.id]);

  useEffect(() => {
    void runDiagnostics();
    void startListener();
    return () => {
      stopListener();
    };
  }, [runDiagnostics, startListener, stopListener]);

  const handleRequestPedometer = async () => {
    try {
      await Pedometer.requestPermissionsAsync();
      await runDiagnostics();
      await startListener();
    } catch (e) {
      setListenerError(errMsg(e));
    }
  };

  const handleTestSync = async () => {
    setSyncError(null);
    setSyncStatus('Syncing...');
    try {
      await stepsHook.syncFromPlatform();
      setSyncStatus(`Completed at ${new Date().toISOString()}`);
      await runDiagnostics();
    } catch (e) {
      setSyncStatus('Failed');
      setSyncError(errMsg(e));
    }
  };

  const handleOpenHealthSettings = async () => {
    if (Platform.OS === 'android') {
      try {
        const health = await import('react-native-health-connect');
        health.openHealthConnectSettings();
        return;
      } catch {
        // Fallback to app settings below.
      }
    }
    await Linking.openSettings().catch(() => {});
  };

  const handleCopy = async () => {
    const report = {
      snapshot,
      liveListener: {
        state: listenerState,
        error: listenerError,
        rawDeltaSteps: rawSensorValue,
        eventCount,
        lastEventAt,
      },
      useSteps: {
        steps: stepsHook.steps,
        source: stepsHook.source,
        permissionStatus: stepsHook.permissionStatus,
        error: stepsHook.error,
      },
      syncTest: { syncStatus, syncError },
    };
    await Clipboard.setStringAsync(JSON.stringify(report, null, 2));
    setCopied(true);
  };

  return (
    <View style={styles.root} testID="screen-step-diagnostics">
      <View style={[styles.topBar, { paddingTop: Math.max(space.sm, insets.top + 6) }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}
        >
          <ChevronLeftIcon size={18} color={colors.textHi} />
        </Pressable>
        <Text variant="titleS" color="textHi" style={styles.headerTitle}>
          Step diagnostics
        </Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(space.xxl, insets.bottom + space.xl) },
        ]}
      >
        <View style={styles.card}>
          <Text variant="eyebrow" color="textLo">
            Sensors & listener
          </Text>
          <DiagRow
            label="TYPE_STEP_COUNTER available"
            value={snapshot?.stepCounterAvailable ?? 'checking...'}
            alert={snapshot?.stepCounterAvailable === 'false'}
          />
          <DiagRow
            label="TYPE_STEP_DETECTOR available"
            value={snapshot?.stepDetectorAvailable ?? 'checking...'}
          />
          <DiagRow
            label="Listener registration status"
            value={listenerState}
            alert={listenerState === 'error' || listenerState === 'denied' || listenerState === 'unavailable'}
          />
          <DiagRow
            label="Latest raw sensor value (delta since start)"
            value={rawSensorValue === null ? 'no events received yet' : String(rawSensorValue)}
          />
          <DiagRow
            label="Sensor events received"
            value={lastEventAt ? `${eventCount} (last: ${lastEventAt})` : '0'}
          />
          {listenerError ? <DiagRow label="Listener error" value={listenerError} alert /> : null}
        </View>

        <View style={styles.card}>
          <Text variant="eyebrow" color="textLo">
            Permissions
          </Text>
          <DiagRow
            label="ACTIVITY_RECOGNITION (runtime)"
            value={snapshot?.activityRecognitionRuntime ?? 'checking...'}
            alert={snapshot?.activityRecognitionRuntime.includes('NOT GRANTED')}
          />
          <DiagRow
            label="Pedometer permission"
            value={snapshot?.pedometerPermission ?? 'checking...'}
          />
          <DiagRow
            label="Health Connect SDK status"
            value={snapshot?.healthConnectSdkStatus ?? 'checking...'}
            alert={
              snapshot?.healthConnectSdkStatus.startsWith('1') ||
              snapshot?.healthConnectSdkStatus.startsWith('2') ||
              snapshot?.healthConnectSdkStatus.startsWith('ERROR')
            }
          />
          <DiagRow
            label="Health Connect init"
            value={snapshot?.healthConnectInit ?? 'checking...'}
          />
          <DiagRow
            label="Health Connect granted permissions"
            value={snapshot?.healthConnectPermissions ?? 'checking...'}
            alert={snapshot?.healthConnectPermissions.includes('NONE')}
          />
          <DiagRow
            label="Health Connect disabled / requested flags"
            value={`disabled=${snapshot?.healthConnectDisabledFlag ?? '?'}, requested=${snapshot?.healthConnectRequestedFlag ?? '?'}`}
          />
        </View>

        <View style={styles.card}>
          <Text variant="eyebrow" color="textLo">
            Daily steps & Health Connect raw
          </Text>
          <DiagRow
            label="Calculated daily steps (useSteps)"
            value={`${stepsHook.steps} (source=${stepsHook.source ?? 'none'}, perm=${stepsHook.permissionStatus})`}
          />
          <DiagRow
            label="Health Connect aggregateRecord('Steps')"
            value={snapshot?.healthConnectAggregate ?? 'checking...'}
          />
          <DiagRow
            label="Health Connect readRecords('Steps')"
            value={snapshot?.healthConnectRecords ?? 'checking...'}
          />
          <DiagRow label="Local SQLite row" value={snapshot?.sqliteRow ?? 'checking...'} />
          <DiagRow
            label="Date / TZ / UTC bounds"
            value={`${snapshot?.localDate ?? localDate} (${snapshot?.timeZone ?? timeZone})\n${snapshot?.dayStartUtc ?? '?'} -> ${snapshot?.dayEndUtc ?? '?'}`}
          />
        </View>

        <View style={styles.card}>
          <Text variant="eyebrow" color="textLo">
            Supabase save & user
          </Text>
          <DiagRow label="auth.getUser().id" value={snapshot?.authUserId ?? 'checking...'} />
          <DiagRow
            label="Matches profile.id"
            value={snapshot?.authMatchesProfile ?? 'checking...'}
            alert={snapshot?.authMatchesProfile === 'false'}
          />
          <DiagRow label="Supabase activity_days row" value={snapshot?.supabaseRow ?? 'checking...'} />
          <DiagRow
            label="Supabase error"
            value={snapshot?.supabaseError ?? 'none'}
            alert={snapshot != null && snapshot.supabaseError !== 'none'}
          />
          <DiagRow
            label="Manual sync test"
            value={syncError ? `${syncStatus}: ${syncError}` : syncStatus}
            alert={syncError != null}
          />
          <DiagRow
            label="useSteps error"
            value={stepsHook.error ?? 'none'}
            alert={stepsHook.error != null}
          />
        </View>

        {snapshot && snapshot.errors.length > 0 ? (
          <View style={styles.card}>
            <Text variant="eyebrow" color="danger">
              Captured errors
            </Text>
            {snapshot.errors.map((e, idx) => (
              <Text key={idx} variant="meta" color="danger" selectable>
                {e}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={styles.actions}>
          <PrimaryButton
            title={running ? 'Refreshing diagnostics...' : 'Refresh diagnostics'}
            onPress={() => void runDiagnostics()}
            disabled={running}
          />
          <SecondaryButton
            title={listenerState === 'registered' ? 'Stop sensor listener' : 'Start sensor listener'}
            onPress={() => {
              if (listenerState === 'registered') stopListener();
              else void startListener();
            }}
          />
          <SecondaryButton
            title="Request Pedometer permission"
            onPress={() => void handleRequestPedometer()}
          />
          <SecondaryButton
            title="Test syncFromPlatform()"
            onPress={() => void handleTestSync()}
          />
          <SecondaryButton
            title="Open Health Connect / App settings"
            onPress={() => void handleOpenHealthSettings()}
          />
          <SecondaryButton
            title={copied ? 'Copied report' : 'Copy diagnostic report'}
            onPress={() => void handleCopy()}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.sm,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  backBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fonts.bold,
  },
  spacer: {
    width: layout.minTouchTarget,
  },
  content: {
    padding: layout.screenPaddingX,
    gap: space.md,
  },
  card: {
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.md,
    gap: space.sm,
  },
  row: {
    gap: 2,
  },
  rowLabel: {
    fontFamily: fonts.semibold,
  },
  rowValue: {
    fontFamily: fonts.medium,
    fontVariant: ['tabular-nums'],
  },
  actions: {
    gap: space.sm,
  },
});
