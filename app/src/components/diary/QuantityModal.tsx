import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button, Chip, Sheet, Text, NavigationIcon } from '@calipartner/ui';
import {
  borders,
  colors,
  layout,
  fonts,
  macroColors,
  radius,
  space,
} from '@calipartner/ui/v1/theme';
import {
  applyNutrientCorrection,
  scaleNutrients,
  convertPortion,
  type Food,
  type FoodEntry,
  type MealSection,
  type NutrientCorrection,
  type NutrientSnapshot,
} from '@calipartner/core';
import { t } from '@/i18n';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { AdvancedNutrition } from './AdvancedNutrition';
import { NutrientEditor, type NutrientDraft } from './NutrientEditor';

export interface QuantityModalProps {
  visible: boolean;
  food: Food | null;
  initialEntry?: FoodEntry | null;
  initialNutrients?: NutrientSnapshot | null;
  defaultSection?: MealSection;
  initialQuantity?: number;
  initialUnit?: string;
  requireMealChoice?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  macroTargets?: {
    protein?: number | null;
    carbs?: number | null;
    fat?: number | null;
  };
  onClose: () => void;
  onSave: (data: {
    food: Food;
    quantity: number;
    unit: string;
    mealSection: MealSection;
    nutrientOverrides?: NutrientCorrection;
    sharedWithRoom: boolean;
    taggedPartner: boolean;
  }) => Promise<void> | void;
  onDelete?: (entryId: string) => Promise<void>;
}

const PRESET_MULTIPLIERS = [0.5, 1, 1.5, 2];
const MEAL_SECTIONS: MealSection[] = ['breakfast', 'lunch', 'dinner', 'snacks'];

function formatDisplayNum(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`;
}

export function QuantityModal({
  visible,
  food,
  initialEntry,
  defaultSection = 'lunch',
  initialQuantity,
  initialUnit,
  requireMealChoice = false,
  isFavorite = false,
  onToggleFavorite,
  macroTargets,
  onClose,
  onSave,
  onDelete,
}: QuantityModalProps) {
  const availableUnits = useMemo(() => {
    const units = new Set<string>(['g']);
    if (food?.serving_units) {
      food.serving_units.forEach((su) => units.add(su.unit));
    } else {
      units.add('serving');
    }
    return Array.from(units);
  }, [food]);

  const [selectedUnit, setSelectedUnit] = useState<string>('g');
  const [quantityStr, setQuantityStr] = useState<string>('100');
  const [selectedSection, setSelectedSection] = useState<MealSection | null>(
    initialEntry?.meal_section ?? (requireMealChoice ? null : defaultSection),
  );
  const [mealPickerOpen, setMealPickerOpen] = useState(requireMealChoice && !initialEntry);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [nutritionDraft, setNutritionDraft] = useState<NutrientDraft | null>(null);
  const [showNutritionFacts, setShowNutritionFacts] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    if (visible && food) {
      if (initialEntry) {
        setSelectedUnit(initialEntry.unit || 'g');
        setQuantityStr(String(initialEntry.quantity ?? 100));
        setSelectedSection(initialEntry.meal_section);
      } else {
        const defaultU = initialUnit ?? food.serving_units?.[0]?.unit ?? availableUnits[0] ?? 'g';
        setSelectedUnit(defaultU);
        if (initialQuantity != null && Number.isFinite(initialQuantity) && initialQuantity > 0) {
          setQuantityStr(String(initialQuantity));
        } else {
          setQuantityStr(defaultU === 'g' || defaultU === 'ml' ? '100' : '1');
        }
        setSelectedSection(requireMealChoice ? null : defaultSection);
      }
      setNutritionDraft(null);
      setSaveFailed(false);
      setMealPickerOpen(requireMealChoice && !initialEntry);
      inFlight.current = false;
    }
  }, [
    visible,
    food,
    initialEntry,
    defaultSection,
    availableUnits,
    initialQuantity,
    initialUnit,
    requireMealChoice,
  ]);

  useBrowserModalBack(visible && Boolean(food), onClose);

  const input = quantityStr.trim().replace(',', '.');
  const parsedQty = /^\d*\.?\d+$/.test(input) && Number.isFinite(Number(input)) ? Number(input) : 0;

  const overrides = useMemo(
    () =>
      nutritionDraft
        ? (Object.fromEntries(
            Object.entries(nutritionDraft).map(([key, value]) => [
              key,
              value.trim() ? Number(value) : NaN,
            ]),
          ) as NutrientCorrection)
        : undefined,
    [nutritionDraft],
  );

  const preview = useMemo(() => {
    if (!food || parsedQty <= 0) {
      return { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium_mg: 0 };
    }
    try {
      if (
        food.calories_per_100g === 0 &&
        food.protein_per_100g + food.carbs_per_100g + food.fat_per_100g > 0
      ) {
        return null;
      }
      return applyNutrientCorrection(scaleNutrients(food, parsedQty, selectedUnit), overrides);
    } catch {
      return null;
    }
  }, [food, parsedQty, selectedUnit, overrides]);

  if (!food) return null;

  const isSupplied = food.source === 'supplied';
  const hasMissingNutrition =
    food.calories_per_100g === 0 &&
    food.protein_per_100g === 0 &&
    food.carbs_per_100g === 0 &&
    food.fat_per_100g === 0;

  const stepAmount = selectedUnit === 'g' || selectedUnit === 'ml' ? 10 : 0.5;

  const handleStep = (delta: number) => {
    const base = parsedQty;
    const next = Math.max(selectedUnit === 'g' || selectedUnit === 'ml' ? 5 : 0.25, base + delta);
    const rounded = Math.round(next * 100) / 100;
    setQuantityStr(String(rounded));
  };

  const handlePresetPress = (multiplier: number) => {
    const val = selectedUnit === 'g' ? Math.round(100 * multiplier) : multiplier;
    setQuantityStr(String(val));
  };

  const toggleNutritionEdit = () => {
    if (nutritionDraft) {
      setNutritionDraft(null);
      return;
    }
    const base = preview ?? { calories: 0, protein: 0, carbs: 0, fat: 0 };
    setNutritionDraft({
      calories: String(Math.round(base.calories)),
      protein: String(Math.round(base.protein * 10) / 10),
      carbs: String(Math.round(base.carbs * 10) / 10),
      fat: String(Math.round(base.fat * 10) / 10),
    });
  };

  const submit = async () => {
    if (inFlight.current || parsedQty <= 0 || !preview || !selectedSection) return;
    inFlight.current = true;
    setSaving(true);
    setSaveFailed(false);
    try {
      await onSave({
        food,
        quantity: parsedQty,
        unit: selectedUnit,
        mealSection: selectedSection,
        ...(overrides ? { nutrientOverrides: overrides } : {}),
        sharedWithRoom: true,
        taggedPartner: false,
      });
      onClose();
    } catch {
      setSaveFailed(true);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const handleSave = () => {
    if (inFlight.current || parsedQty <= 0 || !preview || !selectedSection) return;
    if (preview.calories > 3200) {
      if (Platform.OS === 'web') {
        const browser = globalThis as unknown as { confirm?: (message: string) => boolean };
        if (browser.confirm?.(t('homeRefresh.portionQuestion', { calories: preview.calories }))) {
          void submit();
        }
        return;
      }
      Alert.alert(
        t('homeRefresh.confirmPortion'),
        t('homeRefresh.portionQuestion', { calories: preview.calories }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('quantity.saveChanges'), onPress: () => void submit() },
        ],
      );
      return;
    }
    void submit();
  };

  const handleDelete = () => {
    if (!initialEntry || !onDelete || inFlight.current) return;
    Alert.alert(t('quantity.deleteButton'), t('quantity.confirmDelete'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('quantity.deleteButton'),
        style: 'destructive',
        onPress: async () => {
          inFlight.current = true;
          setSaving(true);
          try {
            await onDelete(initialEntry.id);
            onClose();
          } catch {
            setSaveFailed(true);
          } finally {
            inFlight.current = false;
            setSaving(false);
          }
        },
      },
    ]);
  };

  const targetProtein = macroTargets?.protein ?? 140;
  const targetCarbs = macroTargets?.carbs ?? 210;
  const targetFat = macroTargets?.fat ?? 55;

  const pVal = preview?.protein ?? 0;
  const cVal = preview?.carbs ?? 0;
  const fVal = preview?.fat ?? 0;

  const pPct = targetProtein > 0 ? Math.min(100, Math.round((pVal / targetProtein) * 100)) : 0;
  const cPct = targetCarbs > 0 ? Math.min(100, Math.round((cVal / targetCarbs) * 100)) : 0;
  const fPct = targetFat > 0 ? Math.min(100, Math.round((fVal / targetFat) * 100)) : 0;

  const extraSatFatPer100 =
    typeof (food.nutrition_details as { saturated_fat_g?: number } | null | undefined)
      ?.saturated_fat_g === 'number'
      ? Number((food.nutrition_details as { saturated_fat_g?: number }).saturated_fat_g)
      : 0;
  const baseScaled =
    parsedQty > 0
      ? scaleNutrients(food, parsedQty, selectedUnit)
      : { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium_mg: 0 };
  const satFatVal =
    food.calories_per_100g > 0 && extraSatFatPer100 > 0
      ? Math.round((extraSatFatPer100 * baseScaled.calories) / Math.max(1, food.calories_per_100g))
      : 0;

  const subtitleParts = [food.brand, food.source].filter(Boolean);
  const currentMealLabel = selectedSection
    ? t(`diary.sections.${selectedSection}` as Parameters<typeof t>[0])
    : t('foodPolish.chooseMeal');

  const submitLabel = initialEntry
    ? t('foodDetailV1.saveChanges')
    : t('foodDetailV1.addToMeal', { meal: currentMealLabel });

  return (
    <Sheet visible={visible} onClose={onClose} snapPoint="tall">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flexOne}
        testID="modal-quantity"
      >
        {/* Header Bar */}
        <View style={styles.topNavRow}>
          <Pressable
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('squadDesign.back')}
            style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
            testID="btn-close-quantity"
          >
            <NavigationIcon action="back" />
          </Pressable>

          {onToggleFavorite ? (
            <Pressable
              onPress={onToggleFavorite}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('foodDetailV1.favoriteLabel')}
              accessibilityState={{ selected: isFavorite }}
              style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
              testID="btn-food-favorite"
            >
              <View style={[styles.bookmarkGlyph, isFavorite ? styles.bookmarkFilled : null]} />
            </Pressable>
          ) : (
            <View style={styles.headerSpacer} />
          )}
        </View>

        <ScrollView
          style={styles.flexOne}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Food Identity */}
          <View style={styles.titleBlock}>
            <Text variant="heading" style={styles.foodHeadline} accessibilityRole="header">
              {food.name}
            </Text>
            {subtitleParts.length > 0 ? (
              <Text variant="bodyS" style={styles.subtitleText}>
                {subtitleParts.join(' · ')}
              </Text>
            ) : null}
          </View>

          {isSupplied ? (
            <View style={styles.noticeCard}>
              <Text variant="bodyS" style={styles.noticeText} testID="supplied-food-note">
                {t('foodDetailV1.suppliedNote')}
              </Text>
            </View>
          ) : null}

          {hasMissingNutrition ? (
            <View style={styles.noticeCard}>
              <Text variant="bodyS" style={styles.noticeText} testID="missing-label-protein">
                {t('foodDetailV1.missingNutrition')}
              </Text>
            </View>
          ) : null}

          {/* Amount & Unit Card */}
          <View style={styles.v1Card}>
            <View style={styles.amountTopRow}>
              <View style={styles.amountLeftCol}>
                <Text variant="micro" style={styles.mutedLabel}>
                  {t('foodDetailV1.amountLabel')}
                </Text>
                <View style={styles.stepperRow}>
                  <Pressable
                    onPress={() => handleStep(-stepAmount)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Decrease amount"
                    style={({ pressed }) => [styles.stepperBtn, pressed ? styles.pressedBg : null]}
                    testID="btn-amount-dec"
                  >
                    <Text style={styles.stepperSign}>−</Text>
                  </Pressable>

                  <TextInput
                    testID="input-quantity-amount"
                    value={quantityStr}
                    onChangeText={setQuantityStr}
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                    accessibilityLabel={t('quantity.amountLabel')}
                    style={styles.amountInput}
                  />

                  <Pressable
                    onPress={() => handleStep(stepAmount)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Increase amount"
                    style={({ pressed }) => [styles.stepperBtn, pressed ? styles.pressedBg : null]}
                    testID="btn-amount-inc"
                  >
                    <Text style={styles.stepperSign}>+</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.kcalDisplayCol}>
                <Text style={styles.kcalBigNumber}>
                  {preview ? `${Math.round(preview.calories)}` : '—'}
                </Text>
                <Text variant="micro" style={styles.mutedLabel}>
                  kcal
                </Text>
              </View>
            </View>

            {/* Unit Pills */}
            <View style={styles.unitSegmentedWrap}>
              {availableUnits.map((u) => {
                const active = selectedUnit === u;
                return (
                  <Pressable
                    key={u}
                    testID={`unit-pill-${u}`}
                    onPress={() => {
                      if (u !== selectedUnit && parsedQty > 0)
                        setQuantityStr(String(convertPortion(food, parsedQty, selectedUnit, u)));
                      setSelectedUnit(u);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.unitSegment, active ? styles.unitSegmentActive : null]}
                  >
                    <Text
                      variant="label"
                      style={[styles.unitSegmentText, active ? styles.unitSegmentTextActive : null]}
                    >
                      {u}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.hiddenUnitCompatibility}>
              <Text variant="label" testID="quantity-unit-label">
                {selectedUnit}
              </Text>
              {PRESET_MULTIPLIERS.map((mult) => (
                <Chip
                  key={mult}
                  label={`${mult}x`}
                  testID={`btn-preset-${mult}`}
                  selected={
                    selectedUnit === 'g'
                      ? quantityStr === String(100 * mult)
                      : quantityStr === String(mult)
                  }
                  onPress={() => handlePresetPress(mult)}
                />
              ))}
            </View>
          </View>

          {/* Macros Card */}
          <View style={styles.v1Card} testID="preview-nutrients">
            <View style={styles.macrosHeaderRow}>
              <Text variant="label" style={styles.cardHeaderTitle}>
                {t('foodDetailV1.macrosTitle')}
              </Text>
              <View style={styles.macrosRightMeta}>
                <Text variant="micro" style={styles.mutedLabel}>
                  {t('foodDetailV1.percentTargetTitle')}
                </Text>
                <Pressable
                  onPress={toggleNutritionEdit}
                  hitSlop={6}
                  accessibilityRole="button"
                  testID="edit-nutrition"
                >
                  <Text variant="micro" style={styles.editLinkText}>
                    {nutritionDraft ? t('common.cancel') : t('workoutDetailV1.editAction')}
                  </Text>
                </Pressable>
              </View>
            </View>

            {nutritionDraft ? (
              <View style={styles.editorWrap}>
                <NutrientEditor
                  draft={nutritionDraft}
                  onChange={(metric, value) =>
                    setNutritionDraft((curr) => (curr ? { ...curr, [metric]: value } : curr))
                  }
                />
                {!preview ? (
                  <Text style={styles.errorAlert} accessibilityRole="alert">
                    {t('foodDetailV1.invalidCorrection')}
                  </Text>
                ) : null}
                <Pressable
                  onPress={() => setNutritionDraft(null)}
                  accessibilityRole="button"
                  testID="reset-nutrition"
                >
                  <Text variant="micro" style={styles.editLinkText}>
                    {t('foodDetailV1.resetLabel')}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.macroRowsList}>
                {/* Protein */}
                <View style={styles.macroRowBlock}>
                  <View style={styles.macroTextRow}>
                    <Text variant="label" style={styles.macroName}>
                      {t('progress.macros.protein')}
                    </Text>
                    <View style={styles.macroValueCluster}>
                      <Text variant="label" style={styles.macroGramVal}>
                        {`${Math.round(pVal)} g`}
                      </Text>
                      <Text variant="micro" style={styles.mutedLabel}>
                        {`· ${pPct}%`}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.macroTrack}>
                    <View
                      style={[
                        styles.macroFill,
                        { width: `${pPct}%`, backgroundColor: macroColors.protein },
                      ]}
                    />
                  </View>
                </View>

                {/* Carbs */}
                <View style={styles.macroRowBlock}>
                  <View style={styles.macroTextRow}>
                    <Text variant="label" style={styles.macroName}>
                      {t('progress.macros.carbs')}
                    </Text>
                    <View style={styles.macroValueCluster}>
                      <Text variant="label" style={styles.macroGramVal}>
                        {`${Math.round(cVal)} g`}
                      </Text>
                      <Text variant="micro" style={styles.mutedLabel}>
                        {`· ${cPct}%`}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.macroTrack}>
                    <View
                      style={[
                        styles.macroFill,
                        { width: `${cPct}%`, backgroundColor: macroColors.carbs },
                      ]}
                    />
                  </View>
                </View>

                {/* Fat */}
                <View style={styles.macroRowBlock}>
                  <View style={styles.macroTextRow}>
                    <Text variant="label" style={styles.macroName}>
                      {t('progress.macros.fat')}
                    </Text>
                    <View style={styles.macroValueCluster}>
                      <Text variant="label" style={styles.macroGramVal}>
                        {`${Math.round(fVal)} g`}
                      </Text>
                      <Text variant="micro" style={styles.mutedLabel}>
                        {`· ${fPct}%`}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.macroTrack}>
                    <View
                      style={[
                        styles.macroFill,
                        { width: `${fPct}%`, backgroundColor: macroColors.fat },
                      ]}
                    />
                  </View>
                </View>
              </View>
            )}
          </View>

          {/* Collapsible Nutrition Facts (MyFitnessPal / MacroFactor declutter) */}
          <Pressable
            onPress={() => setShowNutritionFacts((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showNutritionFacts }}
            style={styles.v1Card}
            testID="toggle-nutrition-facts"
          >
            <View style={styles.macrosHeaderRow}>
              <Text variant="label" style={styles.cardHeaderTitle}>
                {t(showNutritionFacts ? 'homeV1.nutritionFactsHide' : 'homeV1.nutritionFactsShow')}
              </Text>
              <Text variant="micro" style={styles.mutedLabel}>
                {showNutritionFacts ? '▴' : '▾'}
              </Text>
            </View>
          </Pressable>

          {showNutritionFacts ? (
            <>
              <View style={styles.v1Card}>
                <View style={[styles.microRow, styles.rowDivider]}>
                  <Text variant="label" style={styles.microLabel}>
                    {t('foodDetailV1.fiber')}
                  </Text>
                  <Text variant="label" style={styles.microValue}>
                    {`${formatDisplayNum(preview?.fiber ?? 0)} g`}
                  </Text>
                </View>
                <View style={[styles.microRow, styles.rowDivider]}>
                  <Text variant="label" style={styles.microLabel}>
                    {t('foodDetailV1.sugar')}
                  </Text>
                  <Text variant="label" style={styles.microValue}>
                    {`${formatDisplayNum(preview?.sugar ?? 0)} g`}
                  </Text>
                </View>
                <View style={[styles.microRow, styles.rowDivider]}>
                  <Text variant="label" style={styles.microLabel}>
                    {t('foodDetailV1.sodium')}
                  </Text>
                  <Text variant="label" style={styles.microValue}>
                    {`${Math.round(preview?.sodium_mg ?? 0)} mg`}
                  </Text>
                </View>
                <View style={styles.microRow}>
                  <Text variant="label" style={styles.microLabel}>
                    {t('foodDetailV1.saturatedFat')}
                  </Text>
                  <Text variant="label" style={styles.microValue}>
                    {`${satFatVal} g`}
                  </Text>
                </View>
              </View>

              {preview ? <AdvancedNutrition nutrients={preview} /> : null}
            </>
          ) : null}

          {saveFailed ? (
            <Text style={styles.errorAlert} accessibilityRole="alert" testID="quantity-save-error">
              {t('common.errorBody')}
            </Text>
          ) : null}
        </ScrollView>

        {/* Bottom Meal Selector + Primary Submit */}
        <View style={styles.footerBar}>
          {mealPickerOpen ? (
            <View style={styles.sectionPickerRow}>
              {MEAL_SECTIONS.map((sec) => {
                const active = selectedSection === sec;
                return (
                  <Pressable
                    key={sec}
                    testID={`section-picker-${sec}`}
                    onPress={() => {
                      Keyboard.dismiss();
                      setSelectedSection(sec);
                      setMealPickerOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.sectionPill, active ? styles.sectionPillActive : null]}
                  >
                    <Text
                      variant="label"
                      style={active ? styles.sectionPillTextActive : styles.sectionPillText}
                    >
                      {t(`diary.sections.${sec}` as Parameters<typeof t>[0])}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <View style={styles.footerRow}>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setMealPickerOpen((prev) => !prev);
              }}
              accessibilityState={{ expanded: mealPickerOpen, disabled: saving }}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={currentMealLabel}
              style={({ pressed }) => [styles.mealDropdownBtn, pressed ? styles.pressedBg : null]}
              testID="btn-quantity-meal-picker"
            >
              <Text variant="label" style={styles.mealDropdownLabel}>
                {`${currentMealLabel} ${mealPickerOpen ? '▴' : '▾'}`}
              </Text>
            </Pressable>

            <View style={styles.submitBtnWrap}>
              <Button
                testID="btn-submit-quantity"
                label={submitLabel}
                disabled={parsedQty <= 0 || saving || !preview || !selectedSection}
                loading={saving}
                onPress={handleSave}
              />
            </View>
          </View>

          {initialEntry && onDelete ? (
            <Button
              testID="btn-delete-entry-modal"
              variant="destructive"
              label={t('quantity.deleteButton')}
              onPress={handleDelete}
              disabled={saving}
            />
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: space.sm,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: {
    width: 44,
    height: 44,
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  bookmarkGlyph: {
    width: 12,
    height: 16,
    borderWidth: 1.8,
    borderColor: colors.textHi,
    borderTopLeftRadius: radius.tick,
    borderTopRightRadius: radius.tick,
  },
  bookmarkFilled: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  scrollContent: {
    paddingHorizontal: space.lg,
    paddingBottom: space.lg,
    gap: space.md,
  },
  titleBlock: {
    gap: 2,
  },
  foodHeadline: {
    fontFamily: fonts.display,
    fontSize: 28,
    lineHeight: 33,
    color: colors.textHi,
  },
  subtitleText: {
    color: colors.textLo,
    fontFamily: fonts.regular,
  },
  noticeCard: {
    padding: space.md,
    borderRadius: radius.chip,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  noticeText: {
    color: colors.textMid,
  },
  v1Card: {
    padding: space.md + 2,
    borderRadius: radius.card,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    gap: space.md,
  },
  amountTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  amountLeftCol: {
    gap: space.xs + 2,
    flexShrink: 1,
  },
  mutedLabel: {
    color: colors.textLo,
    fontFamily: fonts.regular,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  stepperBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperSign: {
    color: colors.textHi,
    fontFamily: fonts.semibold,
    fontSize: 18,
    lineHeight: 20,
  },
  amountInput: {
    minWidth: 58,
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 32,
    lineHeight: 36,
    color: colors.textHi,
    fontVariant: ['tabular-nums'],
    paddingVertical: 2,
  },
  kcalDisplayCol: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  kcalBigNumber: {
    fontFamily: fonts.display,
    fontSize: 36,
    lineHeight: 40,
    color: colors.textHi,
    fontVariant: ['tabular-nums'],
  },
  unitSegmentedWrap: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    borderRadius: radius.full,
    backgroundColor: colors.bg0,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: 3,
    gap: 3,
  },
  unitSegment: {
    flexGrow: 1,
    minHeight: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  unitSegmentActive: {
    backgroundColor: colors.s2,
  },
  unitSegmentText: {
    color: colors.textLo,
    fontFamily: fonts.semibold,
  },
  unitSegmentTextActive: {
    color: colors.textHi,
  },
  hiddenUnitCompatibility: {
    display: 'none',
  },
  macrosHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  cardHeaderTitle: {
    color: colors.textHi,
    fontFamily: fonts.semibold,
  },
  macrosRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  editLinkText: {
    color: colors.apricot,
    fontFamily: fonts.semibold,
  },
  editorWrap: {
    gap: space.sm,
  },
  macroRowsList: {
    gap: space.md,
  },
  macroRowBlock: {
    gap: 6,
  },
  macroTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  macroName: {
    color: colors.textHi,
    fontFamily: fonts.semibold,
  },
  macroValueCluster: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  macroGramVal: {
    color: colors.textHi,
    fontFamily: fonts.semibold,
    fontVariant: ['tabular-nums'],
  },
  macroTrack: {
    height: 4,
    borderRadius: radius.bar,
    backgroundColor: colors.s3,
    overflow: 'hidden',
  },
  macroFill: {
    height: 4,
    borderRadius: radius.bar,
  },
  microRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.xs + 2,
  },
  rowDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.s2,
    paddingBottom: space.sm,
  },
  microLabel: {
    color: colors.textMid,
    fontFamily: fonts.regular,
  },
  microValue: {
    color: colors.textHi,
    fontFamily: fonts.semibold,
    fontVariant: ['tabular-nums'],
  },
  sectionPickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  sectionPill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    justifyContent: 'center',
  },
  sectionPillActive: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  sectionPillText: {
    color: colors.textHi,
    fontFamily: fonts.semibold,
  },
  sectionPillTextActive: {
    color: colors.onBrand,
    fontFamily: fonts.semibold,
  },
  errorAlert: {
    color: colors.danger,
    textAlign: 'center',
    fontFamily: fonts.semibold,
  },
  footerBar: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
    backgroundColor: colors.bg0,
    gap: space.sm,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  mealDropdownBtn: {
    minHeight: 48,
    paddingHorizontal: space.md + 2,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealDropdownLabel: {
    color: colors.textHi,
    fontFamily: fonts.semibold,
  },
  submitBtnWrap: {
    flex: 1,
  },
});
