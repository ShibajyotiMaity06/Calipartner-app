import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { calculateProgramPriceMinor, formatMinorCurrency } from '@calipartner/core';
import {
  Badge,
  Card,
  CheckIcon,
  ChevronLeftIcon,
  Chip,
  PrimaryButton,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';
import type {
  WorkoutCommerceCatalog,
  WorkoutProgramWithUnlock,
} from '@/services/workoutCommerceService';
import { ProgramGridGraphic } from './ProgramGridGraphic';

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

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

  const ctaLabel = program.unlocked
    ? hasEnrollment
      ? t('workoutsV1.programContinueCta')
      : t('workoutsV1.programStartCta')
    : canClaimFree
      ? t('workoutsV1.claimFreeWithPro')
      : t('workoutsV1.unlockForPrice', { price: formattedPrice });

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
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <Card variant="highlight" style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <ProgramGridGraphic cells={program.accent_grid} size="md" />
              <View style={styles.heroMetaCol}>
                <Text variant="eyebrow" color="textLo">
                  {t('workoutsV1.programDetailEyebrow')}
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
            </View>

            <Text variant="title" color="textHi" testID="program-detail-title">
              {program.title}
            </Text>

            {program.tagline ? (
              <Text variant="body" color="textMid">
                {program.tagline}
              </Text>
            ) : null}

            <View style={styles.chipsWrap}>
              <Chip label={`${program.weeks_count} weeks`} selected />
              <Chip label={`${program.days_per_week} days / wk`} selected={false} />
              {program.level ? <Chip label={program.level} selected={false} /> : null}
            </View>
          </Card>

          {program.nutrition_note ? (
            <Card style={styles.sectionCard}>
              <Text variant="eyebrow" color="textLo">
                {t('workoutsV1.programNutritionTitle')}
              </Text>
              <Text variant="body" color="textMid">
                {program.nutrition_note}
              </Text>
            </Card>
          ) : null}

          {program.equipment_options && program.equipment_options.length > 0 ? (
            <View style={styles.sectionBlock}>
              <Text variant="eyebrow" color="textLo">
                {t('workoutsV1.programEquipmentTitle')}
              </Text>
              <View style={styles.chipsWrap}>
                {program.equipment_options.map((eq) => (
                  <Chip key={eq} label={eq} selected={false} />
                ))}
              </View>
            </View>
          ) : null}

          {program.weekly_schedule && program.weekly_schedule.length > 0 ? (
            <Card style={styles.sectionCard}>
              <Text variant="eyebrow" color="textLo">
                {t('workoutsV1.programScheduleTitle')}
              </Text>
              <View style={styles.scheduleList}>
                {program.weekly_schedule.map((slot, idx) => (
                  <View key={`${idx}-${slot}`} style={styles.scheduleRow}>
                    <Text variant="label" color="textLo" style={styles.dayCol} tabular>
                      {WEEKDAY_SHORT[idx] ?? `Day ${idx + 1}`}
                    </Text>
                    <Text
                      variant="body"
                      color={/^rest\b/i.test(slot) ? 'textLo' : 'textHi'}
                      style={styles.flexOne}
                    >
                      {slot}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          {program.phases && program.phases.length > 0 ? (
            <View style={styles.sectionBlock} testID="program-detail-phases">
              <Text variant="eyebrow" color="textLo">
                {t('workoutsV1.programPhasesTitle')}
              </Text>
              {program.phases.map((phase) => (
                <Card key={`${phase.name}-${phase.weeks}`} style={styles.phaseCard}>
                  <View style={styles.phaseHeader}>
                    <Text variant="titleM" color="textHi" style={styles.flexOne}>
                      {phase.name}
                    </Text>
                    <Badge variant="outlinePro" label={`Weeks ${phase.weeks}`} mini />
                  </View>
                  <Text variant="body" color="textMid">
                    {phase.focus}
                  </Text>
                  <View style={styles.ruleBox}>
                    <Text variant="micro" color="apricot">
                      {phase.progression_rule}
                    </Text>
                  </View>
                  <View style={styles.templatesList}>
                    {phase.day_templates.map((tpl) => (
                      <View key={tpl.day_label} style={styles.templateRow}>
                        <Text variant="rowTitle" color="textHi" style={styles.flexOne}>
                          {tpl.day_label}
                        </Text>
                        <Text variant="meta" color="textLo" tabular>
                          {`${tpl.exercises.length} moves · ${tpl.duration_min} min`}
                        </Text>
                      </View>
                    ))}
                  </View>
                </Card>
              ))}
            </View>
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
  headerSpacer: {
    width: layout.minTouchTarget,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xl,
    gap: space.lg,
  },
  heroCard: {
    padding: space.lg,
    gap: space.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  heroMetaCol: {
    alignItems: 'flex-end',
    gap: space.xs,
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
  sectionBlock: {
    gap: space.sm,
  },
  sectionCard: {
    padding: space.lg,
    gap: space.md,
  },
  scheduleList: {
    gap: space.xs,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space.xs,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  dayCol: {
    width: 48,
  },
  flexOne: {
    flex: 1,
  },
  phaseCard: {
    padding: space.lg,
    gap: space.sm,
  },
  phaseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  ruleBox: {
    backgroundColor: colors.s2,
    borderRadius: radius.control,
    padding: space.md,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  templatesList: {
    gap: space.xs,
    marginTop: space.xs,
  },
  templateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  footerDock: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.md,
    paddingBottom: layout.ctaBottomMin,
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
    backgroundColor: colors.bg0,
  },
});
