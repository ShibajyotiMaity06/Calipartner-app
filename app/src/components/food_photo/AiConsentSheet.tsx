import { Button } from '@calipartner/ui';
import { Text } from '@calipartner/ui';
import React from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '@/i18n';
import { fontSize, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

export interface AiConsentSheetProps {
  visible: boolean;
  onAccept: () => void | Promise<void>;
  onDecline: () => void;
  loading?: boolean;
  mode?: 'photo' | 'note' | 'text';
}

export function AiConsentSheet({
  visible,
  onAccept,
  onDecline,
  loading = false,
  mode = 'photo',
}: AiConsentSheetProps) {
  const { colors } = useTheme();
  const titleKey =
    mode === 'note'
      ? 'foodLog.photo.consentNoteTitle'
      : mode === 'text'
        ? 'foodLog.photo.consentTextTitle'
        : 'foodLog.photo.consentTitle';
  const subtitleKey =
    mode === 'note'
      ? 'foodLog.photo.consentNoteSubtitle'
      : mode === 'text'
        ? 'foodLog.photo.consentTextSubtitle'
        : 'foodLog.photo.consentSubtitle';
  const bullet1Key =
    mode === 'note'
      ? 'foodLog.photo.consentNoteBullet1'
      : mode === 'text'
        ? 'foodLog.photo.consentTextBullet1'
        : 'foodLog.photo.consentBullet1';
  const bullet2Key =
    mode === 'note'
      ? 'foodLog.photo.consentNoteBullet2'
      : mode === 'text'
        ? 'foodLog.photo.consentTextBullet2'
        : 'foodLog.photo.consentBullet2';

  return (
    <Modal
      testID="modal-ai-consent-sheet"
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDecline}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.container,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {/* Header Icon */}
          <View style={[styles.iconWrap, { backgroundColor: colors.cardHighlight }]}>
            <Ionicons name="information-circle-outline" size={32} color={colors.accent} />
          </View>

          <Text style={[styles.title, { color: colors.text }]}>{t(titleKey)}</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>{t(subtitleKey)}</Text>

          {/* Itemized Privacy Guarantees */}
          <View style={styles.bulletsWrap}>
            <View style={styles.bulletRow}>
              <View style={[styles.bulletIcon, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons
                  name={mode === 'photo' ? 'eye-outline' : 'document-text-outline'}
                  size={18}
                  color={colors.accent}
                />
              </View>
              <Text style={[styles.bulletText, { color: colors.text }]}>{t(bullet1Key)}</Text>
            </View>

            <View style={styles.bulletRow}>
              <View style={[styles.bulletIcon, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="trash-bin-outline" size={18} color={colors.accent} />
              </View>
              <Text style={[styles.bulletText, { color: colors.text }]}>{t(bullet2Key)}</Text>
            </View>

            <View style={styles.bulletRow}>
              <View style={[styles.bulletIcon, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="shield-checkmark-outline" size={18} color={colors.accent} />
              </View>
              <Text style={[styles.bulletText, { color: colors.text }]}>
                {t('foodLog.photo.consentBullet3')}
              </Text>
            </View>
          </View>

          {/* Actions */}
          <View style={styles.actionsWrap}>
            <Pressable
              testID="btn-accept-ai-consent"
              accessibilityRole="button"
              accessibilityLabel={t('foodLog.photo.acceptConsent')}
              disabled={loading}
              onPress={onAccept}
              style={[
                styles.primaryBtn,
                { backgroundColor: colors.accent, opacity: loading ? 0.7 : 1 },
              ]}
            >
              {loading ? (
                <ActivityIndicator color={colors.onAccent} size="small" />
              ) : (
                <Text style={[styles.primaryBtnText, { color: colors.onAccent }]}>
                  {t('foodLog.photo.acceptConsent')}
                </Text>
              )}
            </Pressable>

            <Button
              variant="cancel"
              fullWidth={false}
              label={t('foodLog.photo.declineConsent')}
              testID="btn-decline-ai-consent"
              accessibilityRole="button"
              accessibilityLabel={t('foodLog.photo.declineConsent')}
              disabled={loading}
              onPress={onDecline}
              style={styles.secondaryBtn}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  container: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    gap: spacing.sm,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: fontSize.sm,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  bulletsWrap: {
    width: '100%',
    gap: spacing.sm,
    marginVertical: spacing.xs,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  bulletIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  bulletText: {
    flex: 1,
    fontSize: fontSize.xs,
    lineHeight: 18,
  },
  actionsWrap: {
    width: '100%',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  primaryBtn: {
    width: '100%',
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  secondaryBtn: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
});
