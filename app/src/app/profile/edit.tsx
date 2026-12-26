import { Switch } from '@calipartner/ui/v1';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Text, type as inputTypography } from '@calipartner/ui';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import type { Units } from '@calipartner/core';
import { useAuth } from '@/contexts/AuthContext';
import { useUsername } from '@/hooks/useUsername';
import { t } from '@/i18n';
import { fontSize, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

export default function ProfileEditScreen() {
  const { profile, isLoading, refreshProfile } = useAuth();
  const router = useRouter();
  if (!profile) {
    return (
      <SafeAreaView style={styles.scrollContent}>
        <Button
          label={t('common.back')}
          variant="secondary"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/me'))}
        />
        {isLoading ? (
          <Text variant="body" color="textLo">
            {t('common.loading')}
          </Text>
        ) : (
          <>
            <Text accessibilityRole="alert">{t('profileEdit.profileError')}</Text>
            <Button
              label={t('common.retry')}
              onPress={refreshProfile}
              testID="profile-edit-retry"
            />
          </>
        )}
      </SafeAreaView>
    );
  }
  return <ProfileEditForm key={profile.id} profile={profile} />;
}

function ProfileEditForm({
  profile,
}: {
  profile: NonNullable<ReturnType<typeof useAuth>['profile']>;
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const { updateProfile, changeUsername } = useAuth();
  const { status: usernameStatus, checkAvailability } = useUsername();

  const [nickname, setNickname] = useState(profile.nickname ?? '');
  const [heightCm, setHeightCm] = useState(String(profile.height_cm ?? ''));
  const [units, setUnits] = useState<Units>(profile.units ?? 'metric');
  const [discoverable, setDiscoverable] = useState(profile.discoverable ?? true);
  const [newUsername, setNewUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!newUsername || newUsername.trim().length < 3) return;
    const timer = setTimeout(() => {
      checkAvailability(newUsername);
    }, 400);
    return () => clearTimeout(timer);
  }, [newUsername, checkAvailability]);

  const handleSaveProfile = async () => {
    setErrorMessage(null);
    setFeedbackMessage(null);

    if (!nickname.trim()) {
      setErrorMessage(t('setup.nicknameRequired'));
      return;
    }
    const heightNum = Number(heightCm.trim().replace(',', '.'));
    if (!Number.isFinite(heightNum) || heightNum < 50 || heightNum > 300) {
      setErrorMessage(t('profileEdit.heightError'));
      return;
    }

    setLoading(true);
    const { error } = await updateProfile({
      nickname: nickname.trim(),
      height_cm: heightNum,
      units,
      discoverable,
    });
    setLoading(false);

    if (error) {
      setErrorMessage(t('profileEdit.saveError'));
    } else {
      setFeedbackMessage(t('profileEdit.saveSuccess'));
    }
  };

  const handleChangeUsername = async () => {
    if (!newUsername.trim()) return;
    setErrorMessage(null);
    setFeedbackMessage(null);

    setLoading(true);
    if (!(await checkAvailability(newUsername))) {
      setLoading(false);
      return;
    }
    const { error } = await changeUsername(newUsername.trim());
    setLoading(false);

    if (error) {
      setErrorMessage(t('profileEdit.saveError'));
    } else {
      setNewUsername('');
      setFeedbackMessage(t('profileEdit.saveSuccess'));
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Button
              variant="secondary"
              fullWidth={false}
              label={t('common.back')}
              testID="btn-back"
              style={styles.backButton}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/me'))}
            />
            <Text variant="title1" accessibilityRole="header">
              {t('profileEdit.title')}
            </Text>
          </View>

          {feedbackMessage && (
            <View
              style={[
                styles.feedbackBox,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text
                accessibilityLiveRegion="polite"
                style={{ color: colors.text, fontSize: fontSize.sm }}
              >
                {feedbackMessage}
              </Text>
            </View>
          )}

          {errorMessage && (
            <View
              style={[
                styles.errorBox,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text
                accessibilityRole="alert"
                style={{ color: colors.danger, fontSize: fontSize.sm }}
              >
                {errorMessage}
              </Text>
            </View>
          )}

          {/* Current profile info */}
          <View
            style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Text style={[styles.label, { color: colors.textMuted }]}>
              {t('profileEdit.currentUsername')}
            </Text>
            <Text
              style={{
                color: colors.text,
                fontSize: fontSize.lg,
                fontWeight: '600',
                marginBottom: spacing.md,
              }}
            >
              @{profile.username ?? '—'}
            </Text>

            <Text style={[styles.label, { color: colors.textMuted }]}>
              {t('profileEdit.nicknameLabel')}
            </Text>
            <TextInput
              testID="input-edit-nickname"
              editable={!loading}
              accessibilityLabel={t('profileEdit.nicknameLabel')}
              style={[
                [
                  styles.input,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                  },
                ],
                { fontFamily: inputTypography.body.fontFamily },
              ]}
              value={nickname}
              onChangeText={setNickname}
            />

            <Text style={[styles.label, { color: colors.textMuted }]}>
              {t('profileSetup.heightLabel')}
            </Text>
            <TextInput
              testID="input-edit-height"
              editable={!loading}
              accessibilityLabel={t('profileSetup.heightLabel')}
              style={[
                [
                  styles.input,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                  },
                ],
                { fontFamily: inputTypography.body.fontFamily },
              ]}
              keyboardType="decimal-pad"
              value={heightCm}
              onChangeText={setHeightCm}
            />

            {/* Units */}
            <Text style={[styles.label, { color: colors.textMuted }]}>
              {t('profileEdit.unitsLabel')}
            </Text>
            <View style={styles.segmentedRow}>
              {(['metric', 'imperial'] as const).map((u) => (
                <Button
                  variant="secondary"
                  fullWidth={false}
                  label={t(`profileSetup.${u}`)}
                  key={u}
                  testID={`btn-edit-units-${u}`}
                  style={styles.segmentButton}
                  accessibilityState={{ selected: units === u }}
                  disabled={loading}
                  onPress={() => setUnits(u)}
                />
              ))}
            </View>

            {/* Discoverable toggle */}
            <View style={[styles.switchRow, { marginTop: spacing.md }]}>
              <View style={{ flex: 1, paddingRight: spacing.md }}>
                <Text style={{ color: colors.text, fontSize: fontSize.sm, fontWeight: '500' }}>
                  {t('profileEdit.discoverableLabel')}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>
                  {t('profileEdit.discoverableDescription')}
                </Text>
              </View>
              <Switch
                disabled={loading}
                testID="switch-discoverable"
                accessibilityLabel={t('profileEdit.discoverableLabel')}
                value={discoverable}
                onValueChange={setDiscoverable}
              />
            </View>

            <Button
              label={t('common.save')}
              loading={loading}
              style={{ marginTop: spacing.md }}
              onPress={handleSaveProfile}
              testID="btn-save-profile"
            />
          </View>

          {/* Change Username Card */}
          <View
            style={[
              styles.card,
              {
                borderColor: colors.border,
                backgroundColor: colors.surface,
                marginTop: spacing.lg,
              },
            ]}
          >
            <Text style={{ color: colors.text, fontSize: fontSize.lg, fontWeight: '600' }}>
              {t('profileEdit.changeUsernameLabel')}
            </Text>
            <Text
              style={{ color: colors.textMuted, fontSize: fontSize.sm, marginVertical: spacing.xs }}
            >
              {t('profileEdit.changeUsernameNotice')}
            </Text>

            <TextInput
              testID="input-change-username"
              editable={!loading}
              accessibilityLabel={t('profileSetup.usernameLabel')}
              style={[
                [
                  styles.input,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    marginTop: spacing.sm,
                  },
                ],
                { fontFamily: inputTypography.body.fontFamily },
              ]}
              placeholder={t('profileSetup.usernamePlaceholder')}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              value={newUsername}
              onChangeText={setNewUsername}
            />

            {newUsername.trim().length >= 3 && (
              <Text
                style={{ color: colors.textMuted, fontSize: fontSize.sm, marginBottom: spacing.sm }}
              >
                {usernameStatus === 'checking'
                  ? t('profileSetup.checkingAvailability')
                  : usernameStatus === 'available'
                    ? t('profileEdit.usernameAvailable')
                    : usernameStatus === 'taken'
                      ? t('profileSetup.usernameTaken')
                      : usernameStatus === 'invalid'
                        ? t('profileSetup.usernameInvalid')
                        : usernameStatus === 'reserved'
                          ? t('profileSetup.usernameReserved')
                          : usernameStatus === 'held'
                            ? t('profileSetup.usernameHeld')
                            : usernameStatus === 'error'
                              ? t('profileEdit.usernameCheckError')
                              : ''}
              </Text>
            )}

            <Button
              variant="secondary"
              fullWidth={false}
              label={t('profileEdit.updateUsername')}
              testID="btn-change-username"
              style={[styles.secondaryButton, { borderColor: colors.border }]}
              onPress={handleChangeUsername}
              disabled={loading || newUsername.trim().length < 3 || usernameStatus === 'checking'}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
  },
  header: {
    marginBottom: spacing.lg,
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: '500',
    marginBottom: spacing.xs,
  },
  backButton: {
    marginBottom: spacing.xs,
  },
  feedbackBox: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  errorBox: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  card: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  input: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: fontSize.md,
    marginBottom: spacing.md,
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  segmentButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  secondaryButton: {
    borderWidth: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
});
