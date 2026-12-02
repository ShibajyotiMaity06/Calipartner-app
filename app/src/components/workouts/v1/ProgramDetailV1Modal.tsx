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

function splitHeadlineAccent(title: string): { lead: string; accent: string | null } {
  const parts = title.trim().split(/\s+/);
  if (parts.length < 2) return { lead: title, accent: null };
  const accent = parts.pop() ?? null;
  return { lead: `${parts.join(' ')} `, accent };
}

function formatDurationRange(program: WorkoutProgramWithUnlock): string {
  const mins =
    program.phases?.flatMap((phase) => phase.day_templates.map((d) => d.duration_min)) ?? [];
  const valid = mins.filter((m) => m > 0);
  if (valid.length === 0) return '30–40 min';
  const minVal = Math.min(...valid);
  const maxVal = Math.max(...valid);
  return minVal === maxVal ? `${minVal} min` : `${minVal}–${maxVal} min`;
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
  const { lead, accent } = splitHeadlineAccent(program.title);
  const durationRange = formatDurationRange(program);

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
                  {`${program.weeks_count}-WEEK PROGRAM`}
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
              <Text variant="meta" color="textMid" style={styles.flexOne}>
                {[
                  program.category,
                  program.equipment_options?.slice(0, 2).join(' · ') || 'Home or gym',
                  program.level || 'Intermediate',
                ].join(' · ')}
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

            {program.tagline ? (
              <Text variant="body" color="textMid">
                {program.tagline}
              </Text>
            ) : null}
          </Card>

          <View style={styles.chipsWrap}>
            <Chip label={`${program.days_per_week} days a week`} selected={false} />
            <Chip label={durationRange} selected={false} />
            <Chip label={`${program.total_workouts} workouts`} selected={false} />
          </View>

          {program.phases && program.phases.length > 0 ? (
            <View style={styles.sectionBlock} testID="program-detail-phases">
              <Text variant="eyebrow" color="textLo">
                {t('workoutsV1.programDetailHowBuilt')}
              </Text>

              <View style={styles.phaseBarsRow}>
                {program.phases.map((phase, idx) => (
                  <View key={`${phase.name}-${phase.weeks}`} style={styles.phaseBarCol}>
                    <View
                      style={[
                        styles.phaseBarSegment,
                        idx === 0
                          ? styles.phaseSeg1
                          : idx === 1
                            ? styles.phaseSeg2
                            : styles.phaseSeg3,
                      ]}
                    />
                    <Text variant="micro" color="textMid" numberOfLines={1}>
                      {phase.name}
                    </Text>
                  </View>
                ))}
              </View>

              <Text variant="micro" color="textLo">
                {t('workoutsV1.programDetailResultsNote')}
              </Text>

              {program.phases.map((phase) => (
                <Card key={`${phase.name}-${phase.weeks}`} style={styles.phaseCard}>
                  <View style={styles.phaseHeader}>
                    <Text variant="titleS" color="textHi" style={styles.flexOne}>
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

          <View style={styles.sectionBlock}>
            <Text variant="eyebrow" color="textLo">
              {t('workoutsV1.programDetailWhatsInside')}
            </Text>
            <View style={styles.insideBullets}>
              {[
                t('workoutsV1.programDetailInside1', {
                  workouts: program.total_workouts,
                  weeks: program.weeks_count,
                }),
                t('workoutsV1.programDetailInside2'),
                t('workoutsV1.programDetailInside3'),
              ].map((line) => (
                <View key={line} style={styles.insideRow}>
                  <View style={styles.checkCircle}>
                    <CheckIcon size={12} color={colors.apricot} strokeWidth={2.4} />
                  </View>
                  <Text variant="body" color="textMid" style={styles.flexOne}>
                    {line}
                  </Text>
                </View>
              ))}
            </View>
          </View>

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
  sectionCard: {
    padding: space.lg,
    gap: space.md,
  },
  sectionBlock: {
    gap: space.md,
  },
  phaseBarsRow: {
    flexDirection: 'row',
    gap: space.xs,
  },
  phaseBarCol: {
    flex: 1,
    gap: space.xs,
  },
  phaseBarSegment: {
    height: 6,
    borderRadius: radius.full,
  },
  phaseSeg1: {
    backgroundColor: colors.hairlineLit,
  },
  phaseSeg2: {
    backgroundColor: colors.apricotPressed,
  },
  phaseSeg3: {
    backgroundColor: colors.apricot,
  },
  scheduleList: {
    gap: space.sm,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  dayCol: {
    width: 44,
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
  insideBullets: {
    gap: space.sm,
  },
  insideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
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
