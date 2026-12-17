import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PartnerFinderFilters, PreferredTrainingTime } from '@calipartner/core';
import {
  Card,
  Chip,
  CloseIcon,
  MinusIcon,
  PlusIcon,
  PrimaryButton,
  Sheet,
  Text,
  borders,
  colors,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

const TRAINING_STYLES = [
  { key: 'Gym', label: () => t('partnerFinderV1.styleGym') },
  { key: 'Home', label: () => t('partnerFinderV1.styleHome') },
  { key: 'Calisthenics', label: () => t('partnerFinderV1.styleCalisthenics') },
  { key: 'Running', label: () => t('partnerFinderV1.styleRunning') },
  { key: 'Yoga', label: () => t('partnerFinderV1.styleYoga') },
];

const PREFERRED_TIMES: Array<{ key: PreferredTrainingTime; label: () => string }> = [
  { key: 'morning', label: () => t('partnerFinderV1.timeMorning') },
  { key: 'evening', label: () => t('partnerFinderV1.timeEvening') },
  { key: 'either', label: () => t('partnerFinderV1.timeEither') },
];

const DISTANCES: Array<{ key: number | null; label: () => string }> = [
  { key: 5, label: () => t('partnerFinderV1.distance5') },
  { key: 10, label: () => t('partnerFinderV1.distance10') },
  { key: 25, label: () => t('partnerFinderV1.distance25') },
  { key: null, label: () => t('partnerFinderV1.distanceAny') },
];

export interface PartnerFiltersSheetV1Props {
  visible: boolean;
  filters: PartnerFinderFilters;
  matchCount: number;
  onChange: (next: PartnerFinderFilters) => void;
  onApply: () => void;
  onClose: () => void;
}

export function PartnerFiltersSheetV1({
  visible,
  filters,
  matchCount,
  onChange,
  onApply,
  onClose,
}: PartnerFiltersSheetV1Props): React.JSX.Element {
  const toggleStyle = (styleName: string) => {
    const exists = filters.trainingStyles.includes(styleName);
    const nextStyles = exists
      ? filters.trainingStyles.filter((s) => s !== styleName)
      : [...filters.trainingStyles, styleName];
    onChange({ ...filters, trainingStyles: nextStyles });
  };

  const adjustMinAge = (delta: number) => {
    const nextMin = Math.max(18, Math.min(filters.ageMax - 1, filters.ageMin + delta));
    onChange({ ...filters, ageMin: nextMin });
  };

  const adjustMaxAge = (delta: number) => {
    const nextMax = Math.min(80, Math.max(filters.ageMin + 1, filters.ageMax + delta));
    onChange({ ...filters, ageMax: nextMax });
  };

  const ctaLabel =
    matchCount === 1
      ? t('partnerFinderV1.showOneMatch')
      : t('partnerFinderV1.showMatches', { count: matchCount });

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('partnerFinderV1.filtersTitle')}
      testID="partner-filters-sheet"
    >
      <View style={styles.headerRow}>
        <Text variant="titleM" color={colors.textHi}>
          {t('partnerFinderV1.filtersTitle')}
        </Text>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
          testID="partner-filters-close"
          style={styles.closeBtn}
        >
          <CloseIcon size={18} color={colors.textHi} />
        </Pressable>
      </View>

      <Card style={styles.ageCard}>
        <View style={styles.ageTopRow}>
          <Text variant="body" color={colors.textHi}>
            {t('partnerFinderV1.ageRange')}
          </Text>
          <Text variant="label" tabular color={colors.textHi}>
            {filters.ageMin}–{filters.ageMax}
          </Text>
        </View>
        <View style={styles.ageControlsRow}>
          <View style={styles.ageStepper}>
            <Pressable
              onPress={() => adjustMinAge(-1)}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.decreaseMinAge')}
              testID="partner-age-min-dec"
              style={styles.stepBtn}
            >
              <MinusIcon size={16} color={colors.textHi} />
            </Pressable>
            <Text variant="body" tabular color={colors.textMid}>
              {filters.ageMin}
            </Text>
            <Pressable
              onPress={() => adjustMinAge(1)}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.increaseMinAge')}
              testID="partner-age-min-inc"
              style={styles.stepBtn}
            >
              <PlusIcon size={16} color={colors.textHi} />
            </Pressable>
          </View>
          <View style={styles.rangeTrack}>
            <View style={styles.rangeFill} />
          </View>
          <View style={styles.ageStepper}>
            <Pressable
              onPress={() => adjustMaxAge(-1)}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.decreaseMaxAge')}
              testID="partner-age-max-dec"
              style={styles.stepBtn}
            >
              <MinusIcon size={16} color={colors.textHi} />
            </Pressable>
            <Text variant="body" tabular color={colors.textMid}>
              {filters.ageMax}
            </Text>
            <Pressable
              onPress={() => adjustMaxAge(1)}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.increaseMaxAge')}
              testID="partner-age-max-inc"
              style={styles.stepBtn}
            >
              <PlusIcon size={16} color={colors.textHi} />
            </Pressable>
          </View>
        </View>
      </Card>

      <View style={styles.section}>
        <Text variant="eyebrow" color={colors.textLo}>
          {t('partnerFinderV1.trainingStyleLabel')}
        </Text>
        <View style={styles.chipWrap}>
          {TRAINING_STYLES.map((item) => (
            <Chip
              key={item.key}
              label={item.label()}
              selected={filters.trainingStyles.includes(item.key)}
              onPress={() => toggleStyle(item.key)}
              testID={`partner-filter-style-${item.key.toLowerCase()}`}
            />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text variant="eyebrow" color={colors.textLo}>
          {t('partnerFinderV1.preferredTimeLabel')}
        </Text>
        <View style={styles.chipWrap}>
          {PREFERRED_TIMES.map((item) => (
            <Chip
              key={item.key}
              label={item.label()}
              selected={filters.preferredTime === item.key}
              onPress={() => onChange({ ...filters, preferredTime: item.key })}
              testID={`partner-filter-time-${item.key}`}
            />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text variant="eyebrow" color={colors.textLo}>
          {t('partnerFinderV1.distanceLabel')}
        </Text>
        <View style={styles.chipWrap}>
          {DISTANCES.map((item) => (
            <Chip
              key={String(item.key ?? 'any')}
              label={item.label()}
              selected={filters.distanceKm === item.key}
              onPress={() => onChange({ ...filters, distanceKm: item.key })}
              testID={`partner-filter-distance-${item.key ?? 'any'}`}
            />
          ))}
        </View>
      </View>

      <View style={styles.ctaWrap}>
        <PrimaryButton title={ctaLabel} onPress={onApply} testID="partner-filters-apply" />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.lg,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ageCard: {
    marginBottom: space.lg,
    gap: space.md,
  },
  ageTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ageControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  ageStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeTrack: {
    flex: 1,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
    overflow: 'hidden',
  },
  rangeFill: {
    width: '60%',
    height: 4,
    alignSelf: 'center',
    backgroundColor: colors.apricot,
    borderRadius: radius.full,
  },
  section: {
    gap: space.sm,
    marginBottom: space.lg,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  ctaWrap: {
    marginTop: space.sm,
  },
});
