import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getLocalDateString,
  getMealSectionForTime,
  scaleLoggedRecipeNutrients,
  scaleRecipeServings,
  type MealSection,
  type Recipe,
} from '@calipartner/core';
import {
  BookmarkIcon,
  Card,
  ChevronDownIcon,
  ChevronLeftIcon,
  FlagIcon,
  MinusIcon,
  PlusIcon,
  PrimaryButton,
  Text,
  UtensilsIcon,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { t } from '@/i18n';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { logRecipe } from '@/services/recipeService';
import { RecipeReportModal } from './RecipeReportModal';

export interface RecipeDetailModalProps {
  visible: boolean;
  recipe: Recipe | null;
  loadingDetail?: boolean;
  detailError?: boolean;
  isLocked?: boolean;
  initialMealSection?: MealSection;
  defaultMealSection?: MealSection;
  localDate?: string;
  onClose: () => void;
  onToggleFavorite?: () => void;
  onUpgradeRequired?: () => void;
  onLogged?: () => void;
  onRecipeLogged?: () => void;
}

const MEAL_SECTIONS: MealSection[] = ['breakfast', 'lunch', 'dinner', 'snacks'];

function formatQuantity(qty: number): string {
  const rounded = Math.round(qty * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`;
}

function formatIngredientAmount(
  sourceQty: string | null | undefined,
  scaledQty: number,
  unit: string,
  matchesDefaultServings: boolean,
): string {
  if (matchesDefaultServings && sourceQty) return sourceQty;
  return `${formatQuantity(scaledQty)} ${unit}`;
}

export function RecipeDetailModal({
  visible,
  recipe,
  loadingDetail = false,
  detailError = false,
  initialMealSection,
  defaultMealSection,
  localDate,
  onClose,
  onToggleFavorite,
  onLogged,
  onRecipeLogged,
}: RecipeDetailModalProps) {
  const { user, profile } = useAuth();
  const effectiveInitialMeal = initialMealSection ?? defaultMealSection;
  const [targetServings, setTargetServings] = useState<number>(recipe?.servings ?? 1);
  const [mealSection, setMealSection] = useState<MealSection>(
    () =>
      effectiveInitialMeal ??
      (recipe?.meal_type === 'snack'
        ? 'snacks'
        : recipe?.meal_type && MEAL_SECTIONS.includes(recipe.meal_type as MealSection)
          ? (recipe.meal_type as MealSection)
          : getMealSectionForTime(new Date(), profile?.timezone)),
  );
  const [mealPickerOpen, setMealPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!recipe) return;
    setTargetServings(1);
    setHeroImgFailed(false);
    setLogError(null);
    setMealPickerOpen(false);
    setMealSection(
      effectiveInitialMeal ??
        (recipe.meal_type === 'snack'
          ? 'snacks'
          : MEAL_SECTIONS.includes(recipe.meal_type as MealSection)
            ? (recipe.meal_type as MealSection)
            : getMealSectionForTime(new Date(), profile?.timezone)),
    );
  }, [recipe, effectiveInitialMeal, profile?.timezone]);

  useBrowserModalBack(visible && Boolean(recipe), onClose);

  const scaled = useMemo(() => {
    if (!recipe) return null;
    return scaleRecipeServings(recipe, targetServings);
  }, [recipe, targetServings]);

  const scaledNutrients = useMemo(() => {
    if (!recipe) return null;
    return scaleLoggedRecipeNutrients(recipe.nutrition_per_serving, targetServings);
  }, [recipe, targetServings]);

  if (!recipe || !scaled || !scaledNutrients) return null;

  const hasImage =
    !heroImgFailed && Array.isArray(recipe.image_urls) && recipe.image_urls.length > 0;
  const totalTime = (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0);
  const servingsBadge =
    recipe.servings === 1
      ? t('recipesV1.servingCountOne')
      : t('recipesV1.servingsCount', { count: recipe.servings });
  const primaryTag =
    recipe.diet_tags?.find((d) => d.includes('protein')) ?? recipe.diet_tags?.[0] ?? null;

  const servingsText =
    targetServings === 1 ? t('recipesV1.servingCountOne') : `${targetServings} servings`;
  const mealLabel = t(`diary.sections.${mealSection}` as Parameters<typeof t>[0]);

  const handleLog = async () => {
    if (inFlight.current) return;
    if (!user?.id) {
      setLogError(t('common.errorBody'));
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    setLogError(null);
    try {
      const db = await getDb();
      const occurred = new Date();
      await logRecipe(db, {
        userId: user.id,
        recipeId: recipe.id,
        servings: targetServings,
        mealSection,
        localDate:
          localDate ??
          getLocalDateString(
            occurred,
            profile?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          ),
        loggedAt: occurred.toISOString(),
      });
      onLogged?.();
      onRecipeLogged?.();
      onClose();
    } catch {
      setLogError(t('common.errorBody'));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        style={styles.root}
        edges={['top', 'left', 'right', 'bottom']}
        testID="modal-recipe-detail"
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Full-bleed Hero Photography + Floating Buttons */}
          <View style={styles.heroWrap}>
            {hasImage ? (
              <Image
                source={{ uri: recipe.image_urls![0] }}
                style={styles.heroImage}
                resizeMode="cover"
                onError={() => setHeroImgFailed(true)}
                accessibilityIgnoresInvertColors
              />
            ) : (
              <View style={styles.heroPlaceholder}>
                <UtensilsIcon size={40} color={colors.textLo} />
              </View>
            )}

            <View style={styles.floatingBar}>
              <Pressable
                onPress={onClose}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('squadDesign.back')}
                style={({ pressed }) => [styles.glassBtn, pressed ? styles.pressedBg : null]}
                testID="btn-close-recipe-detail"
              >
                <ChevronLeftIcon size={20} color={colors.textHi} />
              </Pressable>

              {onToggleFavorite ? (
                <Pressable
                  onPress={onToggleFavorite}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={
                    recipe.is_favorite ? t('recipesV1.unsaveLabel') : t('recipesV1.saveLabel')
                  }
                  style={({ pressed }) => [styles.glassBtn, pressed ? styles.pressedBg : null]}
                  testID="btn-detail-favorite"
                >
                  <BookmarkIcon
                    size={18}
                    color={recipe.is_favorite ? colors.apricot : colors.textHi}
                    filled={Boolean(recipe.is_favorite)}
                  />
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={styles.bodyWrap}>
            {/* Title & Meta Chips */}
            <Text variant="title" color="textHi" accessibilityRole="header">
              {recipe.title}
            </Text>

            <View style={styles.metaChipsRow}>
              {totalTime > 0 ? (
                <View style={styles.metaPill}>
                  <Text variant="micro" color="textMid" tabular>
                    {t('recipesV1.minutesShort', { min: totalTime })}
                  </Text>
                </View>
              ) : null}
              <View style={styles.metaPill}>
                <Text variant="micro" color="textMid" tabular>
                  {servingsBadge}
                </Text>
              </View>
              {primaryTag ? (
                <View style={styles.metaPill}>
                  <Text variant="micro" color="textMid">
                    {primaryTag.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Macro Card */}
            <Card style={styles.macroCard}>
              <View style={styles.kcalCol}>
                <Text variant="title" color="textHi" tabular style={styles.kcalVal}>
                  {Math.round(scaledNutrients.calories)}
                </Text>
                <Text variant="micro" color="textLo">
                  {t('recipesV1.kcalPerServingUnit')}
                </Text>
              </View>

              <View style={styles.pcfBoxes}>
                <View style={styles.pcfBox}>
                  <Text variant="micro" color="textLo">
                    P
                  </Text>
                  <Text variant="label" color="textHi" tabular style={styles.semiText}>
                    {Math.round(scaledNutrients.protein)}
                  </Text>
                </View>
                <View style={styles.pcfBox}>
                  <Text variant="micro" color="textLo">
                    C
                  </Text>
                  <Text variant="label" color="textHi" tabular style={styles.semiText}>
                    {Math.round(scaledNutrients.carbs)}
                  </Text>
                </View>
                <View style={styles.pcfBox}>
                  <Text variant="micro" color="textLo">
                    F
                  </Text>
                  <Text variant="label" color="textHi" tabular style={styles.semiText}>
                    {Math.round(scaledNutrients.fat)}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Servings Stepper Row */}
            <View style={styles.servingsRow}>
              <Text variant="body" color="textHi" style={styles.semiText}>
                {t('recipesV1.servingsLabel')}
              </Text>
              <View style={styles.stepperGroup}>
                <Pressable
                  onPress={() => setTargetServings((s) => Math.max(0.5, s - 0.5))}
                  hitSlop={6}
                  disabled={targetServings <= 0.5}
                  accessibilityRole="button"
                  accessibilityLabel="Decrease servings"
                  style={({ pressed }) => [
                    styles.stepperCircle,
                    targetServings <= 0.5 ? styles.stepperDisabled : null,
                    pressed ? styles.pressedBg : null,
                  ]}
                  testID="btn-servings-dec"
                >
                  <MinusIcon size={16} color={colors.textHi} />
                </Pressable>

                <Text variant="titleM" color="textHi" tabular style={styles.servingsNumber}>
                  {formatQuantity(targetServings)}
                </Text>

                <Pressable
                  onPress={() => setTargetServings((s) => Math.min(20, s + 0.5))}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Increase servings"
                  style={({ pressed }) => [styles.stepperCircle, pressed ? styles.pressedBg : null]}
                  testID="btn-servings-inc"
                >
                  <PlusIcon size={16} color={colors.textHi} />
                </Pressable>
              </View>
            </View>

            {/* Ingredients List */}
            <View style={styles.sectionBlock}>
              <Text variant="eyebrow" color="textLo">
                {t('recipesV1.ingredientsEyebrow')}
              </Text>
              {loadingDetail ? (
                <ActivityIndicator color={colors.apricot} style={styles.loader} />
              ) : detailError ? (
                <Text variant="meta" color="textLo">
                  {t('common.errorBody')}
                </Text>
              ) : (
                <View style={styles.ingredientsList}>
                  {scaled.scaledIngredients.map((ing, idx) => (
                    <View
                      key={ing.id ?? `ing-${idx}`}
                      style={[
                        styles.ingredientRow,
                        idx < scaled.scaledIngredients.length - 1 ? styles.rowDivider : null,
                      ]}
                    >
                      <Text variant="body" color="textHi" style={styles.ingredientName}>
                        {ing.food_name}
                        {ing.note ? ` · ${ing.note}` : ''}
                      </Text>
                      <Text variant="label" color="textMid" tabular style={styles.semiText}>
                        {formatIngredientAmount(
                          ing.source_quantity,
                          ing.scaled_quantity,
                          ing.unit,
                          targetServings === recipe.servings,
                        )}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* Preparation Steps */}
            {recipe.steps && recipe.steps.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo">
                  {t('recipesV1.stepsEyebrow')}
                </Text>
                <Card style={styles.zeroPadCard}>
                  {recipe.steps.map((step, idx) => (
                    <View
                      key={`step-${idx}`}
                      style={[
                        styles.stepRow,
                        idx < recipe.steps.length - 1 ? styles.rowDivider : null,
                      ]}
                    >
                      <View style={styles.stepNumBadge}>
                        <Text variant="micro" color="apricot" tabular style={styles.semiText}>
                          {idx + 1}
                        </Text>
                      </View>
                      <Text variant="body" color="textMid" style={styles.stepText}>
                        {step}
                      </Text>
                    </View>
                  ))}
                </Card>
              </View>
            ) : null}

            {/* Tips */}
            {recipe.tips && recipe.tips.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo">
                  {t('recipesV1.tipsEyebrow')}
                </Text>
                <Card style={styles.tipsCard}>
                  {recipe.tips.map((tip, idx) => (
                    <Text key={`tip-${idx}`} variant="body" color="textMid">
                      {tip}
                    </Text>
                  ))}
                </Card>
              </View>
            ) : null}

            <Pressable
              onPress={() => setShowReportModal(true)}
              accessibilityRole="button"
              style={styles.reportLink}
              testID="btn-recipe-report-issue"
            >
              <FlagIcon size={14} color={colors.textLo} />
              <Text variant="meta" color="textLo">
                {t('recipes.detail.reportErrorCta')}
              </Text>
            </Pressable>
          </View>
        </ScrollView>

        {/* Bottom Meal Selector + Log Button */}
        <View style={styles.bottomBar}>
          {mealPickerOpen ? (
            <View style={styles.mealDropdownRow}>
              {MEAL_SECTIONS.map((sec) => {
                const selected = sec === mealSection;
                return (
                  <Pressable
                    key={sec}
                    onPress={() => {
                      setMealSection(sec);
                      setMealPickerOpen(false);
                    }}
                    accessibilityRole="button"
                    style={[styles.mealOptionChip, selected ? styles.mealOptionActive : null]}
                    testID={`section-picker-${sec}`}
                  >
                    <Text variant="meta" color={selected ? 'onBrand' : 'textHi'}>
                      {t(`diary.sections.${sec}` as Parameters<typeof t>[0])}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {logError ? (
            <Text variant="meta" color="danger" accessibilityRole="alert" style={styles.errorText}>
              {logError}
            </Text>
          ) : null}

          <View style={styles.bottomActionsRow}>
            <Pressable
              onPress={() => setMealPickerOpen((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel={mealLabel}
              style={({ pressed }) => [styles.mealPill, pressed ? styles.pressedBg : null]}
              testID="btn-recipe-meal-picker"
            >
              <Text variant="label" color="textHi" style={styles.semiText}>
                {mealLabel}
              </Text>
              <ChevronDownIcon size={14} color={colors.textMid} />
            </Pressable>

            <View style={styles.ctaWrap}>
              <PrimaryButton
                title={t('recipesV1.logToMeal', { servings: servingsText, meal: mealLabel })}
                showArrow
                loading={submitting}
                disabled={submitting}
                onPress={() => void handleLog()}
                testID="btn-open-log-recipe"
              />
            </View>
          </View>
        </View>

        <RecipeReportModal
          visible={showReportModal}
          recipe={recipe}
          onClose={() => setShowReportModal(false)}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  scrollContent: {
    paddingBottom: space.xl,
  },
  heroWrap: {
    height: 248,
    width: '100%',
    backgroundColor: colors.s2,
    position: 'relative',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingBar: {
    position: 'absolute',
    top: space.md,
    left: layout.screenPaddingX,
    right: layout.screenPaddingX,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  glassBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.scrim,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  bodyWrap: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.lg,
    gap: space.md + 2,
  },
  metaChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs + 2,
  },
  metaPill: {
    minHeight: 32,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    justifyContent: 'center',
  },
  macroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  kcalCol: {
    flexShrink: 1,
    gap: 2,
  },
  kcalVal: {
    fontSize: 32,
    lineHeight: 34,
  },
  pcfBoxes: {
    flexDirection: 'row',
    gap: space.xs + 2,
  },
  pcfBox: {
    minWidth: 50,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    gap: 2,
  },
  semiText: {
    fontFamily: fonts.semibold,
  },
  servingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.xs,
  },
  stepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  stepperCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperDisabled: {
    opacity: 0.4,
  },
  servingsNumber: {
    minWidth: 26,
    textAlign: 'center',
  },
  sectionBlock: {
    gap: space.sm,
  },
  loader: {
    paddingVertical: space.md,
  },
  ingredientsList: {
    gap: 0,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.sm + 4,
    gap: space.md,
  },
  ingredientName: {
    flex: 1,
  },
  rowDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: space.md,
    gap: space.md,
  },
  stepNumBadge: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepText: {
    flex: 1,
  },
  tipsCard: {
    gap: space.xs,
  },
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    minHeight: 44,
    alignSelf: 'flex-start',
  },
  bottomBar: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    paddingBottom: space.md,
    backgroundColor: colors.bg0,
    borderTopWidth: borders.width,
    borderTopColor: colors.hairline,
    gap: space.sm,
  },
  mealDropdownRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs + 2,
  },
  mealOptionChip: {
    minHeight: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    justifyContent: 'center',
  },
  mealOptionActive: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  bottomActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  mealPill: {
    minHeight: 50,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
  },
  ctaWrap: {
    flex: 1,
  },
  errorText: {
    textAlign: 'center',
  },
  zeroPadCard: {
    paddingVertical: 0,
    paddingHorizontal: 0,
    overflow: 'hidden',
  },
});
