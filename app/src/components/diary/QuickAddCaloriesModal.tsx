import { useTheme as useAppearance } from '@calipartner/ui/theme';
import { type as inputTypography } from '@calipartner/ui';
import React, { useState } from 'react';
import { View, StyleSheet, TextInput, ScrollView } from 'react-native';
import type { Food, MealSection } from '@calipartner/core';
import { Sheet, Text, Button, Chip, space, radius } from '@calipartner/ui';
import { t } from '@/i18n';

export interface QuickAddCaloriesModalProps {
  visible: boolean;
  defaultSection: MealSection;
  onClose: () => void;
  onSave: (food: Food, quantity: number, unit: string, section: MealSection) => Promise<void>;
}

const SECTIONS: MealSection[] = ['breakfast', 'lunch', 'dinner', 'snacks', 'extra'];

export function QuickAddCaloriesModal({
  visible,
  defaultSection,
  onClose,
  onSave,
}: QuickAddCaloriesModalProps) {
  const { colors: dark } = useAppearance();
  const styles = createStyles(dark);

  const [caloriesStr, setCaloriesStr] = useState('');
  const [proteinStr, setProteinStr] = useState('');
  const [carbsStr, setCarbsStr] = useState('');
  const [fatStr, setFatStr] = useState('');
  const [selectedSection, setSelectedSection] = useState<MealSection>(defaultSection);
  const [isSaving, setIsSaving] = useState(false);

  const [saveFailed, setSaveFailed] = useState(false);
  const calNumber = Number(caloriesStr);
  const macros = [proteinStr, carbsStr, fatStr].map((value) =>
    Number(value.trim().replace(',', '.')),
  );
  const [pNumber = 0, cNumber = 0, fNumber = 0] = macros;
  const valid =
    Number.isSafeInteger(calNumber) &&
    calNumber > 0 &&
    macros.every((value) => Number.isFinite(value) && value >= 0);

  const sectionName = t(`diary.sections.${selectedSection}` as Parameters<typeof t>[0]);

  const handleSave = async () => {
    if (!valid || isSaving) return;
    setSaveFailed(false);
    setIsSaving(true);
    try {
      const quickFood: Food = {
        // A quick entry has no catalog row. The existing hook owns the entry UUID
        // and retains it across retries when the submitted values stay the same.
        id: '',
        source: 'user',
        name: t('quickAddV1.caloriesTitle'),
        brand: null,
        barcode: null,
        serving_units: [{ unit: 'serving', grams: 100 }],
        calories_per_100g: calNumber,
        protein_per_100g: pNumber,
        carbs_per_100g: cNumber,
        fat_per_100g: fNumber,
        fiber_per_100g: 0,
        sugar_per_100g: 0,
        sodium_mg_per_100g: 0,
        owner_id: null,
        attribution: null,
      };

      await onSave(quickFood, 1, 'serving', selectedSection);
    } catch {
      setSaveFailed(true);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      snapPoint="tall"
      testID="sheet-quick-add-calories"
      accessibilityLabel={t('quickAddV1.caloriesTitle')}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text variant="title1" accessibilityRole="header" color={dark.textHi}>
            {t('quickAddV1.caloriesTitle')}
          </Text>
          <Text variant="bodyS" color={dark.textMid}>
            {t('quickAddV1.caloriesDescription')}
          </Text>
        </View>

        {/* Meal Selector Chips */}
        <View style={styles.sectionRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipScroll}
          >
            {SECTIONS.map((sec) => (
              <Chip
                key={sec}
                label={t(`diary.sections.${sec}` as Parameters<typeof t>[0])}
                selected={selectedSection === sec}
                disabled={isSaving}
                onPress={() => setSelectedSection(sec)}
                testID={`chip-quick-section-${sec}`}
              />
            ))}
          </ScrollView>
        </View>

        {/* Calories TextInput */}
        <View style={styles.fieldBox}>
          <Text variant="label" color={dark.textMid}>
            {t('quickAddV1.calories')}
          </Text>
          <TextInput
            testID="input-quick-calories"
            editable={!isSaving}
            accessibilityLabel={t('quickAddV1.calories')}
            value={caloriesStr}
            onChangeText={setCaloriesStr}
            placeholder={t('quickAddV1.caloriesExample')}
            placeholderTextColor={dark.textLo}
            keyboardType="number-pad"
            style={[styles.numericInput, { fontFamily: inputTypography.body.fontFamily }]}
          />
        </View>

        {/* Optional Macros Inputs */}
        <View style={styles.fieldBox}>
          <Text variant="label" color={dark.textMid}>
            {t('quickAddV1.macros')}
          </Text>
          <View style={styles.macroInputsRow}>
            <View style={styles.macroField}>
              <Text variant="bodyS" color={dark.textLo}>
                {t('quickAddV1.protein')}
              </Text>
              <TextInput
                testID="input-quick-protein"
                editable={!isSaving}
                accessibilityLabel={t('quickAddV1.protein')}
                value={proteinStr}
                onChangeText={setProteinStr}
                placeholder="0"
                placeholderTextColor={dark.textLo}
                keyboardType="decimal-pad"
                style={[styles.macroInput, { fontFamily: inputTypography.body.fontFamily }]}
              />
            </View>

            <View style={styles.macroField}>
              <Text variant="bodyS" color={dark.textLo}>
                {t('quickAddV1.carbs')}
              </Text>
              <TextInput
                testID="input-quick-carbs"
                editable={!isSaving}
                accessibilityLabel={t('quickAddV1.carbs')}
                value={carbsStr}
                onChangeText={setCarbsStr}
                placeholder="0"
                placeholderTextColor={dark.textLo}
                keyboardType="decimal-pad"
                style={[styles.macroInput, { fontFamily: inputTypography.body.fontFamily }]}
              />
            </View>

            <View style={styles.macroField}>
              <Text variant="bodyS" color={dark.textLo}>
                {t('quickAddV1.fat')}
              </Text>
              <TextInput
                testID="input-quick-fat"
                editable={!isSaving}
                accessibilityLabel={t('quickAddV1.fat')}
                value={fatStr}
                onChangeText={setFatStr}
                placeholder="0"
                placeholderTextColor={dark.textLo}
                keyboardType="decimal-pad"
                style={[styles.macroInput, { fontFamily: inputTypography.body.fontFamily }]}
              />
            </View>
          </View>
        </View>

        {/* Submit Button */}
        <View style={styles.buttonWrap}>
          {!valid && caloriesStr.trim() ? (
            <Text variant="bodyS" color="danger" accessibilityRole="alert">
              {t('quickAddV1.invalid')}
            </Text>
          ) : saveFailed ? (
            <Text color="danger" accessibilityRole="alert" testID="quick-save-error">
              {t('quickAddV1.saveFailed')}
            </Text>
          ) : null}
          <Button
            testID="btn-submit-quick-add"
            variant="primary"
            label={t('quickAddV1.addTo', { section: sectionName.toLowerCase() })}
            disabled={!valid}
            loading={isSaving}
            onPress={handleSave}
          />
        </View>
      </ScrollView>
    </Sheet>
  );
}

const createStyles = (dark: ReturnType<typeof useAppearance>['colors']) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: space[4],
      paddingBottom: space[8],
      gap: space[4],
    },
    header: {
      gap: space[1],
    },
    sectionRow: {
      flexDirection: 'row',
    },
    chipScroll: {
      gap: space[2],
    },
    fieldBox: {
      gap: space[2],
    },
    numericInput: {
      backgroundColor: dark.s2,
      borderWidth: 1,
      borderColor: dark.hairlineLit,
      borderRadius: radius.control,
      paddingHorizontal: space[4],
      paddingVertical: space[3],
      fontSize: inputTypography.numeralM.fontSize,
      color: dark.textHi,
    },
    macroInputsRow: {
      flexDirection: 'row',
      gap: space[3],
    },
    macroField: {
      flex: 1,
      gap: space[1],
    },
    macroInput: {
      backgroundColor: dark.s2,
      borderWidth: 1,
      borderColor: dark.hairlineLit,
      borderRadius: radius.control,
      paddingHorizontal: space[3],
      paddingVertical: space[2],
      fontSize: inputTypography.body.fontSize,
      minHeight: space[8],
      color: dark.textHi,
    },
    buttonWrap: {
      gap: space[2],
      paddingTop: space[4],
    },
  });
