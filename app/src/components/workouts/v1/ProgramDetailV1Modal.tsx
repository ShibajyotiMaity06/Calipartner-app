import React from 'react';
import { Modal, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { calculateProgramPriceMinor, formatMinorCurrency } from '@calipartner/core';
import {
  Badge,
  Card,
  CheckIcon,
  ChevronLeftIcon,
  Chip,
  PrimaryButton,
  ShareUploadIcon,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';
import type {
  WorkoutCommerceCatalog,
  WorkoutProgramWithUnlock,
} from '@/services/workoutCommerceService';
import { ProgramGridGraphic } from './ProgramGridGraphic';

export interface ProgramDetailV1ModalProps {
  visible: boolean;
  program: WorkoutProgramWithUnlock | null;
  hasEnrollment: boolean;
  catalog: WorkoutCommerceCatalog | null;
  isPro: boolean;
  freeProgramAvailable: boolean;
  busy?: boolean;
  onUnlock: () => void;
  onStartOrContinue: () => void;
  onClose: () => void;
}

function splitHeadlineAccent(title: string): { lead: string; accent: string | null } {
  const parts = title.trim().split(/\s+/);
  if (parts.length < 2) return { lead: title, accent: null };
  const accent = parts.pop() ?? null;
  return { lead: `${parts.join(' ')} `, accent };
}

export function ProgramDetailV1Modal({
  visible,
  program,
  hasEnrollment,
  catalog,
  isPro,
  freeProgramAvailable,
  busy = false,
  onUnlock,
  onStartOrContinue,
  onClose,
}: ProgramDetailV1ModalProps): React.JSX.Element | null {
  useBrowserModalBack(visible && Boolean(program), onClose);
  if (!program) return null;

  const currency = catalog?.currency ?? 'INR';
  const catalogProgram = catalog?.programs.find((p) => p.id === program.id);
  const baseMinor =
    catalogProgram?.base_amount ?? (currency === 'INR' ? program.price_inr : program.price_usd);
  const effectiveMinor =
    catalogProgram?.amount ??
    calculateProgramPriceMinor(
      baseMinor,
      isPro,
      program.pro_discount_pct,
      isPro && freeProgramAvailable,
    );
  const canClaimFree = isPro && (catalog?.free_program_available ?? freeProgramAvailable);
  const formattedPrice = formatMinorCurrency(effectiveMinor, currency);
  const { lead, accent } = splitHeadlineAccent(program.title);

  const ctaLabel = program.unlocked
    ? hasEnrollment
      ? t('workoutsV1.programContinueCta')
      : t('workoutsV1.programStartCta')
    : t('workoutsV1.programUnlockCta');

  const handleShare = async () => {
    const shareMsg = `${program.title} · ${program.weeks_count} weeks · ${program.total_workouts} workouts`;
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(shareMsg).catch(() => undefined);
      return;
    }
    await Share.share({ message: shareMsg }).catch(() => undefined);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} testID="screen-program-detail-v1">
        <View style={styles.headerRow}>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
            testID="program-detail-back-btn"
          >
            <ChevronLeftIcon size={20} color={colors.textHi} />
          </Pressable>

          <Text variant="rowTitle" color="textHi" accessibilityRole="header">
            {program.category}
          </Text>

          <Pressable
            onPress={() => void handleShare()}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('feed.share')}
            style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
            testID="program-detail-share-btn"
          >
            <ShareUploadIcon size={18} color={colors.textHi} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <Card variant="highlight" style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroTitleCol}>
                <Text variant="eyebrow" color="textLo">
                  {t('workoutsV1.weeksBadge', { count: program.weeks_count })}
                </Text>
                <Text variant="title" color="textHi" testID="program-detail-title">
                  {lead}
                  {accent ? (
                    <Text variant="title" italic color="apricot">
                      {accent}
                    </Text>
                  ) : null}
                </Text>
              </View>
              <ProgramGridGraphic cells={program.accent_grid} size="md" />
            </View>

            <View style={styles.heroMetaRow}>
              <Text variant="body" color="textMid" style={styles.flexOne}>
                {program.category}
              </Text>
              {program.unlocked ? (
                <View style={styles.unlockedPill}>
                  <CheckIcon size={12} color={colors.apricot} strokeWidth={2.4} />
                  <Text variant="micro" color="apricot">
                    {t('workoutsV1.unlockedLabel')}
                  </Text>
                </View>
              ) : canClaimFree ? (
                <Badge variant="pro" label={t('youV1.freeProgramAvailable')} mini />
              ) : (
                <Text variant="numM" color="apricot" tabular testID="program-detail-price">
                  {formattedPrice}
                </Text>
              )}
            </View>
          </Card>
          <View style={styles.chipsWrap}>
            <Chip
              label={t('workoutsV1.daysPerWeekShort', { count: program.days_per_week })}
              selected={false}
            />
            <Chip
              label={t('workoutsV1.programUnlockedWorkoutsPill', {
                workouts: program.total_workouts,
              })}
              selected={false}
            />
          </View>
          {!program.unlocked ? (
            <Text variant="body" color="textMid" testID="program-detail-locked">
              {t('workoutsV1.purchaseHint')}
            </Text>
          ) : null}
        </ScrollView>

        <View style={styles.footerDock}>
          <PrimaryButton
            title={ctaLabel}
            showArrow
            loading={busy}
            disabled={busy}
            onPress={program.unlocked ? onStartOrContinue : onUnlock}
            testID="program-detail-primary-cta"
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.md,
  },
  circleBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xxl,
    gap: space.lg,
  },
  flexOne: { flex: 1 },
  heroCard: {
    padding: space.lg,
    gap: space.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.md,
  },
  heroTitleCol: {
    flex: 1,
    gap: space.xs,
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  unlockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  footerDock: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.md,
    paddingBottom: space.xl,
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
    backgroundColor: colors.bg0,
  },
});
