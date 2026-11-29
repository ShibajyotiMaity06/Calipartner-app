import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  filterRecipes,
  type MealSection,
  type Recipe,
  type RecipeFilterCriteria,
} from '@calipartner/core';
import {
  ChevronLeftIcon,
  Chip,
  PrimaryButton,
  SearchIcon,
  Text,
  UtensilsIcon,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { PaywallModal } from '@/components/rooms/PaywallModal';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { useSubscription } from '@/hooks/useSubscription';
import { useTargets } from '@/hooks/useTargets';
import { t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import {
  getFavoriteRecipes,
  getRecipeDetail,
  getRecipes,
  STARTER_RECIPE_IDS,
  toggleRecipeFavorite,
} from '@/services/recipeService';
import { RecipeCard } from './RecipeCard';
import { RecipeDetailModal } from './RecipeDetailModal';
import { RecipeFilterBar } from './RecipeFilterBar';

export interface RecipeBrowseViewProps {
  headerTitle?: string;
  showBackOrClose?: boolean;
  onBackOrClose?: () => void;
  hideFavoritesShortcut?: boolean;
  initialMealSection?: MealSection;
  localDate?: string;
  remainingProteinGrams?: number | null;
  onRecipeLogged?: () => void;
}

type QuickCategory = 'all' | 'breakfast' | 'lunch' | 'dinner' | 'high_protein' | 'saved';

export function RecipeBrowseView({
  headerTitle,
  showBackOrClose = false,
  onBackOrClose,
  hideFavoritesShortcut = false,
  initialMealSection,
  localDate,
  remainingProteinGrams,
  onRecipeLogged,
}: RecipeBrowseViewProps) {
  const { user } = useAuth();
  const { currentGoalProfile } = useTargets();
  const { hasActiveAccess } = useSubscription();

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [favoriteError, setFavoriteError] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [activeCategory, setActiveCategory] = useState<QuickCategory>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [criteria, setCriteria] = useState<RecipeFilterCriteria>({});

  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [showPlans, setShowPlans] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const loadRequest = useRef(0);
  const detailRequest = useRef(0);
  const favoriteRequest = useRef(false);

  const isSavedTab = activeCategory === 'saved';

  useEffect(() => {
    if (selectedRecipe && !hasActiveAccess && !STARTER_RECIPE_IDS.has(selectedRecipe.id)) {
      setSelectedRecipe(null);
    }
  }, [hasActiveAccess, selectedRecipe]);

  const loadRecipes = useCallback(
    async (isRefresh = false) => {
      const request = ++loadRequest.current;
      if (!isRefresh) setLoading(true);
      else setRefreshing(true);
      setLoadError(false);

      try {
        const db = await getDb();
        const client = getSupabase();
        const list =
          isSavedTab && user?.id
            ? await getFavoriteRecipes(db, user.id)
            : await getRecipes(db, {}, user?.id, client);
        if (request === loadRequest.current) {
          setRecipes(list);
          setHeroImgFailed(false);
        }
      } catch {
        if (request === loadRequest.current) {
          setLoadError(true);
        }
      } finally {
        if (request === loadRequest.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [isSavedTab, user?.id],
  );

  useEffect(() => {
    void loadRecipes(false);
  }, [loadRecipes]);

  const effectiveCriteria = useMemo<RecipeFilterCriteria>(() => {
    const next: RecipeFilterCriteria = { ...criteria };
    if (
      activeCategory === 'breakfast' ||
      activeCategory === 'lunch' ||
      activeCategory === 'dinner'
    ) {
      next.meal_type = activeCategory;
    } else if (activeCategory === 'high_protein') {
      next.nutrition_focus = 'high-protein';
    }
    return next;
  }, [activeCategory, criteria]);

  const filteredRecipes = useMemo(() => {
    const hasFilter =
      query.trim().length > 0 ||
      Object.values(effectiveCriteria).some((val) =>
        Array.isArray(val) ? val.length > 0 : Boolean(val),
      );
    if (!hasFilter) return recipes;
    const normalized = recipes.map((r) => ({
      ...r,
      cuisine: r.cuisine ?? '',
      diet_tags: Array.isArray(r.diet_tags) ? r.diet_tags : [],
      nutrition_per_serving: r.nutrition_per_serving ?? {
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: 0,
      },
    }));
    const matches = filterRecipes(normalized, {
      ...effectiveCriteria,
      query: query.trim() || undefined,
    });
    const matchedIds = new Set(matches.map((m) => m.id));
    return recipes.filter((r) => matchedIds.has(r.id));
  }, [recipes, effectiveCriteria, query]);

  const targetProteinLeft = useMemo(() => {
    if (typeof remainingProteinGrams === 'number' && remainingProteinGrams > 0) {
      return Math.round(remainingProteinGrams);
    }
    return Math.round(currentGoalProfile?.protein_grams ?? 76);
  }, [currentGoalProfile?.protein_grams, remainingProteinGrams]);

  const heroRecipe = useMemo(() => {
    if (activeCategory !== 'all' || query.trim().length > 0) return null;
    const pool = recipes.filter(
      (r) =>
        (r.nutrition_per_serving?.calories ?? 0) > 0 &&
        (hasActiveAccess || STARTER_RECIPE_IDS.has(r.id)),
    );
    if (pool.length === 0) return null;
    // Pick a high-protein meal with a real photo whose protein fits remaining protein nicely
    const scored = [...pool].sort((a, b) => {
      const aImg = Array.isArray(a.image_urls) && a.image_urls.length > 0 ? 1 : 0;
      const bImg = Array.isArray(b.image_urls) && b.image_urls.length > 0 ? 1 : 0;
      if (aImg !== bImg) return bImg - aImg;
      const aP = a.nutrition_per_serving?.protein ?? 0;
      const bP = b.nutrition_per_serving?.protein ?? 0;
      return bP - aP;
    });
    return scored[0] ?? null;
  }, [activeCategory, hasActiveAccess, query, recipes]);

  const gridRecipes = useMemo(() => {
    if (!heroRecipe) return filteredRecipes;
    return filteredRecipes.filter((item) => item.id !== heroRecipe.id);
  }, [filteredRecipes, heroRecipe]);

  const handleOpenRecipe = async (recipe: Recipe) => {
    if (!hasActiveAccess && !STARTER_RECIPE_IDS.has(recipe.id)) {
      setShowPlans(true);
      return;
    }
    const request = ++detailRequest.current;
    setSelectedRecipe(recipe);
    setLoadingDetail(true);
    setDetailError(false);
    try {
      const full = await getRecipeDetail(await getDb(), recipe.id, user?.id, getSupabase());
      if (request === detailRequest.current) {
        if (full) {
          setSelectedRecipe(full);
        } else {
          setDetailError(true);
        }
      }
    } catch {
      if (request === detailRequest.current) {
        setDetailError(true);
      }
    } finally {
      if (request === detailRequest.current) {
        setLoadingDetail(false);
      }
    }
  };

  const handleToggleFavorite = async (recipe: Recipe) => {
    if (favoriteRequest.current) return;
    if (!user?.id) return;
    const nextFavorite = !recipe.is_favorite;

    if (!hasActiveAccess && !STARTER_RECIPE_IDS.has(recipe.id)) {
      setShowPlans(true);
      return;
    }
    favoriteRequest.current = true;
    setFavoriteBusy(true);
    setFavoriteError(false);
    try {
      await toggleRecipeFavorite(await getDb(), user.id, recipe.id, nextFavorite, getSupabase());
      setRecipes((current) =>
        current.flatMap((item) =>
          item.id !== recipe.id
            ? [item]
            : isSavedTab && !nextFavorite
              ? []
              : [{ ...item, is_favorite: nextFavorite }],
        ),
      );
      setSelectedRecipe((current) =>
        current?.id === recipe.id ? { ...current, is_favorite: nextFavorite } : current,
      );
    } catch {
      setFavoriteError(true);
    } finally {
      favoriteRequest.current = false;
      setFavoriteBusy(false);
    }
  };

  const categories: Array<{ id: QuickCategory; label: string; testID?: string }> = [
    { id: 'all', label: t('recipesV1.all'), testID: 'recipe-cat-all' },
    { id: 'breakfast', label: t('diary.sections.breakfast'), testID: 'recipe-cat-breakfast' },
    { id: 'lunch', label: t('diary.sections.lunch'), testID: 'recipe-cat-lunch' },
    { id: 'dinner', label: t('diary.sections.dinner'), testID: 'recipe-cat-dinner' },
    { id: 'high_protein', label: t('recipesV1.highProtein'), testID: 'recipe-cat-high-protein' },
    ...(!hideFavoritesShortcut
      ? [{ id: 'saved' as const, label: t('recipesV1.saved'), testID: 'tab-recipes-favorites' }]
      : []),
  ];

  const listHeader = (
    <View style={styles.listHeaderBlock}>
      {/* Horizontal Category Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        {categories.map((cat) => (
          <Chip
            key={cat.id}
            small
            label={cat.label}
            selected={activeCategory === cat.id}
            onPress={() => setActiveCategory(cat.id)}
            testID={cat.testID}
          />
        ))}
      </ScrollView>

      {/* FITS YOUR MACROS TODAY Hero Card */}
      {heroRecipe ? (
        <Pressable
          onPress={() => void handleOpenRecipe(heroRecipe)}
          accessibilityRole="button"
          accessibilityLabel={heroRecipe.title}
          style={({ pressed }) => [styles.heroCard, pressed ? styles.heroCardPressed : null]}
          testID="recipe-hero-fit-card"
        >
          <View style={styles.heroPhotoBox}>
            {!heroImgFailed && heroRecipe.image_urls?.[0] ? (
              <Image
                source={{ uri: heroRecipe.image_urls[0] }}
                style={styles.heroPhoto}
                resizeMode="cover"
                onError={() => setHeroImgFailed(true)}
                accessibilityIgnoresInvertColors
              />
            ) : (
              <View style={styles.heroPhotoPlaceholder}>
                <UtensilsIcon size={32} color={colors.textLo} />
              </View>
            )}
          </View>
          <View style={styles.heroBody}>
            <Text variant="eyebrow" color="apricot">
              {t('recipesV1.fitsMacrosEyebrow')}
            </Text>
            <View style={styles.heroTitleRow}>
              <Text variant="titleM" color="textHi" style={styles.heroTitle}>
                {heroRecipe.title}
              </Text>
              <View style={styles.heroKcalWrap}>
                <Text variant="titleM" color="textHi" tabular>
                  {Math.round(heroRecipe.nutrition_per_serving?.calories ?? 0)}
                </Text>
                <Text variant="micro" color="textLo">
                  kcal
                </Text>
              </View>
            </View>
            <Text variant="meta" color="textLo" tabular>
              {`${Math.round(heroRecipe.nutrition_per_serving?.protein ?? 0)} g protein · ${t(
                'recipesV1.minutesShort',
                { min: (heroRecipe.prep_minutes ?? 0) + (heroRecipe.cook_minutes ?? 0) },
              )} · ${t('recipesV1.usesProteinLeft', { grams: targetProteinLeft })}`}
            </Text>
          </View>
        </Pressable>
      ) : null}

      <Text variant="eyebrow" color="textLo" style={styles.sectionHeading}>
        {isSavedTab ? t('recipesV1.savedRecipesEyebrow') : t('recipesV1.allRecipesEyebrow')}
      </Text>
    </View>
  );

  const Wrapper = showBackOrClose ? SafeAreaView : View;

  return (
    <Wrapper
      style={styles.container}
      {...(showBackOrClose ? { edges: ['top', 'left', 'right'] as const } : {})}
      testID="screen-recipes"
    >
      <PaywallModal
        visible={showPlans}
        onClose={() => setShowPlans(false)}
        preselectedTier="plus"
      />

      {/* Header */}
      {headerTitle || showBackOrClose ? (
        <View style={styles.headerRow}>
          {showBackOrClose ? (
            <Pressable
              onPress={onBackOrClose}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('squadDesign.back')}
              style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
              testID="btn-browse-recipes-back"
            >
              <ChevronLeftIcon size={20} color={colors.textHi} />
            </Pressable>
          ) : (
            <View style={styles.headerSpacer} />
          )}

          <Text variant="titleM" color="textHi" accessibilityRole="header">
            {headerTitle ?? t('recipesV1.title')}
          </Text>

          <Pressable
            onPress={() => setSearchOpen((prev) => !prev)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('recipesV1.searchPlaceholder')}
            style={({ pressed }) => [
              styles.circleBtn,
              searchOpen ? styles.circleBtnActive : null,
              pressed ? styles.pressedBg : null,
            ]}
            testID="btn-toggle-recipe-search"
          >
            <SearchIcon size={18} color={searchOpen ? colors.apricot : colors.textHi} />
          </Pressable>
        </View>
      ) : null}

      {favoriteError ? (
        <Text variant="meta" color="danger" accessibilityRole="alert" style={styles.errorText}>
          {t('recipesV1.saveFavoriteFailed')}
        </Text>
      ) : null}

      <View
        style={
          searchOpen || query.trim().length > 0 ? styles.filterBarWrap : styles.filterBarCompact
        }
      >
        <RecipeFilterBar
          query={query}
          onQueryChange={setQuery}
          criteria={criteria}
          onCriteriaChange={setCriteria}
        />
      </View>

      {loading && recipes.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.apricot} />
        </View>
      ) : loadError && recipes.length === 0 ? (
        <View style={styles.centerBox}>
          <Text variant="body" color="textMid" accessibilityRole="alert">
            {t('common.errorBody')}
          </Text>
          <PrimaryButton title={t('common.retry')} onPress={() => void loadRecipes(false)} />
        </View>
      ) : (
        <FlatList
          testID="recipe-browse-grid"
          data={gridRecipes}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.gridContent}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            !heroRecipe ? (
              <View style={styles.emptyBox}>
                <Text variant="body" color="textLo">
                  {t('recipesV1.emptyFiltered')}
                </Text>
              </View>
            ) : null
          }
          refreshing={refreshing}
          onRefresh={() => void loadRecipes(true)}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <View style={styles.gridCell}>
              <RecipeCard
                recipe={item}
                isLocked={!hasActiveAccess && !STARTER_RECIPE_IDS.has(item.id)}
                onPress={() => void handleOpenRecipe(item)}
                onToggleFavorite={favoriteBusy ? undefined : () => void handleToggleFavorite(item)}
              />
            </View>
          )}
        />
      )}

      {selectedRecipe && (hasActiveAccess || STARTER_RECIPE_IDS.has(selectedRecipe.id)) ? (
        <RecipeDetailModal
          visible
          recipe={selectedRecipe}
          loadingDetail={loadingDetail}
          detailError={detailError}
          initialMealSection={initialMealSection}
          localDate={localDate}
          onClose={() => setSelectedRecipe(null)}
          onToggleFavorite={
            selectedRecipe ? () => void handleToggleFavorite(selectedRecipe) : undefined
          }
          onUpgradeRequired={() => {
            setSelectedRecipe(null);
            setShowPlans(true);
          }}
          onLogged={onRecipeLogged}
        />
      ) : null}
    </Wrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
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
  circleBtnActive: {
    borderColor: colors.apricot,
  },
  headerSpacer: {
    width: 44,
    height: 44,
  },
  filterBarWrap: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.sm,
  },
  filterBarCompact: {
    display: 'none',
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  listHeaderBlock: {
    gap: space.md,
    paddingBottom: space.md,
  },
  chipsRow: {
    gap: space.sm,
    paddingVertical: 2,
  },
  heroCard: {
    borderRadius: radius.card,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    overflow: 'hidden',
  },
  heroCardPressed: {
    backgroundColor: colors.s2,
  },
  heroPhotoBox: {
    height: 156,
    width: '100%',
    backgroundColor: colors.s2,
  },
  heroPhoto: {
    width: '100%',
    height: '100%',
  },
  heroPhotoPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBody: {
    padding: space.md + 2,
    gap: 5,
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  heroTitle: {
    flex: 1,
  },
  heroKcalWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  sectionHeading: {
    marginTop: space.xs,
    paddingHorizontal: 2,
  },
  gridContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xxl,
  },
  gridRow: {
    gap: space.sm + 2,
    marginBottom: space.sm + 2,
  },
  gridCell: {
    flex: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: layout.screenPaddingX,
    gap: space.md,
  },
  emptyBox: {
    paddingVertical: space.xxl,
    alignItems: 'center',
  },
  errorText: {
    textAlign: 'center',
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xs,
  },
});
