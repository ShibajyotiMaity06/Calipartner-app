import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Pedometer } from 'expo-sensors';
import {
  BrandRingMark,
  Card,
  DumbbellIcon,
  HeartIcon,
  PulseIcon,
  ScaleIcon,
  ScreenTitle,
  SwitchRow,
  Text,
  borders,
  colors,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

interface HealthSyncStepProps {
  options: {
    steps: boolean;
    weight: boolean;
    workouts: boolean;
  };
  onChangeOption: (key: 'steps' | 'weight' | 'workouts', value: boolean) => void;
}

export function HealthSyncStep({ options, onChangeOption }: HealthSyncStepProps) {
  const isWeb = Platform.OS === 'web';
  const isIos = Platform.OS === 'ios';
  const isAndroid = Platform.OS === 'android';
  const subtitleKey = isWeb
    ? 'onboardingV1.healthSubtitleWeb'
    : isIos
      ? 'onboardingV1.healthSubtitleIos'
      : 'onboardingV1.healthSubtitleAndroid';

  const [activityStatus, setActivityStatus] = useState<'checking' | 'granted' | 'needed' | 'unavailable'>(
    isWeb ? 'unavailable' : 'checking',
  );
  const [hcStatus, setHcStatus] = useState<
    'checking' | 'available' | 'granted' | 'not_installed' | 'update_required' | 'unavailable'
  >(isAndroid ? 'checking' : isIos ? 'available' : 'unavailable');

  useEffect(() => {
    if (isWeb) return;
    let active = true;
    void Pedometer.getPermissionsAsync()
      .then((perm) => {
        if (!active) return;
        setActivityStatus(perm.granted ? 'granted' : 'needed');
      })
      .catch(() => {
        if (active) setActivityStatus('unavailable');
      });

    if (isAndroid) {
      void (async () => {
        try {
          const health = await import('react-native-health-connect');
          const sdk = await health.getSdkStatus();
          if (!active) return;
          if (sdk === 1) {
            setHcStatus('not_installed');
            return;
          }
          if (sdk === 2) {
            setHcStatus('update_required');
            return;
          }
          if (await health.initialize()) {
            const perms = await health.getGrantedPermissions().catch(() => []);
            const hasSteps = perms.some(
              (p) => 'recordType' in p && p.recordType === 'Steps' && p.accessType === 'read',
            );
            if (active) setHcStatus(hasSteps ? 'granted' : 'available');
          } else if (active) {
            setHcStatus('unavailable');
          }
        } catch {
          if (active) setHcStatus('unavailable');
        }
      })();
    }
    return () => {
      active = false;
    };
  }, [isWeb, isAndroid]);

  return (
    <View style={styles.root} testID="health-sync-step">
      <ScreenTitle
        eyebrow={t('onboardingV1.healthEyebrow')}
        title={t('onboardingV1.healthTitle')}
        accentWord={t('onboardingV1.healthAccent')}
        subtitle={t(subtitleKey)}
        spacingBottom={space.xl}
        testID="onboarding-title"
      />

      <View style={styles.bridgeRow} accessible={false}>
        <View style={styles.bridgeTile}>
          <HeartIcon size={24} color={colors.textMid} />
        </View>
        <View style={styles.dotsRow}>
          <View style={[styles.dot, styles.dotMuted]} />
          <View style={[styles.dot, styles.dotMid]} />
          <View style={[styles.dot, styles.dotActive]} />
        </View>
        <View style={styles.bridgeTile}>
          <BrandRingMark size={24} />
        </View>
      </View>

      {isWeb ? (
        <Card variant="default" style={styles.webCard} testID="health-sync-web-card">
          <Text variant="rowTitle" color="textHi" style={styles.webTitle}>
            {t('onboardingV1.healthWebTitle')}
          </Text>
          <Text variant="body" color="textMid">
            {t('onboardingV1.healthWebBody')}
          </Text>
        </Card>
      ) : (
        <>
          <Card variant="default" style={styles.switchCard} testID="health-sync-options-card">
            <SwitchRow
              title={t('onboardingV1.healthStepsTitle')}
              meta={t('onboardingV1.healthStepsDesc')}
              icon={<PulseIcon size={20} color={colors.textMid} />}
              value={options.steps}
              onValueChange={(value) => onChangeOption('steps', value)}
              testID="health-sync-switch-steps"
            />
            <SwitchRow
              title={t('onboardingV1.healthWeightTitle')}
              meta={t('onboardingV1.healthWeightDesc')}
              icon={<ScaleIcon size={20} color={colors.textMid} />}
              value={options.weight}
              onValueChange={(value) => onChangeOption('weight', value)}
              testID="health-sync-switch-weight"
            />
            <SwitchRow
              title={t('onboardingV1.healthWorkoutsTitle')}
              meta={t('onboardingV1.healthWorkoutsDesc')}
              icon={<DumbbellIcon size={20} color={colors.textMid} />}
              value={options.workouts}
              onValueChange={(value) => onChangeOption('workouts', value)}
              showDivider={false}
              testID="health-sync-switch-workouts"
            />
          </Card>

          <Card variant="default" style={styles.permCard} testID="health-sync-permissions-card">
            <Text variant="eyebrow" color="textLo">
              {isAndroid ? 'Android permissions requested next' : 'Permissions requested next'}
            </Text>
            <View style={styles.permRow}>
              <View style={styles.permText}>
                <Text variant="label" color="textHi">
                  {isAndroid ? '1. Physical Activity' : '1. Motion & Fitness'}
                </Text>
                <Text variant="meta" color="textLo">
                  Allows live walking step detection during workouts and activity tracking.
                </Text>
              </View>
              <Text variant="micro" color={activityStatus === 'granted' ? 'apricot' : 'textLo'}>
                {activityStatus === 'granted'
                  ? 'Allowed'
                  : activityStatus === 'checking'
                    ? 'Checking'
                    : activityStatus === 'unavailable'
                      ? 'Unavailable'
                      : 'Will ask'}
              </Text>
            </View>
            <View style={[styles.permRow, styles.permDivider]}>
              <View style={styles.permText}>
                <Text variant="label" color="textHi">
                  {isAndroid ? '2. Health Connect' : '2. Apple Health'}
                </Text>
                <Text variant="meta" color="textLo">
                  {hcStatus === 'not_installed'
                    ? 'Health Connect is not installed on this device yet. You can install it later and connect in Settings.'
                    : hcStatus === 'update_required'
                      ? 'Health Connect needs an update. You can update it later and connect in Settings.'
                      : 'Syncs daily steps and distance automatically, including steps from Google Fit or watches.'}
                </Text>
              </View>
              <Text variant="micro" color={hcStatus === 'granted' ? 'apricot' : 'textLo'}>
                {hcStatus === 'granted'
                  ? 'Allowed'
                  : hcStatus === 'checking'
                    ? 'Checking'
                    : hcStatus === 'not_installed'
                      ? 'Not installed'
                      : hcStatus === 'update_required'
                        ? 'Update needed'
                        : hcStatus === 'unavailable'
                          ? 'Unavailable'
                          : 'Will ask'}
              </Text>
            </View>
          </Card>

          <Text variant="meta" color="textLo" style={styles.note}>
            {t('onboardingV1.healthFooterNote')}
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  bridgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    marginBottom: space.xl,
  },
  bridgeTile: {
    width: 60,
    height: 60,
    borderRadius: radius.input,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: radius.full,
  },
  dotMuted: {
    backgroundColor: colors.textOff,
  },
  dotMid: {
    backgroundColor: colors.textLo,
  },
  dotActive: {
    backgroundColor: colors.apricot,
  },
  switchCard: {
    paddingVertical: space.xs,
    paddingHorizontal: space.lg,
  },
  webCard: {
    padding: space.xl,
    gap: space.sm,
  },
  webTitle: {
    fontSize: 16,
    lineHeight: 22,
  },
  note: {
    marginTop: space.md,
  },
  permCard: {
    marginTop: space.md,
    padding: space.lg,
    gap: space.sm,
  },
  permRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.md,
  },
  permDivider: {
    paddingTop: space.sm,
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
  },
  permText: {
    flex: 1,
    gap: 2,
  },
});
